export type VisualizerStyle = 'flames' | 'lines' | 'bars';

export const VISUALIZER_STYLES: readonly VisualizerStyle[] = ['flames', 'lines', 'bars'];
export const VISUALIZER_FRAME_RATES: readonly number[] = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

export function nextVisualizerStyle(current: VisualizerStyle): VisualizerStyle {
  const idx = VISUALIZER_STYLES.indexOf(current);
  return VISUALIZER_STYLES[(idx + 1) % VISUALIZER_STYLES.length];
}

/**
 * Resamples raw FFT byte bins (`0..255`) into `barCount` (clamped 1..128) normalized heights (`0..1`).
 */
export function resampleFrequencyBins(
  data: Uint8Array | readonly number[] | null | undefined,
  barCount: number,
): number[] {
  const count = Math.max(1, Math.min(128, Math.floor(barCount)));
  if (!data || data.length === 0) {
    return new Array<number>(count).fill(0);
  }

  const result = new Array<number>(count);
  const srcLen = data.length;

  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * srcLen) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * srcLen) / count));
    let sum = 0;
    let n = 0;
    for (let j = start; j < end && j < srcLen; j++) {
      sum += data[j];
      n++;
    }
    const avg = n > 0 ? sum / n : 0;
    result[i] = Math.max(0, Math.min(1, avg / 255));
  }

  return result;
}

/**
 * Applies fast-attack / smooth-decay temporal smoothing across visualizer frames.
 */
export function smoothVisualizerBins(
  previous: readonly number[],
  target: readonly number[],
  attack = 0.75,
  decay = 0.25,
): number[] {
  const len = target.length;
  const out = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    const prev = previous[i] ?? 0;
    const next = target[i] ?? 0;
    const factor = next >= prev ? attack : decay;
    out[i] = Math.max(0, Math.min(1, prev + (next - prev) * factor));
  }
  return out;
}

export interface FlameVisualMetrics {
  /** Primary flame body height percentage (0..100). */
  bodyPercent: number;
  /** Inner bright core height percentage (0..100). */
  corePercent: number;
  /** Flame opacity (0.25..1). */
  opacity: number;
}

export function computeFlameMetrics(normalizedHeight: number): FlameVisualMetrics {
  const clamped = Math.max(0, Math.min(1, normalizedHeight));
  return {
    bodyPercent: Math.round(clamped * 100),
    corePercent: Math.round(clamped * 62),
    opacity: Number((0.25 + clamped * 0.75).toFixed(2)),
  };
}
