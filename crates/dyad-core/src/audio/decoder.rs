use std::collections::VecDeque;
use std::fs::File;
use std::path::Path;
use std::sync::OnceLock;
use symphonia::core::audio::{Audio, GenericAudioBufferRef};
use symphonia::core::codecs::audio::{AudioDecoder, AudioDecoderOptions};
use symphonia::core::codecs::registry::CodecRegistry;
use symphonia::core::codecs::CodecParameters;
use symphonia::core::common::Tier;
use symphonia::core::audio::conv::FromSample;
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::units::{Time, TimeBase, Timestamp};
use symphonia_opus::OpusDecoder;

static CODEC_REGISTRY: OnceLock<CodecRegistry> = OnceLock::new();

pub fn codec_registry() -> &'static CodecRegistry {
    CODEC_REGISTRY.get_or_init(|| {
        let mut registry = CodecRegistry::new();
        symphonia::default::register_enabled_codecs(&mut registry);
        registry.register_audio_decoder_at_tier::<OpusDecoder>(Tier::Fallback);
        registry
    })
}

/// Decodes any supported audio file (MP3, FLAC, OGG/Vorbis, Opus, M4A/AAC/MP4, WAV, AIFF, ALAC)
/// into normalized stereo `f32` frames at an arbitrary target output sample rate + playback speed.
pub struct AudioTrackDecoder {
    pub file_path: String,
    format: Box<dyn FormatReader>,
    decoder: Box<dyn AudioDecoder>,
    track_id: u32,
    source_sample_rate: u32,
    time_base: Option<TimeBase>,
    duration_seconds: f64,
    position_frames_src: u64,
    eof: bool,

    // Pending stereo interleaved f32 frames at `source_sample_rate`
    src_queue: VecDeque<f32>,
    // Linear resampler phase (in source frames)
    resample_pos: f64,
    prev_l: f32,
    prev_r: f32,
    curr_l: f32,
    curr_r: f32,
    has_curr: bool,
}

impl AudioTrackDecoder {
    pub fn open(file_path: &str) -> Result<Self, String> {
        let file =
            File::open(file_path).map_err(|e| format!("Failed to open '{file_path}': {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = Path::new(file_path).extension().and_then(|s| s.to_str()) {
            hint.with_extension(ext);
        }

        let format_opts = FormatOptions::default();
        let meta_opts = MetadataOptions::default();

        let format = symphonia::default::get_probe()
            .probe(&hint, mss, format_opts, meta_opts)
            .map_err(|e| format!("Unsupported or invalid audio format '{file_path}': {e}"))?;

        let track = format
            .tracks()
            .iter()
            .find(|t| matches!(t.codec_params, Some(CodecParameters::Audio(_))))
            .ok_or_else(|| format!("No audio track found in '{file_path}'"))?;

        let track_id = track.id;
        let audio_params = match &track.codec_params {
            Some(CodecParameters::Audio(p)) => p.clone(),
            _ => unreachable!(),
        };

        let source_sample_rate = audio_params.sample_rate.unwrap_or(44100);
        let time_base = track.time_base;
        let duration_seconds = if let (Some(n_frames), Some(tb)) = (track.num_frames, time_base) {
            Timestamp::try_from(n_frames)
                .ok()
                .and_then(|ts| tb.calc_time(ts))
                .map(|t| t.as_secs_f64())
                .unwrap_or_else(|| n_frames as f64 / source_sample_rate.max(1) as f64)
        } else if let Some(n_frames) = track.num_frames {
            n_frames as f64 / source_sample_rate.max(1) as f64
        } else {
            0.0
        };

        let decoder = codec_registry()
            .make_audio_decoder(&audio_params, &AudioDecoderOptions::default())
            .map_err(|e| format!("Failed to create audio decoder for '{file_path}': {e}"))?;

        Ok(Self {
            file_path: file_path.to_string(),
            format,
            decoder,
            track_id,
            source_sample_rate,
            time_base,
            duration_seconds,
            position_frames_src: 0,
            eof: false,
            src_queue: VecDeque::with_capacity(16384),
            resample_pos: 0.0,
            prev_l: 0.0,
            prev_r: 0.0,
            curr_l: 0.0,
            curr_r: 0.0,
            has_curr: false,
        })
    }

    pub fn duration_seconds(&self) -> f64 {
        self.duration_seconds
    }

    pub fn position_seconds(&self) -> f64 {
        let queued_frames = (self.src_queue.len() / 2) as u64;
        let played_frames = self.position_frames_src.saturating_sub(queued_frames);
        played_frames as f64 / self.source_sample_rate.max(1) as f64
    }

    pub fn remaining_seconds(&self) -> f64 {
        if self.duration_seconds <= 0.0 {
            return f64::INFINITY;
        }
        (self.duration_seconds - self.position_seconds()).max(0.0)
    }

    pub fn is_eof(&self) -> bool {
        self.eof && self.src_queue.len() < 2 && !self.has_curr
    }

    pub fn seek_seconds(&mut self, seconds: f64) -> Result<(), String> {
        let clamped = if self.duration_seconds > 0.0 {
            seconds.clamp(0.0, self.duration_seconds)
        } else {
            seconds.max(0.0)
        };
        let time = Time::try_from_secs_f64(clamped).unwrap_or_else(|| Time::from_millis(0));
        let seeked = self
            .format
            .seek(
                SeekMode::Accurate,
                SeekTo::Time {
                    time,
                    track_id: Some(self.track_id),
                },
            )
            .or_else(|_| {
                self.format.seek(
                    SeekMode::Coarse,
                    SeekTo::Time {
                        time,
                        track_id: Some(self.track_id),
                    },
                )
            })
            .map_err(|e| format!("Seek failed on '{}': {e}", self.file_path))?;

        self.decoder.reset();
        self.src_queue.clear();
        self.eof = false;
        self.has_curr = false;
        self.resample_pos = 0.0;

        if let Some(actual_sec) = self
            .time_base
            .and_then(|tb| tb.calc_time(seeked.actual_ts))
            .map(|t| t.as_secs_f64())
        {
            self.position_frames_src = (actual_sec * self.source_sample_rate as f64).round() as u64;
        } else {
            self.position_frames_src = (clamped * self.source_sample_rate as f64).round() as u64;
        }
        Ok(())
    }

    fn decode_next_packet(&mut self) -> Result<bool, String> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(Some(pkt)) => pkt,
                Ok(None) => {
                    self.eof = true;
                    return Ok(false);
                }
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(SymphoniaError::IoError(ref io_err))
                    if io_err.kind() == std::io::ErrorKind::UnexpectedEof =>
                {
                    self.eof = true;
                    return Ok(false);
                }
                Err(e) => return Err(format!("Packet read error: {e}")),
            };

            if packet.track_id != self.track_id {
                continue;
            }

            match self.decoder.decode(&packet) {
                Ok(audio_ref) => {
                    let frames = audio_ref.frames();
                    if frames == 0 {
                        continue;
                    }
                    self.source_sample_rate = audio_ref.spec().rate();
                    append_stereo_f32(&audio_ref, &mut self.src_queue);
                    self.position_frames_src = self.position_frames_src.saturating_add(frames as u64);
                    // Update duration if unknown initially
                    let cur_sec =
                        self.position_frames_src as f64 / self.source_sample_rate.max(1) as f64;
                    if cur_sec > self.duration_seconds {
                        self.duration_seconds = cur_sec;
                    }
                    return Ok(true);
                }
                Err(SymphoniaError::DecodeError(_)) => {
                    // Skip corrupted frame and keep decoding
                    continue;
                }
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(e) => return Err(format!("Audio decode error: {e}")),
            }
        }
    }

    fn pop_src_frame(&mut self) -> Result<Option<(f32, f32)>, String> {
        while self.src_queue.len() < 2 && !self.eof {
            if !self.decode_next_packet()? {
                break;
            }
        }
        if self.src_queue.len() >= 2 {
            let l = self.src_queue.pop_front().unwrap();
            let r = self.src_queue.pop_front().unwrap();
            Ok(Some((l, r)))
        } else {
            Ok(None)
        }
    }

    /// Reads stereo interleaved `f32` frames at `target_sample_rate` scaled by `playback_rate`.
    /// Returns number of stereo **frames** written (multiply by 2 for f32 elements).
    pub fn read_stereo_frames(
        &mut self,
        out_stereo: &mut [f32],
        target_sample_rate: u32,
        playback_rate: f64,
    ) -> Result<usize, String> {
        let max_frames = out_stereo.len() / 2;
        if max_frames == 0 {
            return Ok(0);
        }

        let speed = playback_rate.clamp(0.5, 3.0);
        let step = (self.source_sample_rate as f64 / target_sample_rate.max(1) as f64) * speed;

        if !self.has_curr {
            if let Some((l, r)) = self.pop_src_frame()? {
                self.prev_l = l;
                self.prev_r = r;
                self.curr_l = l;
                self.curr_r = r;
                self.has_curr = true;
            } else {
                return Ok(0);
            }
        }

        let mut written = 0usize;
        while written < max_frames {
            while self.resample_pos >= 1.0 {
                self.resample_pos -= 1.0;
                self.prev_l = self.curr_l;
                self.prev_r = self.curr_r;
                match self.pop_src_frame()? {
                    Some((l, r)) => {
                        self.curr_l = l;
                        self.curr_r = r;
                    }
                    None => {
                        self.has_curr = false;
                        return Ok(written);
                    }
                }
            }

            let frac = self.resample_pos as f32;
            let l = self.prev_l + (self.curr_l - self.prev_l) * frac;
            let r = self.prev_r + (self.curr_r - self.prev_r) * frac;
            out_stereo[written * 2] = l;
            out_stereo[written * 2 + 1] = r;
            written += 1;
            self.resample_pos += step;
        }

        Ok(written)
    }
}

fn append_planes<S>(buf: &symphonia::core::audio::AudioBuffer<S>, out: &mut VecDeque<f32>)
where
    S: symphonia::core::audio::sample::Sample,
    f32: FromSample<S>,
{
    let frames = buf.frames();
    let planes = buf.num_planes();
    if frames == 0 || planes == 0 {
        return;
    }
    out.reserve(frames * 2);
    if planes == 1 {
        let p0 = buf.plane(0).unwrap();
        for &s in &p0[..frames] {
            let v = f32::from_sample(s);
            out.push_back(v);
            out.push_back(v);
        }
    } else {
        let p0 = buf.plane(0).unwrap();
        let p1 = buf.plane(1).unwrap();
        for i in 0..frames {
            out.push_back(f32::from_sample(p0[i]));
            out.push_back(f32::from_sample(p1[i]));
        }
    }
}

fn append_stereo_f32(audio_ref: &GenericAudioBufferRef<'_>, out: &mut VecDeque<f32>) {
    match audio_ref {
        GenericAudioBufferRef::U8(b) => append_planes(b, out),
        GenericAudioBufferRef::U16(b) => append_planes(b, out),
        GenericAudioBufferRef::U24(b) => append_planes(b, out),
        GenericAudioBufferRef::U32(b) => append_planes(b, out),
        GenericAudioBufferRef::S8(b) => append_planes(b, out),
        GenericAudioBufferRef::S16(b) => append_planes(b, out),
        GenericAudioBufferRef::S24(b) => append_planes(b, out),
        GenericAudioBufferRef::S32(b) => append_planes(b, out),
        GenericAudioBufferRef::F32(b) => append_planes(b, out),
        GenericAudioBufferRef::F64(b) => append_planes(b, out),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::tests::write_test_wav;
    use tempfile::tempdir;

    #[test]
    fn decoder_reads_resamples_and_seeks_wav() {
        let dir = tempdir().unwrap();
        let wav = dir.path().join("tone.wav");
        write_test_wav(&wav, 440.0, 1.0);

        let mut dec = AudioTrackDecoder::open(wav.to_str().unwrap()).unwrap();
        assert!((dec.duration_seconds() - 1.0).abs() < 0.05);

        let mut buf = vec![0.0f32; 4800 * 2]; // 100ms at 48kHz
        let n = dec.read_stereo_frames(&mut buf, 48000, 1.0).unwrap();
        assert_eq!(n, 4800);
        let energy: f32 = buf.iter().map(|s| s * s).sum();
        assert!(energy > 10.0, "Decoded audio should contain non-zero sine energy");

        dec.seek_seconds(0.5).unwrap();
        assert!((dec.position_seconds() - 0.5).abs() < 0.1);
    }

    #[test]
    fn codec_registry_registers_opus_decoder() {
        use symphonia::core::codecs::audio::well_known::CODEC_ID_OPUS;
        use symphonia::core::codecs::audio::AudioCodecParameters;

        let opus_head: [u8; 19] = [
            b'O', b'p', b'u', b's', b'H', b'e', b'a', b'd', 1, 2, 0x38, 0x01, 0x80, 0xBB, 0x00,
            0x00, 0x00, 0x00, 0,
        ];
        let mut params = AudioCodecParameters::new();
        params
            .for_codec(CODEC_ID_OPUS)
            .with_extra_data(Box::new(opus_head));

        let dec = codec_registry().make_audio_decoder(&params, &AudioDecoderOptions::default());
        assert!(dec.is_ok(), "Opus decoder must be registered in Symphonia registry");
    }
}
