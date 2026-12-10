/**
 * Sponda v3.9 §1 — League and World scores from the positional stats (pure, no imports: `node --test` and the
 * GitHub Action script run it directly).
 *
 * The score of a player (OVR) = mean of the percentiles of the metrics of her position template
 * (src/lib/positionalStatsConfig.ts), the same numbers the profile shows in Positional Stats:
 *   · League: percentile inside her league (pool = same position, same season, ≥ 450′).
 *   · World: same metrics adjusted by league strength (volume × coef; % → median + (v − median) × coef),
 *     ranked among every loaded league.
 * Percentile (§1A.1): 100 × (n − rank) / (n − 1); best = 100, last = 0, ties share the higher value.
 */

export type Metricas = Record<string, [number, number] | number[] | null | undefined>;

export interface ScoreMetricDef {
  key: string;
  isPct?: boolean;
  invert?: boolean;
}

export interface ScoreRow {
  id?: string;
  player_id: string;
  competition_id: string;
  season_id?: string;
  team_id?: string | null;
  minutes_played: number | string | null;
  grupo_demarcacion?: string | null;
  metricas: Metricas | null | undefined;
}

export const MIN_POOL_MINUTES = 450;
export const FALLBACK_POOL_MINUTES = 200; // fewer than 6 players at 450′ even after widening
export const MIN_POOL_PLAYERS = 20; // §1A.3: fewer → widen to the position group
export const MIN_METRICS_FOR_OVR = 3;
export const DEFAULT_COEF = 0.7;

/** Derived metrics (not stored by the pipeline). */
export const GA_KEY = "of_ga_p90";
export const TEAM_SHARE_KEY = "of_participacion_gol_pct";

export function metricValue(metricas: Metricas | null | undefined, key: string): number | null {
  if (!metricas) return null;
  if (key === GA_KEY) {
    const g = num(metricas.of_goles_p90?.[0]);
    const a = num(metricas.of_asistencia_gol_p90?.[0]);
    return g == null && a == null ? null : (g ?? 0) + (a ?? 0);
  }
  if (key === "goal_conversion_pct") {
    const g = num(metricas.of_goles_p90?.[0]);
    const sh = num(metricas.of_tiros_p90?.[0]);
    return g != null && sh != null && sh > 0 ? (g / sh) * 100 : null;
  }
  return num(metricas[key]?.[0]);
}

function num(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const minutes = (r: ScoreRow) => Number(r.minutes_played) || 0;

/**
 * Share of her team's goals she scored or assisted (%), injected into `metricas[TEAM_SHARE_KEY]`. Team goals = sum
 * of the goals of every player of the same team, competition and season (`allRows` must hold all positions).
 */
export function addTeamShare<T extends ScoreRow>(rows: T[], allRows: ScoreRow[] = rows): T[] {
  const key = (r: ScoreRow) => `${r.team_id}|${r.competition_id}|${r.season_id ?? ""}`;
  const teamGoals = new Map<string, number>();
  const seen = new Set<string>();
  for (const r of allRows) {
    if (!r.team_id) continue;
    const id = r.id ?? `${r.player_id}|${key(r)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const g = (metricValue(r.metricas, "of_goles_p90") ?? 0) * minutes(r) / 90;
    teamGoals.set(key(r), (teamGoals.get(key(r)) ?? 0) + g);
  }
  for (const r of rows) {
    if (!r.team_id || !r.metricas) continue;
    const tg = teamGoals.get(key(r)) ?? 0;
    if (tg < 1) continue; // team without goals: not informative
    const ga = (metricValue(r.metricas, GA_KEY) ?? 0) * minutes(r) / 90;
    r.metricas = { ...r.metricas, [TEAM_SHARE_KEY]: [Math.min(100, (ga / tg) * 100), 0] };
  }
  return rows;
}

// ───────────────────────────── Percentiles ─────────────────────────────

/** Index of the first element > v in an ascending array. */
function upperBound(sorted: number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the first element ≥ v in an ascending array. */
function lowerBound(sorted: number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * §1A.1 percentile of v among `sortedAsc` (+ v itself when `includeSelf`, i.e. she is not in the pool):
 * 100 × (n − rank) / (n − 1), rank = 1 + players strictly better. Best = 100, last = 0, ties share the higher.
 */
export function exactPercentile(sortedAsc: number[], v: number, invert = false, includeSelf = false): number | null {
  const n = sortedAsc.length + (includeSelf ? 1 : 0);
  if (n === 0) return null;
  if (n === 1) return 100;
  const better = invert ? lowerBound(sortedAsc, v) : sortedAsc.length - upperBound(sortedAsc, v);
  return (100 * (n - 1 - better)) / (n - 1);
}

/** Rank (1 = best) of v among sortedAsc (+ herself when includeSelf). */
export function rankOf(sortedAsc: number[], v: number, invert = false): number {
  return 1 + (invert ? lowerBound(sortedAsc, v) : sortedAsc.length - upperBound(sortedAsc, v));
}

export function median(vals: number[]): number | null {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** §1B: volume metrics value × coef; percentage metrics median + (value − median) × coef. */
export function adjustForWorld(value: number, coef: number, isPct: boolean, worldMedian: number | null): number {
  if (isPct) {
    const m = worldMedian ?? value;
    return m + (value - m) * coef;
  }
  return value * coef;
}

// ───────────────────────────── Providers ─────────────────────────────

/** Data provider of a competition: Wyscout ids are prefixed ("wyscout-…"), the rest come from Opta. */
export type Provider = "opta" | "wyscout";
export function providerOf(competitionId: string | null | undefined): Provider {
  return /^wyscout[-_]/i.test(competitionId || "") ? "wyscout" : "opta";
}

/** Fewer players than this in either provider's pool: not enough to compare their scales. */
export const PROVIDER_MIN_PLAYERS = 20;
/** Medians this far apart (×1.5) mean the providers count the metric differently (e.g. tackles: Wyscout ≈ ×3.5). */
export const PROVIDER_GAP = 1.5;

/**
 * World score: factor that puts each provider's values on the Opta scale for one metric and pool, from the
 * medians of the same position and season. 1 when the providers count it alike or a pool is too small.
 */
export function providerFactors(rows: { v: number; p: Provider }[]): Record<Provider, number> {
  const one = { opta: 1, wyscout: 1 };
  const opta = rows.filter((x) => x.p === "opta").map((x) => x.v);
  const wys = rows.filter((x) => x.p === "wyscout").map((x) => x.v);
  if (opta.length < PROVIDER_MIN_PLAYERS || wys.length < PROVIDER_MIN_PLAYERS) return one;
  const mo = median(opta.sort((a, b) => a - b));
  const mw = median(wys.sort((a, b) => a - b));
  if (mo == null || mw == null || mo <= 0 || mw <= 0) return one;
  const ratio = mw / mo;
  if (ratio < PROVIDER_GAP && ratio > 1 / PROVIDER_GAP) return one;
  return { opta: 1, wyscout: mo / mw };
}

// ───────────────────────────── Pools ─────────────────────────────

/** §1A.3: position group used when there are fewer than 20 players at her position in her league. */
export function broaderGroups(grupo: string): { groups: string[]; label: string } {
  if (grupo === "Delanteros" || grupo === "Extremos") return { groups: ["Delanteros", "Extremos"], label: "all forwards" };
  if (grupo === "Centrales" || grupo === "Laterales") return { groups: ["Centrales", "Laterales"], label: "all defenders" };
  if (grupo === "Medios" || grupo === "Mediapuntas") return { groups: ["Medios", "Mediapuntas"], label: "all midfielders" };
  return { groups: [grupo], label: grupo };
}

/** One row per player (the one with most minutes). */
export function perPlayer<T extends ScoreRow>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const r of rows) {
    const prev = best.get(r.player_id);
    if (!prev || minutes(r) > minutes(prev)) best.set(r.player_id, r);
  }
  return Array.from(best.values());
}

export interface Pools<T extends ScoreRow> {
  league: T[];
  world: T[];
  minMinutes: number;
  widened: boolean;
  label: string | null;
}

/**
 * Comparison pools of one season (rows of every competition of that season, any position):
 *   league = her competition, her position (widened to the position group if < 20 at ≥ 450′), ≥ 450′
 *            (200′ if still fewer than 6);
 *   world  = every competition, her position, ≥ 450′ (widened the same way if < 20 in the whole world).
 */
export function choosePools<T extends ScoreRow>(seasonRows: T[], grupo: string, competitionId: string): Pools<T> {
  const broad = broaderGroups(grupo);
  const inGroups = (gs: string[]) => seasonRows.filter((r) => gs.includes(r.grupo_demarcacion || ""));
  const narrow = inGroups([grupo]);
  const at450 = (rows: T[]) => perPlayer(rows.filter((r) => minutes(r) >= MIN_POOL_MINUTES));

  let leagueBase = narrow.filter((r) => r.competition_id === competitionId);
  let widened = false;
  if (at450(leagueBase).length < MIN_POOL_PLAYERS && broad.groups.length > 1) {
    leagueBase = inGroups(broad.groups).filter((r) => r.competition_id === competitionId);
    widened = true;
  }
  const minMinutes = at450(leagueBase).length >= 6 ? MIN_POOL_MINUTES : FALLBACK_POOL_MINUTES;
  const league = perPlayer(leagueBase.filter((r) => minutes(r) >= minMinutes));

  let world = at450(narrow);
  if (world.length < MIN_POOL_PLAYERS && broad.groups.length > 1) world = at450(inGroups(broad.groups));

  return { league, world, minMinutes, widened, label: widened ? broad.label : null };
}

// ───────────────────────────── Scoring ─────────────────────────────

export interface MetricScore {
  key: string;
  value: number | null;
  worldValue: number | null;
  leaguePct: number | null; // rounded 0–100
  worldPct: number | null;
  leagueRank: number | null;
  leagueTotal: number;
  worldRank: number | null;
  worldTotal: number;
  leagueMedian: number | null;
  leagueMedianPct: number;
  worldMedian: number | null; // of the adjusted values
  worldMedianPct: number;
}

export interface RowScore {
  metrics: MetricScore[];
  ovrLeague: number | null;
  ovrWorld: number | null;
}

/** Sorted distributions of one pool, cached per metric (the recompute scores thousands of rows per pool). */
export class PoolStats<T extends ScoreRow> {
  private league = new Map<string, { vals: number[]; ids: Set<string> }>();
  private world = new Map<
    string,
    { raw: number[]; adj: number[]; median: number | null; ids: Set<string>; factor: Record<Provider, number> }
  >();

  private pools: Pools<T>;
  private coefOf: (competitionId: string) => number;

  constructor(pools: Pools<T>, coefOf: (competitionId: string) => number) {
    this.pools = pools;
    this.coefOf = coefOf;
  }

  leagueDist(key: string) {
    let d = this.league.get(key);
    if (!d) {
      const ids = new Set<string>();
      const vals: number[] = [];
      for (const r of this.pools.league) {
        const v = metricValue(r.metricas, key);
        if (v == null) continue;
        vals.push(v);
        ids.add(r.player_id);
      }
      d = { vals: vals.sort((a, b) => a - b), ids };
      this.league.set(key, d);
    }
    return d;
  }

  worldDist(def: ScoreMetricDef) {
    let d = this.world.get(def.key);
    if (!d) {
      const ids = new Set<string>();
      const rows: { v: number; c: number; p: Provider }[] = [];
      for (const r of this.pools.world) {
        const v = metricValue(r.metricas, def.key);
        if (v == null) continue;
        rows.push({ v, c: this.coefOf(r.competition_id), p: providerOf(r.competition_id) });
        ids.add(r.player_id);
      }
      // Same scale for every provider first (Wyscout counts some actions very differently), then the league level
      const factor = providerFactors(rows);
      const raw = rows.map((x) => x.v * factor[x.p]).sort((a, b) => a - b);
      const med = median(raw);
      const adj = rows.map((x) => adjustForWorld(x.v * factor[x.p], x.c, !!def.isPct, med)).sort((a, b) => a - b);
      d = { raw, adj, median: med, ids, factor };
      this.world.set(def.key, d);
    }
    return d;
  }

  score(row: T, metrics: ScoreMetricDef[]): RowScore {
    const coef = this.coefOf(row.competition_id);
    const out: MetricScore[] = metrics.map((def) => {
      const value = metricValue(row.metricas, def.key);
      const L = this.leagueDist(def.key);
      const W = this.worldDist(def);
      const lMed = median(L.vals);
      const wMed = median(W.adj);
      const base = {
        key: def.key,
        value,
        leagueTotal: L.vals.length,
        worldTotal: W.adj.length,
        leagueMedian: lMed,
        leagueMedianPct: lMed == null ? 50 : Math.round(exactPercentile(L.vals, lMed, def.invert) ?? 50),
        worldMedian: wMed,
        worldMedianPct: wMed == null ? 50 : Math.round(exactPercentile(W.adj, wMed, def.invert) ?? 50),
      };
      if (value == null) {
        return { ...base, worldValue: null, leaguePct: null, worldPct: null, leagueRank: null, worldRank: null };
      }
      const worldValue = adjustForWorld(value * W.factor[providerOf(row.competition_id)], coef, !!def.isPct, W.median);
      const inL = L.ids.has(row.player_id);
      const inW = W.ids.has(row.player_id);
      const lp = exactPercentile(L.vals, value, def.invert, !inL);
      const wp = exactPercentile(W.adj, worldValue, def.invert, !inW);
      return {
        ...base,
        worldValue,
        leaguePct: lp == null ? null : Math.round(lp),
        worldPct: wp == null ? null : Math.round(wp),
        leagueRank: rankOf(L.vals, value, def.invert),
        worldRank: rankOf(W.adj, worldValue, def.invert),
      };
    });
    return { metrics: out, ovrLeague: ovrOf(out.map((m) => m.leaguePct)), ovrWorld: ovrOf(out.map((m) => m.worldPct)) };
  }
}

/** OVR = mean of the (rounded) percentiles shown in Positional Stats; fewer than 3 metrics → null. */
export function ovrOf(pcts: (number | null)[]): number | null {
  const v = pcts.filter((p): p is number => p != null);
  if (v.length < MIN_METRICS_FOR_OVR) return null;
  return Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10;
}

// ───────────────────────────── Recompute (every row of the database) ─────────────────────────────

export interface RecomputeRow extends ScoreRow {
  id: string;
  season_name: string | null;
  primary_position?: string | null;
}

export interface ScoreUpdate {
  id: string;
  ovr_league: number | null;
  ovr_world: number | null;
  pct_league: Record<string, number>;
  pct_world: Record<string, number>;
}

/**
 * League and World scores of every row, exactly as the profile computes them (src/app/api/players/[id]/radar):
 * pools = same season name in every competition; template = her primary position (else her position group).
 */
export function computeScores(
  rows: RecomputeRow[],
  configFor: (position: string | null | undefined, grupo: string | null | undefined) => { grupo: string; metrics: ScoreMetricDef[] },
  coefOf: (competitionId: string) => number
): ScoreUpdate[] {
  const bySeason = new Map<string, RecomputeRow[]>();
  for (const r of rows) {
    const k = r.season_name || r.season_id || "";
    const arr = bySeason.get(k);
    if (arr) arr.push(r);
    else bySeason.set(k, [r]);
  }
  const out: ScoreUpdate[] = [];
  for (const seasonRows of Array.from(bySeason.values())) {
    const copies = seasonRows.map((r) => ({ ...r }));
    addTeamShare(copies);
    const cache = new Map<string, PoolStats<RecomputeRow>>();
    for (const r of copies) {
      const cfg = configFor(r.primary_position, r.grupo_demarcacion);
      const key = `${cfg.grupo}|${r.competition_id}`;
      let ps = cache.get(key);
      if (!ps) {
        ps = new PoolStats(choosePools(copies, cfg.grupo, r.competition_id), coefOf);
        cache.set(key, ps);
      }
      const sc = ps.score(r, cfg.metrics);
      const pct_league: Record<string, number> = {};
      const pct_world: Record<string, number> = {};
      for (const m of sc.metrics) {
        if (m.leaguePct != null) pct_league[m.key] = m.leaguePct;
        if (m.worldPct != null) pct_world[m.key] = m.worldPct;
      }
      out.push({ id: r.id, ovr_league: sc.ovrLeague, ovr_world: sc.ovrWorld, pct_league, pct_world });
    }
  }
  return out;
}

// ───────────────────────────── League coefficients ─────────────────────────────

/** §1B start values from the league level (competitions.tier L1–L5; T1–T7 kept for completeness). */
export const LEVEL_COEF: Record<string, number> = {
  L1: 1.0, L2: 0.88, L3: 0.78, L4: 0.7, L5: 0.62,
  T1: 1.0, T2: 0.88, T3: 0.78, T4: 0.7, T5: 0.62, T6: 0.55, T7: 0.48,
};

export function coefFor(comp?: { strength_coef?: number | string | null; tier?: string | null } | null): number {
  const c = num(comp?.strength_coef);
  if (c != null) return Math.max(0.1, Math.min(1, c));
  return LEVEL_COEF[(comp?.tier || "").trim().toUpperCase()] ?? DEFAULT_COEF;
}
