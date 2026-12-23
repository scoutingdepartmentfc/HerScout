/**
 * Scoring v2 §2 step 1 and §3.7 — one scale for every cross-league view. Pure.
 *
 *   z = (adjusted value − mean of her position in her league and season) ÷ standard deviation of that group
 *   v = Opta's worldwide mean of that position + z × Opta's worldwide standard deviation
 *   then the league coefficient:  volume → v × coef
 *                                 % / share / goals prevented → above the world median, median + (v − median) × coef;
 *                                 at or below it, unchanged (a weak league never improves a poor value)
 */
import { RATING_METRICS } from "../ratingCatalogue.ts";

export interface Spread {
  mean: number;
  sd: number;
  n: number;
}

export function spreadOf(vals: number[]): Spread | null {
  const n = vals.length;
  if (!n) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  return { mean, sd: Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / n), n };
}

const isVolume = (key: string) => (RATING_METRICS[key]?.kind ?? "volume") === "volume";

/** Value on the common (Opta worldwide) scale, before the league coefficient. */
export function toCommonScale(key: string, value: number, league: Spread | null, ref: Spread | null): number | null {
  if (!league || !ref) return null;
  const z = league.sd > 1e-9 ? (value - league.mean) / league.sd : 0;
  const v = ref.mean + z * ref.sd;
  return isVolume(key) ? Math.max(0, v) : v;
}

export function applyCoef(key: string, v: number, coef: number, worldMedian: number | null): number {
  if (isVolume(key)) return v * coef;
  return worldMedian == null || v <= worldMedian ? v : worldMedian + (v - worldMedian) * coef;
}
