/**
 * Position radar templates: the stats (and weights) that matter for each position, as defined by the
 * scouting department (Wyscout-style list). Each stat is mapped to the closest Opta metric the pipeline
 * computes (radar_data.metricas). `ref` keeps the original stat name when the Opta metric is a proxy.
 * Weights per template add up to ~1.
 */

export type RadarTemplateId = "GK" | "CB" | "FB" | "DMF" | "CMF" | "AMF" | "W" | "CF";

export interface RadarStat {
  key: string; // metric key in radar_data.metricas, or a derived key (see DERIVED)
  label: string; // short axis label
  ref: string; // stat name in the department's list
  weight: number;
  isPct?: boolean;
  invert?: boolean; // true when lower values are better (e.g. goals conceded, xG conceded)
}

const INVERT_KEYS = new Set(["def_goles_encajados_p90", "def_xg_contra_p90", "def_goles_menos_xgc_p90"]);

export interface RadarTemplate {
  id: RadarTemplateId;
  name: string;
  grupo: string; // pipeline position group (player_season_stats.grupo_demarcacion) used as comparison pool
  stats: RadarStat[];
}

const s = (key: string, label: string, ref: string, weight: number, isPct = false): RadarStat => ({
  key,
  label,
  ref,
  weight,
  isPct,
  invert: INVERT_KEYS.has(key),
});

/** Metrics not stored by the pipeline, computed from stored ones */
export const DERIVED: Record<string, (m: Record<string, [number, number]>) => number | null> = {
  // Goals + assists /90 (v3.9)
  of_ga_p90: (m) => {
    const g = m.of_goles_p90?.[0];
    const a = m.of_asistencia_gol_p90?.[0];
    return g == null && a == null ? null : (Number(g) || 0) + (Number(a) || 0);
  },
  // Goal conversion %: goals / shots
  goal_conversion_pct: (m) => {
    const g = m.of_goles_p90?.[0];
    const sh = m.of_tiros_p90?.[0];
    return g != null && sh != null && sh > 0 ? (g / sh) * 100 : null;
  },
};

// Weights by priority (same as pipeline/categorias.py PLANTILLAS_POSICION): the 8 stats of each position in
// order + extras (xG, goals and goals − xG for AMF/W/CF).
const ORDER = [0.17, 0.15, 0.14, 0.13, 0.12, 0.11, 0.09, 0.09];
const EXTRA = 0.14;
type Def = [key: string, label: string, ref: string];
const tpl = (stats: Def[], extras: Def[] = []): RadarStat[] => [
  ...stats.map(([k, l, r], i) => s(k, l, r, ORDER[i] ?? 0.09, k.endsWith("_pct"))),
  ...extras.filter(([k]) => !stats.some(([x]) => x === k)).map(([k, l, r]) => s(k, l, r, EXTRA)),
];
const XG: Def = ["of_xG_p90", "xG", "expectedGoals"];
const GOALS: Def = ["of_goles_p90", "Goals", "goals"];
const G_XG: Def = ["of_goles_menos_xg_p90", "Goals − xG", "goals − expectedGoals"];

// Only metrics that Opta and Wyscout both provide with the same meaning (pipeline/categorias.py METRICAS_RATING,
// 3-12-2026): Opta-only stats were replaced by the closest common one (recoveries → tackles/def. duels won,
// clearances → blocks, touches → accurate passes / final-third passes, opp.-half passes → progressive passes,
// big chances created → passes into the box / touches in box, xCA → final-third passes, box shots on target → Goal % / Shots on target %, mandatory for AMF, W and CF).
export const RADAR_TEMPLATES: Record<RadarTemplateId, RadarTemplate> = {
  GK: {
    id: "GK", name: "Goalkeeper", grupo: "Porteros", stats: [
      s("def_goles_menos_xgc_p90", "Goals − xG conceded", "goalsConceded − expectedGoalsConceded", 0.24),
      s("def_paradas_pct", "Save %", "savePercentage", 0.22, true),
      s("def_goles_encajados_p90", "Goals conceded", "goalsConceded", 0.12),
      s("def_salidas_libero_p90", "Sweeper actions / exits", "accurateKeeperSweeper", 0.12),
      s("of_pases_buenos_p90", "Accurate passes", "accuratePass", 0.10),
      s("of_pases_largos_p90", "Accurate long balls", "accurateLongBalls", 0.10),
      s("of_pases_pct", "Pass accuracy %", "accuratePassPct", 0.10, true),
    ],
  },
  CB: {
    id: "CB", name: "Centre-Back", grupo: "Centrales", stats: tpl([
      ["def_duelos_ganados_p90", "Duels won", "duelWon"],
      ["def_aereos_ganados_p90", "Aerials won", "aerialWon"],
      ["def_intercepciones_p90", "Interceptions", "interception"],
      ["def_bloqueos_p90", "Blocks", "outfielderBlock"],
      ["of_pases_buenos_p90", "Accurate passes", "accuratePass"],
      ["of_progresivos_p90", "Progressive passes", "progressivePasses"],
      ["of_pases_largos_p90", "Long balls", "accurateLongBalls"],
      ["of_pases_pct", "Pass accuracy %", "accuratePassPct"],
    ]),
  },
  FB: {
    id: "FB", name: "Full-Back / Wing-Back", grupo: "Laterales", stats: tpl([
      ["of_xA_p90", "xA", "expectedAssists"],
      ["of_centros_buenos_p90", "Accurate crosses", "accurateCross"],
      ["of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox"],
      ["of_pases_ultimo_tercio_p90", "Final third passes", "successfulFinalThirdPasses"],
      ["of_progresivos_p90", "Progressive passes", "progressivePasses"],
      ["def_duelos_ganados_p90", "Duels won", "duelWon"],
      ["def_entradas_p90", "Tackles / def. duels won", "wonTackle"],
      ["def_intercepciones_p90", "Interceptions", "interception"],
    ]),
  },
  DMF: {
    id: "DMF", name: "Defensive Midfielder", grupo: "Medios", stats: tpl([
      ["def_duelos_ganados_p90", "Duels won", "duelWon"],
      ["def_aereos_ganados_p90", "Aerials won", "aerialWon"],
      ["def_intercepciones_p90", "Interceptions", "interception"],
      ["def_entradas_p90", "Tackles / def. duels won", "wonTackle"],
      ["of_pases_buenos_p90", "Accurate passes", "accuratePass"],
      ["of_pases_pct", "Pass accuracy %", "accuratePassPct"],
      ["of_progresivos_p90", "Progressive passes", "progressivePasses"],
      ["of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox"],
    ]),
  },
  CMF: {
    id: "CMF", name: "Central Midfielder", grupo: "Medios", stats: [
      s("of_pases_buenos_p90", "Accurate passes", "accuratePass", 0.14),
      s("of_progresivos_p90", "Progressive passes", "progressivePasses", 0.14),
      s("of_pases_ultimo_tercio_p90", "Final third passes", "successfulFinalThirdPasses", 0.13),
      s("def_entradas_p90", "Tackles / def. duels won", "wonTackle", 0.12),
      s("of_xA_p90", "xA", "expectedAssists", 0.11),
      s("of_pases_pct", "Pass accuracy %", "accuratePassPct", 0.10, true),
      s("of_entradas_area_p90", "Box entries", "penAreaEntries", 0.10),
      s("of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox", 0.09),
      s("of_xG_p90", "xG", "expectedGoals", 0.04),
      s("of_goles_p90", "Goals", "goals", 0.03),
    ],
  },
  AMF: {
    id: "AMF", name: "Attacking Midfielder", grupo: "Mediapuntas", stats: [
      s("of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox", 0.13),
      s("of_goles_p90", "G+A", "goals", 0.12),
      s("of_pases_ultimo_tercio_p90", "Final third passes", "successfulFinalThirdPasses", 0.11),
      s("of_asistencia_gol_p90", "Assists", "goalAssist", 0.11),
      s("of_xG_p90", "xG", "expectedGoals", 0.10),
      s("of_entradas_area_p90", "Box entries", "penAreaEntries", 0.09),
      s("of_regates_p90", "Dribbles won", "wonContest", 0.09),
      s("of_xA_p90", "xA", "expectedAssists", 0.09),
      s("of_conversion_pct", "Goal %", "goalConversionPct", 0.08, true),
      s("of_tiros_puerta_pct", "Shots on target %", "shotsOnTargetPct", 0.08, true),
    ],
  },
  W: {
    id: "W", name: "Winger", grupo: "Extremos", stats: [
      s("of_goles_p90", "G+A", "goals", 0.15),
      s("of_asistencia_gol_p90", "Assists", "goalAssist", 0.13),
      s("of_xG_p90", "xG", "expectedGoals", 0.12),
      s("of_regates_p90", "Dribbles won", "wonContest", 0.12),
      s("of_xA_p90", "xA", "expectedAssists", 0.11),
      s("of_conversion_pct", "Goal %", "goalConversionPct", 0.09, true),
      s("of_tiros_puerta_pct", "Shots on target %", "shotsOnTargetPct", 0.08, true),
      s("of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox", 0.08),
      s("of_centros_buenos_p90", "Accurate crosses", "accurateCross", 0.07),
      s("of_entradas_area_p90", "Box entries", "penAreaEntries", 0.05),
    ],
  },
  CF: {
    id: "CF", name: "Centre-Forward", grupo: "Delanteros", stats: tpl([
      ["of_goles_p90", "G+A", "goals"],
      XG,
      ["of_conversion_pct", "Goal %", "goalConversionPct"],
      ["of_tiros_puerta_pct", "Shots on target %", "shotsOnTargetPct"],
      ["of_asistencia_gol_p90", "Assists", "goalAssist"],
      ["of_xA_p90", "xA", "expectedAssists"],
      ["of_toques_area_rival_p90", "Touches opp. box", "touchesInOppBox"],
      ["def_aereos_ganados_p90", "Aerials won", "aerialWon"],
    ], [G_XG]),
  },
};

const POSITION_TEMPLATE: Record<string, RadarTemplateId> = {
  portero: "GK", portera: "GK", goalkeeper: "GK", gk: "GK",
  "central derecho": "CB", "central izquierdo": "CB", central: "CB", "centre-back": "CB", "center back": "CB",
  cb: "CB", lcb: "CB", rcb: "CB",
  "lateral derecho": "FB", "lateral izquierdo": "FB", "right-back": "FB", "left-back": "FB",
  rb: "FB", lb: "FB", rwb: "FB", lwb: "FB",
  "mediocentro defensivo": "DMF", "defensive midfielder": "DMF", dmf: "DMF", ldmf: "DMF", rdmf: "DMF", cdm: "DMF", dm: "DMF",
  mediocentro: "CMF", centrocampista: "CMF", "central midfielder": "CMF", cmf: "CMF", lcmf: "CMF", rcmf: "CMF", cm: "CMF",
  mediapunta: "AMF", "attacking midfielder": "AMF", amf: "AMF", lamf: "AMF", ramf: "AMF", cam: "AMF", am: "AMF",
  "extremo derecho": "W", "extremo izquierdo": "W", "right winger": "W", "left winger": "W",
  rw: "W", lw: "W", rwf: "W", lwf: "W",
  delantero: "CF", delantera: "CF", striker: "CF", "centre-forward": "CF", cf: "CF", st: "CF",
};

const GRUPO_TEMPLATE: Record<string, RadarTemplateId> = {
  Porteros: "GK", Centrales: "CB", Laterales: "FB", Medios: "CMF", Mediapuntas: "AMF", Extremos: "W", Delanteros: "CF",
};

export function templateFor(position?: string | null, grupo?: string | null): RadarTemplate {
  const id = (position && POSITION_TEMPLATE[position.trim().toLowerCase()]) || (grupo && GRUPO_TEMPLATE[grupo]) || "CMF";
  return RADAR_TEMPLATES[id];
}

export function statValue(metricas: Record<string, [number, number]> | null | undefined, key: string): number | null {
  if (!metricas) return null;
  if (DERIVED[key]) return DERIVED[key](metricas);
  const v = metricas[key]?.[0];
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}
