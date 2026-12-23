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

export interface ClubRow {
  id: string;
  name?: string | null;
  sd_team_id?: string | null;
}
const clean = (s: string | null | undefined) => (s || "").trim().toLowerCase();

/**
 * Every id of a player's current club. One club can be two teams (Opta's and Soccerdonna's, linked by sd_team_id), and
 * current_team_id may point to the reserves ("Real Madrid II") while her club, the one on screen, is the first team.
 * Ceroacero's teams (sd-cz…, Brazil and Argentina) are linked to nothing: those go by name ("Cruzeiro" in "Cruzeiro
 * Belo Horizonte").
 */
export function clubIdsOf(teams: ClubRow[]): (player: { current_team_id?: string | null; fm_team_name?: string | null } | undefined) => Set<string> {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const linked = new Map<string, string[]>();
  const byName = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, id: string) => (m.get(k) || m.set(k, []).get(k)!).push(id);
  for (const t of teams) {
    push(linked, t.sd_team_id || t.id, t.id);
    if (clean(t.name)) push(byName, clean(t.name), t.id);
  }
  const words = (s: string | null | undefined) => new Set(clean(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const loose = teams.filter((t) => t.id.startsWith("sd-cz")).map((t) => ({ id: t.id, words: words(t.name) }));
  const looseOf = new Map<string, string[]>();
  const byWords = (name: string | null | undefined) => {
    const k = clean(name);
    let ids = looseOf.get(k);
    if (!ids) {
      const mine = words(name);
      looseOf.set(k, (ids = loose.filter((t) => t.words.size && mine.size && Array.from(t.words).every((w) => mine.has(w))).map((t) => t.id)));
    }
    return ids;
  };
  return (p) => {
    const start = [...(p?.current_team_id ? [p.current_team_id] : []), ...(byName.get(clean(p?.fm_team_name)) || []), ...byWords(p?.fm_team_name)];
    const out = new Set(start);
    for (const id of start) for (const x of linked.get(byId.get(id)?.sd_team_id || id) || []) out.add(x);
    return out;
  };
}

/**
 * 1. Her current club's league, current season, with the display minimum (180′) or more.
 * 2. Else her latest league season with the minimum: `from: "other"` → "Score from Damallsvenskan 2026 · BK Häcken".
 * 3. Nobody with the minimum: her newest row, `enough: false` → "Not enough minutes".
 * National teams, youth tournaments and international club cups never count. Domestic cups only without a league.
 */
export function pickHeaderRow<T extends Row>(rows: T[], currentTeam: string | null | undefined | ReadonlySet<string>, displayMin = DEFAULT_DISPLAY_MIN, now = Date.now()): HeaderPick<T> {
  const domestic = rows.filter(isDomesticRow);
  const leagues = domestic.filter((r) => !isCupRow(r));
  const pool = leagues.length ? leagues : domestic;
  if (!pool.length) return null;
  const club = typeof currentTeam === "string" ? new Set([currentTeam]) : currentTeam;
  const isCurrent = (r: T) => isCurrentSeason(r.seasons, now) && (!club?.size || club.has(r.team_id || ""));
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
