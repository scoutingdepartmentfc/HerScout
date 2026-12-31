/**
 * Sponda · rating por posición (RATING_SPEC.md) — catálogo unificado Sponda ↔ Opta ↔ Wyscout.
 *
 * Cada métrica que puntúa tiene una clave propia (prefijo `rt_`) que se calcula UNA vez a partir de las métricas
 * que guarda el pipeline (`player_season_stats.radar_data.metricas`) con `addRatingMetrics`. Después el resto de la
 * app la lee como cualquier otra métrica: `metricas[key] = [valor, 0, aciertos?, intentos?]` (aciertos e intentos
 * solo en los % que se ajustan por muestra).
 *
 * Puro y sin imports de la app: lo usan `node --test` y scripts/recompute_scores.mjs.
 *
 * APROXIMACIONES (marcadas en `approx`; nunca se cambia la métrica en una sola liga):
 *   · Accurate forward passes: Opta = pases precisos en campo rival (FwdZone); Wyscout = Forward passes.
 *     Sin reimportar Wyscout / reprocesar Opta (pipeline 14-12-2026) → pases progresivos precisos.
 *   · Interceptions adj.: Opta = posesión de cada partido; Wyscout = PAdj Interceptions. Sin datos nuevos → sin ajuste.
 *   · NP xG: Wyscout no lo da → xG − 0,76 × penaltis lanzados. Opta guardaba 0 (fallo del pipeline, corregido): si
 *     el NP xG guardado es 0 con xG > 0 se usa la misma fórmula.
 *   · Goals prevented en Opta: goles encajados − xG en contra de nuestro modelo (Opta no da xGOT).
 *   · Passes into box en Opta: penAreaEntries puede incluir conducciones.
 *   · NCAA (Wyscout): % de duelos sin el número de duelos → sin ajuste por muestra en ese %.
 */

export type Metricas = Record<string, number[] | null | undefined>;
export type Provider = "opta" | "wyscout";

/**
 * volume  = por 90 (World: × coeficiente; ajuste por muestra hacia la media de la liga, peso 3 partidos).
 * pct     = porcentaje (World: hacia la mediana mundial); con `k` se ajusta por muestra con aciertos/intentos.
 * share   = peso en el equipo (World: hacia la mediana); sin ajuste por muestra.
 * centered= por 90 que puede ser negativo (goles evitados): ajuste por muestra como volume, World hacia la mediana.
 */
export type RatingKind = "volume" | "pct" | "share" | "centered";

export interface RatingMetricDef {
  key: string;
  label: string;
  shortLabel: string;
  kind: RatingKind;
  /** Ajuste por muestra de los %: (aciertos + k × media) / (intentos + k). */
  k?: number;
  /** Producción (goles, asistencias): valor 0 → percentil 0. */
  production?: boolean;
  opta: string;
  wyscout: string;
  match: "Exacta" | "Buena" | "Aproximada" | "Pendiente";
  approx?: string;
}

const d = (
  key: string,
  label: string,
  shortLabel: string,
  kind: RatingKind,
  opta: string,
  wyscout: string,
  match: RatingMetricDef["match"],
  extra: Partial<RatingMetricDef> = {}
): RatingMetricDef => ({ key, label, shortLabel, kind, opta, wyscout, match, ...extra });

export const RATING_METRICS: Record<string, RatingMetricDef> = Object.fromEntries(
  [
    d("rt_np_goals_p90", "NP goals /90", "NP goals", "volume", "goals − attPenGoal", "Non-penalty goals per 90", "Exacta", { production: true }),
    d("rt_goal_contrib_p90", "Goal contributions /90", "G+A", "volume", "(goals − attPenGoal + goalAssist) × 90 ÷ min", "(NP goals + assists) / 90", "Exacta", { production: true }),
    d("rt_np_xg_p90", "NP xG /90", "NP xG", "volume", "xG sin penaltis (eventos, modelo propio)", "(xG − 0,76 × Penalties taken) ÷ min × 90", "Buena", {
      approx: "Wyscout: xG − 0,76 × penaltis lanzados; modelos de xG distintos",
    }),
    d("rt_xa_p90", "xA /90", "xA", "volume", "Expected Assist (modelo propio)", "xA per 90", "Buena", { production: true }),
    d("rt_shot_assists_p90", "Shot assists /90", "Shot ast.", "volume", "totalAttAssist", "Shot assists per 90", "Buena", { production: true }),
    d("rt_conversion_pct", "Goal conversion %", "Conv. %", "pct", "goals ÷ totalScoringAtt", "Goal conversion, %", "Exacta", { k: 6, production: true }),
    d("rt_sot_pct", "Shots on target %", "SoT %", "pct", "ontargetScoringAtt ÷ totalScoringAtt", "Shots on target, %", "Exacta", { k: 6 }),
    d("rt_box_touches_p90", "Touches in box /90", "Box touches", "volume", "touchesInOppBox", "Touches in box per 90", "Exacta"),
    d("rt_dribbles_p90", "Successful dribbles /90", "Dribbles", "volume", "wonContest", "Dribbles per 90 × Successful dribbles, %", "Buena"),
    d("rt_through_p90", "Accurate through balls /90", "Through balls", "volume", "accurateThroughBall", "Through passes per 90 × Accurate through passes, %", "Buena"),
    d("rt_prog_passes_p90", "Progressive passes /90", "Prog. passes", "volume", "progressivePasses (fwdZonePass fallback)", "Progressive passes per 90", "Buena"),
    d("rt_box_passes_p90", "Passes into box /90", "Into box", "volume", "penAreaEntries × % éxito", "Passes to penalty area per 90 × Accurate, %", "Aproximada", {
      approx: "Opta: penAreaEntries puede incluir conducciones",
    }),
    d("rt_crosses_p90", "Accurate crosses /90", "Crosses", "volume", "accurateCrossNocorner", "Crosses per 90 × Accurate crosses, %", "Buena"),
    d("rt_cross_pct", "Cross %", "Cross %", "pct", "accurateCrossNocorner ÷ totalCrossNocorner", "Accurate crosses, %", "Buena", { k: 6 }),
    d("rt_final_third_p90", "Passes to final third /90", "Final 3rd", "volume", "successfulFinalThirdPasses", "Passes to final third per 90 × Accurate, %", "Aproximada"),
    d("rt_pass_pct", "Pass %", "Pass %", "pct", "accuratePass ÷ totalPass", "Accurate passes, %", "Exacta"),
    d("rt_long_pass_pct", "Long pass %", "Long %", "pct", "accurateLongBalls ÷ totalLongBalls", "Accurate long passes, %", "Buena"),
    d("rt_long_passes_p90", "Accurate long passes /90", "Long passes", "volume", "accurateLongBalls (GK: + accurateLaunches)", "Long passes per 90 × Accurate long passes, %", "Buena"),
    d("rt_fwd_passes_p90", "Accurate forward passes /90", "Fwd passes", "volume", "accurateFwdZonePass", "Forward passes per 90 × Accurate forward passes, %", "Aproximada", {
      approx: "Opta: pases precisos en campo rival. Sin datos nuevos: pases progresivos precisos",
    }),
    d("rt_duels_pct", "Duels won %", "Duels %", "pct", "duelWon ÷ (duelWon + duelLost)", "Duels won, %", "Buena", { k: 10 }),
    d("rt_aerial_pct", "Aerial duels won %", "Aerial %", "pct", "aerialWon ÷ (aerialWon + aerialLost); GK: + goodHighClaim", "Aerial duels won, %", "Buena", { k: 10 }),
    d("rt_interceptions_p90", "Interceptions /90 adj.", "Interceptions", "volume", "interception × 50 ÷ (100 − posesión del partido)", "PAdj Interceptions", "Buena", {
      approx: "Sin datos nuevos: sin ajuste por posesión",
    }),
    d("rt_blocks_p90", "Shots blocked /90", "Blocks", "volume", "outfielderBlock", "Shots blocked per 90", "Exacta"),
    d("rt_team_xg_share", "Share of team xG", "Team xG %", "share", "xG jugadora ÷ xG del equipo", "xG ÷ suma del xG de su equipo en el export", "Buena"),
    d("rt_goals_prevented_p90", "Goals prevented /90", "Goals prev.", "centered", "xGOT faced (post-shot xG) − goalsConceded", "Prevented goals per 90", "Exacta", {
      approx: "Opta: xGOT faced − goalsConceded (fallback: xG conceded − goalsConceded si no hay xGOT)",
    }),
    d("rt_save_pct", "Save %", "Save %", "pct", "saves ÷ (saves + goalsConceded)", "Save rate, %", "Exacta", { k: 6 }),
    d("rt_exits_p90", "Exits /90", "Exits", "volume", "accurateKeeperSweeper", "Exits per 90", "Aproximada"),
  ].map((m) => [m.key, m])
);

export const RATING_KEYS = Object.keys(RATING_METRICS);
export const isRatingKey = (key: string) => key in RATING_METRICS;

/** Data provider of a competition: Wyscout ids are prefixed ("wyscout-…"), the rest come from Opta. */
export function providerOf(competitionId: string | null | undefined): Provider {
  return /^wyscout[-_]/i.test(competitionId || "") ? "wyscout" : "opta";
}

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const val = (m: Metricas, k: string) => num(m[k]?.[0]);

/** % with successes and attempts rebuilt from "won per 90" and "won %" (stored by both providers). */
function fromRate(won90: number | null, pct: number | null, m90: number): [number, number, number] | null {
  if (pct == null && won90 == null) return null;
  if (won90 != null && won90 > 0 && pct != null && pct > 0) {
    const made = won90 * m90;
    return [pct, made, made / (pct / 100)];
  }
  if (pct != null && pct > 0 && !won90) return [pct, pct * 10, 1000]; // % without volume (NCAA): no sample adjustment
  if (pct === 0) return [0, 0, 1]; // tried and failed: count unknown
  return [pct ?? 0, 0, 0]; // no attempts: the sample adjustment takes her to the league mean
}

/**
 * Rating metrics of one row from the metrics stored by the pipeline. `grupo` = pipeline position group
 * (goalkeepers add launches to long passes and claims to aerial duels in Opta).
 */
export function ratingInputs(
  m: Metricas | null | undefined,
  provider: Provider,
  minutes: number,
  grupo?: string | null
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (!m) return out;
  const m90 = Math.max(minutes, 0) / 90;
  const set = (k: string, v: number | null, made?: number, att?: number) => {
    if (v == null || !Number.isFinite(v)) return;
    out[k] = made == null ? [v, 0] : [v, 0, made, att ?? 0];
  };
  const wy = provider === "wyscout";
  const gk = grupo === "Porteros";

  const goals = val(m, "of_goles_p90");
  const npStored = val(m, "of_goles_sin_penalti_p90");
  const penTaken90 = val(m, "abp_lanzador_penaltis_p90") ?? 0;
  const npMinBound = goals != null ? Math.max(0, goals - penTaken90) : null;
  const npGoals =
    npStored != null && (npMinBound == null || npStored >= npMinBound - 0.01)
      ? npStored
      : npMinBound ?? goals;
  set("rt_np_goals_p90", npGoals);
  const xg = val(m, "of_xG_p90");
  const npxgStored = val(m, "of_xg_sin_penalti_p90");
  const pens = val(m, "abp_lanzador_penaltis_p90") ?? 0;
  set("rt_np_xg_p90", npxgStored != null && !(npxgStored === 0 && (xg ?? 0) > 0) ? npxgStored : xg == null ? null : Math.max(0, xg - 0.76 * pens));
  set("rt_xa_p90", val(m, "of_xA_p90"));
  const ka = val(m, "of_asistencias_p90");
  const ga = val(m, "of_asistencia_gol_p90");
  set("rt_shot_assists_p90", ka == null && ga == null ? null : (ka ?? 0) + (ga ?? 0));
  if (npGoals != null || ga != null) {
    set("rt_goal_contrib_p90", (npGoals ?? 0) + (ga ?? 0));
  }

  const shots = val(m, "of_tiros_p90");
  if (shots != null && goals != null) {
    const att = shots * m90;
    set("rt_conversion_pct", att > 0 ? (100 * goals) / shots : 0, goals * m90, att);
  }
  const sot = val(m, "of_tiros_puerta_p90");
  if (shots != null && sot != null) set("rt_sot_pct", shots > 0 ? (100 * sot) / shots : 0, sot * m90, shots * m90);

  set("rt_box_touches_p90", val(m, "of_toques_area_rival_p90"));
  set("rt_dribbles_p90", val(m, "of_regates_p90"));
  const tp = val(m, "of_pases_filtrados_p90");
  const tpp = val(m, "of_pases_filtrados_pct");
  set("rt_through_p90", wy ? (tp != null && tpp != null ? (tp * tpp) / 100 : tp == null ? null : 0) : tp);
  const ib = val(m, "of_entradas_area_p90");
  const ibp = val(m, "of_entradas_area_pct");
  set("rt_box_passes_p90", ib != null && ibp != null ? (ib * ibp) / 100 : ib === 0 ? 0 : null);

  const cr = val(m, "of_centros_buenos_p90");
  set("rt_crosses_p90", cr);
  const crp = fromRate(cr, val(m, "of_centros_buenos_pct"), m90);
  if (crp) set("rt_cross_pct", ...crp);

  set("rt_final_third_p90", val(m, "of_pases_ultimo_tercio_p90"));
  set("rt_pass_pct", val(m, "of_pases_pct"));
  set("rt_long_pass_pct", val(m, "of_pases_largos_pct"));
  const lp = val(m, "of_pases_largos_p90");
  set("rt_long_passes_p90", lp == null ? null : lp + (gk && !wy ? val(m, "of_envios_largos_p90") ?? 0 : 0));
  set("rt_fwd_passes_p90", val(m, "of_pases_adelante_p90") ?? val(m, "of_progresivos_p90"));
  set("rt_prog_passes_p90", val(m, "of_progresivos_p90") ?? val(m, "of_pases_adelante_p90"));

  const du = fromRate(val(m, "def_duelos_ganados_p90"), val(m, "def_duelos_ganados_pct"), m90);
  if (du) set("rt_duels_pct", ...du);
  let ae = fromRate(val(m, "def_aereos_ganados_p90"), val(m, "def_aereos_ganados_pct"), m90);
  const claims = val(m, "def_blocajes_p90");
  const claimsPct = val(m, "def_blocajes_pct");
  if (gk && !wy && claims && claimsPct) {
    const made = (ae?.[1] ?? 0) + claims * m90;
    const att = (ae?.[2] ?? 0) + (claims / (claimsPct / 100)) * m90;
    ae = att > 0 ? [(100 * made) / att, made, att] : ae;
  }
  if (ae) set("rt_aerial_pct", ...ae);

  set("rt_interceptions_p90", val(m, "def_intercepciones_padj_p90") ?? val(m, "def_intercepciones_p90"));
  set("rt_blocks_p90", val(m, "def_bloqueos_p90"));

  const xgot = val(m, "def_xgot_contra_p90") ?? val(m, "def_xgot_p90");
  const gc = val(m, "def_goles_encajados_p90");
  const gpDirect = val(m, "def_goles_prevenidos_p90");
  const gpFallback = val(m, "def_goles_menos_xgc_p90"); // stored as goals − xG (negative = good)
  const gp =
    gpDirect != null
      ? gpDirect
      : xgot != null && gc != null
        ? xgot - gc
        : gpFallback == null
          ? null
          : -gpFallback;
  set("rt_goals_prevented_p90", gp);
  const sv = val(m, "def_paradas_p90");
  const svp = val(m, "def_paradas_pct");
  if (sv != null && gc != null) {
    const att = (sv + gc) * m90;
    set("rt_save_pct", att > 0 ? (100 * sv) / (sv + gc) : svp ?? 0, sv * m90, att);
  } else if (svp != null) set("rt_save_pct", svp, svp * 10, 1000);
  set("rt_exits_p90", val(m, "def_salidas_libero_p90"));
  return out;
}

interface TeamRow {
  id?: string;
  player_id: string;
  competition_id: string;
  season_id?: string;
  team_id?: string | null;
  minutes_played: number | string | null;
  grupo_demarcacion?: string | null;
  metricas: Metricas | null | undefined;
}

/**
 * Adds the rating metrics (`rt_…`) to `metricas` of every row (replaces the object: cached rows are not touched).
 * `teamRows` (every player of the same team, competition and season, any position) gives the team's xG for
 * "Share of team xG"; by default the rows themselves.
 */
export function addRatingMetrics<T extends TeamRow>(rows: T[], teamRows: TeamRow[] = rows): T[] {
  const key = (r: TeamRow) => `${r.team_id}|${r.competition_id}|${r.season_id ?? ""}`;
  const teamXg = new Map<string, number>();
  const seen = new Set<string>();
  for (const r of teamRows) {
    if (!r.team_id) continue;
    const id = r.id ?? `${r.player_id}|${key(r)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const xg = val(r.metricas || {}, "of_xG_p90");
    if (xg == null) continue;
    teamXg.set(key(r), (teamXg.get(key(r)) ?? 0) + (xg * (Number(r.minutes_played) || 0)) / 90);
  }
  for (const r of rows) {
    if (!r.metricas) continue;
    const mins = Number(r.minutes_played) || 0;
    const add = ratingInputs(r.metricas, providerOf(r.competition_id), mins, r.grupo_demarcacion);
    const xg = val(r.metricas, "of_xG_p90");
    const tx = r.team_id ? teamXg.get(key(r)) ?? 0 : 0;
    if (xg != null && tx > 0.5) add.rt_team_xg_share = [Math.min(100, (100 * xg * mins) / 90 / tx), 0];
    r.metricas = { ...r.metricas, ...add };
  }
  return rows;
}

// ───────────────────────────── Pesos por posición (Sponda default) ─────────────────────────────

export type RatingPosition = "GK" | "CB" | "FB" | "DMF" | "CMF" | "AMF" | "W" | "CF";

export interface WeightedMetric {
  key: string;
  weight: number;
  locked?: boolean;
}

export interface PositionWeights {
  metrics: WeightedMetric[]; // always 8, weights add up to 100
  bonusEnabled: boolean;
  bonusMax: number;
}

const w = (pairs: [string, number][], bonus = false): PositionWeights => ({
  metrics: pairs.map(([key, weight]) => ({ key, weight })),
  bonusEnabled: bonus,
  bonusMax: 3,
});

/** RATING_SPEC «Métricas y pesos por posición». */
export const DEFAULT_WEIGHTS: Record<RatingPosition, PositionWeights> = {
  GK: w([["rt_goals_prevented_p90", 30], ["rt_save_pct", 20], ["rt_exits_p90", 15], ["rt_pass_pct", 10], ["rt_long_pass_pct", 10], ["rt_fwd_passes_p90", 5], ["rt_long_passes_p90", 5], ["rt_aerial_pct", 5]]),
  CB: w([["rt_aerial_pct", 15], ["rt_duels_pct", 15], ["rt_interceptions_p90", 15], ["rt_blocks_p90", 10], ["rt_pass_pct", 10], ["rt_long_passes_p90", 10], ["rt_final_third_p90", 15], ["rt_fwd_passes_p90", 10]], true),
  FB: w([["rt_crosses_p90", 15], ["rt_cross_pct", 10], ["rt_final_third_p90", 15], ["rt_xa_p90", 15], ["rt_dribbles_p90", 10], ["rt_duels_pct", 15], ["rt_interceptions_p90", 10], ["rt_pass_pct", 10]], true),
  DMF: w([["rt_interceptions_p90", 15], ["rt_duels_pct", 15], ["rt_aerial_pct", 10], ["rt_pass_pct", 15], ["rt_fwd_passes_p90", 15], ["rt_final_third_p90", 15], ["rt_long_passes_p90", 10], ["rt_blocks_p90", 5]], true),
  CMF: w([["rt_final_third_p90", 15], ["rt_pass_pct", 15], ["rt_xa_p90", 15], ["rt_shot_assists_p90", 10], ["rt_np_xg_p90", 15], ["rt_dribbles_p90", 10], ["rt_duels_pct", 10], ["rt_interceptions_p90", 10]]),
  AMF: w([["rt_xa_p90", 20], ["rt_np_xg_p90", 15], ["rt_goal_contrib_p90", 15], ["rt_box_touches_p90", 10], ["rt_shot_assists_p90", 10], ["rt_dribbles_p90", 10], ["rt_prog_passes_p90", 10], ["rt_box_passes_p90", 10]]),
  W: w([["rt_dribbles_p90", 15], ["rt_xa_p90", 15], ["rt_np_xg_p90", 15], ["rt_goal_contrib_p90", 15], ["rt_box_touches_p90", 10], ["rt_crosses_p90", 10], ["rt_shot_assists_p90", 10], ["rt_team_xg_share", 10]]),
  CF: w([["rt_np_goals_p90", 20], ["rt_np_xg_p90", 15], ["rt_goal_contrib_p90", 15], ["rt_box_touches_p90", 10], ["rt_conversion_pct", 10], ["rt_aerial_pct", 10], ["rt_team_xg_share", 10], ["rt_xa_p90", 10]]),
};

export const RATING_POSITIONS = Object.keys(DEFAULT_WEIGHTS) as RatingPosition[];

/** Weights are valid: 8 different catalogue metrics, integers ≥ 0 adding up to 100, bonus 0–10. */
export function validateWeights(p: PositionWeights): string | null {
  if (!p || !Array.isArray(p.metrics) || p.metrics.length !== 8) return "8 metrics per position";
  const keys = p.metrics.map((m) => m.key);
  if (new Set(keys).size !== 8) return "repeated metric";
  if (keys.some((k) => !isRatingKey(k))) return "unknown metric";
  if (p.metrics.some((m) => !Number.isInteger(m.weight) || m.weight < 0 || m.weight > 100)) return "weights must be whole numbers 0–100";
  if (p.metrics.reduce((a, m) => a + m.weight, 0) !== 100) return "weights must add up to 100";
  if (!(p.bonusMax >= 0 && p.bonusMax <= 10)) return "bonus 0–10";
  return null;
}

/**
 * Dashboard auto-balance: set `key` to `target`; the other unlocked metrics move in proportion to their weight so
 * the total stays 100 (rounded to 1 %). Locked metrics never move; the target is capped by what is free.
 */
export function rebalance(metrics: WeightedMetric[], key: string, target: number): WeightedMetric[] {
  const lockedSum = metrics.filter((m) => m.locked && m.key !== key).reduce((a, m) => a + m.weight, 0);
  const others = metrics.filter((m) => !m.locked && m.key !== key);
  const cap = others.length ? 100 - lockedSum : metrics.find((m) => m.key === key)?.weight ?? 0;
  const t = Math.max(0, Math.min(cap, Math.round(target)));
  const rest = 100 - lockedSum - t;
  const base = others.reduce((a, m) => a + m.weight, 0);
  // Proportional shares, then largest remainders so the integers add up exactly
  const raw = others.map((m) => (base > 0 ? (m.weight / base) * rest : rest / others.length));
  const floor = raw.map(Math.floor);
  let left = rest - floor.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floor[i]++;
    left--;
  }
  const newW = new Map(others.map((m, i) => [m.key, floor[i]]));
  return metrics.map((m) => (m.key === key ? { ...m, weight: t } : newW.has(m.key) ? { ...m, weight: newW.get(m.key)! } : m));
}
