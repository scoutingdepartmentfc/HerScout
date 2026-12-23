/**
 * Scoring v2 §3.7 — The Lab puts players of every league on one axis, so each value goes through the same deviation
 * step as World (lib/scoringV2/deviation): z inside her position and league, read on Opta's worldwide scale. The league
 * coefficient is not applied: the Lab shows the metric, not the score.
 * Groups under 8 players use the spread of their provider in that position. Pure.
 */
import { RATING_METRICS, providerOf } from "../ratingCatalogue.ts";
import { spreadOf, toCommonScale, type Spread } from "./deviation.ts";

const MIN_MINUTES = 450;
const MIN_GROUP = 8;

export interface LabValues {
  rows: [id: string, playerId: string, competitionId: string, teamId: string | null, minutes: number, grupo: string][];
  values: Record<string, (number | null)[]>;
}

const isPct = (key: string) => (RATING_METRICS[key] ? RATING_METRICS[key].kind === "pct" : /_pct(_|$)/.test(key));

export function labCommonScale(ds: LabValues, keys: string[]): Record<string, (number | null)[]> {
  const out: Record<string, (number | null)[]> = {};
  for (const key of keys) {
    const col = ds.values[key];
    if (!col) continue;
    const groups = new Map<string, number[]>();
    const add = (k: string, v: number) => (groups.get(k) || groups.set(k, []).get(k)!).push(v);
    ds.rows.forEach(([, , comp, , minutes, grupo], i) => {
      const v = col[i];
      if (v == null || minutes < MIN_MINUTES) return;
      add(`${grupo}|${comp}`, v);
      add(`${grupo}|@${providerOf(comp)}`, v);
    });
    const spreads = new Map<string, Spread | null>();
    groups.forEach((v, k) => spreads.set(k, spreadOf(v)));
    out[key] = ds.rows.map(([, , comp, , , grupo], i) => {
      const v = col[i];
      if (v == null) return null;
      const own = spreads.get(`${grupo}|${comp}`);
      const from = own && own.n >= MIN_GROUP ? own : spreads.get(`${grupo}|@${providerOf(comp)}`) ?? null;
      const c = toCommonScale(key, v, from, spreads.get(`${grupo}|@opta`) ?? null);
      return c == null ? null : Math.round((isPct(key) ? Math.min(100, Math.max(0, c)) : c) * 1000) / 1000;
    });
  }
  return out;
}
