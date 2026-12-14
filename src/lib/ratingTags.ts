/**
 * RATING_SPEC tags (they never change the score):
 * - "Above her team": her score − the mean score of her team (players with ≥ 450′, same competition and season) ≥ +12.
 * - "Clinical finisher": (goals − xG) per shot positive and in the top 20 % of her position (her league, ≥ 450′)
 *   in two consecutive seasons.
 * Pure module (no imports) so Node tests, API routes and the Lab share it.
 */

export const ABOVE_TEAM_GAP = 12;
export const TAG_MIN_MINUTES = 450;
export const CLINICAL_TOP_SHARE = 0.2;
/** Per-shot finishing needs some shots to mean anything (assumption: 10 shots in the season). */
export const CLINICAL_MIN_SHOTS = 10;

export interface TeamScoreRow {
  playerId: string;
  teamId: string | null | undefined;
  score: number | null | undefined;
  minutes: number;
}

/** Mean score of each team (players with ≥ 450′ and a score). Key = teamId. */
export function teamMeans(rows: TeamScoreRow[], minMinutes = TAG_MIN_MINUTES): Map<string, { mean: number; n: number }> {
  const acc = new Map<string, { sum: number; n: number }>();
  for (const r of rows) {
    if (!r.teamId || r.score == null || !Number.isFinite(r.score) || r.minutes < minMinutes) continue;
    const a = acc.get(r.teamId) || { sum: 0, n: 0 };
    a.sum += r.score;
    a.n += 1;
    acc.set(r.teamId, a);
  }
  const out = new Map<string, { mean: number; n: number }>();
  acc.forEach((a, k) => out.set(k, { mean: a.sum / a.n, n: a.n }));
  return out;
}

/** Gap to her team mean (null when she or the team has no score). A team of one is no comparison. */
export function aboveTeamGap(score: number | null | undefined, minutes: number, team: { mean: number; n: number } | undefined, minMinutes = TAG_MIN_MINUTES): number | null {
  if (score == null || !team || minutes < minMinutes || team.n < 2) return null;
  return score - team.mean;
}

const num = (m: any, k: string): number | null => {
  const v = m?.[k];
  const x = Array.isArray(v) ? v[0] : v;
  const n = typeof x === "number" ? x : x == null ? NaN : Number(x);
  return Number.isFinite(n) ? n : null;
};

/** (goals − xG) per shot for one season row; null with fewer than CLINICAL_MIN_SHOTS shots or no xG. */
export function finishingPerShot(metricas: any, minutes: number): number | null {
  const g = num(metricas, "of_goles_p90");
  const xg = num(metricas, "of_xG_p90");
  const s = num(metricas, "of_tiros_p90");
  if (g == null || xg == null || s == null || s <= 0) return null;
  if ((s * minutes) / 90 < CLINICAL_MIN_SHOTS) return null;
  return (g - xg) / s;
}

export interface FinishRow {
  playerId: string;
  metricas: any;
  minutes: number;
}

/** Players of one pool (same competition, season and position) who are clinical that season. */
export function clinicalInPool(rows: FinishRow[], minMinutes = TAG_MIN_MINUTES): Set<string> {
  const vals = rows
    .filter((r) => r.minutes >= minMinutes)
    .map((r) => ({ id: r.playerId, v: finishingPerShot(r.metricas, r.minutes) }))
    .filter((x): x is { id: string; v: number } => x.v != null);
  const out = new Set<string>();
  if (vals.length < 5) return out; // too few finishers to call a top 20 %
  const sorted = vals.map((x) => x.v).sort((a, b) => b - a);
  const cut = sorted[Math.max(0, Math.ceil(sorted.length * CLINICAL_TOP_SHARE) - 1)];
  for (const x of vals) if (x.v > 0 && x.v >= cut) out.add(x.id);
  return out;
}

/** Season names in order, e.g. "2025/2026" → previous "2024/2025"; "2025" → "2024". */
export function previousSeasonName(name: string | null | undefined): string | null {
  if (!name) return null;
  const two = name.match(/^(\d{4})([/-])(\d{2,4})$/);
  if (two) {
    const a = Number(two[1]) - 1;
    const b = two[3].length === 2 ? String((Number(two[3]) + 99) % 100).padStart(2, "0") : String(Number(two[3]) - 1);
    return `${a}${two[2]}${b}`;
  }
  const one = name.match(/^(\d{4})$/);
  return one ? String(Number(one[1]) - 1) : null;
}
