export type SliderOrientation = 'horizontal' | 'vertical';

export interface SliderRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PointerToSliderValueInput {
  clientX: number;
  clientY: number;
  rect: SliderRect;
  orientation: SliderOrientation;
  min: number;
  max: number;
  step?: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  if (!Number.isFinite(value)) {
    return low;
  }
  return Math.max(low, Math.min(high, value));
}

export function valueToFraction(value: number, min: number, max: number): number {
  const range = max - min;
  if (!Number.isFinite(range) || range <= 0) {
    return 0;
  }
  return clampNumber((value - min) / range, 0, 1);
}

/**
 * Maps a normalized `0..1` fraction onto `[min, max]`, quantized to `step` when `step > 0`.
 */
export function fractionToSteppedValue(
  fraction: number,
  min: number,
  max: number,
  step = 0,
): number {
  const clampedFraction = clampNumber(fraction, 0, 1);
  const range = max - min;
  if (range <= 0) {
    return min;
  }

  let raw = min + clampedFraction * range;

  if (step > 0 && Number.isFinite(step)) {
    const stepsFromMin = Math.round((raw - min) / step);
    raw = min + stepsFromMin * step;
    // Eliminate binary floating-point drift (e.g. 0.30000000000000004)
    const precision = Math.max(0, (step.toString().split('.')[1]?.length ?? 0) + 2);
    raw = Number(raw.toFixed(precision));
  }

  return clampNumber(raw, min, max);
}

/**
 * Computes slider value from a pointer event position against the track bounding rect.
 * - `'horizontal'`: left = `min`, right = `max`
 * - `'vertical'`: bottom = `min`, top = `max` (standard EQ fader convention)
 */
export function pointerToSliderValue(input: PointerToSliderValueInput): number {
  const { clientX, clientY, rect, orientation, min, max, step = 0 } = input;

  let fraction = 0;
  if (orientation === 'vertical') {
    if (rect.height <= 0) {
      return clampNumber(min, min, max);
    }
    fraction = 1 - (clientY - rect.top) / rect.height;
  } else {
    if (rect.width <= 0) {
      return clampNumber(min, min, max);
    }
    fraction = (clientX - rect.left) / rect.width;
  }

  return fractionToSteppedValue(fraction, min, max, step);
}

/**
 * Computes next slider value from a mouse wheel delta (`deltaY > 0` decreases, `deltaY < 0` increases).
 */
export function wheelDeltaToSliderValue(
  currentValue: number,
  deltaY: number,
  min: number,
  max: number,
  mouseStepSize: number,
): number {
  const step = Math.abs(mouseStepSize);
  if (step === 0 || deltaY === 0) {
    return clampNumber(currentValue, min, max);
  }
  const direction = deltaY > 0 ? -1 : 1;
  const raw = currentValue + direction * step;
  const precision = Math.max(0, (step.toString().split('.')[1]?.length ?? 0) + 2);
  return clampNumber(Number(raw.toFixed(precision)), min, max);
}
