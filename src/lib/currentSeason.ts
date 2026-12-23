import { ratingRow, type RatingRowLike } from "./internationalCompetitions.ts";
/**
 * "Current season" of a player across every competition she plays (domestic league, cups, international club
 * cups, national teams), whatever each one calls it ("2026", "2026/2027").
 *
 * A competition's season is current when it is its active season, unless it ended over CURRENT_SEASON_GRACE_DAYS
 * ago: some leagues no longer downloaded keep an old season marked active (Serie B 2024/25), while 150 days keeps
 * calendar-year leagues (NWSL, Damallsvenskan) current through their winter break.
 */
export const CURRENT_SEASON_GRACE_DAYS = 150;

export interface SeasonInfo {
  is_active?: boolean | null;
  end_date?: string | null;
}

export function isCurrentSeason(season: SeasonInfo | null | undefined, now: number = Date.now()): boolean {
  if (!season?.is_active) return false;
  if (!season.end_date) return true;
  return new Date(season.end_date).getTime() >= now - CURRENT_SEASON_GRACE_DAYS * 24 * 3600 * 1000;
}

/** Minutes-weighted average of `key` over the rows that have it (a 10-minute cup cameo weighs less than a league). */
export function minutesWeighted(rows: any[], key: string): number | null {
  let sum = 0;
  let mins = 0;
  for (const r of rows) {
    const v = r?.[key];
    const m = Number(r?.minutes_played) || 0;
    if (v == null || !Number.isFinite(Number(v)) || m <= 0) continue;
    sum += Number(v) * m;
    mins += m;
  }
  return mins > 0 ? sum / mins : null;
}

const MIN_COMP_RELIABLE = 180;
const MIN_COMP_ANCHOR = 450;

/**
 * Multi-competition rating average: weights each competition by damped minutes (`sqrt(minutes)`) so a
 * Champions League run keeps fair weight alongside a longer league, while ignoring <180' cup cameos when
 * the player already has a >=450' competition in the same scope. Always satisfies min <= avg <= max.
 */
export function competitionWeighted(rows: any[], key: string): number | null {
  const valid = rows.filter((r) => {
    const v = r?.[key];
    const m = Number(r?.minutes_played) || 0;
    return v != null && Number.isFinite(Number(v)) && m > 0;
  });
  if (!valid.length) return null;
  const hasAnchor = valid.some((r) => Number(r.minutes_played) >= MIN_COMP_ANCHOR);
  const filtered = hasAnchor ? valid.filter((r) => Number(r.minutes_played) >= MIN_COMP_RELIABLE) : valid;
  const pool = filtered.length ? filtered : valid;

  let sum = 0;
  let wSum = 0;
  for (const r of pool) {
    const w = Math.sqrt(Number(r.minutes_played));
    sum += Number(r[key]) * w;
    wSum += w;
  }
  return wSum > 0 ? sum / wSum : null;
}

/** SPEC_REPORTS §4.1: from these minutes this season, this season's score; under them, last season's. */
export const MIN_CURRENT_SCORE_MINUTES = 350;
/** "Last season" ended at most this long before now: an older score is no longer shown as hers. */
const LAST_SEASON_MAX_DAYS = CURRENT_SEASON_GRACE_DAYS + 365;

/** Scoring v2: what a stored score adds to its season row (lib/scoringV2/server). Rows without it are v1. */
export interface RowV2 {
  /** Under the display minimum: no score, "Not enough minutes" */
  few: boolean;
  low: boolean;
  incomplete: boolean;
  rank: number | null;
  total: number;
  /** Her score comes from this row; `current` = her current club's league, this season */
  header: boolean;
  current: boolean;
}

/** The row has a rating. In v2 a 0 is a real score and the header row always counts, even without minutes enough. */
export function isRated(r: any, key = "ovr_league"): boolean {
  if (r?.v2) return r.v2.header || r[key] != null;
  return Number(r?.[key]) > 0;
}

type SeasonRow = RatingRowLike & {
  v2?: RowV2 | null;
  seasons?: (SeasonInfo & { name?: string | null; start_date?: string | null }) | null;
};

/**
 * The row a player's rating comes from, the same everywhere (SPEC_REPORTS §4.1):
 * - 350′ or more this season → this season's row;
 * - under 350′ → last season's row (`lastSeason: true`, always shown marked), or this season's if she has no other;
 * - nothing this season nor the last one → null ("No recent data").
 * Among the rows of that season, her domestic league (ratingRow). `rated` = her rated rows, with seasons and competitions.
 */
export function pickScoreSeason<T extends SeasonRow>(
  rated: T[],
  now: number = Date.now()
): { row: T | null; lastSeason: boolean } {
  // Scoring v2 §3.6: chosen once for everybody (lib/scoringV2/headerRow), stored with the scores
  if (rated.some((r) => r.v2)) {
    const row = rated.find((r) => r.v2?.header) ?? null;
    return { row, lastSeason: !!row && !row.v2!.current };
  }
  const current = rated.filter((r) => isCurrentSeason(r.seasons, now));
  const minutes = current.reduce((n, r) => n + (Number(r.minutes_played) || 0), 0);
  if (current.length && minutes >= MIN_CURRENT_SCORE_MINUTES) return { row: ratingRow(current), lastSeason: false };

  const isCurrent = new Set(current);
  // Two seasons starting the same day: the one with most minutes, then by name (never the order the rows arrive in)
  const previous = rated
    .filter((r) => {
      if (isCurrent.has(r)) return false;
      const end = r.seasons?.end_date ? new Date(r.seasons.end_date).getTime() : null;
      return end == null || end >= now - LAST_SEASON_MAX_DAYS * 24 * 3600 * 1000;
    })
    .sort(
      (a, b) =>
        String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")) ||
        (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0) ||
        String(a.seasons?.name || "").localeCompare(String(b.seasons?.name || ""))
    );
  const row = ratingRow(previous.filter((r) => r.seasons?.name === previous[0]?.seasons?.name));
  if (row) return { row, lastSeason: true };
  return { row: ratingRow(current), lastSeason: false };
}

export function seasonRatingRow<T extends SeasonRow>(rated: T[]): T | null {
  return pickScoreSeason(rated).row;
}

/** "2025/2026" → "25/26"; "2026" stays "2026"; a tournament name keeps its own. */
export function shortSeason(name?: string | null): string {
  const m = String(name || "").match(/^(?:20)?(\d{2})\/(?:20)?(\d{2})$/);
  return m ? `${m[1]}/${m[2]}` : name || "";
}
