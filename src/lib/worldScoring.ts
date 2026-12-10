/**
 * Sponda v3.9 — League & World scoring helpers (§1).
 *
 * - Exact percentile: pct = 100 * (n - rank) / (n - 1), best = 100, last = 0, ties share the higher value.
 * - Reference value: median (Med) instead of mean (Ø).
 * - World adjustment:
 *     volume (per 90): value * coef
 *     percentage: world_median + (value - world_median) * coef
 */

import { LEVEL_COEF, DEFAULT_COEF, adjustForWorld, coefFor, exactPercentile as exactPct, median } from "@/lib/positionalScoring";

export const TIER_COEF_DEFAULTS = LEVEL_COEF;
export { median };

export function defaultCoefForTier(tier?: string | null): number {
  return LEVEL_COEF[(tier || "").trim().toUpperCase()] ?? DEFAULT_COEF;
}

export const leagueCoefficient = coefFor;

/** Exact percentile 0–100 of v within vals (unsorted): best = 100, last = 0, ties share the higher value. */
export function exactPercentile(vals: number[], v: number, invert = false): number | null {
  return exactPct([...vals].sort((a, b) => a - b), v, invert);
}

export const adjustMetricForWorld = adjustForWorld;

/** Tooltip copy (§1C). */
export function scoreTooltip(args: {
  leagueScore?: number | null;
  worldScore?: number | null;
  leagueName?: string | null;
  coef?: number | null;
}): string {
  const lge = args.leagueScore != null ? Math.round(args.leagueScore) : null;
  const wld = args.worldScore != null ? Math.round(args.worldScore) : null;
  const lg = args.leagueName || "her league";
  const c = args.coef != null ? args.coef.toFixed(2) : "1.00";
  const parts: string[] = [];
  if (lge != null) {
    const desc =
      lge >= 90
        ? `better than almost every ${lg} player in her position`
        : lge >= 80
          ? `top tier among ${lg} players in her position`
          : `percentile rank inside ${lg} in her position`;
    parts.push(`${lge} League · ${desc}.`);
  }
  if (wld != null) {
    parts.push(`${wld} World · same stats, but ${lg} counts ×${c} of the strongest league.`);
  }
  return parts.join(" ");
}
