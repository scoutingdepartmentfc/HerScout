export interface RisingRule {
  maxAge: number;
  minMinutes: number;
  minDelta: number;
}

export const DEFAULT_RISING_RULE: RisingRule = {
  maxAge: 23,
  minMinutes: 450,
  minDelta: 6,
};

/**
 * SPEC_THELAB_UPDATE §5.5: "Rising" neutral tag next to the score for players improving fast.
 * Default rule: age <= 23, >= 450' this season, and score up >= 6 points vs previous season or last 3 months.
 */
export function isRisingPlayer(
  input: {
    age?: number | null;
    minutes?: number | null;
    score?: number | null;
    prevScore?: number | null;
    trend?: number | null;
  },
  rule: RisingRule = DEFAULT_RISING_RULE
): boolean {
  if (input.age == null || input.age > rule.maxAge) return false;
  if (input.minutes == null || input.minutes < rule.minMinutes) return false;
  const deltaSeason =
    input.score != null && input.prevScore != null ? input.score - input.prevScore : null;
  const delta = Math.max(deltaSeason ?? -999, input.trend ?? -999);
  return delta >= rule.minDelta;
}
