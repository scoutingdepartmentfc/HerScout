/** Scoring v2 §1 — the final step: P5 → 0 and P95 → 100 of the weighted average inside the group. Pure. */
import { percentileLinear } from "../positionalScoring.ts";

export interface Scale {
  L: number;
  H: number;
}

export function scaleOf(vals: number[]): Scale | null {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  return { L: percentileLinear(s, 5)!, H: percentileLinear(s, 95)! };
}

/** 100 × (v − L) ÷ (H − L), between 0 and 100. A group without spread → 50. */
export function onScale(v: number, s: Scale): number {
  if (s.H - s.L < 1e-9) return 50;
  return Math.round(100 * Math.max(0, Math.min(1, (v - s.L) / (s.H - s.L))));
}

export const REFERENCE_MIN = 450;
/** Under these team matches the league is too young to set its own scale: last season's is used. */
export const EARLY_MATCHES = 6;

/** Reference minimum: 40 % of the minutes her team could have played while the season is young, up to 450′. */
export function referenceMinimum(teamMatches: number, displayMin: number): number {
  const dyn = teamMatches > 0 && teamMatches < 13 ? Math.min(REFERENCE_MIN, Math.max(90, Math.round(0.4 * teamMatches * 90))) : REFERENCE_MIN;
  return Math.max(displayMin, dyn);
}
