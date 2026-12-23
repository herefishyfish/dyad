pub mod decoder;
pub mod dsp;
pub mod mixer;

use crate::audio::decoder::AudioTrackDecoder;
use crate::audio::dsp::{GainSmoother, SpectrumAnalyser, TenBandEqualizer, SPECTRUM_BINS};
use crate::audio::mixer::{Deck, DualDeckMixer, MixEvent, TransitionMode};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, Stream, StreamConfig};
use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

const RING_CAPACITY_SAMPLES: usize = 48000 * 2; // ~0.5s stereo f32 ring buffer

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputDevice {
    pub device_id: String,
    pub label: String,
    pub is_default: boolean_alias::Bool,
}

mod boolean_alias {
    pub type Bool = bool;
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioStatusSnapshot {
    pub state: String, // "stopped" | "playing" | "paused"
    pub is_playing: bool,
    pub is_paused: bool,
    pub position_seconds: f64,
    pub duration_seconds: f64,
    pub volume: f64,
    pub muted: bool,
    pub playback_rate: f64,
    pub current_file: String,
    pub ended_seq: u64,
    pub preloaded_started_seq: u64,
    pub preloaded_started_file: String,
    pub error_seq: u64,
    pub last_error: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PlaybackState {
    Stopped,
    Playing,
    Paused,
}

enum EngineCommand {
    Play {
        file_path: String,
        start_seconds: f64,
        paused: bool,
        replay_gain: f32,
    },
    Pause,
    Resume,
    Stop,
    Seek(f64),
    SetVolume {
        volume: f32,
        replay_gain: Option<f32>,
    },
    SetMute(bool),
    SetPlaybackRate(f64),
    SetTransition {
        mode: TransitionMode,
        crossfade_seconds: f64,
    },
    PreloadNext {
        file_path: String,
        replay_gain: f32,
    },
    ClearPreloaded,
    SetEqualizerEnabled(bool),
    SetEqualizerGains([f32; 10]),
    Shutdown,
}

struct SharedAudioState {
    ring: Mutex<VecDeque<f32>>,
    ring_cv: Condvar,
    status: Mutex<InternalStatus>,
    analyser: Mutex<SpectrumAnalyser>,
    playing_flag: AtomicBool,
    stream_alive: AtomicBool,
    sample_rate: AtomicU32,
    ended_seq: AtomicU64,
    preloaded_seq: AtomicU64,
    error_seq: AtomicU64,
}

struct InternalStatus {
    state: PlaybackState,
    position_seconds: f64,
    duration_seconds: f64,
    volume: f32,
    muted: bool,
    replay_gain: f32,
    playback_rate: f64,
    current_file: String,
    preloaded_started_file: String,
    last_error: String,
}

struct StreamHolder {
    _stream: Stream,
    _device_id: String,
}

// Note: cpal::Stream is !Send on some platforms (e.g. WASAPI COM STA), so we wrap
// stream management on a dedicated audio-output control thread.
// Keeping stream inside a dedicated control thread makes the crate 100% Send + Sync
// on Windows, macOS, Linux, Android, and iOS!
struct OutputStreamController {
    stream: Option<StreamHolder>,
}

enum OutputCommand {
    OpenDevice(Option<String>, std::sync::mpsc::Sender<Result<u32, String>>),
    EnsureOpen(std::sync::mpsc::Sender<Result<u32, String>>),
    Shutdown,
}

pub struct DyadAudioEngine {
    shared: Arc<SharedAudioState>,
    cmd_queue: Arc<(Mutex<VecDeque<EngineCommand>>, Condvar)>,
    decode_thread: Mutex<Option<JoinHandle<()>>>,
    output_tx: Mutex<Option<std::sync::mpsc::Sender<OutputCommand>>>,
    output_thread: Mutex<Option<JoinHandle<()>>>,
}

impl DyadAudioEngine {
    pub fn new() -> Self {
        let shared = Arc::new(SharedAudioState {
            ring: Mutex::new(VecDeque::with_capacity(RING_CAPACITY_SAMPLES)),
            ring_cv: Condvar::new(),
            status: Mutex::new(InternalStatus {
                state: PlaybackState::Stopped,
                position_seconds: 0.0,
                duration_seconds: 0.0,
                volume: 1.0,
                muted: false,
                replay_gain: 1.0,
                playback_rate: 1.0,
                current_file: String::new(),
                preloaded_started_file: String::new(),
                last_error: String::new(),
            }),
            analyser: Mutex::new(SpectrumAnalyser::new()),
            playing_flag: AtomicBool::new(false),
            stream_alive: AtomicBool::new(false),
            sample_rate: AtomicU32::new(48000),
            ended_seq: AtomicU64::new(0),
            preloaded_seq: AtomicU64::new(0),
            error_seq: AtomicU64::new(0),
        });

        let cmd_queue = Arc::new((Mutex::new(VecDeque::new()), Condvar::new()));

        // Spawn dedicated output-stream controller thread (keeps cpal::Stream thread-affine everywhere)
        let (out_tx, out_rx) = std::sync::mpsc::channel::<OutputCommand>();
        let shared_out = Arc::clone(&shared);
        let output_thread = thread::Builder::new()
            .name("dyad-audio-out".to_string())
            .spawn(move || run_output_controller(out_rx, shared_out))
            .expect("spawn audio output thread");

        // Try opening default audio device eagerly (non-fatal on headless CI without sound card)
        let (ack_tx, ack_rx) = std::sync::mpsc::channel();
        let _ = out_tx.send(OutputCommand::OpenDevice(None, ack_tx));
        let _ = ack_rx.recv_timeout(Duration::from_secs(2));

        // Spawn decoder + DSP worker thread
        let shared_dec = Arc::clone(&shared);
        let cmd_dec = Arc::clone(&cmd_queue);
        let out_tx_dec = out_tx.clone();
        let decode_thread = thread::Builder::new()
            .name("dyad-audio-dsp".to_string())
            .spawn(move || run_decode_dsp_loop(shared_dec, cmd_dec, out_tx_dec))
            .expect("spawn audio dsp thread");

        Self {
            shared,
            cmd_queue,
            decode_thread: Mutex::new(Some(decode_thread)),
            output_tx: Mutex::new(Some(out_tx)),
            output_thread: Mutex::new(Some(output_thread)),
        }
    }

    fn enqueue(&self, cmd: EngineCommand) {
        let (lock, cv) = &*self.cmd_queue;
        if let Ok(mut q) = lock.lock() {
            q.push_back(cmd);
            cv.notify_one();
        }
        self.shared.ring_cv.notify_all();
    }

    pub fn play(&self, file_path: &str, replay_gain: f64) -> Result<(), String> {
        // Validate file opens quickly or report error immediately
        if !std::path::Path::new(file_path).exists() {
            return Err(format!("Audio file does not exist: {file_path}"));
        }
        self.enqueue(EngineCommand::Play {
            file_path: file_path.to_string(),
            start_seconds: 0.0,
            paused: false,
            replay_gain: replay_gain.clamp(0.0, 4.0) as f32,
        });
        Ok(())
    }

    pub fn start_paused(
        &self,
        file_path: &str,
        start_seconds: f64,
        replay_gain: f64,
    ) -> Result<(), String> {
        if !std::path::Path::new(file_path).exists() {
            return Err(format!("Audio file does not exist: {file_path}"));
        }
        self.enqueue(EngineCommand::Play {
            file_path: file_path.to_string(),
            start_seconds: start_seconds.max(0.0),
            paused: true,
            replay_gain: replay_gain.clamp(0.0, 4.0) as f32,
        });
        Ok(())
    }

    pub fn pause(&self) {
        self.shared.playing_flag.store(false, Ordering::Release);
        self.enqueue(EngineCommand::Pause);
    }

    pub fn resume(&self) {
        self.enqueue(EngineCommand::Resume);
    }

    pub fn stop(&self) {
        self.shared.playing_flag.store(false, Ordering::Release);
        self.enqueue(EngineCommand::Stop);
    }

    pub fn seek(&self, seconds: f64) {
        self.enqueue(EngineCommand::Seek(seconds.max(0.0)));
    }

    pub fn set_volume(&self, volume: f64, replay_gain: Option<f64>) {
        self.enqueue(EngineCommand::SetVolume {
            volume: volume.clamp(0.0, 1.0) as f32,
            replay_gain: replay_gain.map(|v| v.clamp(0.0, 4.0) as f32),
        });
    }

    pub fn set_mute(&self, muted: bool) {
        self.enqueue(EngineCommand::SetMute(muted));
    }

    pub fn set_playback_rate(&self, rate: f64) {
        self.enqueue(EngineCommand::SetPlaybackRate(rate.clamp(0.5, 3.0)));
    }

    pub fn set_transition_mode(&self, mode: TransitionMode, crossfade_seconds: f64) {
        self.enqueue(EngineCommand::SetTransition {
            mode,
            crossfade_seconds: crossfade_seconds.clamp(0.0, 12.0),
        });
    }

    pub fn preload_next(&self, file_path: &str, replay_gain: f64) -> Result<(), String> {
        if !std::path::Path::new(file_path).exists() {
            return Err(format!("Preload file does not exist: {file_path}"));
        }
        self.enqueue(EngineCommand::PreloadNext {
            file_path: file_path.to_string(),
            replay_gain: replay_gain.clamp(0.0, 4.0) as f32,
        });
        Ok(())
    }

    pub fn clear_preloaded(&self) {
        self.enqueue(EngineCommand::ClearPreloaded);
    }

    pub fn set_equalizer_enabled(&self, enabled: bool) {
        self.enqueue(EngineCommand::SetEqualizerEnabled(enabled));
    }

    pub fn set_equalizer_gains(&self, gains_db: &[f32]) {
        let mut arr = [0.0f32; 10];
        for (i, slot) in arr.iter_mut().enumerate() {
            *slot = gains_db.get(i).copied().unwrap_or(0.0).clamp(-12.0, 12.0);
        }
        self.enqueue(EngineCommand::SetEqualizerGains(arr));
    }

    pub fn list_output_devices(&self) -> Result<Vec<AudioOutputDevice>, String> {
        let host = cpal::default_host();
        let default_id = host
            .default_output_device()
            .and_then(|d| d.id().ok())
            .map(|id| id.to_string());

        let devices = host
            .output_devices()
            .map_err(|e| format!("Failed to enumerate audio output devices: {e}"))?;

        let mut out = Vec::new();
        for dev in devices {
            let id = dev
                .id()
                .map(|i| i.to_string())
                .unwrap_or_else(|_| String::new());
            let label = dev
                .description()
                .map(|d| d.name().to_string())
                .unwrap_or_else(|_| "Audio Output".to_string());
            let is_default = default_id.as_deref() == Some(id.as_str());
            out.push(AudioOutputDevice {
                device_id: id,
                label,
                is_default,
            });
        }
        Ok(out)
    }

    pub fn set_output_device(&self, device_id: &str) -> Result<(), String> {
        let target = if device_id.trim().is_empty() || device_id == "default" {
            None
        } else {
            Some(device_id.to_string())
        };
        let tx = self
            .output_tx
            .lock()
            .map_err(|_| "Output thread lock poisoned".to_string())?;
        let Some(tx) = tx.as_ref() else {
            return Err("Audio output controller shut down".to_string());
        };
        let (ack_tx, ack_rx) = std::sync::mpsc::channel();
        tx.send(OutputCommand::OpenDevice(target, ack_tx))
            .map_err(|_| "Failed to send device switch command".to_string())?;
        ack_rx
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Timed out switching audio output device".to_string())?
            .map(|_| ())
    }

    pub fn status_snapshot(&self) -> AudioStatusSnapshot {
        let st = self.shared.status.lock().unwrap();
        let state_str = match st.state {
            PlaybackState::Stopped => "stopped",
            PlaybackState::Playing => "playing",
            PlaybackState::Paused => "paused",
        };
        AudioStatusSnapshot {
            state: state_str.to_string(),
            is_playing: st.state == PlaybackState::Playing,
            is_paused: st.state == PlaybackState::Paused,
            position_seconds: st.position_seconds,
            duration_seconds: st.duration_seconds,
            volume: st.volume as f64,
            muted: st.muted,
            playback_rate: st.playback_rate,
            current_file: st.current_file.clone(),
            ended_seq: self.shared.ended_seq.load(Ordering::Acquire),
            preloaded_started_seq: self.shared.preloaded_seq.load(Ordering::Acquire),
            preloaded_started_file: st.preloaded_started_file.clone(),
            error_seq: self.shared.error_seq.load(Ordering::Acquire),
            last_error: st.last_error.clone(),
        }
    }

    pub fn get_frequency_data(&self, out: &mut [u8; SPECTRUM_BINS]) {
        if !self.shared.playing_flag.load(Ordering::Acquire) {
            out.fill(0);
            return;
        }
        if let Ok(mut analyser) = self.shared.analyser.lock() {
            analyser.compute_bins(out);
        }
    }

    pub fn shutdown(&self) {
        self.shared.playing_flag.store(false, Ordering::Release);
        self.enqueue(EngineCommand::Shutdown);
        if let Ok(mut guard) = self.decode_thread.lock() {
            if let Some(handle) = guard.take() {
                let _ = handle.join();
            }
        }
        if let Ok(mut guard) = self.output_tx.lock() {
            if let Some(tx) = guard.take() {
                let _ = tx.send(OutputCommand::Shutdown);
            }
        }
        if let Ok(mut guard) = self.output_thread.lock() {
            if let Some(handle) = guard.take() {
                let _ = handle.join();
            }
        }
    }
}

impl Default for DyadAudioEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for DyadAudioEngine {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn run_output_controller(
    rx: std::sync::mpsc::Receiver<OutputCommand>,
    shared: Arc<SharedAudioState>,
) {
    let mut ctrl = OutputStreamController { stream: None };
    let mut last_device_id: Option<String> = None;
    while let Ok(cmd) = rx.recv() {
        match cmd {
            OutputCommand::OpenDevice(device_id, reply) => {
                last_device_id = device_id.clone();
                // Drop existing stream cleanly before opening new one
                ctrl.stream = None;
                shared.stream_alive.store(false, Ordering::Release);
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    open_cpal_stream(device_id.as_deref(), Arc::clone(&shared))
                }))
                .unwrap_or_else(|_| Err("Audio output stream panicked while opening".to_string()));
                match result {
                    Ok((holder, sr)) => {
                        shared.sample_rate.store(sr, Ordering::Release);
                        shared.stream_alive.store(true, Ordering::Release);
                        ctrl.stream = Some(holder);
                        let _ = reply.send(Ok(sr));
                    }
                    Err(e) => {
                        eprintln!("[dyad-core] open_cpal_stream failed: {e}");
                        let _ = reply.send(Err(e));
                    }
                }
            }
            OutputCommand::EnsureOpen(reply) => {
                if ctrl.stream.is_some() && shared.stream_alive.load(Ordering::Acquire) {
                    let _ = reply.send(Ok(shared.sample_rate.load(Ordering::Acquire)));
                    continue;
                }
                ctrl.stream = None;
                shared.stream_alive.store(false, Ordering::Release);
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    open_cpal_stream(last_device_id.as_deref(), Arc::clone(&shared))
                }))
                .unwrap_or_else(|_| Err("Audio output stream panicked while reopening".to_string()));
                match result {
                    Ok((holder, sr)) => {
                        shared.sample_rate.store(sr, Ordering::Release);
                        shared.stream_alive.store(true, Ordering::Release);
                        ctrl.stream = Some(holder);
                        let _ = reply.send(Ok(sr));
                    }
                    Err(e) => {
                        eprintln!("[dyad-core] reopen_cpal_stream failed: {e}");
                        let _ = reply.send(Err(e));
                    }
                }
            }
            OutputCommand::Shutdown => {
                ctrl.stream = None;
                shared.stream_alive.store(false, Ordering::Release);
                break;
            }
        }
    }
}

fn open_cpal_stream(
    device_id: Option<&str>,
    shared: Arc<SharedAudioState>,
) -> Result<(StreamHolder, u32), String> {
    let host = cpal::default_host();
    let device: Device = if let Some(target_id) = device_id {
        host.output_devices()
            .map_err(|e| format!("Enumerate output devices failed: {e}"))?
            .find(|d| d.id().ok().map(|i| i.to_string()).as_deref() == Some(target_id))
            .or_else(|| host.default_output_device())
            .ok_or_else(|| format!("Audio output device '{target_id}' not found"))?
    } else {
        host.default_output_device()
            .ok_or_else(|| "No default audio output device available".to_string())?
    };

    let resolved_id = device
        .id()
        .map(|i| i.to_string())
        .unwrap_or_else(|_| "default".to_string());
    let supported = device
        .default_output_config()
        .map_err(|e| format!("Failed to get default output config: {e}"))?;
    let sample_rate = supported.sample_rate();
    let channels = supported.channels() as usize;
    let config: StreamConfig = supported.config();

    let shared_for_err = Arc::clone(&shared);
    let err_fn = move |err: cpal::Error| {
        let msg = err.to_string();
        eprintln!("[dyad-core] audio stream error: {msg}");
        // Non-fatal Xrun shouldn't tear down the stream; disconnects / invalidations should reopen
        if !msg.to_ascii_lowercase().contains("xrun") {
            shared_for_err.stream_alive.store(false, Ordering::Release);
        }
    };

    let stream = match supported.sample_format() {
        SampleFormat::F32 => build_typed_stream::<f32>(&device, &config, channels, shared, err_fn)?,
        SampleFormat::I16 => build_typed_stream::<i16>(&device, &config, channels, shared, err_fn)?,
        SampleFormat::U16 => build_typed_stream::<u16>(&device, &config, channels, shared, err_fn)?,
        other => {
            return Err(format!("Unsupported output sample format: {other:?}"));
        }
    };

    stream
        .play()
        .map_err(|e| format!("Failed to start audio stream: {e}"))?;

    Ok((
        StreamHolder {
            _stream: stream,
            _device_id: resolved_id,
        },
        sample_rate,
    ))
}

fn build_typed_stream<T>(
    device: &Device,
    config: &StreamConfig,
    channels: usize,
    shared: Arc<SharedAudioState>,
    err_fn: impl FnMut(cpal::Error) + Send + 'static,
) -> Result<Stream, String>
where
    T: cpal::SizedSample + cpal::FromSample<f32>,
{
    device
        .build_output_stream(
            config.clone(),
            move |data: &mut [T], _: &cpal::OutputCallbackInfo| {
                if !shared.playing_flag.load(Ordering::Acquire) {
                    for s in data.iter_mut() {
                        *s = T::from_sample(0.0f32);
                    }
                    return;
                }

                // Real-time safe: try_lock avoids priority inversion; outputs silence on momentary contention
                if let Ok(mut ring) = shared.ring.try_lock() {
                    let ch = channels.max(1);
                    for frame in data.chunks_mut(ch) {
                        let l = ring.pop_front().unwrap_or(0.0);
                        let r = ring.pop_front().unwrap_or(0.0);
                        if ch == 1 {
                            frame[0] = T::from_sample(0.5 * (l + r));
                        } else {
                            frame[0] = T::from_sample(l);
                            frame[1] = T::from_sample(r);
                            for extra in &mut frame[2..] {
                                *extra = T::from_sample(0.0f32);
                            }
                        }
                    }
                    shared.ring_cv.notify_one();
                } else {
                    for s in data.iter_mut() {
                        *s = T::from_sample(0.0f32);
                    }
                }
            },
            err_fn,
            None,
        )
        .map_err(|e| format!("Failed to build output stream: {e}"))
}

fn run_decode_dsp_loop(
    shared: Arc<SharedAudioState>,
    cmd_queue: Arc<(Mutex<VecDeque<EngineCommand>>, Condvar)>,
    out_tx: std::sync::mpsc::Sender<OutputCommand>,
) {
    let ensure_output_open = |shared: &Arc<SharedAudioState>, out_tx: &std::sync::mpsc::Sender<OutputCommand>| {
        if shared.stream_alive.load(Ordering::Acquire) {
            return;
        }
        let (ack_tx, ack_rx) = std::sync::mpsc::channel();
        if out_tx.send(OutputCommand::EnsureOpen(ack_tx)).is_ok() {
            let _ = ack_rx.recv_timeout(Duration::from_secs(2));
        }
    };
    let mut mixer = DualDeckMixer::new();
    let mut eq = TenBandEqualizer::new(shared.sample_rate.load(Ordering::Acquire) as f32);
    let mut gain = GainSmoother::new(shared.sample_rate.load(Ordering::Acquire) as f32, 1.0);
    let mut volume: f32 = 1.0;
    let mut muted = false;
    let mut playback_rate: f64 = 1.0;
    let mut state = PlaybackState::Stopped;
    let mut chunk = vec![0.0f32; 1024 * 2];
    let mut last_reopen_attempt = std::time::Instant::now() - Duration::from_secs(10);

    loop {
        // 1. Drain all pending commands
        let mut should_exit = false;
        {
            let (lock, cv) = &*cmd_queue;
            let mut q = lock.lock().unwrap();
            if q.is_empty() && state != PlaybackState::Playing {
                let (guard, _) = cv.wait_timeout(q, Duration::from_millis(25)).unwrap();
                q = guard;
            }
            while let Some(cmd) = q.pop_front() {
                match cmd {
                    EngineCommand::Play {
                        file_path,
                        start_seconds,
                        paused,
                        replay_gain,
                    } => {
                        clear_ring(&shared);
                        eq.reset();
                        match AudioTrackDecoder::open(&file_path) {
                            Ok(mut dec) => {
                                if start_seconds > 0.0 {
                                    let _ = dec.seek_seconds(start_seconds);
                                }
                                let dur = dec.duration_seconds();
                                let pos = dec.position_seconds();
                                mixer.clear_preloaded();
                                mixer.set_active(Deck {
                                    source: Box::new(dec),
                                    replay_gain_multiplier: replay_gain,
                                });
                                state = if paused {
                                    PlaybackState::Paused
                                } else {
                                    ensure_output_open(&shared, &out_tx);
                                    PlaybackState::Playing
                                };
                                shared
                                    .playing_flag
                                    .store(state == PlaybackState::Playing, Ordering::Release);
                                let mut st = shared.status.lock().unwrap();
                                st.state = state;
                                st.current_file = file_path;
                                st.position_seconds = pos;
                                st.duration_seconds = dur;
                                st.replay_gain = replay_gain;
                                st.last_error.clear();
                            }
                            Err(err) => {
                                state = PlaybackState::Stopped;
                                shared.playing_flag.store(false, Ordering::Release);
                                let mut st = shared.status.lock().unwrap();
                                st.state = state;
                                st.last_error = format!("{file_path}|{err}");
                                shared.error_seq.fetch_add(1, Ordering::Release);
                            }
                        }
                    }
                    EngineCommand::Pause => {
                        if state == PlaybackState::Playing {
                            state = PlaybackState::Paused;
                            shared.playing_flag.store(false, Ordering::Release);
                            shared.status.lock().unwrap().state = state;
                        }
                    }
                    EngineCommand::Resume => {
                        if state == PlaybackState::Paused && mixer.has_active() {
                            ensure_output_open(&shared, &out_tx);
                            state = PlaybackState::Playing;
                            shared.playing_flag.store(true, Ordering::Release);
                            shared.status.lock().unwrap().state = state;
                        }
                    }
                    EngineCommand::Stop => {
                        state = PlaybackState::Stopped;
                        shared.playing_flag.store(false, Ordering::Release);
                        mixer.clear_all();
                        clear_ring(&shared);
                        eq.reset();
                        if let Ok(mut an) = shared.analyser.lock() {
                            an.clear();
                        }
                        let mut st = shared.status.lock().unwrap();
                        st.state = state;
                        st.position_seconds = 0.0;
                        st.duration_seconds = 0.0;
                        st.current_file.clear();
                    }
                    EngineCommand::Seek(sec) => {
                        clear_ring(&shared);
                        eq.reset();
                        if let Err(err) = mixer.seek_seconds(sec) {
                            let mut st = shared.status.lock().unwrap();
                            st.last_error = err;
                            shared.error_seq.fetch_add(1, Ordering::Release);
                        } else {
                            let mut st = shared.status.lock().unwrap();
                            st.position_seconds = mixer.position_seconds();
                        }
                    }
                    EngineCommand::SetVolume {
                        volume: v,
                        replay_gain,
                    } => {
                        volume = v;
                        if let Some(rg) = replay_gain {
                            mixer.set_active_replay_gain(rg);
                        }
                        gain.set_target(if muted { 0.0 } else { volume });
                        let mut st = shared.status.lock().unwrap();
                        st.volume = volume;
                        if let Some(rg) = replay_gain {
                            st.replay_gain = rg;
                        }
                    }
                    EngineCommand::SetMute(m) => {
                        muted = m;
                        gain.set_target(if muted { 0.0 } else { volume });
                        shared.status.lock().unwrap().muted = muted;
                    }
                    EngineCommand::SetPlaybackRate(rate) => {
                        playback_rate = rate;
                        shared.status.lock().unwrap().playback_rate = playback_rate;
                    }
                    EngineCommand::SetTransition {
                        mode,
                        crossfade_seconds,
                    } => {
                        mixer.set_transition_mode(mode, crossfade_seconds);
                    }
                    EngineCommand::PreloadNext {
                        file_path,
                        replay_gain,
                    } => {
                        if let Ok(dec) = AudioTrackDecoder::open(&file_path) {
                            mixer.set_preloaded(Deck {
                                source: Box::new(dec),
                                replay_gain_multiplier: replay_gain,
                            });
                        }
                    }
                    EngineCommand::ClearPreloaded => {
                        mixer.clear_preloaded();
                    }
                    EngineCommand::SetEqualizerEnabled(en) => {
                        eq.set_enabled(en);
                    }
                    EngineCommand::SetEqualizerGains(gains) => {
                        eq.set_gains(&gains);
                    }
                    EngineCommand::Shutdown => {
                        should_exit = true;
                        break;
                    }
                }
            }
        }

        if should_exit {
            break;
        }

        if state != PlaybackState::Playing {
            continue;
        }

        if !shared.stream_alive.load(Ordering::Acquire)
            && last_reopen_attempt.elapsed() >= Duration::from_millis(500)
        {
            last_reopen_attempt = std::time::Instant::now();
            ensure_output_open(&shared, &out_tx);
        }

        // Wait until ring buffer has room for another chunk
        {
            let ring = shared.ring.lock().unwrap();
            if ring.len() + chunk.len() > RING_CAPACITY_SAMPLES {
                let _ = shared
                    .ring_cv
                    .wait_timeout(ring, Duration::from_millis(12))
                    .unwrap();
                continue;
            }
        }

        let target_sr = shared.sample_rate.load(Ordering::Acquire).max(8000);
        eq.set_sample_rate(target_sr as f32);
        gain.set_sample_rate(target_sr as f32);

        chunk.fill(0.0);
        match mixer.render(&mut chunk, target_sr, playback_rate) {
            Ok((frames, event)) => {
                let sample_count = frames * 2;
                if sample_count > 0 {
                    let slice = &mut chunk[..sample_count];
                    eq.process_stereo_interleaved(slice);
                    gain.process_stereo_interleaved(slice);
                    if let Ok(mut an) = shared.analyser.lock() {
                        an.push_stereo(slice);
                    }
                    let mut ring = shared.ring.lock().unwrap();
                    ring.extend(slice.iter().copied());
                }

                // Update playback telemetry
                {
                    let mut st = shared.status.lock().unwrap();
                    st.position_seconds = mixer.position_seconds();
                    st.duration_seconds = mixer.duration_seconds();
                    match event {
                        MixEvent::None => {}
                        MixEvent::PreloadedTrackPromoted(next_file) => {
                            st.current_file = next_file.clone();
                            st.preloaded_started_file = next_file;
                            shared.preloaded_seq.fetch_add(1, Ordering::Release);
                        }
                        MixEvent::TrackEnded => {
                            state = PlaybackState::Stopped;
                            st.state = state;
                            // Wait briefly for ring buffer to drain before silencing
                            drop(st);
                            wait_ring_drain(&shared);
                            shared.playing_flag.store(false, Ordering::Release);
                            shared.ended_seq.fetch_add(1, Ordering::Release);
                        }
                    }
                }
            }
            Err(err) => {
                state = PlaybackState::Stopped;
                shared.playing_flag.store(false, Ordering::Release);
                let mut st = shared.status.lock().unwrap();
                st.state = state;
                st.last_error = format!("{}|{err}", st.current_file);
                shared.error_seq.fetch_add(1, Ordering::Release);
            }
        }
    }
}

fn clear_ring(shared: &SharedAudioState) {
    if let Ok(mut ring) = shared.ring.lock() {
        ring.clear();
    }
}

fn wait_ring_drain(shared: &SharedAudioState) {
    for _ in 0..40 {
        if !shared.playing_flag.load(Ordering::Acquire) {
            break;
        }
        let empty = shared.ring.lock().map(|r| r.is_empty()).unwrap_or(true);
        if empty {
            break;
        }
        thread::sleep(Duration::from_millis(10));
    }
}
