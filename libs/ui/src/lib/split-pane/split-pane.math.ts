/**
 * Normalizes pane percentage sizes so they respect min/max bounds and sum to 100%.
 */
export function normalizePaneSizes(
  sizes: readonly number[],
  minSizes?: readonly number[],
  maxSizes?: readonly number[],
): number[] {
  const count = sizes.length;
  if (count === 0) {
    return [];
  }

  const mins = sizes.map((_, i) => Math.max(0, minSizes?.[i] ?? 5));
  const maxs = sizes.map((_, i) => Math.min(100, maxSizes?.[i] ?? 100));

  const rawSum = sizes.reduce((acc, v) => acc + (Number.isFinite(v) && v > 0 ? v : 0), 0);
  const result =
    rawSum > 0
      ? sizes.map((v) => ((Number.isFinite(v) && v > 0 ? v : 0) / rawSum) * 100)
      : sizes.map(() => 100 / count);

  // Clamp within min/max
  for (let i = 0; i < count; i++) {
    const low = Math.min(mins[i], maxs[i]);
    const high = Math.max(mins[i], maxs[i]);
    result[i] = Math.max(low, Math.min(high, result[i]));
  }

  // Distribute residual delta to make sum === 100
  let residual = 100 - result.reduce((a, b) => a + b, 0);
  for (let pass = 0; pass < 4 && Math.abs(residual) > 1e-6; pass++) {
    const adjustableIndices: number[] = [];
    for (let i = 0; i < count; i++) {
      if (residual > 0 && result[i] < maxs[i] - 1e-6) {
        adjustableIndices.push(i);
      } else if (residual < 0 && result[i] > mins[i] + 1e-6) {
        adjustableIndices.push(i);
      }
    }

    if (adjustableIndices.length === 0) {
      break;
    }

    const share = residual / adjustableIndices.length;
    for (const idx of adjustableIndices) {
      const next = Math.max(mins[idx], Math.min(maxs[idx], result[idx] + share));
      residual -= next - result[idx];
      result[idx] = next;
    }
  }

  return result.map((v) => Number(v.toFixed(4)));
}

/**
 * Resizes adjacent panes `handleIndex` and `handleIndex + 1` by `deltaPercent`,
 * preserving total sum (100%) and strictly clamping both panes to their min/max bounds.
 */
export function resizeSplitPanes(
  sizes: readonly number[],
  handleIndex: number,
  deltaPercent: number,
  minSizes?: readonly number[],
  maxSizes?: readonly number[],
): number[] {
  const count = sizes.length;
  if (count < 2 || handleIndex < 0 || handleIndex >= count - 1 || !Number.isFinite(deltaPercent)) {
    return [...sizes];
  }

  const next = [...sizes];
  const leftIdx = handleIndex;
  const rightIdx = handleIndex + 1;

  const leftMin = Math.max(0, minSizes?.[leftIdx] ?? 5);
  const leftMax = Math.min(100, maxSizes?.[leftIdx] ?? 95);
  const rightMin = Math.max(0, minSizes?.[rightIdx] ?? 5);
  const rightMax = Math.min(100, maxSizes?.[rightIdx] ?? 95);

  const pairTotal = next[leftIdx] + next[rightIdx];

  // Calculate effective allowed range for left pane given both left and right constraints
  const effectiveLeftMin = Math.max(leftMin, pairTotal - rightMax);
  const effectiveLeftMax = Math.min(leftMax, pairTotal - rightMin);

  if (effectiveLeftMin > effectiveLeftMax) {
    return next;
  }

  const desiredLeft = next[leftIdx] + deltaPercent;
  const clampedLeft = Math.max(effectiveLeftMin, Math.min(effectiveLeftMax, desiredLeft));
  const clampedRight = pairTotal - clampedLeft;

  next[leftIdx] = Number(clampedLeft.toFixed(4));
  next[rightIdx] = Number(clampedRight.toFixed(4));

  return next;
}

/**
 * Converts a pointer drag delta in pixels to a percentage delta relative to container width.
 */
export function pixelsToPercentDelta(deltaPx: number, containerSizePx: number): number {
  if (!Number.isFinite(deltaPx) || !Number.isFinite(containerSizePx) || containerSizePx <= 0) {
    return 0;
  }
  return (deltaPx / containerSizePx) * 100;
}
