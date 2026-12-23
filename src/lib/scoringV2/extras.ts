/**
 * Scoring v2 — per-match facts of the Opta leagues (pipeline/extras_v2.py), added up per player, competition and
 * season. Pure: used by scripts/recompute_scores_v2.mjs and `node --test`.
 */

/** Same order as CAMPOS in pipeline/extras_v2.py. */
export const CAMPOS = [
  "duelWon", "duelLost", "aerialWon", "aerialLost", "accurateCrossNocorner", "totalCrossNocorner",
  "accurateLongBalls", "totalLongBalls", "accuratePass", "totalPass", "successfulFinalThirdPasses",
  "accurateFwdZonePass", "goodHighClaim", "totalHighClaim", "accurateLaunches", "saves",
] as const;
type Campo = (typeof CAMPOS)[number];

export interface MatchShot {
  team: string;
  min: number;
  gol: 0 | 1;
  /** Post-shot xG (pipeline/psxg.py) */
  p?: number | null;
}
export interface MatchFacts {
  id: string;
  comp: string;
  season: string;
  fecha: string | null;
  ev: boolean;
  tiros: MatchShot[];
  /** [id, team, minutes, substitute, goalkeeper, goals conceded, own goals conceded, ...CAMPOS] */
  jug: (string | number)[][];
}

export interface Extras {
  minutes: number;
  /** Season totals of CAMPOS */
  n: Record<Campo, number>;
  /** Goalkeepers: only matches whose shots explain every goal conceded */
  gk: { minutes: number; xgot: number; goals: number; matches: number; skipped: number } | null;
  /** Metrics with a zero run: value per 90 without those matches (null = no other match) */
  zeroRuns: Record<string, { matches: number; value: number | null }>;
}

/** §3.2: 5+ matches in a row at 0… */
export const ZERO_RUN_MATCHES = 5;
/** …in a metric that is 0 in at most 10 % of the matches of her position. */
export const ZERO_RUN_MAX_RATE = 0.1;
const ZERO_RUN_MIN_MINUTES = 45;
/** Per-90 rating metrics checked for zero runs (a % with no attempts is already missing, never 0). */
const ZERO_RUN_METRICS: Record<string, Campo> = {
  rt_final_third_p90: "successfulFinalThirdPasses",
  rt_fwd_passes_p90: "accurateFwdZonePass",
  rt_long_passes_p90: "accurateLongBalls",
};

export const extrasKey = (player: string, comp: string, season: string) => `${player}|${comp}|${season}`;

const FIRST = 7;
const at = (j: (string | number)[], c: Campo) => Number(j[FIRST + CAMPOS.indexOf(c)]) || 0;

/** Shots a goalkeeper faced: all of them, or those of her minutes when the team used two. */
function shotsFaced(m: MatchFacts, gk: (string | number)[], keepers: (string | number)[][]): MatchShot[] {
  const rival = m.tiros.filter((t) => t.team !== gk[1]);
  if (keepers.length === 1) return rival;
  const starter = keepers.find((k) => !k[3]);
  const change = starter ? Number(starter[2]) : 0;
  return rival.filter((t) => (gk[3] ? t.min >= change : t.min < change));
}

export function aggregateExtras(matches: MatchFacts[], groupOf: (playerId: string) => string | null | undefined): Map<string, Extras> {
  const out = new Map<string, Extras>();
  const byPlayer = new Map<string, { m: MatchFacts; j: (string | number)[] }[]>();
  const sorted = [...matches].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  for (const m of sorted) {
    for (const j of m.jug) {
      const k = extrasKey(String(j[0]), m.comp, m.season);
      const arr = byPlayer.get(k);
      if (arr) arr.push({ m, j });
      else byPlayer.set(k, [{ m, j }]);
      let e = out.get(k);
      if (!e) {
        e = { minutes: 0, n: Object.fromEntries(CAMPOS.map((c) => [c, 0])) as Record<Campo, number>, gk: null, zeroRuns: {} };
        out.set(k, e);
      }
      e.minutes += Number(j[2]);
      for (const c of CAMPOS) e.n[c] += at(j, c);
    }
    for (const team of Array.from(new Set(m.jug.map((j) => j[1])))) {
      const keepers = m.jug.filter((j) => j[1] === team && j[4]);
      if (!keepers.length) continue;
      const rival = m.tiros.filter((t) => t.team !== team);
      const conceded = keepers.reduce((a, k) => a + Number(k[5]) - Number(k[6]), 0);
      // Goals without their shot (or a shot without coordinates) would shift her value: the match does not count
      const valid = m.ev && rival.every((t) => t.p != null) && rival.reduce((a, t) => a + t.gol, 0) === conceded;
      for (const gk of keepers) {
        const e = out.get(extrasKey(String(gk[0]), m.comp, m.season))!;
        e.gk ??= { minutes: 0, xgot: 0, goals: 0, matches: 0, skipped: 0 };
        if (!valid) {
          e.gk.skipped++;
          continue;
        }
        const faced = shotsFaced(m, gk, keepers);
        e.gk.minutes += Number(gk[2]);
        e.gk.matches++;
        e.gk.xgot += faced.reduce((a, t) => a + (t.p as number), 0);
        e.gk.goals += faced.reduce((a, t) => a + t.gol, 0);
      }
    }
  }

  // Zero runs: how often each metric is 0 in one match, per position
  for (const [key, campo] of Object.entries(ZERO_RUN_METRICS)) {
    const rate = new Map<string, { n: number; zero: number }>();
    for (const list of Array.from(byPlayer.values()))
      for (const { j } of list) {
        const g = groupOf(String(j[0]));
        if (!g || Number(j[2]) < ZERO_RUN_MIN_MINUTES) continue;
        const r = rate.get(g) ?? { n: 0, zero: 0 };
        r.n++;
        if (at(j, campo) === 0) r.zero++;
        rate.set(g, r);
      }
    for (const [k, list] of Array.from(byPlayer.entries())) {
      const r = rate.get(groupOf(String(list[0].j[0])) || "");
      if (!r || r.zero > ZERO_RUN_MAX_RATE * r.n) continue;
      const bad = zeroRun(list.map((x) => ({ minutes: Number(x.j[2]), v: at(x.j, campo) })));
      if (!bad.size) continue;
      const rest = list.filter((_, i) => !bad.has(i));
      const mins = rest.reduce((a, x) => a + Number(x.j[2]), 0);
      out.get(k)!.zeroRuns[key] = { matches: bad.size, value: mins > 0 ? (90 * rest.reduce((a, x) => a + at(x.j, campo), 0)) / mins : null };
    }
  }
  return out;
}

/** Indexes of the matches inside a run of 5+ zeros (short appearances neither break nor extend a run). */
export function zeroRun(list: { minutes: number; v: number }[]): Set<number> {
  const bad = new Set<number>();
  let run: number[] = [];
  const close = () => {
    if (run.length >= ZERO_RUN_MATCHES) run.forEach((i) => bad.add(i));
    run = [];
  };
  list.forEach((x, i) => {
    if (x.v !== 0) close();
    else if (x.minutes >= ZERO_RUN_MIN_MINUTES) run.push(i);
  });
  close();
  return bad;
}
