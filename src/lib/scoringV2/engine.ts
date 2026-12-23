/**
 * Scoring v2 — League and World score of every row (SPEC_SCORING_V2 §1–3). Pure: the same code runs in
 * scripts/recompute_scores_v2.mjs (which stores the result) and in the tests. The app only reads what is stored.
 *
 *   metric value → pulled to the league mean → P5/P95 score → weighted average C → P5/P95 of C → League
 *   the same value as a deviation from her league, on Opta's worldwide scale, × league coefficient → same 3 steps
 *   against her position worldwide → World. The final score is never multiplied.
 */
import { addRatingMetrics, addTeamShare, broaderGroups, goalBonus, median, percentileLinear, rankOf, MIN_POOL_PLAYERS, BONUS_KEYS, type ScoreConfig } from "../positionalScoring.ts";
import { RATING_KEYS, providerOf } from "../ratingCatalogue.ts";
import { weightedAverage, type ExcludedReason } from "./missing.ts";
import { adjust, hasValue, inputsOf, isProduction, leagueMean, type Inputs, type MetricInput, type V2Row } from "./inputs.ts";
import { applyCoef, spreadOf, toCommonScale, type Spread } from "./deviation.ts";
import { EARLY_MATCHES, finalScore, onScale, referenceMinimum, scaleOf, type Scale } from "./scale.ts";
import { exclusionKey, runLeagueChecks, type CheckResult, type LeagueValues, type Scope } from "./checks.ts";
import { seasonBucket } from "./headerRow.ts";

export const SMALL_GROUP = 8;

export interface EngineComp {
  id: string;
  name: string;
  tier: string | null;
  coef: number;
  /** Domestic club competition: the only ones that set the World scale */
  domestic: boolean;
}

export interface EngineInput {
  rows: V2Row[];
  configFor: (position: string | null | undefined, grupo: string | null | undefined) => ScoreConfig & { id: string };
  comps: Map<string, EngineComp>;
  /** Matches played by a team of that competition and season (median of its teams) */
  teamMatches: (comp: string, season: string) => number;
  seasonStart: (season: string) => string;
  isCurrent: (season: string) => boolean;
  displayMin: number;
}

export interface MetricOut {
  key: string;
  weight: number;
  raw: number | null;
  /** After the small-sample adjustment */
  adj: number | null;
  score: number | null;
  /** On Opta's worldwide scale, before the league coefficient ("In other leagues") and after it */
  common: number | null;
  world: number | null;
  worldScore: number | null;
  rank: number | null;
  /** Goals prevented: xGOT faced and goals conceded per 90 */
  parts?: { xgot: number; goals: number };
  excluded?: ExcludedReason;
}

export interface RowOut {
  id: string;
  player: string;
  team: string | null;
  /** Under the display minimum both are null */
  league: number | null;
  world: number | null;
  /** Weighted averages behind each score, goal bonus included */
  c: number | null;
  cw: number | null;
  bonus: number;
  bonusWorld: number;
  rank: number | null;
  total: number;
  worldRank: number | null;
  worldTotal: number;
  minutes: number;
  low: boolean;
  few: boolean;
  incomplete: boolean;
  /** The 8 metrics of her position, with the official weights */
  metrics: MetricOut[];
  /** The rest of the catalogue (weight 0): only for "Try for me only" weights with other metrics */
  others: MetricOut[];
  group: string;
  worldGroup: string;
}

/** A player of the World group of a position: what similar players, other leagues and test weights compare. */
export interface PoolPlayer {
  player: string;
  row: string;
  comp: string;
  season: string;
  minutes: number;
  /** In the order of RATING_KEYS */
  scores: (number | null)[];
  common: (number | null)[];
  world: (number | null)[];
}

export interface MetricScale {
  mean: number | null;
  P5: number;
  P95: number;
  median: number;
}

export interface GroupOut {
  key: string;
  comp: string;
  season: string;
  position: string;
  grupo: string;
  /** Players that set the scale, and the minutes they need */
  n: number;
  refMin: number;
  scale: Scale | null;
  metrics: Record<string, MetricScale>;
  /** own: this league and season · pooled: same-level leagues · last: last season */
  source: "own" | "pooled" | "last";
  sourceLabel: string | null;
  /** "all defenders" when her position alone had under 20 players */
  widened: string | null;
  /** Weighted average of each reference player of this league */
  strip: number[];
  /** Metric scores (order of RATING_KEYS) of the players that set the scale: other weights can be tried on them */
  setters: (number | null)[][];
  /** The same of her own league when the scale comes from elsewhere (they only decide who is the best) */
  own?: (number | null)[][];
}

export interface WorldGroupOut {
  key: string;
  n: number;
  scale: Scale | null;
  metrics: Record<string, MetricScale>;
  strip: number[];
}

export interface EngineOut {
  rows: Map<string, RowOut>;
  groups: Map<string, GroupOut>;
  worldGroups: Map<string, WorldGroupOut>;
  /** `${season start year}|${position group}` → reference players worldwide */
  pools: Map<string, PoolPlayer[]>;
  checks: CheckResult[];
}

interface Prepared {
  row: V2Row;
  inputs: Inputs;
  minutes: number;
  bucket: string;
}

const scopeOf = (grupo: string | null | undefined): Scope => (grupo === "Porteros" ? "GK" : "OUT");
const groupBy = <T,>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const a = m.get(k);
    if (a) a.push(x);
    else m.set(k, [x]);
  }
  return m;
};
/** One row per player: the one with most minutes. */
const onePerPlayer = (list: Prepared[]) => {
  const best = new Map<string, Prepared>();
  for (const p of list) {
    const b = best.get(p.row.player_id);
    if (!b || p.minutes > b.minutes) best.set(p.row.player_id, p);
  }
  return Array.from(best.values());
};
const asc = (v: number[]) => [...v].sort((a, b) => a - b);

export function computeV2(input: EngineInput): EngineOut {
  const { configFor, comps, displayMin } = input;
  const compOf = (id: string): EngineComp => comps.get(id) ?? { id, name: id, tier: null, coef: 0.7, domestic: false };

  // ── Values ──
  const prepared: Prepared[] = [];
  for (const rows of Array.from(groupBy(input.rows, (r) => `${r.competition_id}|${r.season_id}`).values())) {
    const copies = rows.map((r) => ({ ...r }));
    addTeamShare(copies);
    addRatingMetrics(copies);
    for (const row of copies)
      prepared.push({ row, inputs: inputsOf(row), minutes: Number(row.minutes_played) || 0, bucket: seasonBucket(row.season_name || row.season_id) });
  }
  const byLeague = groupBy(prepared, (p) => `${p.row.competition_id}|${p.row.season_id}`);
  const refMin = new Map<string, number>();
  for (const k of Array.from(byLeague.keys())) {
    const [c, s] = k.split("|");
    refMin.set(k, referenceMinimum(input.teamMatches(c, s), displayMin));
  }
  const leagueKey = (p: Prepared) => `${p.row.competition_id}|${p.row.season_id}`;
  const isRef = (p: Prepared) => p.minutes >= refMin.get(leagueKey(p))!;

  // ── Data checks: a failed metric is missing for that league ──
  const leagueValues: LeagueValues[] = [];
  for (const [k, list] of Array.from(byLeague.entries())) {
    const [comp, season] = k.split("|");
    for (const scope of ["GK", "OUT"] as Scope[]) {
      const ref = list.filter((p) => scopeOf(p.row.grupo_demarcacion) === scope && isRef(p));
      if (!ref.length) continue;
      const values = new Map<string, (number | null)[]>();
      const keys = new Set(ref.flatMap((p) => configFor(null, p.row.grupo_demarcacion).metrics.map((m) => m.key)));
      if (scope === "OUT") configFor("dmf", "Medios").metrics.forEach((m) => keys.add(m.key));
      for (const key of Array.from(keys))
        values.set(key, ref.map((p) => (hasValue(p.inputs[key]) ? (p.inputs[key] as { value: number }).value : null)));
      leagueValues.push({ comp, season, provider: providerOf(comp), scope, current: input.isCurrent(season), values });
    }
  }
  const { results: checks, excluded } = runLeagueChecks(leagueValues);
  for (const p of prepared) {
    const ex = excluded.get(exclusionKey(p.row.competition_id, p.row.season_id, scopeOf(p.row.grupo_demarcacion)));
    if (ex) for (const [key, why] of Array.from(ex.entries())) {
      const now = p.inputs[key];
      p.inputs[key] = { missing: why, ...(hasValue(now) && why === "check" ? { was: now } : {}) };
    }
  }

  // ── Reference players of a position in a league ──
  const refCache = new Map<string, Prepared[]>();
  const refOf = (league: string, grupos: string[]): Prepared[] => {
    const k = `${league}#${grupos.join()}`;
    let r = refCache.get(k);
    if (!r) refCache.set(k, (r = onePerPlayer((byLeague.get(league) || []).filter((p) => grupos.includes(p.row.grupo_demarcacion || "") && isRef(p)))));
    return r;
  };
  const seasonsOfComp = groupBy(Array.from(byLeague.keys()), (k) => k.split("|")[0]);
  const lastSeasonOf = (league: string): string | null => {
    const [c, s] = league.split("|");
    const start = input.seasonStart(s);
    const older = (seasonsOfComp.get(c) || []).filter((k) => k !== league && input.seasonStart(k.split("|")[1]) < start);
    return older.sort((a, b) => input.seasonStart(b.split("|")[1]).localeCompare(input.seasonStart(a.split("|")[1])))[0] ?? null;
  };
  const bucketOf = new Map(Array.from(byLeague.entries()).map(([k, l]) => [k, l[0].bucket]));
  /** Same level, same provider (never two providers on one scale), same season. */
  const sameTier = (league: string): string[] => {
    const c = compOf(league.split("|")[0]);
    return Array.from(byLeague.keys()).filter((k) => {
      const o = compOf(k.split("|")[0]);
      return o.domestic && o.tier === c.tier && providerOf(o.id) === providerOf(c.id) && bucketOf.get(k) === bucketOf.get(league);
    });
  };

  /** Who sets the scale of a position in a league: its own players, last season's or the same level's. */
  const sourceOf = (league: string, grupo: string, widen: boolean) => {
    const broad = broaderGroups(grupo);
    let grupos = [grupo];
    let widened: string | null = null;
    if (widen && refOf(league, grupos).length < MIN_POOL_PLAYERS && broad.groups.length > 1) (grupos = broad.groups), (widened = broad.label);
    const own = refOf(league, grupos);
    const [c, s] = league.split("|");
    const tm = input.teamMatches(c, s);
    if (tm > 0 && tm < EARLY_MATCHES) {
      const prev = lastSeasonOf(league);
      const before = prev ? refOf(prev, grupos) : [];
      if (before.length >= SMALL_GROUP) return { ref: before, source: "last" as const, label: "Last season's scale", widened };
    }
    if (own.length < SMALL_GROUP) {
      const pool = onePerPlayer(sameTier(league).flatMap((k) => refOf(k, grupos)));
      if (pool.length >= SMALL_GROUP && pool.length > own.length) return { ref: pool, source: "pooled" as const, label: `Pooled ${compOf(c).tier ?? "level"}`, widened };
    }
    return { ref: own, source: "own" as const, label: null, widened };
  };

  /** Adjusted values of a set of players in one metric, each pulled to the mean of the whole set. */
  const distOf = (ref: Prepared[], key: string) => {
    const have = ref.filter((p) => hasValue(p.inputs[key])).map((p) => ({ row: p.row, input: p.inputs[key] as { value: number } }));
    const mean = leagueMean(have, key);
    return { mean, vals: asc(have.map((x) => adjust(x.row, key, x.input, mean))) };
  };
  const metricScale = (mean: number | null, vals: number[]): MetricScale | null =>
    vals.length ? { mean, P5: percentileLinear(vals, 5)!, P95: percentileLinear(vals, 95)!, median: median(vals)! } : null;
  const scoreOn = (key: string, raw: number, v: number, s: MetricScale, invert?: boolean): number => {
    if (raw === 0 && isProduction({ key })) return 0;
    const x = onScale(v, { L: s.P5, H: s.P95 });
    return invert && s.P95 - s.P5 >= 1e-9 ? 100 - x : x;
  };

  // ── League ──
  type LeagueGroup = GroupOut & { dists: Record<string, number[]>; cs: number[]; ids: Set<string>; cfg: ScoreConfig };
  const groups = new Map<string, LeagueGroup>();
  const bonusOf = (cfg: ScoreConfig, score: (key: string) => number | null) =>
    cfg.bonus?.enabled ? goalBonus(score(BONUS_KEYS.goals), score(BONUS_KEYS.xg), cfg.bonus.max) : 0;
  const leagueScores = (p: Prepared, g: { metrics: Record<string, MetricScale>; cfg: ScoreConfig }) => {
    const one = (key: string, invert?: boolean) => {
      const i = p.inputs[key];
      const s = g.metrics[key];
      if (!hasValue(i) || !s) return null;
      return scoreOn(key, i.value, adjust(p.row, key, i, s.mean), s, invert);
    };
    const scores = g.cfg.metrics.map((m) => one(m.key, m.invert));
    const avg = weightedAverage(scores.map((score, i) => ({ score, weight: g.cfg.metrics[i].weight ?? 1 })));
    const bonus = bonusOf(g.cfg, one);
    return { scores, avg, bonus, one, c: avg.value == null ? null : avg.value + bonus };
  };
  const groupFor = (p: Prepared): LeagueGroup => {
    const cfg = configFor(p.row.primary_position, p.row.grupo_demarcacion);
    const league = leagueKey(p);
    const key = `${league}|${cfg.id}`;
    let g = groups.get(key);
    if (g) return g;
    const src = sourceOf(league, cfg.grupo, true);
    const metrics: Record<string, MetricScale> = {};
    const dists: Record<string, number[]> = {};
    const own = src.source === "own" ? src.ref : refOf(league, src.widened ? broaderGroups(cfg.grupo).groups : [cfg.grupo]);
    for (const k of RATING_KEYS) {
      const d = distOf(src.ref, k);
      const s = metricScale(d.mean, d.vals);
      if (s) metrics[k] = s;
      dists[k] = asc(own.filter((x) => hasValue(x.inputs[k])).map((x) => adjust(x.row, k, x.inputs[k] as { value: number }, d.mean)));
    }
    const base = { metrics, cfg };
    const vectorIn = (x: Prepared) => { const { one } = leagueScores(x, base); return RATING_KEYS.map((k) => one(k)); };
    const cOf = (list: Prepared[]) => {
      const all = list.map((x) => ({ x, s: leagueScores(x, base) })).filter((y) => y.s.c != null);
      // Someone scored on half the metrics must not set the scale, unless the whole league is like that
      const full = all.filter((y) => !y.s.avg.incomplete);
      return full.length >= SMALL_GROUP ? full : all;
    };
    const setters = cOf(src.ref);
    const mine = src.source === "own" ? setters : cOf(own);
    g = {
      key, comp: p.row.competition_id, season: p.row.season_id, position: cfg.id, grupo: cfg.grupo, n: setters.length, refMin: refMin.get(league)!,
      scale: scaleOf(setters.map((y) => y.s.c!), mine.map((y) => y.s.c!)), metrics, source: src.source, sourceLabel: src.label, widened: src.widened,
      setters: src.ref.map(vectorIn), own: src.source === "own" ? [] : own.map(vectorIn),
      strip: asc(mine.map((y) => y.s.c!)), cs: asc(mine.map((y) => y.s.c!)), ids: new Set(mine.map((y) => y.x.row.player_id)), dists, cfg,
    };
    groups.set(key, g);
    return g;
  };

  // ── Common scale: deviation from her position in her league → Opta worldwide ──
  const spreadCache = new Map<string, { mean: number | null; spread: Spread | null }>();
  /** Never widened: a centre-back is compared with centre-backs. */
  const leagueSpread = (league: string, grupo: string, key: string) => {
    const k = `${league}|${grupo}|${key}`;
    let s = spreadCache.get(k);
    if (!s) {
      const d = distOf(sourceOf(league, grupo, false).ref, key);
      spreadCache.set(k, (s = { mean: d.mean, spread: d.vals.length >= 3 ? spreadOf(d.vals) : null }));
    }
    return s;
  };
  const adjustedInLeague = (p: Prepared, grupo: string, key: string): number | null => {
    const i = p.inputs[key];
    return hasValue(i) ? adjust(p.row, key, i, leagueSpread(leagueKey(p), grupo, key).mean) : null;
  };

  const domesticRef = groupBy(prepared.filter((p) => compOf(p.row.competition_id).domestic && isRef(p)), (p) => `${p.bucket}|${p.row.grupo_demarcacion}`);
  const worldPool = new Map<string, Prepared[]>();
  const poolOf = (bucket: string, grupo: string) => {
    const k = `${bucket}|${grupo}`;
    let pool = worldPool.get(k);
    if (!pool) worldPool.set(k, (pool = onePerPlayer(domesticRef.get(k) || [])));
    return pool;
  };
  const refSpread = new Map<string, Spread | null>();
  const worldSpread = (bucket: string, grupo: string, key: string) => {
    const k = `${bucket}|${grupo}|${key}`;
    if (!refSpread.has(k)) {
      const pool = poolOf(bucket, grupo);
      const vals = (list: Prepared[]) => list.map((p) => adjustedInLeague(p, grupo, key)).filter((v): v is number => v != null);
      const opta = vals(pool.filter((p) => providerOf(p.row.competition_id) === "opta"));
      refSpread.set(k, spreadOf(opta.length >= MIN_POOL_PLAYERS ? opta : vals(pool)));
    }
    return refSpread.get(k)!;
  };
  const commonValue = (p: Prepared, bucket: string, grupo: string, key: string): number | null => {
    const v = adjustedInLeague(p, grupo, key);
    return v == null ? null : toCommonScale(key, v, leagueSpread(leagueKey(p), grupo, key).spread, worldSpread(bucket, grupo, key));
  };

  // ── World ──
  type WGroup = WorldGroupOut & { medians: Record<string, number | null>; cfg: ScoreConfig; cs: number[]; ids: Set<string> };
  const worldGroups = new Map<string, WGroup>();
  const worldValue = (p: Prepared, g: { medians: Record<string, number | null>; cfg: ScoreConfig }, key: string) => {
    const v = commonValue(p, p.bucket, g.cfg.grupo, key);
    return v == null ? null : applyCoef(key, v, compOf(p.row.competition_id).coef, g.medians[key] ?? null);
  };
  const worldScores = (p: Prepared, g: { medians: Record<string, number | null>; metrics: Record<string, MetricScale>; cfg: ScoreConfig }) => {
    const one = (key: string, invert?: boolean) => {
      const i = p.inputs[key];
      const s = g.metrics[key];
      const v = worldValue(p, g, key);
      return !hasValue(i) || !s || v == null ? { v, score: null } : { v, score: scoreOn(key, i.value, v, s, invert) };
    };
    const out = g.cfg.metrics.map((m) => one(m.key, m.invert));
    const avg = weightedAverage(out.map((o, i) => ({ score: o.score, weight: g.cfg.metrics[i].weight ?? 1 })));
    const bonus = bonusOf(g.cfg, (k) => one(k).score);
    return { out, avg, bonus, one, c: avg.value == null ? null : avg.value + bonus };
  };
  const worldFor = (p: Prepared): WGroup => {
    const cfg = configFor(p.row.primary_position, p.row.grupo_demarcacion);
    const key = `${p.bucket}|${cfg.id}`;
    let g = worldGroups.get(key);
    if (g) return g;
    const pool = poolOf(p.bucket, cfg.grupo);
    const medians: Record<string, number | null> = {};
    const metrics: Record<string, MetricScale> = {};
    for (const k of RATING_KEYS) {
      medians[k] = median(pool.map((x) => commonValue(x, p.bucket, cfg.grupo, k)).filter((v): v is number => v != null));
      const s = metricScale(null, asc(pool.map((x) => worldValue(x, { medians, cfg }, k)).filter((v): v is number => v != null)));
      if (s) metrics[k] = s;
    }
    const all = pool.map((x) => ({ x, s: worldScores(x, { medians, metrics, cfg }) })).filter((y) => y.s.c != null);
    const full = all.filter((y) => !y.s.avg.incomplete);
    const set = full.length >= SMALL_GROUP ? full : all;
    const cs = asc(set.map((y) => y.s.c!));
    g = { key, n: cs.length, scale: scaleOf(cs), metrics, strip: cs, cs, medians, cfg, ids: new Set(set.map((y) => y.x.row.player_id)) };
    worldGroups.set(key, g);
    return g;
  };

  // ── Every row ──
  const out = new Map<string, RowOut>();
  for (const p of prepared) {
    const g = groupFor(p);
    const w = worldFor(p);
    const L = leagueScores(p, g);
    const W = worldScores(p, w);
    const few = p.minutes < displayMin;
    const inside = g.ids.has(p.row.player_id);
    const insideW = w.ids.has(p.row.player_id);
    const league = few || L.c == null || !g.scale ? null : finalScore(L.c, g.scale);
    const world = few || W.c == null || !w.scale ? null : finalScore(W.c, w.scale);
    const metricOut = (key: string, weight: number, invert?: boolean): MetricOut => {
      const input = p.inputs[key];
      const ok = hasValue(input);
      const shown = ok ? input : (input as { was?: MetricInput } | undefined)?.was;
      const score = L.one(key, invert);
      const wv = W.one(key, invert);
      const adj = ok ? adjust(p.row, key, input, g.metrics[key]?.mean ?? null) : null;
      return {
        key, weight, raw: shown?.value ?? null, adj, score,
        common: ok ? commonValue(p, p.bucket, g.cfg.grupo, key) : null, world: wv.v, worldScore: wv.score,
        rank: adj == null ? null : rankOf(g.dists[key] || [], adj + (invert ? -1e-9 : 1e-9), invert),
        ...(shown?.parts ? { parts: shown.parts } : {}),
        // Missing for her, or her league has it but the group that sets the scale does not
        ...(!ok ? { excluded: (input as { missing: ExcludedReason } | undefined)?.missing ?? ("no_data" as const) } : score == null ? { excluded: "not_available" as const } : {}),
      };
    };
    out.set(p.row.id, {
      id: p.row.id, player: p.row.player_id, team: p.row.team_id ?? null, league, world, c: L.c, cw: W.c, bonus: L.bonus, bonusWorld: W.bonus,
      rank: league == null ? null : rankOf(g.cs, L.c! + 1e-9), total: g.cs.length + (inside ? 0 : 1),
      worldRank: world == null ? null : rankOf(w.cs, W.c! + 1e-9), worldTotal: w.cs.length + (insideW ? 0 : 1),
      minutes: p.minutes, low: !few && !isRef(p), few, incomplete: L.avg.incomplete,
      group: g.key, worldGroup: w.key,
      metrics: g.cfg.metrics.map((m) => metricOut(m.key, m.weight ?? 1, m.invert)),
      others: RATING_KEYS.filter((k) => !g.cfg.metrics.some((m) => m.key === k) && hasValue(p.inputs[k])).map((k) => metricOut(k, 0)),
    });
  }
  const strip = <T extends { cs: number[]; ids: Set<string>; cfg: ScoreConfig }>(m: Map<string, T>) =>
    new Map(Array.from(m.entries()).map(([k, v]) => {
      const { cs: _cs, ids: _ids, cfg: _cfg, ...rest } = v as T & { dists?: unknown; medians?: unknown };
      delete (rest as { dists?: unknown }).dists;
      delete (rest as { medians?: unknown }).medians;
      return [k, rest];
    }));
  // A position group's World players, from any group of that position (their metric scales are the same)
  const pools = new Map<string, PoolPlayer[]>();
  for (const [key, g] of Array.from(worldGroups.entries())) {
    const bucket = key.split("|")[0];
    const k = `${bucket}|${g.cfg.grupo}`;
    if (pools.has(k)) continue;
    pools.set(k, poolOf(bucket, g.cfg.grupo).map((x) => {
      const { one } = worldScores(x, g);
      return {
        player: x.row.player_id, row: x.row.id, comp: x.row.competition_id, season: x.row.season_id, minutes: x.minutes,
        scores: RATING_KEYS.map((m) => one(m).score), common: RATING_KEYS.map((m) => commonValue(x, bucket, g.cfg.grupo, m)), world: RATING_KEYS.map((m) => one(m).v),
      };
    }));
  }
  return { rows: out, pools, groups: strip(groups) as unknown as Map<string, GroupOut>, worldGroups: strip(worldGroups) as unknown as Map<string, WorldGroupOut>, checks };
}

export { RATING_KEYS };
