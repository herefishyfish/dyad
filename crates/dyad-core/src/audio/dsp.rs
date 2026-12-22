use rustfft::num_complex::Complex;
use rustfft::FftPlanner;
use std::f32::consts::PI;

/// Classic ISO 10-band graphic equalizer center frequencies (Hz), matching Dyad AudioEqualizer.
pub const EQ_FREQUENCIES: [f32; 10] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];
pub const EQ_PEAKING_Q: f32 = 1.4;
pub const FFT_SIZE: usize = 2048;
pub const SPECTRUM_BINS: usize = 128;

#[derive(Clone, Copy, Debug)]
struct BiquadCoeffs {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

impl BiquadCoeffs {
    fn identity() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
        }
    }

    /// Audio EQ Cookbook (Robert Bristow-Johnson) peaking EQ filter.
    fn peaking(sample_rate: f32, freq: f32, q: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 1e-4 || freq >= sample_rate * 0.49 {
            return Self::identity();
        }
        let a = 10.0_f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / (2.0 * q);

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;

        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
        }
    }

    /// Audio EQ Cookbook low-shelf filter (S = 1.0).
    fn low_shelf(sample_rate: f32, freq: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 1e-4 || freq >= sample_rate * 0.49 {
            return Self::identity();
        }
        let a = 10.0_f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / 2.0 * ((a + 1.0 / a) * (1.0 / 1.0 - 1.0) + 2.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        let b0 = a * ((a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
        let b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w0);
        let b2 = a * ((a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
        let a0 = (a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
        let a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cos_w0);
        let a2 = (a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha;

        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
        }
    }

    /// Audio EQ Cookbook high-shelf filter (S = 1.0).
    fn high_shelf(sample_rate: f32, freq: f32, gain_db: f32) -> Self {
        if gain_db.abs() < 1e-4 || freq >= sample_rate * 0.49 {
            return Self::identity();
        }
        let a = 10.0_f32.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / 2.0 * ((a + 1.0 / a) * (1.0 / 1.0 - 1.0) + 2.0).sqrt();
        let two_sqrt_a_alpha = 2.0 * a.sqrt() * alpha;

        let b0 = a * ((a + 1.0) + (a - 1.0) * cos_w0 + two_sqrt_a_alpha);
        let b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w0);
        let b2 = a * ((a + 1.0) + (a - 1.0) * cos_w0 - two_sqrt_a_alpha);
        let a0 = (a + 1.0) - (a - 1.0) * cos_w0 + two_sqrt_a_alpha;
        let a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_w0);
        let a2 = (a + 1.0) - (a - 1.0) * cos_w0 - two_sqrt_a_alpha;

        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct BiquadState {
    z1: f32,
    z2: f32,
}

impl BiquadState {
    #[inline]
    fn process(&mut self, c: &BiquadCoeffs, x: f32) -> f32 {
        // Transposed Direct Form II (numerically stable for audio f32)
        let y = c.b0 * x + self.z1;
        self.z1 = c.b1 * x - c.a1 * y + self.z2;
        self.z2 = c.b2 * x - c.a2 * y;
        y
    }

    fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }
}

/// 10-band ISO stereo graphic equalizer matching Dyad's AudioEqualizer.
pub struct TenBandEqualizer {
    sample_rate: f32,
    enabled: bool,
    gains_db: [f32; 10],
    coeffs: [BiquadCoeffs; 10],
    state_l: [BiquadState; 10],
    state_r: [BiquadState; 10],
}

impl TenBandEqualizer {
    pub fn new(sample_rate: f32) -> Self {
        let mut eq = Self {
            sample_rate: sample_rate.max(8000.0),
            enabled: false,
            gains_db: [0.0; 10],
            coeffs: [BiquadCoeffs::identity(); 10],
            state_l: [BiquadState::default(); 10],
            state_r: [BiquadState::default(); 10],
        };
        eq.recompute_coeffs();
        eq
    }

    pub fn set_sample_rate(&mut self, sample_rate: f32) {
        let sr = sample_rate.max(8000.0);
        if (sr - self.sample_rate).abs() > 1.0 {
            self.sample_rate = sr;
            self.recompute_coeffs();
            self.reset();
        }
    }

    pub fn set_enabled(&mut self, enabled: bool) {
        if self.enabled != enabled {
            self.enabled = enabled;
            if !enabled {
                self.reset();
            }
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    pub fn set_gains(&mut self, gains_db: &[f32]) {
        for (i, slot) in self.gains_db.iter_mut().enumerate() {
            *slot = gains_db.get(i).copied().unwrap_or(0.0).clamp(-12.0, 12.0);
        }
        self.recompute_coeffs();
    }

    pub fn gains(&self) -> [f32; 10] {
        self.gains_db
    }

    pub fn reset(&mut self) {
        for s in &mut self.state_l {
            s.reset();
        }
        for s in &mut self.state_r {
            s.reset();
        }
    }

    fn recompute_coeffs(&mut self) {
        for i in 0..10 {
            let freq = EQ_FREQUENCIES[i];
            let db = self.gains_db[i];
            self.coeffs[i] = if i == 0 {
                BiquadCoeffs::low_shelf(self.sample_rate, freq, db)
            } else if i == 9 {
                BiquadCoeffs::high_shelf(self.sample_rate, freq, db)
            } else {
                BiquadCoeffs::peaking(self.sample_rate, freq, EQ_PEAKING_Q, db)
            };
        }
    }

    /// Processes interleaved stereo samples `[L, R, L, R, ...]` in place.
    #[inline]
    pub fn process_stereo_interleaved(&mut self, samples: &mut [f32]) {
        if !self.enabled {
            return;
        }
        for frame in samples.chunks_exact_mut(2) {
            let mut l = frame[0];
            let mut r = frame[1];
            for band in 0..10 {
                let c = &self.coeffs[band];
                l = self.state_l[band].process(c, l);
                r = self.state_r[band].process(c, r);
            }
            frame[0] = l;
            frame[1] = r;
        }
    }
}

/// Real-time 2048-point Hann-windowed FFT spectrum analyser producing 128 byte bins (`0..255`).
pub struct SpectrumAnalyser {
    ring: [f32; FFT_SIZE],
    write_pos: usize,
    hann: [f32; FFT_SIZE],
    fft: std::sync::Arc<dyn rustfft::Fft<f32>>,
    smoothed: [f32; SPECTRUM_BINS],
}

impl SpectrumAnalyser {
    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let mut hann = [0.0f32; FFT_SIZE];
        for (i, w) in hann.iter_mut().enumerate() {
            *w = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE as f32 - 1.0)).cos());
        }
        Self {
            ring: [0.0; FFT_SIZE],
            write_pos: 0,
            hann,
            fft,
            smoothed: [0.0; SPECTRUM_BINS],
        }
    }

    pub fn clear(&mut self) {
        self.ring.fill(0.0);
        self.smoothed.fill(0.0);
        self.write_pos = 0;
    }

    /// Push interleaved stereo frames into the mono ring buffer.
    pub fn push_stereo(&mut self, stereo: &[f32]) {
        for frame in stereo.chunks_exact(2) {
            let mono = 0.5 * (frame[0] + frame[1]);
            self.ring[self.write_pos] = mono;
            self.write_pos = (self.write_pos + 1) % FFT_SIZE;
        }
    }

    /// Computes 128 frequency magnitude byte bins (`0..255`, dB-scaled -90dB..0dB like WebAudio AnalyserNode).
    pub fn compute_bins(&mut self, out: &mut [u8; SPECTRUM_BINS]) {
        let mut buf = [Complex::new(0.0f32, 0.0f32); FFT_SIZE];
        for i in 0..FFT_SIZE {
            let idx = (self.write_pos + i) % FFT_SIZE;
            buf[i] = Complex::new(self.ring[idx] * self.hann[i], 0.0);
        }
        self.fft.process(&mut buf);

        // Positive frequencies occupy 0..FFT_SIZE/2 (1024 bins). Group into 128 output bins
        // using a slight logarithmic-like mapping so bass/mids/highs look balanced in Dyad's visualizer.
        let half = FFT_SIZE / 2;
        let norm = 2.0 / FFT_SIZE as f32;
        let min_db = -90.0f32;
        let max_db = -6.0f32;
        let db_range = max_db - min_db;

        for bin_idx in 0..SPECTRUM_BINS {
            let start = (bin_idx * half) / SPECTRUM_BINS;
            let end = (((bin_idx + 1) * half) / SPECTRUM_BINS).max(start + 1).min(half);
            let mut peak_mag = 0.0f32;
            for k in start..end {
                let mag = buf[k].norm() * norm;
                if mag > peak_mag {
                    peak_mag = mag;
                }
            }
            let db = if peak_mag > 1e-9 {
                20.0 * peak_mag.log10()
            } else {
                min_db
            };
            let normalized = ((db - min_db) / db_range).clamp(0.0, 1.0);
            // Smooth temporal decay (WebAudio default smoothingTimeConstant ~0.75)
            let prev = self.smoothed[bin_idx];
            let next = prev * 0.72 + normalized * 0.28;
            self.smoothed[bin_idx] = next;
            out[bin_idx] = (next * 255.0).round().clamp(0.0, 255.0) as u8;
        }
    }
}

impl Default for SpectrumAnalyser {
    fn default() -> Self {
        Self::new()
    }
}

/// Smooth gain ramp to prevent zipper clicks when volume/mute/ReplayGain changes.
pub struct GainSmoother {
    current: f32,
    target: f32,
    step_per_frame: f32,
}

impl GainSmoother {
    pub fn new(sample_rate: f32, initial_gain: f32) -> Self {
        let ramp_frames = (sample_rate * 0.005).max(1.0);
        Self {
            current: initial_gain,
            target: initial_gain,
            step_per_frame: 1.0 / ramp_frames,
        }
    }

    pub fn set_sample_rate(&mut self, sample_rate: f32) {
        self.step_per_frame = 1.0 / (sample_rate * 0.005).max(1.0);
    }

    pub fn set_target(&mut self, gain: f32) {
        self.target = gain.clamp(0.0, 4.0);
    }

    #[inline]
    pub fn process_stereo_interleaved(&mut self, samples: &mut [f32]) {
        for frame in samples.chunks_exact_mut(2) {
            let diff = self.target - self.current;
            if diff.abs() <= self.step_per_frame {
                self.current = self.target;
            } else {
                self.current += diff.signum() * self.step_per_frame;
            }
            frame[0] = (frame[0] * self.current).clamp(-1.0, 1.0);
            frame[1] = (frame[1] * self.current).clamp(-1.0, 1.0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn measure_rms_sine(eq: &mut TenBandEqualizer, sr: f32, freq_hz: f32) -> f32 {
        eq.reset();
        let frames = (sr * 0.5) as usize;
        let mut buf = vec![0.0f32; frames * 2];
        for i in 0..frames {
            let s = (2.0 * PI * freq_hz * (i as f32 / sr)).sin() * 0.25;
            buf[i * 2] = s;
            buf[i * 2 + 1] = s;
        }
        eq.process_stereo_interleaved(&mut buf);
        // Skip first 100ms transient
        let skip = (sr * 0.1) as usize * 2;
        let slice = &buf[skip..];
        let sum_sq: f32 = slice.iter().step_by(2).map(|v| v * v).sum();
        (sum_sq / (slice.len() / 2) as f32).sqrt()
    }

    #[test]
    fn equalizer_10band_boost_and_cut_frequency_response() {
        let sr = 48000.0;
        let mut eq = TenBandEqualizer::new(sr);
        eq.set_enabled(true);

        // Flat baseline at 1kHz
        let rms_flat_1k = measure_rms_sine(&mut eq, sr, 1000.0);

        // Boost band 5 (1000 Hz) by +6 dB (~2.0x amplitude)
        let mut gains = [0.0f32; 10];
        gains[5] = 6.0;
        eq.set_gains(&gains);
        let rms_boost_1k = measure_rms_sine(&mut eq, sr, 1000.0);
        let ratio_boost_db = 20.0 * (rms_boost_1k / rms_flat_1k).log10();
        assert!(
            (ratio_boost_db - 6.0).abs() < 0.5,
            "Expected ~+6 dB at 1kHz, got {ratio_boost_db:.2} dB"
        );

        // Cut band 5 (1000 Hz) by -6 dB
        gains[5] = -6.0;
        eq.set_gains(&gains);
        let rms_cut_1k = measure_rms_sine(&mut eq, sr, 1000.0);
        let ratio_cut_db = 20.0 * (rms_cut_1k / rms_flat_1k).log10();
        assert!(
            (ratio_cut_db + 6.0).abs() < 0.5,
            "Expected ~-6 dB at 1kHz, got {ratio_cut_db:.2} dB"
        );

        // Low-shelf boost on band 0 (32 Hz) boosts 32 Hz while leaving 8kHz unchanged
        let rms_flat_32 = measure_rms_sine(&mut TenBandEqualizer::new(sr), sr, 32.0);
        let rms_flat_8k = measure_rms_sine(&mut TenBandEqualizer::new(sr), sr, 8000.0);
        let mut low_boost = [0.0f32; 10];
        low_boost[0] = 6.0;
        eq.set_gains(&low_boost);
        let rms_boost_32 = measure_rms_sine(&mut eq, sr, 32.0);
        let rms_after_8k = measure_rms_sine(&mut eq, sr, 8000.0);
        assert!(rms_boost_32 > rms_flat_32 * 1.25);
        assert!((rms_after_8k - rms_flat_8k).abs() < 0.01);

        // Disabled bypasses cleanly
        eq.set_enabled(false);
        let rms_bypass = measure_rms_sine(&mut eq, sr, 32.0);
        assert!((rms_bypass - rms_flat_32).abs() < 1e-4);
    }

    #[test]
    fn spectrum_analyser_detects_sine_peak() {
        let mut analyser = SpectrumAnalyser::new();
        let sr = 48000.0;
        let mut buf = vec![0.0f32; FFT_SIZE * 2];
        for i in 0..FFT_SIZE {
            let s = (2.0 * PI * 1000.0 * (i as f32 / sr)).sin() * 0.8;
            buf[i * 2] = s;
            buf[i * 2 + 1] = s;
        }
        analyser.push_stereo(&buf);
        let mut bins = [0u8; SPECTRUM_BINS];
        // Pump twice so smoothing rises
        analyser.compute_bins(&mut bins);
        analyser.compute_bins(&mut bins);
        let max_bin = bins.iter().copied().max().unwrap_or(0);
        assert!(max_bin > 60, "Expected strong FFT peak, got max={max_bin}");
    }
}
