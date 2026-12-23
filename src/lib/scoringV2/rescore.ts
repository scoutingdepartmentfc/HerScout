/** Scoring v2 — the final steps again with other weights ("Try for me only", preview before saving). Pure. */
import { BONUS_KEYS, goalBonus, rankOf, type ScoreConfig } from "../positionalScoring.ts";
import { RATING_KEYS } from "../ratingCatalogue.ts";
import { weightedAverage } from "./missing.ts";
import { finalScore, scaleOf, type Scale } from "./scale.ts";
import { SMALL_GROUP } from "./engine.ts";

/** Metric scores in the order of RATING_KEYS. */
export type ScoreVector = (number | null)[];

export function averageOf(v: ScoreVector, cfg: Pick<ScoreConfig, "metrics" | "bonus">) {
  const at = (key: string) => v[RATING_KEYS.indexOf(key)] ?? null;
  const avg = weightedAverage(cfg.metrics.map((m) => ({ score: at(m.key), weight: m.weight ?? 1 })));
  const bonus = cfg.bonus?.enabled ? goalBonus(at(BONUS_KEYS.goals), at(BONUS_KEYS.xg), cfg.bonus.max) : 0;
  return { ...avg, bonus, c: avg.value == null ? null : avg.value + bonus };
}

export interface Rescored {
  c: number | null;
  bonus: number;
  score: number | null;
  scale: Scale | null;
  n: number;
  rank: number | null;
  strip: number[];
}

/** Same rule as the engine: incomplete players do not set the scale while 8 others can. */
export function rescore(me: ScoreVector, setters: ScoreVector[], cfg: Pick<ScoreConfig, "metrics" | "bonus">, own: ScoreVector[] = []): Rescored {
  const averages = (list: ScoreVector[]) => {
    const all = list.map((v) => averageOf(v, cfg)).filter((a) => a.c != null);
    const full = all.filter((a) => !a.incomplete);
    return (full.length >= SMALL_GROUP ? full : all).map((a) => a.c!).sort((a, b) => a - b);
  };
  const base = averages(setters);
  const strip = own.length ? averages(own) : base;
  const scale = scaleOf(base, own.length ? strip : []);
  const mine = averageOf(me, cfg);
  return {
    c: mine.c, bonus: mine.bonus, scale, n: base.length, strip,
    score: mine.c == null || !scale ? null : finalScore(mine.c, scale),
    rank: mine.c == null ? null : rankOf(strip, mine.c + 1e-9),
  };
}
