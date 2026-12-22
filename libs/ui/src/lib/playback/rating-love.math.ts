/** Internal Dyad rating scale: 0 = unrated, 1..10 = 0.5..5.0 stars in half-star steps. */
export type DpRatingValue = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type DpStarState = 'full' | 'half' | 'empty';

/** Internal Dyad love state: 0 = neutral, 1 = loved, -1 = disliked. */
export type DpLoveState = -1 | 0 | 1;

export function clampRating(value: number): DpRatingValue {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(10, Math.round(value))) as DpRatingValue;
}

/**
 * Computes the visual state of star `starIndex` (`1..5`) for an internal `0..10` rating.
 * Matches upstream `RatingComponent.getStarClass`.
 */
export function computeStarState(rating: number, starIndex: number): DpStarState {
  const r = clampRating(rating);
  const fullValue = starIndex * 2; // 2, 4, 6, 8, 10
  const halfValue = fullValue - 1; // 1, 3, 5, 7, 9

  if (r >= fullValue) {
    return 'full';
  }
  if (r === halfValue) {
    return 'half';
  }
  return 'empty';
}

/**
 * Computes the next rating (`0..10`) when clicking star `starIndex` (`1..5`) on its left (half) or right (full) half.
 * Clicking the exact same rating resets it to `0`, matching upstream Dyad `RatingComponent`.
 */
export function computeRatingFromStarClick(
  currentRating: number,
  starIndex: number,
  isLeftHalf: boolean,
): DpRatingValue {
  const clampedStar = Math.max(1, Math.min(5, Math.floor(starIndex)));
  const candidate = ((clampedStar - 1) * 2 + (isLeftHalf ? 1 : 2)) as DpRatingValue;
  return clampRating(currentRating) === candidate ? 0 : candidate;
}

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
