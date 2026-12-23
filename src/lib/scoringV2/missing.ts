/** Scoring v2 §3.1 — missing metrics: excluded from the average, their weight shared among the rest. Pure. */

/** Over this share of the weight missing: the score is shown in grey with "Incomplete data". */
export const INCOMPLETE_SHARE = 0.3;
/** With fewer metrics than this there is no score at all (as in v1). */
export const MIN_METRICS = 3;

/** Why a metric does not count for a player. */
export type ExcludedReason =
  | "no_data" // she has no value (or no attempts, in a %)
  | "zero_run" // 5+ matches in a row at 0 in a metric that is normally > 0, and no other match
  | "check" // her league failed the data check of that metric
  | "not_available"; // empty for the whole league

export const EXCLUDED_TEXT: Record<ExcludedReason, string> = {
  no_data: "No data",
  zero_run: "Zeros treated as missing",
  check: "Failed the data check",
  not_available: "Not available · data check",
};

export interface WeightedAverage {
  /** C = Σ(score × weight) ÷ Σ weights used; null with fewer than 3 metrics */
  value: number | null;
  usedWeight: number;
  totalWeight: number;
  missingShare: number;
  incomplete: boolean;
}

export function weightedAverage(items: { score: number | null; weight: number }[]): WeightedAverage {
  let used = 0;
  let total = 0;
  let sum = 0;
  let n = 0;
  for (const { score, weight } of items) {
    total += weight;
    if (score == null) continue;
    used += weight;
    sum += score * weight;
    n++;
  }
  const missingShare = total > 0 ? 1 - used / total : 1;
  const value = n >= MIN_METRICS && used > 0 ? sum / used : null;
  return { value, usedWeight: used, totalWeight: total, missingShare, incomplete: missingShare > INCOMPLETE_SHARE + 1e-9 };
}

/** Weight each row really has (%), after sharing out the excluded ones. */
export const effectiveWeight = (weight: number, usedWeight: number) => (usedWeight > 0 ? (100 * weight) / usedWeight : 0);
