use crate::audio::decoder::AudioTrackDecoder;
use std::f32::consts::FRAC_PI_2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransitionMode {
    None = 0,
    Gapless = 1,
    Crossfade = 2,
}

impl TransitionMode {
    pub fn from_i32(v: i32) -> Self {
        match v {
            1 => Self::Gapless,
            2 => Self::Crossfade,
            _ => Self::None,
        }
    }
}

/// Abstract stereo f32 sample source so `DualDeckMixer` can be unit-tested deterministically
/// with both synthetic test decks and real `AudioTrackDecoder` instances.
pub trait StereoSource: Send {
    fn file_path(&self) -> &str;
    fn duration_seconds(&self) -> f64;
    fn position_seconds(&self) -> f64;
    fn remaining_seconds(&self) -> f64;
    fn is_eof(&self) -> bool;
    fn seek_seconds(&mut self, seconds: f64) -> Result<(), String>;
    fn read_stereo_frames(
        &mut self,
        out_stereo: &mut [f32],
        target_sample_rate: u32,
        playback_rate: f64,
    ) -> Result<usize, String>;
}

impl StereoSource for AudioTrackDecoder {
    fn file_path(&self) -> &str {
        &self.file_path
    }
    fn duration_seconds(&self) -> f64 {
        self.duration_seconds()
    }
    fn position_seconds(&self) -> f64 {
        self.position_seconds()
    }
    fn remaining_seconds(&self) -> f64 {
        self.remaining_seconds()
    }
    fn is_eof(&self) -> bool {
        self.is_eof()
    }
    fn seek_seconds(&mut self, seconds: f64) -> Result<(), String> {
        self.seek_seconds(seconds)
    }
    fn read_stereo_frames(
        &mut self,
        out_stereo: &mut [f32],
        target_sample_rate: u32,
        playback_rate: f64,
    ) -> Result<usize, String> {
        self.read_stereo_frames(out_stereo, target_sample_rate, playback_rate)
    }
}

pub struct Deck {
    pub source: Box<dyn StereoSource>,
    pub replay_gain_multiplier: f32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MixEvent {
    None,
    TrackEnded,
    PreloadedTrackPromoted(String),
}

/// Dual-deck mixer implementing sample-accurate gapless transition and equal-power cosine crossfade.
pub struct DualDeckMixer {
    active: Option<Deck>,
    preloaded: Option<Deck>,
    mode: TransitionMode,
    crossfade_seconds: f64,
    crossfade_active: bool,
    crossfade_elapsed_frames: u64,
    crossfade_total_frames: u64,
    scratch_next: Vec<f32>,
}

impl DualDeckMixer {
    pub fn new() -> Self {
        Self {
            active: None,
            preloaded: None,
            mode: TransitionMode::None,
            crossfade_seconds: 0.0,
            crossfade_active: false,
            crossfade_elapsed_frames: 0,
            crossfade_total_frames: 0,
            scratch_next: Vec::new(),
        }
    }

    pub fn set_transition_mode(&mut self, mode: TransitionMode, crossfade_seconds: f64) {
        self.mode = mode;
        self.crossfade_seconds = crossfade_seconds.clamp(0.0, 12.0);
    }

    pub fn set_active(&mut self, deck: Deck) {
        self.active = Some(deck);
        self.crossfade_active = false;
        self.crossfade_elapsed_frames = 0;
        self.crossfade_total_frames = 0;
    }

    pub fn set_active_replay_gain(&mut self, rg: f32) {
        if let Some(d) = self.active.as_mut() {
            d.replay_gain_multiplier = rg.clamp(0.0, 4.0);
        }
    }

    pub fn set_preloaded(&mut self, deck: Deck) {
        self.preloaded = Some(deck);
    }

    pub fn clear_preloaded(&mut self) {
        self.preloaded = None;
        self.crossfade_active = false;
        self.crossfade_elapsed_frames = 0;
        self.crossfade_total_frames = 0;
    }

    pub fn clear_all(&mut self) {
        self.active = None;
        self.clear_preloaded();
    }

    pub fn has_active(&self) -> bool {
        self.active.is_some()
    }

    pub fn active_file_path(&self) -> Option<&str> {
        self.active.as_ref().map(|d| d.source.file_path())
    }

    pub fn position_seconds(&self) -> f64 {
        self.active
            .as_ref()
            .map(|d| d.source.position_seconds())
            .unwrap_or(0.0)
    }

    pub fn duration_seconds(&self) -> f64 {
        self.active
            .as_ref()
            .map(|d| d.source.duration_seconds())
            .unwrap_or(0.0)
    }

    pub fn seek_seconds(&mut self, seconds: f64) -> Result<(), String> {
        self.crossfade_active = false;
        self.crossfade_elapsed_frames = 0;
        self.crossfade_total_frames = 0;
        if let Some(deck) = self.active.as_mut() {
            deck.source.seek_seconds(seconds)?;
        }
        Ok(())
    }

    /// Renders up to `out_stereo.len() / 2` stereo frames into `out_stereo`.
    /// Returns `(frames_written, MixEvent)`.
    pub fn render(
        &mut self,
        out_stereo: &mut [f32],
        target_sample_rate: u32,
        playback_rate: f64,
    ) -> Result<(usize, MixEvent), String> {
        let requested_frames = out_stereo.len() / 2;
        if requested_frames == 0 {
            return Ok((0, MixEvent::None));
        }

        let Some(active) = self.active.as_mut() else {
            return Ok((0, MixEvent::None));
        };

        // Check if crossfade should engage
        if !self.crossfade_active
            && self.mode == TransitionMode::Crossfade
            && self.crossfade_seconds > 0.05
            && self.preloaded.is_some()
        {
            let remaining = active.source.remaining_seconds();
            if remaining.is_finite() && remaining <= self.crossfade_seconds {
                let effective_dur = remaining.max(0.05).min(self.crossfade_seconds);
                let total = (effective_dur * target_sample_rate as f64 / playback_rate.max(0.5))
                    .round()
                    .max(1.0) as u64;
                self.crossfade_active = true;
                self.crossfade_elapsed_frames = 0;
                self.crossfade_total_frames = total;
            }
        }

        if self.crossfade_active && self.preloaded.is_some() {
            return self.render_crossfade(out_stereo, target_sample_rate, playback_rate);
        }

        let active_rg = active.replay_gain_multiplier;
        let read_a = active
            .source
            .read_stereo_frames(out_stereo, target_sample_rate, playback_rate)?;

        for s in &mut out_stereo[..read_a * 2] {
            *s *= active_rg;
        }

        if read_a < requested_frames {
            // Active deck hit EOF!
            if self.mode == TransitionMode::Gapless && self.preloaded.is_some() {
                let mut next = self.preloaded.take().unwrap();
                let next_path = next.source.file_path().to_string();
                let next_rg = next.replay_gain_multiplier;
                let tail = &mut out_stereo[read_a * 2..];
                let read_b = next
                    .source
                    .read_stereo_frames(tail, target_sample_rate, playback_rate)?;
                for s in &mut tail[..read_b * 2] {
                    *s *= next_rg;
                }
                self.active = Some(next);
                return Ok((read_a + read_b, MixEvent::PreloadedTrackPromoted(next_path)));
            }

            // No gapless preload: track ended
            self.active = None;
            return Ok((read_a, MixEvent::TrackEnded));
        }

        Ok((read_a, MixEvent::None))
    }

    fn render_crossfade(
        &mut self,
        out_stereo: &mut [f32],
        target_sample_rate: u32,
        playback_rate: f64,
    ) -> Result<(usize, MixEvent), String> {
        let requested_frames = out_stereo.len() / 2;
        if self.scratch_next.len() < out_stereo.len() {
            self.scratch_next.resize(out_stereo.len(), 0.0);
        }
        let buf_b = &mut self.scratch_next[..out_stereo.len()];
        buf_b.fill(0.0);

        let (read_a, rg_a) = {
            let a = self.active.as_mut().unwrap();
            let n = a
                .source
                .read_stereo_frames(out_stereo, target_sample_rate, playback_rate)?;
            (n, a.replay_gain_multiplier)
        };
        if read_a < requested_frames {
            out_stereo[read_a * 2..].fill(0.0);
        }

        let (read_b, rg_b) = {
            let b = self.preloaded.as_mut().unwrap();
            let n = b
                .source
                .read_stereo_frames(buf_b, target_sample_rate, playback_rate)?;
            (n, b.replay_gain_multiplier)
        };

        let frames = read_a.max(read_b);
        let total = self.crossfade_total_frames.max(1) as f32;

        for i in 0..frames {
            let t = ((self.crossfade_elapsed_frames as f32) / total).clamp(0.0, 1.0);
            // Equal-power cosine/sine crossfade curve (constant perceived loudness)
            let gain_a = (t * FRAC_PI_2).cos() * rg_a;
            let gain_b = (t * FRAC_PI_2).sin() * rg_b;
            out_stereo[i * 2] = out_stereo[i * 2] * gain_a + buf_b[i * 2] * gain_b;
            out_stereo[i * 2 + 1] = out_stereo[i * 2 + 1] * gain_a + buf_b[i * 2 + 1] * gain_b;
            self.crossfade_elapsed_frames = self.crossfade_elapsed_frames.saturating_add(1);
        }

        let fade_done = self.crossfade_elapsed_frames >= self.crossfade_total_frames || read_a == 0;
        if fade_done {
            let next = self.preloaded.take().unwrap();
            let next_path = next.source.file_path().to_string();
            self.active = Some(next);
            self.crossfade_active = false;
            self.crossfade_elapsed_frames = 0;
            self.crossfade_total_frames = 0;
            return Ok((frames, MixEvent::PreloadedTrackPromoted(next_path)));
        }

        Ok((frames, MixEvent::None))
    }
}

impl Default for DualDeckMixer {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct ConstantDeck {
        path: String,
        value: f32,
        total_frames: usize,
        pos_frames: usize,
        sample_rate: u32,
    }

    impl ConstantDeck {
        fn new(path: &str, value: f32, total_frames: usize, sample_rate: u32) -> Self {
            Self {
                path: path.to_string(),
                value,
                total_frames,
                pos_frames: 0,
                sample_rate,
            }
        }
    }

    impl StereoSource for ConstantDeck {
        fn file_path(&self) -> &str {
            &self.path
        }
        fn duration_seconds(&self) -> f64 {
            self.total_frames as f64 / self.sample_rate as f64
        }
        fn position_seconds(&self) -> f64 {
            self.pos_frames as f64 / self.sample_rate as f64
        }
        fn remaining_seconds(&self) -> f64 {
            self.total_frames.saturating_sub(self.pos_frames) as f64 / self.sample_rate as f64
        }
        fn is_eof(&self) -> bool {
            self.pos_frames >= self.total_frames
        }
        fn seek_seconds(&mut self, seconds: f64) -> Result<(), String> {
            self.pos_frames = ((seconds * self.sample_rate as f64).round() as usize)
                .min(self.total_frames);
            Ok(())
        }
        fn read_stereo_frames(
            &mut self,
            out_stereo: &mut [f32],
            _target_sample_rate: u32,
            _playback_rate: f64,
        ) -> Result<usize, String> {
            let avail = self.total_frames.saturating_sub(self.pos_frames);
            let n = (out_stereo.len() / 2).min(avail);
            for i in 0..n {
                out_stereo[i * 2] = self.value;
                out_stereo[i * 2 + 1] = self.value;
            }
            self.pos_frames += n;
            Ok(n)
        }
    }

    #[test]
    fn gapless_transition_has_zero_gap_samples() {
        let mut mixer = DualDeckMixer::new();
        mixer.set_transition_mode(TransitionMode::Gapless, 0.0);
        mixer.set_active(Deck {
            source: Box::new(ConstantDeck::new("track1.flac", 0.5, 100, 1000)),
            replay_gain_multiplier: 1.0,
        });
        mixer.set_preloaded(Deck {
            source: Box::new(ConstantDeck::new("track2.flac", -0.5, 200, 1000)),
            replay_gain_multiplier: 1.0,
        });

        let mut buf = vec![0.0f32; 160 * 2];
        let (frames, ev) = mixer.render(&mut buf, 1000, 1.0).unwrap();
        assert_eq!(frames, 160);
        assert_eq!(ev, MixEvent::PreloadedTrackPromoted("track2.flac".to_string()));
        // First 100 frames are track1 (+0.5), frame 100 immediately switches to track2 (-0.5)
        assert!((buf[99 * 2] - 0.5).abs() < 1e-6);
        assert!((buf[100 * 2] + 0.5).abs() < 1e-6);
        assert_eq!(mixer.active_file_path(), Some("track2.flac"));
    }

    #[test]
    fn crossfade_transition_uses_equal_power_blend() {
        let mut mixer = DualDeckMixer::new();
        mixer.set_transition_mode(TransitionMode::Crossfade, 1.0); // 1 second = 1000 frames
        mixer.set_active(Deck {
            source: Box::new(ConstantDeck::new("a.mp3", 1.0, 1000, 1000)),
            replay_gain_multiplier: 1.0,
        });
        mixer.set_preloaded(Deck {
            source: Box::new(ConstantDeck::new("b.mp3", 1.0, 2000, 1000)),
            replay_gain_multiplier: 1.0,
        });

        // Render halfway (500 frames): at midpoint t=0.5, cos(pi/4) + sin(pi/4) = sqrt(2) ~= 1.4142
        let mut buf = vec![0.0f32; 500 * 2];
        let (frames, ev) = mixer.render(&mut buf, 1000, 1.0).unwrap();
        assert_eq!(frames, 500);
        assert_eq!(ev, MixEvent::None);
        // First sample t=0: cos(0)*1 + sin(0)*1 = 1.0
        assert!((buf[0] - 1.0).abs() < 1e-3);
        // Last sample t~0.5: ~1.414
        assert!((buf[499 * 2] - std::f32::consts::SQRT_2).abs() < 0.02);

        // Render remaining 500 frames: completes crossfade and promotes b.mp3
        let (frames2, ev2) = mixer.render(&mut buf, 1000, 1.0).unwrap();
        assert_eq!(frames2, 500);
        assert_eq!(ev2, MixEvent::PreloadedTrackPromoted("b.mp3".to_string()));
        assert_eq!(mixer.active_file_path(), Some("b.mp3"));
    }
}
