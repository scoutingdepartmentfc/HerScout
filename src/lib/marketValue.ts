/**
 * SPEC_AGENCIES_VALUE §2 — market value estimate, performance value and Bargain.
 *
 * Estimate (EST): the 10 most similar players WITH a Soccerdonna value (same line: GK / DEF / MID / ATT), distance-weighted
 * median of their values on a log scale; range = 25th–75th percentile of those 10. Similar = World score, age, club
 * level (league level, Opta club rating, club tier, what her team-mates are worth), share of team minutes, senior caps
 * and contract months left. The weights come from the backtest (scripts/recompute_values.mjs --backtest).
 * Performance value: the same with League score, World score, age and position only.
 *
 * Pure (node runs it directly): the script computes and stores; the web only reads the result (lib/marketValueServer).
 */
export type ValueLine = "GK" | "DEF" | "MID" | "ATT";

export const LINE_OF_GROUP: Record<string, ValueLine> = {
  Porteros: "GK",
  Centrales: "DEF",
  Laterales: "DEF",
  Medios: "MID",
  Mediapuntas: "MID",
  Extremos: "ATT",
  Delanteros: "ATT",
};

export interface ValuePlayer {
  id: string;
  line: ValueLine | null;
  /** Soccerdonna value in euros, null = none. */
  value: number | null;
  /** May be used as a comparable (value of the last two seasons, or without a date). */
  comparable: boolean;
  teamId: string | null;
  world: number | null;
  league: number | null;
  age: number | null;
  /** League level 1–5. */
  level: number | null;
  clubRating: number | null;
  /** Club tier 1–7. */
  clubTier: number | null;
  /** Share of her team's minutes, 0–1. */
  share: number | null;
  caps: number;
  contractMonths: number | null;
}

export interface Estimate {
  value: number;
  low: number;
  high: number;
  /** Indexes in `players`, nearest first. */
  comparables: number[];
}

export const K = 10;
export const MIN_SQUAD_VALUES = 4;
const WEIGHTS = { world: 1, age: 1.5, level: 2, share: 0.5, caps: 1.5, contract: 0.5, clubRating: 2, clubTier: 2, squad: 2 };
const FEATURES = Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[];
const PERF_FEATURES = ["league", "world", "age"] as const;
/** Each thing we do not know about her widens the range by this share. */
const WIDEN = 0.1;

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Soccerdonna works in round figures; so does the estimate. */
export function roundValue(v: number): number {
  const step = v < 200_000 ? 5_000 : v < 1_000_000 ? 10_000 : 50_000;
  return Math.max(5_000, Math.round(v / step) * step);
}

/** Weighted quantile with linear interpolation. */
function quantile(sorted: { y: number; w: number }[], q: number): number {
  const total = sorted.reduce((n, x) => n + x.w, 0);
  let acc = 0;
  let prev: { p: number; y: number } | null = null;
  for (const x of sorted) {
    const p = (acc + x.w / 2) / total;
    acc += x.w;
    if (p >= q) return prev ? prev.y + ((x.y - prev.y) * (q - prev.p)) / (p - prev.p) : x.y;
    prev = { p, y: x.y };
  }
  return sorted[sorted.length - 1].y;
}

/** Standard score of every column over the comparables; null stays null. */
function standardise(rows: (number | null)[][], pool: number[]) {
  const n = rows[0]?.length ?? 0;
  for (let f = 0; f < n; f++) {
    const xs = pool.map((i) => rows[i][f]).filter((v): v is number => v != null);
    const mean = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length || 1)) || 1;
    for (const r of rows) if (r[f] != null) r[f] = (r[f]! - mean) / sd;
  }
}

/** `known` = indexes whose value may be used (the backtest hides some). */
export function valueModel(players: ValuePlayer[], known?: number[]) {
  const pool = (known ?? players.map((_, i) => i)).filter((i) => players[i].comparable && players[i].value! > 0 && players[i].line);
  const logs = players.map((p) => (p.value ? Math.log(p.value) : 0));

  const squads = new Map<string, number[]>();
  for (const i of pool) {
    const t = players[i].teamId;
    if (t) (squads.get(t) || squads.set(t, []).get(t)!).push(i);
  }
  /** Typical value of her team-mates, never counting her own. */
  const squadOf = (i: number): number | null => {
    const mates = (squads.get(players[i].teamId || "") || []).filter((j) => j !== i);
    return mates.length >= MIN_SQUAD_VALUES ? median(mates.map((j) => logs[j])) : null;
  };

  const full = players.map((p, i): (number | null)[] => [
    p.world, p.age, p.level, p.share, Math.log1p(p.caps), p.contractMonths, p.clubRating, p.clubTier, squadOf(i),
  ]);
  standardise(full, pool);
  const perf = players.map((p): (number | null)[] => [p.league, p.world, p.age]);
  const perfPool = pool.filter((i) => perf[i].every((v) => v != null));
  standardise(perf, perfPool);

  const byLine = (list: number[]) => {
    const m = new Map<ValueLine, number[]>();
    for (const i of list) (m.get(players[i].line!) || m.set(players[i].line!, []).get(players[i].line!)!).push(i);
    return m;
  };
  const lines = byLine(pool);
  const perfLines = byLine(perfPool);

  const nearest = (i: number, rows: (number | null)[][], weights: number[], candidates: number[]): Estimate | null => {
    const me = rows[i];
    let wSum = 0;
    weights.forEach((w, f) => (wSum += me[f] == null ? 0 : w));
    if (!wSum) return null;
    const near: { j: number; d: number }[] = [];
    for (const j of candidates) {
      if (j === i) continue;
      let s = 0;
      for (let f = 0; f < weights.length; f++) {
        if (me[f] == null) continue;
        const o = rows[j][f];
        // Unknown for the other player: an ordinary gap, neither near nor far
        s += weights[f] * (o == null ? 1 : (o - me[f]!) ** 2);
      }
      near.push({ j, d: Math.sqrt(s / wSum) });
    }
    if (near.length < K) return null;
    near.sort((a, b) => a.d - b.d || (players[a.j].id < players[b.j].id ? -1 : 1));
    const best = near.slice(0, K);
    const ys = best.map((b) => ({ y: logs[b.j], w: 1 / (b.d + 0.1) })).sort((a, b) => a.y - b.y);
    const mid = quantile(ys, 0.5);
    const widen = 1 + WIDEN * me.filter((v) => v == null).length;
    return {
      value: Math.exp(mid),
      low: Math.exp(mid - (mid - quantile(ys, 0.25)) * widen),
      high: Math.exp(mid + (quantile(ys, 0.75) - mid) * widen),
      comparables: best.map((b) => b.j),
    };
  };

  return {
    pool,
    /** Needs position, age and league level: without the level the backtest error is over 100 %. */
    estimate(i: number): Estimate | null {
      const p = players[i];
      if (!p.line || p.age == null || p.level == null) return null;
      return nearest(i, full, FEATURES.map((f) => WEIGHTS[f]), lines.get(p.line) || []);
    },
    performance(i: number): Estimate | null {
      const p = players[i];
      if (!p.line || perf[i].some((v) => v == null)) return null;
      return nearest(i, perf, PERF_FEATURES.map(() => 1), perfLines.get(p.line) || []);
    },
  };
}

// ───────────────────────────── Bargain ─────────────────────────────

export interface BargainSettings {
  /** performance value ≥ ratio × market value */
  ratio: number;
  minScore: number;
  minMinutes: number;
  /** % of her team's minutes so far */
  minShare: number;
  /** Estimated values only: real Soccerdonna values her league needs, so the estimate can be checked there. */
  minLeagueValues: number;
}

export const DEFAULT_BARGAIN: BargainSettings = { ratio: 1.5, minScore: 72, minMinutes: 350, minShare: 40, minLeagueValues: 10 };
export const BARGAIN_LIMITS: Record<keyof BargainSettings, [number, number]> = {
  ratio: [1, 10],
  minScore: [0, 100],
  minMinutes: [0, 3500],
  minShare: [0, 100],
  minLeagueValues: [0, 500],
};

/** null = valid; otherwise what is wrong. */
export function validateBargain(s: any): string | null {
  for (const k of Object.keys(BARGAIN_LIMITS) as (keyof BargainSettings)[]) {
    const [lo, hi] = BARGAIN_LIMITS[k];
    if (typeof s?.[k] !== "number" || !Number.isFinite(s[k]) || s[k] < lo || s[k] > hi) return `${k} must be between ${lo} and ${hi}`;
  }
  return null;
}

/** What the script stores for each player. */
export interface StoredValue {
  est: number | null;
  low: number | null;
  high: number | null;
  perf: number | null;
  /** This season's league row: League score, minutes and % of team minutes (null = no row this season). */
  score: number | null;
  minutes: number | null;
  share: number | null;
  /** Real Soccerdonna values in her league. */
  leagueValues: number;
}

/** performance ÷ market value when she is a Bargain, else null. `market` = the value shown. */
export function bargainRatio(v: StoredValue | null | undefined, market: number | null, isEstimate: boolean, s: BargainSettings): number | null {
  if (!v || !market || !v.perf || v.score == null || v.minutes == null || v.share == null) return null;
  if (isEstimate && v.leagueValues < s.minLeagueValues) return null;
  if (v.score < s.minScore || v.minutes < s.minMinutes || v.share < s.minShare) return null;
  const ratio = v.perf / market;
  return ratio >= s.ratio ? Math.round(ratio * 100) / 100 : null;
}
