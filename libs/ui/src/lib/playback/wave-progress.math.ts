export interface WavePoint {
  x: number;
  y: number;
}

export interface WaveConfig {
  waveHeight: number;
  waveLength: number;
  waveAmplitude: number;
  waveTaperLength: number;
  waveSpeed: number;
  waveTransitionSpeed: number;
  step: number;
}

export const DEFAULT_WAVE_CONFIG: Readonly<WaveConfig> = {
  waveHeight: 12,
  waveLength: 28,
  waveAmplitude: 2.5,
  waveTaperLength: 56, // 2 * waveLength — matches upstream Dyad PlaybackProgressComponent
  waveSpeed: 15, // px/sec
  waveTransitionSpeed: 2, // amplitude multiplier units/sec
  step: 4, // px
};

export function moveTowards(currentValue: number, targetValue: number, maximumChange: number): number {
  const delta = Math.max(0, maximumChange);
  if (currentValue < targetValue) {
    return Math.min(currentValue + delta, targetValue);
  }
  return Math.max(currentValue - delta, targetValue);
}

/**
 * Computes the tapered sinusoidal wave amplitude at position `x` along a played segment of `width`.
 * Uses smoothstep easing `t^2 * (3 - 2t)` over `waveTaperLength` so the wave ends flush with the flat track.
 */
export function waveAmplitudeAt(
  x: number,
  width: number,
  amplitudeMultiplier: number,
  config: WaveConfig = DEFAULT_WAVE_CONFIG,
): number {
  const distanceFromEnd = width - x;
  const mult = Math.max(0, Math.min(1, amplitudeMultiplier));

  if (distanceFromEnd >= config.waveTaperLength) {
    return mult * config.waveAmplitude;
  }

  if (distanceFromEnd <= 0 || config.waveTaperLength <= 0) {
    return 0;
  }

  const t = distanceFromEnd / config.waveTaperLength;
  return mult * config.waveAmplitude * (t * t * (3 - 2 * t));
}

/**
 * Generates polyline points for Dyad's sinusoidal progress wave.
 */
export function generateWavePoints(
  width: number,
  phase: number,
  amplitudeMultiplier: number,
  config: WaveConfig = DEFAULT_WAVE_CONFIG,
): WavePoint[] {
  if (width <= 0 || !Number.isFinite(width)) {
    return [];
  }

  const centerY = config.waveHeight / 2;
  const step = Math.max(1, config.step);
  const points: WavePoint[] = [];

  for (let x = 0; x < width; x += step) {
    const amplitude = waveAmplitudeAt(x, width, amplitudeMultiplier, config);
    const y = centerY - amplitude * Math.sin((2 * Math.PI * (x + phase)) / config.waveLength);
    points.push({ x, y: Number(y.toFixed(2)) });
  }

  points.push({ x: Number(width.toFixed(2)), y: centerY });
  return points;
}

/**
 * Generates an SVG `d` path string (`M x y L x y ...`) for the progress wave.
 */
export function generateWaveSvgPath(
  width: number,
  phase: number,
  amplitudeMultiplier: number,
  config: WaveConfig = DEFAULT_WAVE_CONFIG,
): string {
  const points = generateWavePoints(width, phase, amplitudeMultiplier, config);
  if (points.length === 0) {
    return '';
  }
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
}

/**
 * Samples `segmentCount` vertical offset values in `[-waveAmplitude, +waveAmplitude]`
 * for rendering the sinusoidal wave with native MasonKit flex segments (no `<svg>` DOM mutation needed).
 */
export function generateWaveBarSamples(
  width: number,
  segmentCount: number,
  phase: number,
  amplitudeMultiplier: number,
  config: WaveConfig = DEFAULT_WAVE_CONFIG,
): number[] {
  const count = Math.max(0, Math.floor(segmentCount));
  if (width <= 0 || count === 0) {
    return [];
  }

  const samples: number[] = [];
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? width : (i / (count - 1)) * width;
    const amplitude = waveAmplitudeAt(x, width, amplitudeMultiplier, config);
    const offset = -amplitude * Math.sin((2 * Math.PI * (x + phase)) / config.waveLength);
    samples.push(Number(offset.toFixed(2)));
  }
  return samples;
}
