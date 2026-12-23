/** Scoring v2 §4 — what the score breakdown drawer shows (mockup 28a). Types shared by the API and the drawer. */
import type { ExcludedReason } from "./missing";
import type { Scale } from "./scale";

export interface BreakdownMetric {
  key: string;
  label: string;
  isPct: boolean;
  weight: number;
  /** % of the score it really decides, once the excluded weights are shared out */
  effective: number | null;
  raw: number | null;
  adj: number | null;
  score: number | null;
  world: number | null;
  worldScore: number | null;
  points: number | null;
  excluded: ExcludedReason | null;
  /** Why, in words: "failed the Liga F data check (Median 25 %)" */
  reason: string | null;
  parts: { xgot: number; goals: number } | null;
}

export interface ScoreBreakdown {
  season: string | null;
  league: string | null;
  team: string | null;
  provider: "opta" | "wyscout";
  coef: number;
  position: string;
  minutes: number;
  metrics: BreakdownMetric[];
  bonus: number;
  /** Weighted average, goal bonus included */
  c: number | null;
  score: number | null;
  rank: number | null;
  total: number;
  scale: Scale | null;
  /** Averages of the league's reference players */
  strip: number[];
  /** Players that set the scale, and from which minutes */
  n: number;
  refMin: number;
  sourceLabel: string | null;
  widened: string | null;
  world: { score: number | null; c: number | null; rank: number | null; total: number; n: number; scale: Scale | null; season: string };
  low: boolean;
  few: boolean;
  incomplete: boolean;
  displayMin: number;
  weightsVersion: number;
  customWeights: boolean;
  /** Weights or minimum changed after these scores: "Recalculating…" */
  recalculating: boolean;
  at: string;
}

/** "Top 6 %" from a rank. */
export const topShare = (rank: number | null, total: number) => (rank == null || total < 1 ? null : Math.max(1, Math.ceil((100 * rank) / total)));
