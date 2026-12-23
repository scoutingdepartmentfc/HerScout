/**
 * Scoring v2 §3.3–3.5 — value of each rating metric with its source corrected, and the small-sample adjustment of
 * ALL of them. The v1 catalogue (ratingCatalogue.ts) is not changed: v1 scores stay as they are until the switch.
 */
import { RATING_METRICS, providerOf, type Provider } from "../ratingCatalogue.ts";
import type { ScoreMetricDef, ScoreRow } from "../positionalScoring.ts";
import type { Extras } from "./extras.ts";
import type { ExcludedReason } from "./missing.ts";

/** Weight of the league mean in every metric measured by minutes (k90 = 3 matches). */
export const K_MINUTES = 270;

export interface V2Row extends ScoreRow {
  id: string;
  season_id: string;
  season_name: string | null;
  primary_position?: string | null;
  matches_played?: number | null;
  /** Native columns: Opta = won per 90 and won ÷ attempts of the season; Wyscout = attempts per 90 and % */
  aerials_p90?: number | null;
  aerials_pct?: number | null;
  extras?: Extras | null;
}

export interface MetricInput {
  value: number;
  /** Successes and attempts of the season (%) */
  made?: number;
  att?: number;
  /** Goals prevented: its two halves, per 90 */
  parts?: { xgot: number; goals: number };
}
/** `was`: what the league check took out, only to show it next to "Excluded" */
export type Inputs = Record<string, MetricInput | { missing: ExcludedReason; was?: MetricInput }>;

const num = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const minutesOf = (r: ScoreRow) => Number(r.minutes_played) || 0;
const isPctKey = (key: string) => RATING_METRICS[key]?.kind === "pct";

const ratio = (made: number, att: number): MetricInput | { missing: ExcludedReason } =>
  att > 0 ? { value: (100 * made) / att, made, att } : { missing: "no_data" };

/**
 * Every rating metric of one row (already through addRatingMetrics), with:
 *  · % from the season's successes ÷ attempts: the pipeline averaged one % per match and a match without attempts
 *    counted as 0 % (aerial duels in Liga F: 25 % instead of 48 %);
 *  · no attempts → missing, not 0 %;
 *  · goals prevented in Opta = own xGOT − goals of the same shots (pipeline/psxg.py), never xG;
 *  · zero runs left out.
 */
export function inputsOf(row: V2Row): Inputs {
  const out: Inputs = {};
  const m = row.metricas || {};
  const p = providerOf(row.competition_id);
  const mins = minutesOf(row);
  const m90 = mins / 90;
  const gk = row.grupo_demarcacion === "Porteros";
  const x = row.extras;

  for (const key of Object.keys(RATING_METRICS)) {
    const a = m[key];
    const value = num(a?.[0]);
    if (value == null) {
      out[key] = { missing: "no_data" };
      continue;
    }
    const made = num(a?.[2]);
    const att = num(a?.[3]);
    // A % whose attempts are known to be none is not a 0 %
    if (isPctKey(key) && made != null && att != null) out[key] = att > 0 ? { value, made, att } : { missing: "no_data" };
    else out[key] = { value };
  }

  if (p === "opta") {
    if (x) {
      const n = x.n;
      out.rt_duels_pct = ratio(n.duelWon, n.duelWon + n.duelLost);
      out.rt_aerial_pct = ratio(n.aerialWon + (gk ? n.goodHighClaim : 0), n.aerialWon + n.aerialLost + (gk ? n.totalHighClaim : 0));
      out.rt_cross_pct = ratio(n.accurateCrossNocorner, n.totalCrossNocorner);
      out.rt_long_pass_pct = ratio(n.accurateLongBalls, n.totalLongBalls);
      out.rt_pass_pct = ratio(n.accuratePass, n.totalPass);
    } else if (!gk && num(row.aerials_pct) != null) {
      // Season totals stored in the native columns
      const won = (num(row.aerials_p90) ?? 0) * m90;
      const pct = num(row.aerials_pct)!;
      out.rt_aerial_pct = won > 0 && pct > 0 ? { value: pct, made: won, att: won / (pct / 100) } : { missing: "no_data" };
    }
    const k = x?.gk;
    out.rt_goals_prevented_p90 =
      k && k.minutes > 0
        ? { value: (90 * (k.xgot - k.goals)) / k.minutes, parts: { xgot: (90 * k.xgot) / k.minutes, goals: (90 * k.goals) / k.minutes } }
        : { missing: "no_data" };
    for (const [key, z] of Object.entries(x?.zeroRuns || {})) {
      // Long passes of a goalkeeper also count her launches: a zero run there is only a doubt when both are 0
      if (gk && key === "rt_long_passes_p90" && x!.n.accurateLaunches > 0) continue;
      out[key] = z.value == null ? { missing: "zero_run" } : { value: z.value };
    }
  } else {
    const att = num(row.aerials_p90);
    const pct = num(row.aerials_pct);
    // % without the number of duels (NCAA): no attempts to weigh it with, so it is adjusted by minutes
    if (att != null && pct != null)
      out.rt_aerial_pct = att > 0 ? { value: pct, made: (att * m90 * pct) / 100, att: att * m90 } : pct > 0 ? { value: pct } : { missing: "no_data" };
  }
  return out;
}

export const hasValue = (i: MetricInput | { missing: ExcludedReason } | undefined): i is MetricInput => !!i && "value" in i;

/** League mean a value is pulled towards: successes ÷ attempts, or weighted by minutes. */
export function leagueMean(rows: { row: ScoreRow; input: MetricInput }[], key: string): number | null {
  const k = RATING_METRICS[key]?.k;
  if (isPctKey(key) && k != null) {
    let made = 0;
    let att = 0;
    for (const { input } of rows) if (input.att != null) (made += input.made!), (att += input.att);
    if (att > 0) return (100 * made) / att;
  }
  let s = 0;
  let w = 0;
  for (const { row, input } of rows) (s += input.value * minutesOf(row)), (w += minutesOf(row));
  return w > 0 ? s / w : null;
}

/**
 * §3.5: pull towards the league mean. % with their own k: (made + k × mean) ÷ (attempts + k). Everything else,
 * incl. pass %, long pass % and share of team xG (v1 left them raw): by minutes, k90 = 270′.
 */
export function adjust(row: ScoreRow, key: string, input: MetricInput, mean: number | null): number {
  if (mean == null) return input.value;
  const k = RATING_METRICS[key]?.k;
  if (isPctKey(key) && k != null && input.att != null) return (100 * (input.made! + (k * mean) / 100)) / (input.att + k);
  const m = minutesOf(row);
  return (input.value * m + mean * K_MINUTES) / (m + K_MINUTES);
}

export const isProduction = (def: Pick<ScoreMetricDef, "key">) => !!RATING_METRICS[def.key]?.production;
export type { Provider };
