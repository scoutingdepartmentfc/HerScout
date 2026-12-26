/**
 * Scoring v2 §1 — the final step on the weighted average inside the group: P5 → 0, P95 → 90, the best player → 100.
 * (The spec had P95 → 100: with hundreds of groups 657 players tied at 100. Changed by the club on 23/12/2026.)
 * Under 10 the line does not stop at P5: it goes down to 0 in proportion to her average, so 0 means an average of
 * practically 0 and not "bottom 5 %" (862 players had a 0). From 10 up nothing changes. Club, 26/12/2026.
 * Each metric keeps P5 → 0 and P95 → 100 (onScale). Pure.
 */
import { percentileLinear } from "../positionalScoring.ts";

export interface Scale {
  L: number;
  H: number;
  /** Average of the best player of the group. Runs stored before this rule have none: P95 → 100 */
  T?: number;
}

export const TOP_SHARE_SCORE = 90;
/** Under this score the scale is proportional to the average instead of being cut at P5. */
export const LOW_END_SCORE = 10;
/** Weighted average that gets LOW_END_SCORE on the P5–P95 line. */
export const lowEndOf = (s: Scale): number => s.L + (LOW_END_SCORE * (s.H - s.L)) / TOP_SHARE_SCORE;

/** `own`: when the scale comes from other leagues or last season, this season's players also count for the best. */
export function scaleOf(vals: number[], own: number[] = []): Scale | null {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  return { L: percentileLinear(s, 5)!, H: percentileLinear(s, 95)!, T: Math.max(s[s.length - 1], ...own) };
}

/** 100 × (v − L) ÷ (H − L), between 0 and 100. A group without spread → 50. */
export function onScale(v: number, s: Scale): number {
  if (s.H - s.L < 1e-9) return 50;
  return Math.round(100 * Math.max(0, Math.min(1, (v - s.L) / (s.H - s.L))));
}

/** League and World score. 100 is only for the best of the group (or a low sample over her): just under her is 99. */
export function finalScore(c: number, s: Scale): number {
  if (s.T == null || s.H - s.L < 1e-9) return onScale(c, s);
  if (c >= s.T - 1e-9) return 100;
  const low = lowEndOf(s);
  if (c < low) return Math.max(0, Math.round((LOW_END_SCORE * c) / low));
  const v = c <= s.H ? (TOP_SHARE_SCORE * (c - s.L)) / (s.H - s.L) : TOP_SHARE_SCORE + ((100 - TOP_SHARE_SCORE) * (c - s.H)) / (s.T - s.H);
  return Math.min(99, Math.max(0, Math.round(v)));
}

export const REFERENCE_MIN = 450;
/** Under these team matches the league is too young to set its own scale: last season's is used. */
export const EARLY_MATCHES = 6;

/** Reference minimum: 40 % of the minutes her team could have played while the season is young, up to 450′. */
export function referenceMinimum(teamMatches: number, displayMin: number): number {
  const dyn = teamMatches > 0 && teamMatches < 13 ? Math.min(REFERENCE_MIN, Math.max(90, Math.round(0.4 * teamMatches * 90))) : REFERENCE_MIN;
  return Math.max(displayMin, dyn);
}
