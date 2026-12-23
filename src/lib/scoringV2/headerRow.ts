/** Scoring v2 §3.6 — the season and league a player's score comes from, the same everywhere. Pure. */
import { isCupRow, isDomesticRow, type RatingRowLike } from "../internationalCompetitions.ts";
import { isCurrentSeason, type SeasonInfo } from "../currentSeason.ts";

export const DEFAULT_DISPLAY_MIN = 180;

type Row = RatingRowLike & {
  team_id?: string | null;
  season_id?: string | null;
  seasons?: (SeasonInfo & { name?: string | null; start_date?: string | null }) | null;
};

export type HeaderPick<T> =
  | { row: T; from: "current" | "other"; enough: true }
  | { row: T; from: "current" | "other"; enough: false }
  | null;

const mins = (r: Row) => Number(r.minutes_played) || 0;
const start = (r: Row) => String(r.seasons?.start_date || "");

/**
 * 1. Her current club's league, current season, with the display minimum (180′) or more.
 * 2. Else her latest league season with the minimum: `from: "other"` → "Score from Damallsvenskan 2026 · BK Häcken".
 * 3. Nobody with the minimum: her newest row, `enough: false` → "Not enough minutes".
 * National teams, youth tournaments and international club cups never count. Domestic cups only without a league.
 */
export function pickHeaderRow<T extends Row>(rows: T[], currentTeamId: string | null | undefined, displayMin = DEFAULT_DISPLAY_MIN, now = Date.now()): HeaderPick<T> {
  const domestic = rows.filter(isDomesticRow);
  const leagues = domestic.filter((r) => !isCupRow(r));
  const pool = leagues.length ? leagues : domestic;
  if (!pool.length) return null;
  const isCurrent = (r: T) => isCurrentSeason(r.seasons, now) && (!currentTeamId || r.team_id === currentTeamId);
  const newest = (a: T, b: T) =>
    start(b).localeCompare(start(a)) || mins(b) - mins(a) || String(a.competition_id || "").localeCompare(String(b.competition_id || ""));
  const byMinutes = (a: T, b: T) => mins(b) - mins(a) || newest(a, b);

  const enough = pool.filter((r) => mins(r) >= displayMin);
  const mine = enough.filter(isCurrent).sort(byMinutes)[0];
  if (mine) return { row: mine, from: "current", enough: true };
  const latest = [...enough].sort(newest)[0];
  if (latest) return { row: latest, from: "other", enough: true };
  const any = [...pool].sort((a, b) => Number(isCurrent(b)) - Number(isCurrent(a)) || newest(a, b))[0];
  return { row: any, from: isCurrent(any) ? "current" : "other", enough: false };
}

/** Seasons that start in the same year are one group worldwide: 2026 with 2026/2027, 2025 with 2025/2026. */
export function seasonBucket(name: string | null | undefined): string {
  return String(name || "").match(/(?:19|20)\d{2}/)?.[0] ?? String(name || "");
}
