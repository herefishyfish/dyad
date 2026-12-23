/** Internal Dyad love state: 0 = neutral, 1 = loved, -1 = disliked. */
export type DpLoveState = -1 | 0 | 1;

/**
 * Cycles Dyad's 3-state love value: `0 -> 1 -> -1 -> 0`.
 * Matches upstream `LoveComponent.toggleLoveAsync`.
 */
export function nextLoveState(current: number): DpLoveState {
  switch (current) {
    case 0:
      return 1;
    case 1:
      return -1;
    case -1:
    default:
      return 0;
  }
}

export function normalizeLoveState(value: number): DpLoveState {
  if (value === 1) return 1;
  if (value === -1) return -1;
  return 0;
}
