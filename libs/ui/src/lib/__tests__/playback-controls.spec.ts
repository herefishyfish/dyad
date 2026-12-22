import { describe, expect, it } from 'vitest';
import {
  clampNumber,
  fractionToSteppedValue,
  pointerToSliderValue,
  valueToFraction,
  wheelDeltaToSliderValue,
} from '../playback/slider.math';
import {
  DEFAULT_WAVE_CONFIG,
  generateWaveBarSamples,
  generateWavePoints,
  generateWaveSvgPath,
  moveTowards,
  waveAmplitudeAt,
} from '../playback/wave-progress.math';
import {
  computeFlameMetrics,
  nextVisualizerStyle,
  resampleFrequencyBins,
  smoothVisualizerBins,
} from '../playback/visualizer.math';
import {
  computeRatingFromStarClick,
  computeStarState,
  nextLoveState,
} from '../playback/rating-love.math';

describe('slider.math', () => {
  it('converts values to fractions and quantized stepped values accurately', () => {
    expect(clampNumber(1.5, 0, 1)).toBe(1);
    expect(valueToFraction(0.5, 0, 1)).toBe(0.5);
    expect(valueToFraction(0, -12, 12)).toBe(0.5);
    expect(fractionToSteppedValue(0.33, 0, 1, 0.1)).toBe(0.3);
    expect(fractionToSteppedValue(0.75, -12, 12, 1)).toBe(6);
  });

  it('maps horizontal pointer positions from left (min) to right (max)', () => {
    const rect = { left: 100, top: 10, width: 200, height: 20 };
    expect(
      pointerToSliderValue({ clientX: 100, clientY: 15, rect, orientation: 'horizontal', min: 0, max: 1, step: 0.05 }),
    ).toBe(0);
    expect(
      pointerToSliderValue({ clientX: 200, clientY: 15, rect, orientation: 'horizontal', min: 0, max: 1, step: 0.05 }),
    ).toBe(0.5);
    expect(
      pointerToSliderValue({ clientX: 400, clientY: 15, rect, orientation: 'horizontal', min: 0, max: 1, step: 0.05 }),
    ).toBe(1);
  });

  it('maps vertical EQ fader pointer positions from bottom (-12dB) to top (+12dB)', () => {
    const rect = { left: 20, top: 50, width: 24, height: 120 };
    expect(
      pointerToSliderValue({ clientX: 30, clientY: 170, rect, orientation: 'vertical', min: -12, max: 12, step: 1 }),
    ).toBe(-12);
    expect(
      pointerToSliderValue({ clientX: 30, clientY: 110, rect, orientation: 'vertical', min: -12, max: 12, step: 1 }),
    ).toBe(0);
    expect(
      pointerToSliderValue({ clientX: 30, clientY: 50, rect, orientation: 'vertical', min: -12, max: 12, step: 1 }),
    ).toBe(12);
  });

  it('adjusts slider value on mouse wheel and clamps bounds', () => {
    expect(wheelDeltaToSliderValue(0.5, -120, 0, 1, 0.05)).toBe(0.55);
    expect(wheelDeltaToSliderValue(0.5, 120, 0, 1, 0.05)).toBe(0.45);
    expect(wheelDeltaToSliderValue(0.02, 120, 0, 1, 0.05)).toBe(0);
    expect(wheelDeltaToSliderValue(0.98, -120, 0, 1, 0.05)).toBe(1);
  });
});

describe('wave-progress.math', () => {
  it('tapers wave amplitude smoothly to 0 at the played edge', () => {
    const fullAmp = waveAmplitudeAt(0, 200, 1, DEFAULT_WAVE_CONFIG);
    const midTaper = waveAmplitudeAt(200 - DEFAULT_WAVE_CONFIG.waveTaperLength / 2, 200, 1, DEFAULT_WAVE_CONFIG);
    const edgeAmp = waveAmplitudeAt(200, 200, 1, DEFAULT_WAVE_CONFIG);

    expect(fullAmp).toBeCloseTo(DEFAULT_WAVE_CONFIG.waveAmplitude, 5);
    expect(midTaper).toBeCloseTo(DEFAULT_WAVE_CONFIG.waveAmplitude * 0.5, 5);
    expect(edgeAmp).toBe(0);
  });

  it('generates valid SVG wave paths and ends flush at centerY', () => {
    expect(generateWaveSvgPath(0, 0, 1)).toBe('');
    const points = generateWavePoints(120, 7, 1, DEFAULT_WAVE_CONFIG);
    expect(points.length).toBeGreaterThan(10);
    expect(points[points.length - 1]).toEqual({ x: 120, y: DEFAULT_WAVE_CONFIG.waveHeight / 2 });

    const path = generateWaveSvgPath(120, 7, 1, DEFAULT_WAVE_CONFIG);
    expect(path.startsWith('M 0 ')).toBe(true);
    expect(path).toContain('L 120 6');
  });

  it('samples discrete wave bar offsets and smoothly moves amplitude towards target', () => {
    const samples = generateWaveBarSamples(200, 32, 0, 1);
    expect(samples).toHaveLength(32);
    expect(samples[samples.length - 1]).toBe(0);

    expect(moveTowards(0, 1, 0.25)).toBe(0.25);
    expect(moveTowards(0.9, 1, 0.25)).toBe(1);
    expect(moveTowards(0.2, 0, 0.5)).toBe(0);
  });
});

describe('visualizer.math', () => {
  it('resamples 128 FFT bins into 48 normalized bars in [0, 1]', () => {
    const fft = new Uint8Array(128);
    fft.fill(128);
    fft[0] = 255;
    fft[1] = 255;

    const bars = resampleFrequencyBins(fft, 48);
    expect(bars).toHaveLength(48);
    expect(bars[0]).toBeCloseTo(1, 2);
    expect(bars[24]).toBeCloseTo(128 / 255, 2);
  });

  it('smooths attack faster than decay and cycles visualizer styles', () => {
    const up = smoothVisualizerBins([0, 0], [1, 0.5], 0.8, 0.2);
    expect(up[0]).toBeCloseTo(0.8, 5);

    const down = smoothVisualizerBins([1, 1], [0, 0], 0.8, 0.2);
    expect(down[0]).toBeCloseTo(0.8, 5);

    expect(nextVisualizerStyle('flames')).toBe('lines');
    expect(nextVisualizerStyle('lines')).toBe('bars');
    expect(nextVisualizerStyle('bars')).toBe('flames');

    const flame = computeFlameMetrics(0.8);
    expect(flame.bodyPercent).toBe(80);
    expect(flame.corePercent).toBe(50);
    expect(flame.opacity).toBeGreaterThan(0.8);
  });
});

describe('rating-love.math', () => {
  it('computes star full/half/empty states across 0..10 scale', () => {
    expect(computeStarState(0, 1)).toBe('empty');
    expect(computeStarState(1, 1)).toBe('half');
    expect(computeStarState(2, 1)).toBe('full');
    expect(computeStarState(7, 3)).toBe('full');
    expect(computeStarState(7, 4)).toBe('half');
    expect(computeStarState(7, 5)).toBe('empty');
    expect(computeStarState(10, 5)).toBe('full');
  });

  it('computes half-star and full-star clicks and resets when clicking the same value', () => {
    expect(computeRatingFromStarClick(0, 3, true)).toBe(5);
    expect(computeRatingFromStarClick(0, 3, false)).toBe(6);
    expect(computeRatingFromStarClick(5, 3, true)).toBe(0); // clicking same resets to 0
    expect(computeRatingFromStarClick(6, 3, false)).toBe(0);
    expect(computeRatingFromStarClick(6, 5, false)).toBe(10);
  });

  it('cycles love state 0 -> 1 -> -1 -> 0', () => {
    expect(nextLoveState(0)).toBe(1);
    expect(nextLoveState(1)).toBe(-1);
    expect(nextLoveState(-1)).toBe(0);
  });
});
