/**
 * Positional Stats & Positional Radar metric configurations (SPEC §6.6, RATING_SPEC).
 * Each position shows the 8 metrics of its rating with their weights (src/lib/ratingCatalogue.ts). The keys
 * (`rt_…`) are computed from `radar_data.metricas` by `addRatingMetrics`; only metrics both Opta and Wyscout give.
 */
import { DEFAULT_WEIGHTS, RATING_METRICS, type PositionWeights } from "./ratingCatalogue.ts";

export type PositionalGroupId = "GK" | "CB" | "FB" | "DMF" | "CMF" | "AMF" | "W" | "CF";

export interface PositionalMetricDef {
  key: string;
  label: string;        // Label in Block 3 (Positional Stats)
  shortLabel: string;   // Short axis label in Block 5 (Positional Radar)
  isPct?: boolean;      // True for percentage metrics (do not multiply in Totals mode)
  invert?: boolean;     // True when lower value is better
  weight?: number;      // Weight in the rating (RATING_SPEC), the 8 of a position add up to 100
}

export interface PositionalConfig {
  id: PositionalGroupId;
  shortCode: string;    // e.g. "CDM", "CB", "ST"
  name: string;
  grupo: string;        // Pipeline `grupo_demarcacion` comparison pool
  metrics: PositionalMetricDef[];
  bonus?: { enabled: boolean; max: number }; // Goal bonus (CB, FB, CDM)
}

/** Positional metrics = the 8 rating metrics of the position with their weights (RATING_SPEC, Sponda default). */
export function metricsFromWeights(pw: PositionWeights): PositionalMetricDef[] {
  return pw.metrics.map(({ key, weight }) => {
    const c = RATING_METRICS[key];
    return {
      key,
      label: c?.label ?? key,
      shortLabel: c?.shortLabel ?? key,
      isPct: c ? c.kind === "pct" || c.kind === "share" : undefined,
      weight,
    };
  });
}

const base = (id: PositionalGroupId, shortCode: string, name: string, grupo: string): PositionalConfig => ({
  id,
  shortCode,
  name,
  grupo,
  metrics: metricsFromWeights(DEFAULT_WEIGHTS[id]),
  bonus: { enabled: DEFAULT_WEIGHTS[id].bonusEnabled, max: DEFAULT_WEIGHTS[id].bonusMax },
});

export const POSITIONAL_CONFIGS: Record<PositionalGroupId, PositionalConfig> = {
  GK: base("GK", "GK", "Goalkeeper", "Porteros"),
  CB: base("CB", "CB", "Centre-Back", "Centrales"),
  FB: base("FB", "FB", "Full-Back", "Laterales"),
  DMF: base("DMF", "CDM", "Defensive Midfielder", "Medios"),
  CMF: base("CMF", "CM", "Central Midfielder", "Medios"),
  AMF: base("AMF", "CAM", "Attacking Midfielder", "Mediapuntas"),
  W: base("W", "W", "Winger", "Extremos"),
  CF: base("CF", "ST", "Centre-Forward", "Delanteros"),
};

/** Config with the organisation's (or a user's test) weights instead of the Sponda default. */
export function withWeights(cfg: PositionalConfig, weights?: Partial<Record<string, PositionWeights>> | null): PositionalConfig {
  const pw = weights?.[cfg.id];
  if (!pw) return cfg;
  return { ...cfg, metrics: metricsFromWeights(pw), bonus: { enabled: pw.bonusEnabled, max: pw.bonusMax } };
}

const POS_TO_CONFIG: Record<string, PositionalGroupId> = {
  portero: "GK", portera: "GK", goalkeeper: "GK", gk: "GK",
  "central derecho": "CB", "central izquierdo": "CB", central: "CB", "centre-back": "CB", "center back": "CB",
  "right centre-back": "CB", "left centre-back": "CB", cb: "CB", lcb: "CB", rcb: "CB",
  "lateral derecho": "FB", "lateral izquierdo": "FB", "right-back": "FB", "left-back": "FB",
  "full-back": "FB", lateral: "FB", rb: "FB", lb: "FB", rwb: "FB", lwb: "FB",
  "mediocentro defensivo": "DMF", "defensive midfielder": "DMF", pivote: "DMF",
  dmf: "DMF", ldmf: "DMF", rdmf: "DMF", cdm: "DMF", dm: "DMF",
  mediocentro: "CMF", centrocampista: "CMF", "central midfielder": "CMF", interior: "CMF",
  cmf: "CMF", lcmf: "CMF", rcmf: "CMF", cm: "CMF", mf: "CMF",
  mediapunta: "AMF", "attacking midfielder": "AMF", amf: "AMF", lamf: "AMF", ramf: "AMF", cam: "AMF", omf: "AMF",
  "extremo derecho": "W", "extremo izquierdo": "W", "right winger": "W", "left winger": "W",
  extremo: "W", winger: "W", rw: "W", lw: "W", rwf: "W", lwf: "W", win: "W", w: "W",
  delantero: "CF", delantera: "CF", "delantero centro": "CF", striker: "CF",
  "centre-forward": "CF", "second striker": "CF", cf: "CF", st: "CF",
};

const GRUPO_TO_CONFIG: Record<string, PositionalGroupId> = {
  Porteros: "GK",
  Centrales: "CB",
  Laterales: "FB",
  Medios: "CMF",
  Mediapuntas: "AMF",
  Extremos: "W",
  Delanteros: "CF",
};

export function positionalConfigFor(
  position?: string | null,
  grupo?: string | null
): PositionalConfig {
  const clean = position?.trim().toLowerCase() || "";
  if (clean && POS_TO_CONFIG[clean]) return POSITIONAL_CONFIGS[POS_TO_CONFIG[clean]];
  if (clean.includes("defensivo") || clean.includes("cdm") || clean.includes("pivote")) return POSITIONAL_CONFIGS.DMF;
  if (clean.includes("porter") || clean.includes("keeper")) return POSITIONAL_CONFIGS.GK;
  if (clean.includes("central")) return POSITIONAL_CONFIGS.CB;
  if (clean.includes("lateral") || clean.includes("back")) return POSITIONAL_CONFIGS.FB;
  if (clean.includes("mediapunta") || clean.includes("attacking")) return POSITIONAL_CONFIGS.AMF;
  if (clean.includes("extremo") || clean.includes("winger")) return POSITIONAL_CONFIGS.W;
  if (clean.includes("delanter") || clean.includes("striker") || clean.includes("forward")) return POSITIONAL_CONFIGS.CF;
  if (grupo && GRUPO_TO_CONFIG[grupo]) return POSITIONAL_CONFIGS[GRUPO_TO_CONFIG[grupo]];
  return POSITIONAL_CONFIGS.CMF;
}
