/**
 * Sponda — League and World scores from the positional stats (pure: `node --test` and the GitHub Action script
 * run it directly; its only import is the pure rating catalogue).
 *
 * RATING_SPEC.md (rating por posición, sobre la v3.9 §1):
 *   · OVR = Σ percentil × peso / 100 de las 8 métricas de su posición (src/lib/ratingCatalogue.ts DEFAULT_WEIGHTS,
 *     editables en Administration › Rating weights) + bonus de gol en CB/FB/CDM (0–3), máximo 100.
 *   · League: percentil dentro de su liga (referencia = misma posición y temporada, ≥ 450′; si < 20 se amplía a la
 *     línea). Todas reciben nota, también con menos minutos (etiqueta Low sample).
 *   · World: mismas métricas ajustadas por el nivel de la liga (volumen × coef; % → mediana + (v − mediana) × coef),
 *     comparadas con todas las ligas.
 *   · Percentil: 100 × (n − puesto) / (n − 1); empates = puesto medio; 0 en métricas de producción con valor 0.
 *   · Ajuste por muestra: % → (aciertos + k × media) / (intentos + k); por 90 → hacia la media con el peso de 3 partidos.
 */
import { RATING_METRICS, providerOf as providerOfCatalogue, addRatingMetrics, type Provider as CatalogueProvider } from "./ratingCatalogue.ts";

export type Metricas = Record<string, [number, number] | number[] | null | undefined>;

export interface ScoreMetricDef {
  key: string;
  isPct?: boolean;
  invert?: boolean;
  /** Weight in the OVR (RATING_SPEC); without weights every metric counts the same. */
  weight?: number;
}

/** Position config used to score: pool group, weighted metrics and goal bonus (CB, FB, CDM). */
export interface ScoreConfig {
  grupo: string;
  metrics: ScoreMetricDef[];
  bonus?: { enabled: boolean; max: number };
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
/** Small-sample adjustment of per-90 metrics: weight of the league mean = 3 matches. */
export const K90_MATCHES = 3;
/** A weighted OVR needs metrics worth at least this share of the weights (the rest are re-scaled). */
export const MIN_WEIGHT_SHARE = 0.6;
export const BONUS_KEYS = { goals: "rt_np_goals_p90", xg: "rt_np_xg_p90" };
export const BONUS_FROM_PCT = 75;

/** Reliability of a score (RATING_SPEC «Muestra pequeña»): ●○○ < 450′ (Low sample) · ●●○ < 900′ · ●●● ≥ 900′. */
export function reliabilityOf(minutes: number | string | null | undefined): { dots: 1 | 2 | 3; lowSample: boolean } {
  const m = Number(minutes) || 0;
  return { dots: m < MIN_POOL_MINUTES ? 1 : m < 900 ? 2 : 3, lowSample: m < MIN_POOL_MINUTES };
}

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
 * Percentile of v among `sortedAsc` (+ v itself when `includeSelf`, i.e. she is not in the pool):
 * 100 × (n − rank) / (n − 1). Best = 100, last = 0. RATING_SPEC: tied players get the MID-RANK of the tie
 * (v3.9 gave them the higher one: with many players at 0 all of them came out high).
 */
export function exactPercentile(sortedAsc: number[], v: number, invert = false, includeSelf = false): number | null {
  const n = sortedAsc.length + (includeSelf ? 1 : 0);
  if (n === 0) return null;
  if (n === 1) return 100;
  const lo = lowerBound(sortedAsc, v);
  const hi = upperBound(sortedAsc, v);
  const better = invert ? lo : sortedAsc.length - hi;
  const equal = hi - lo + (includeSelf ? 1 : 0);
  const rank = better + (equal + 1) / 2;
  const pct = (100 * (n - rank)) / (n - 1);
  return Math.max(0, Math.min(100, pct));
}

/** Linear-interpolation percentile (numpy default) on an ascending sorted array. */
export function percentileLinear(sortedAsc: number[], p: number): number | null {
  const n = sortedAsc.length;
  if (n === 0) return null;
  if (n === 1) return sortedAsc[0];
  const pos = (Math.max(0, Math.min(100, p)) / 100) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (pos - lo) * (sortedAsc[hi] - sortedAsc[lo]);
}

/**
 * Min-max score (0–100) between P5 (L → 0) and P95 (H → 100) of the reference distribution.
 * Lower-is-better (`invert = true`) swaps L and H: `100 * clamp((H - v) / (H - L), 0, 1)`.
 */
export function minMaxScore(
  sortedAsc: number[],
  v: number,
  invert = false,
  customL?: number | null,
  customH?: number | null
): number | null {
  if (!sortedAsc.length && customL == null && customH == null) return null;
  const L = customL ?? percentileLinear(sortedAsc, 5);
  const H = customH ?? percentileLinear(sortedAsc, 95);
  if (L == null || H == null) return null;
  if (Math.abs(H - L) < 1e-12) return 50;
  const raw = invert ? (H - v) / (H - L) : (v - L) / (H - L);
  return Math.round(100 * Math.max(0, Math.min(1, raw)));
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
export type Provider = CatalogueProvider;
export const providerOf = providerOfCatalogue;
export { addRatingMetrics };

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

/**
 * Centered metrics (goals prevented) sit around 0, so a ratio of medians means nothing. Each provider is measured
 * from its own median instead: Opta's goals prevented comes from our xG model (no xGOT) and Wyscout's from
 * theirs, and their levels differ (≈ 5 World points for Opta goalkeepers before this). Same minimum pools.
 */
export function providerShifts(rows: { v: number; p: Provider }[]): Record<Provider, number> {
  const zero = { opta: 0, wyscout: 0 };
  const opta = rows.filter((x) => x.p === "opta").map((x) => x.v);
  const wys = rows.filter((x) => x.p === "wyscout").map((x) => x.v);
  if (opta.length < PROVIDER_MIN_PLAYERS || wys.length < PROVIDER_MIN_PLAYERS) return zero;
  const mo = median(opta.sort((a, b) => a - b));
  const mw = median(wys.sort((a, b) => a - b));
  if (mo == null || mw == null) return zero;
  return { opta: -mo, wyscout: -mw };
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
  /** Optional P5/P95 override per metric key (used for Early season or Pooled tier < 8 players). */
  leagueScaleOverride?: Record<string, { L: number; H: number }>;
  scaleSourceLabel?: string | null;
}

/**
 * Comparison pools of one season (rows of every competition of that season, any position):
 *   league = her competition, her position (widened to the position group if < 20 at minMinutes), ≥ minMinutes;
 *   world  = every competition, her position, ≥ 450′ (widened the same way if < 20 in the whole world).
 */
export function choosePools<T extends ScoreRow>(
  seasonRows: T[],
  grupo: string,
  competitionId: string,
  options?: { dynamicMinMinutes?: number; tierCompIds?: string[]; tierLabel?: string }
): Pools<T> {
  const broad = broaderGroups(grupo);
  const inGroups = (gs: string[]) => seasonRows.filter((r) => gs.includes(r.grupo_demarcacion || ""));
  const narrow = inGroups([grupo]);
  const targetMin = options?.dynamicMinMinutes ?? MIN_POOL_MINUTES;
  const atMin = (rows: T[]) => perPlayer(rows.filter((r) => minutes(r) >= targetMin));

  let leagueBase = narrow.filter((r) => r.competition_id === competitionId);
  let widened = false;
  if (atMin(leagueBase).length < MIN_POOL_PLAYERS && broad.groups.length > 1) {
    leagueBase = inGroups(broad.groups).filter((r) => r.competition_id === competitionId);
    widened = true;
  }
  const minMinutes = atMin(leagueBase).length >= 6 ? targetMin : Math.min(targetMin, FALLBACK_POOL_MINUTES);
  let league = perPlayer(leagueBase.filter((r) => minutes(r) >= minMinutes));

  let scaleSourceLabel: string | null = null;
  // §2.2 Small groups: if < 8 players, pool same position across all leagues of the same tier for L/H
  if (league.length < 8 && options?.tierCompIds?.length) {
    const tierSet = new Set(options.tierCompIds);
    const pooledTier = perPlayer(inGroups(widened ? broad.groups : [grupo]).filter((r) => tierSet.has(r.competition_id) && minutes(r) >= minMinutes));
    if (pooledTier.length >= 8) {
      league = pooledTier;
      scaleSourceLabel = options.tierLabel ? `Pooled ${options.tierLabel}` : "Pooled tier";
    }
  }

  let world = perPlayer(narrow.filter((r) => minutes(r) >= MIN_POOL_MINUTES));
  if (world.length < MIN_POOL_PLAYERS && broad.groups.length > 1) {
    world = perPlayer(inGroups(broad.groups).filter((r) => minutes(r) >= MIN_POOL_MINUTES));
  }

  return { league, world, minMinutes, widened, label: widened ? broad.label : null, scaleSourceLabel };
}

// ───────────────────────────── Scoring ─────────────────────────────

export interface MetricScore {
  key: string;
  weight: number;
  value: number | null;
  /** Value after the small-sample adjustment (what is ranked). */
  adjustedValue: number | null;
  worldValue: number | null;
  leaguePct: number | null; // P5–P95 min-max score (0–100)
  worldPct: number | null; // P5–P95 min-max score (0–100)
  /** Old rank-based percentile (0–100), kept hidden for comparison and rank-based tags/filters. */
  leagueRankPct?: number | null;
  worldRankPct?: number | null;
  leagueP5?: number | null;
  leagueP95?: number | null;
  worldP5?: number | null;
  worldP95?: number | null;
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
  bonusLeague: number;
  bonusWorld: number;
  lowSample: boolean;
  reliability: 1 | 2 | 3;
}

type Kind = "volume" | "pct" | "share" | "centered";
function kindOf(def: ScoreMetricDef): { kind: Kind; k: number | null; production: boolean } {
  const c = RATING_METRICS[def.key];
  if (c) return { kind: c.kind, k: c.k ?? null, production: !!c.production };
  return { kind: def.isPct ? "pct" : "volume", k: null, production: false };
}

/** [made, attempts] of a % rating metric (stored as metricas[key] = [value, note, made, attempts]). */
function sampleOf(metricas: Metricas | null | undefined, key: string): [number, number] | null {
  const a = metricas?.[key];
  if (!a || a.length < 4) return null;
  const made = Number(a[2]);
  const att = Number(a[3]);
  return Number.isFinite(made) && Number.isFinite(att) ? [made, att] : null;
}

/** League mean used by the small-sample adjustment: minute-weighted for per-90, pooled successes / attempts for %. */
function sampleMean(rows: ScoreRow[], def: ScoreMetricDef): number | null {
  const { kind, k } = kindOf(def);
  if (kind === "volume" || kind === "centered") {
    let s = 0;
    let w = 0;
    for (const r of rows) {
      const v = metricValue(r.metricas, def.key);
      if (v == null) continue;
      s += v * minutes(r);
      w += minutes(r);
    }
    return w > 0 ? s / w : null;
  }
  if (kind === "pct" && k != null) {
    let made = 0;
    let att = 0;
    for (const r of rows) {
      const sm = sampleOf(r.metricas, def.key);
      if (!sm) continue;
      made += sm[0];
      att += sm[1];
    }
    return att > 0 ? (100 * made) / att : null;
  }
  return null;
}

/** RATING_SPEC small-sample adjustment of one value toward the league mean (no fixed minimum of minutes). */
export function adjustForSample(row: ScoreRow, def: ScoreMetricDef, mean: number | null): number | null {
  const v = metricValue(row.metricas, def.key);
  if (v == null || mean == null) return v;
  const { kind, k } = kindOf(def);
  if (kind === "volume" || kind === "centered") {
    const m = minutes(row);
    const k90 = K90_MATCHES * 90;
    return (v * m + mean * k90) / (m + k90);
  }
  if (kind === "pct" && k != null) {
    const sm = sampleOf(row.metricas, def.key);
    if (!sm) return v;
    return (100 * (sm[0] + (k * mean) / 100)) / (sm[1] + k);
  }
  return v;
}

/** RATING_SPEC: production metrics (goals, assists) with a raw 0 → percentile 0. */
function zeroProduction(def: ScoreMetricDef, value: number | null): boolean {
  return value === 0 && kindOf(def).production;
}

/** Weighted OVR (+ bonus, max 100). Missing metrics: the rest is re-scaled if it holds ≥ 60 % of the weight. */
export function weightedOvr(items: { pct: number | null; weight?: number }[], bonus = 0): number | null {
  const ws = items.map((x) => (x.weight == null ? 1 : x.weight));
  const total = ws.reduce((a, b) => a + b, 0);
  let have = 0;
  let sum = 0;
  let n = 0;
  items.forEach((x, i) => {
    if (x.pct == null) return;
    have += ws[i];
    sum += ws[i] * x.pct;
    n++;
  });
  if (n < MIN_METRICS_FOR_OVR || total <= 0 || have <= 0 || have < MIN_WEIGHT_SHARE * total) return null;
  return Math.round(Math.min(100, sum / have + bonus) * 10) / 10;
}

/** Goal bonus (CB, FB, CDM): top 25 % in NP goals /90 AND NP xG /90 → max × (pct goals − 75) / 25. Only adds. */
export function goalBonus(pctGoals: number | null, pctXg: number | null, max = 3): number {
  if (pctGoals == null || pctXg == null || pctGoals < BONUS_FROM_PCT || pctXg < BONUS_FROM_PCT) return 0;
  return Math.round(((max * (pctGoals - BONUS_FROM_PCT)) / (100 - BONUS_FROM_PCT)) * 100) / 100;
}

/** Sorted distributions of one pool, cached per metric (the recompute scores thousands of rows per pool). */
export class PoolStats<T extends ScoreRow> {
  private league = new Map<string, { vals: number[]; ids: Set<string>; mean: number | null }>();
  private world = new Map<
    string,
    { raw: number[]; adj: number[]; median: number | null; ids: Set<string>; factor: Record<Provider, number>; shift: Record<Provider, number>; means: Map<string, number | null> }
  >();

  private pools: Pools<T>;
  private coefOf: (competitionId: string) => number;

  constructor(pools: Pools<T>, coefOf: (competitionId: string) => number) {
    this.pools = pools;
    this.coefOf = coefOf;
  }

  leagueDist(def: ScoreMetricDef | string) {
    const d0 = typeof def === "string" ? { key: def } : def;
    let d = this.league.get(d0.key);
    if (!d) {
      const mean = sampleMean(this.pools.league, d0);
      const ids = new Set<string>();
      const vals: number[] = [];
      for (const r of this.pools.league) {
        const v = adjustForSample(r, d0, mean);
        if (v == null) continue;
        vals.push(v);
        ids.add(r.player_id);
      }
      d = { vals: vals.sort((a, b) => a - b), ids, mean };
      this.league.set(d0.key, d);
    }
    return d;
  }

  worldDist(def: ScoreMetricDef) {
    let d = this.world.get(def.key);
    if (!d) {
      // Each player is first adjusted toward HER league's mean (sample), then put on one provider scale, then weighed
      // by her league's level
      const byComp = new Map<string, T[]>();
      for (const r of this.pools.world) {
        const arr = byComp.get(r.competition_id);
        if (arr) arr.push(r);
        else byComp.set(r.competition_id, [r]);
      }
      const means = new Map<string, number | null>();
      for (const [cid, rs] of Array.from(byComp.entries())) means.set(cid, sampleMean(rs, def));
      const ids = new Set<string>();
      const rows: { v: number; c: number; p: Provider }[] = [];
      for (const r of this.pools.world) {
        const v = adjustForSample(r, def, means.get(r.competition_id) ?? null);
        if (v == null) continue;
        rows.push({ v, c: this.coefOf(r.competition_id), p: providerOf(r.competition_id) });
        ids.add(r.player_id);
      }
      const centeredKind = kindOf(def).kind === "centered";
      const factor = centeredKind ? { opta: 1, wyscout: 1 } : providerFactors(rows);
      const shift = centeredKind ? providerShifts(rows) : { opta: 0, wyscout: 0 };
      const raw = rows.map((x) => x.v * factor[x.p] + shift[x.p]).sort((a, b) => a - b);
      const med = median(raw);
      const isCentered = kindOf(def).kind !== "volume";
      const adj = rows.map((x) => adjustForWorld(x.v * factor[x.p] + shift[x.p], x.c, isCentered, med)).sort((a, b) => a - b);
      d = { raw, adj, median: med, ids, factor, shift, means };
      this.world.set(def.key, d);
    }
    return d;
  }

  private scoreMetric(row: T, def: ScoreMetricDef, coef: number): MetricScore {
    const value = metricValue(row.metricas, def.key);
    const L = this.leagueDist(def);
    const W = this.worldDist(def);
    const ov = this.pools.leagueScaleOverride?.[def.key];
    const lP5 = ov?.L ?? percentileLinear(L.vals, 5);
    const lP95 = ov?.H ?? percentileLinear(L.vals, 95);
    const wP5 = percentileLinear(W.adj, 5);
    const wP95 = percentileLinear(W.adj, 95);
    const lMed = median(L.vals);
    const wMed = median(W.adj);
    const base = {
      key: def.key,
      weight: def.weight ?? 1,
      value,
      leagueTotal: L.vals.length,
      worldTotal: W.adj.length,
      leagueP5: lP5,
      leagueP95: lP95,
      worldP5: wP5,
      worldP95: wP95,
      leagueMedian: lMed,
      leagueMedianPct: lMed == null ? 50 : (minMaxScore(L.vals, lMed, def.invert, lP5, lP95) ?? 50),
      worldMedian: wMed,
      worldMedianPct: wMed == null ? 50 : (minMaxScore(W.adj, wMed, def.invert, wP5, wP95) ?? 50),
    };
    if (value == null) {
      return {
        ...base,
        adjustedValue: null,
        worldValue: null,
        leaguePct: null,
        worldPct: null,
        leagueRankPct: null,
        worldRankPct: null,
        leagueRank: null,
        worldRank: null,
      };
    }
    const adjusted = adjustForSample(row, def, L.mean);
    const worldMean = W.means.get(row.competition_id) ?? L.mean;
    const forWorld = adjustForSample(row, def, worldMean) ?? value;
    const prov = providerOf(row.competition_id);
    const worldValue = adjustForWorld(forWorld * W.factor[prov] + W.shift[prov], coef, kindOf(def).kind !== "volume", W.median);
    const inL = L.ids.has(row.player_id);
    const inW = W.ids.has(row.player_id);
    const zero = zeroProduction(def, value);
    const lScore = zero ? 0 : minMaxScore(L.vals, adjusted ?? value, def.invert, lP5, lP95);
    const wScore = zero ? 0 : minMaxScore(W.adj, worldValue, def.invert, wP5, wP95);
    const lRankPct = zero ? 0 : exactPercentile(L.vals, adjusted ?? value, def.invert, !inL);
    const wRankPct = zero ? 0 : exactPercentile(W.adj, worldValue, def.invert, !inW);
    return {
      ...base,
      adjustedValue: adjusted,
      worldValue,
      leaguePct: lScore,
      worldPct: wScore,
      leagueRankPct: lRankPct == null ? null : Math.round(lRankPct),
      worldRankPct: wRankPct == null ? null : Math.round(wRankPct),
      leagueRank: rankOf(L.vals, adjusted ?? value, def.invert),
      worldRank: rankOf(W.adj, worldValue, def.invert),
    };
  }

  score(row: T, metrics: ScoreMetricDef[], bonus?: { enabled: boolean; max: number }): RowScore {
    const coef = this.coefOf(row.competition_id);
    const out = metrics.map((def) => this.scoreMetric(row, def, coef));
    let bonusLeague = 0;
    let bonusWorld = 0;
    if (bonus?.enabled) {
      const g = this.scoreMetric(row, { key: BONUS_KEYS.goals }, coef);
      const x = this.scoreMetric(row, { key: BONUS_KEYS.xg }, coef);
      bonusLeague = goalBonus(g.leaguePct, x.leaguePct, bonus.max);
      bonusWorld = goalBonus(g.worldPct, x.worldPct, bonus.max);
    }
    const rel = reliabilityOf(row.minutes_played);
    return {
      metrics: out,
      ovrLeague: weightedOvr(out.map((m) => ({ pct: m.leaguePct, weight: m.weight })), bonusLeague),
      ovrWorld: weightedOvr(out.map((m) => ({ pct: m.worldPct, weight: m.weight })), bonusWorld),
      bonusLeague,
      bonusWorld,
      lowSample: rel.lowSample,
      reliability: rel.dots,
    };
  }
}

/** OVR = mean of the (rounded) percentiles shown in Positional Stats; fewer than 3 metrics → null. */
export function ovrOf(pcts: (number | null)[]): number | null {
  return weightedOvr(pcts.map((pct) => ({ pct })));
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
 * pools = same season name in every competition; template = her primary position (else her position group), with
 * the rating weights of that position (RATING_SPEC). Every row with minutes gets a score (Low sample < 450′).
 */
export function computeScores(
  rows: RecomputeRow[],
  configFor: (position: string | null | undefined, grupo: string | null | undefined) => ScoreConfig,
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
    addRatingMetrics(copies);
    const cache = new Map<string, PoolStats<RecomputeRow>>();
    for (const r of copies) {
      const cfg = configFor(r.primary_position, r.grupo_demarcacion);
      const key = `${cfg.grupo}|${r.competition_id}`;
      let ps = cache.get(key);
      if (!ps) {
        ps = new PoolStats(choosePools(copies, cfg.grupo, r.competition_id), coefOf);
        cache.set(key, ps);
      }
      const sc = ps.score(r, cfg.metrics, cfg.bonus);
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
