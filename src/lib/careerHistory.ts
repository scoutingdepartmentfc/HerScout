import { normalizeClubKey } from "./clubTiers.ts";
import { isDomesticRow } from "./internationalCompetitions.ts";
import { shortSeason } from "./currentSeason.ts";

/** One line of players.career_history (pipeline/soccerdonna.py · leer_historial) */
export interface SdCareerRow {
  season: string;
  sd_club_id: number | null;
  club: string;
  comp_code?: string | null;
  comp?: string | null;
  type: "league" | "cup" | "international";
  apps: number;
  goals: number;
  assists: number;
  yellows: number;
  sub_in: number;
  sub_out: number;
  minutes: number;
}

export interface CareerCompRow {
  compName: string;
  isLeague: boolean;
  level?: string | null;
  apps: number;
  minutes: number;
  goals: number;
  assists: number;
  yellows: number | null;
  subIn: number | null;
  subOut: number | null;
  /** Opta rating; null before 25/26 (Soccerdonna has none) */
  rating: number | null;
}

export interface CareerRow extends Omit<CareerCompRow, "compName" | "isLeague"> {
  key: string;
  season: string;
  seasonName: string;
  teamId: string | null;
  teamName: string;
  badgeUrl: string | null;
  leagueName: string | null;
  otherComps: string[];
  comps: CareerCompRow[];
}

const CUP = /\bcup\b|copa|pokal|coupe|coppa|beker|trophy|shield|super ?cup|supercopa|ta[cç]a/i;
/** First year of the season: 2025 for "2025/2026", "25/26" and "2025". */
export function seasonYear(name?: string | null): number {
  const m = String(name || "").match(/(\d{4})|(\d{2})\/\d{2}/);
  return m ? (m[1] ? Number(m[1]) : 2000 + Number(m[2])) : 0;
}

/** Clubs written two ways: "Athletic Bilbao" / "Athletic Club", "Real Socieadad" (sic) / "Real Sociedad"… */
const ALIAS: Record<string, string> = {
  "athletic bilbao": "athletic",
  "real socieadad": "real sociedad",
  "de madrid atletico": "atletico de madrid",
  "atletico madrid": "atletico de madrid",
};
const SPELLING: Record<string, string> = { "Real Socieadad": "Real Sociedad" };
export function careerClubKey(name: string): string {
  const k = normalizeClubKey(name).replace(/\s+/g, " ").trim();
  return ALIAS[k] || k || name.toLowerCase();
}
export const isBTeam = (name: string) => /\s(B|II)$/.test(name.trim());
export const mainClubName = (name: string) => name.trim().replace(/\s(B|II)$/, "");

const shortComp = (name: string) =>
  /champions league/i.test(name) ? "UWCL" : /europa cup/i.test(name) ? "UWEC" : CUP.test(name) ? "Cup" : name;

type Line = CareerCompRow & {
  season: string;
  team: string;
  teamId: string | null;
  badgeUrl: string | null;
};

/** Opta season rows (with seasons, competitions and teams) → one line per season, club and competition. */
export function optaLines(rows: any[], fallbackTeam: { id?: string | null; name?: string | null }): Line[] {
  const out: Line[] = [];
  for (const s of rows) {
    const comp = s.competitions?.name || "Competition";
    // National teams have their own card
    const national =
      /world cup|friendl|qualif|nations league|african? cup|asian cup|gold cup|olympic|women.?s (euro|championship)|u-?\d{2}\b/i.test(comp);
    if (national && !/champions league|europa cup/i.test(comp)) continue;
    const mins = Number(s.minutes_played) || 0;
    out.push({
      season: s.seasons?.name || "",
      team: s.teams?.sd_name || s.teams?.name || fallbackTeam.name || "Club",
      teamId: s.team_id || s.teams?.id || fallbackTeam.id || null,
      badgeUrl: s.teams?.badge_url || null,
      compName: comp,
      isLeague: isDomesticRow(s) && !CUP.test(comp),
      level: /^L\d/i.test(s.competitions?.tier || "") ? s.competitions.tier : null,
      apps: Number(s.matches_played) || 0,
      minutes: mins,
      goals: Number(s.goals) || 0,
      assists: Number(s.assists) || 0,
      yellows: s.yellowCards != null ? Number(s.yellowCards) : null,
      subIn: s.starts != null ? Math.max(0, (Number(s.matches_played) || 0) - Number(s.starts)) : null,
      subOut: null,
      rating: s.avgMatchRating != null && mins > 0 ? Number(s.avgMatchRating) : null,
    });
  }
  return out;
}

const sdLines = (rows: SdCareerRow[]): Line[] =>
  rows.map((r) => ({
    season: r.season,
    team: SPELLING[r.club] || r.club,
    teamId: null,
    badgeUrl: r.sd_club_id ? `https://www.soccerdonna.de/static/bilder_sd/wappen/${r.sd_club_id}.png` : null,
    compName: r.comp || "—",
    isLeague: r.type === "league",
    level: null,
    apps: r.apps,
    minutes: r.minutes,
    goals: r.goals,
    assists: r.assists,
    yellows: r.yellows,
    subIn: r.sub_in,
    subOut: r.sub_out,
    rating: null,
  }));

const addN = (a: number | null, b: number | null) => (a == null && b == null ? null : (a || 0) + (b || 0));

function merge<T extends CareerCompRow>(lines: T[]) {
  let rt = 0;
  let rtMin = 0;
  const t = { apps: 0, minutes: 0, goals: 0, assists: 0, yellows: null as number | null, subIn: null as number | null, subOut: null as number | null };
  for (const l of lines) {
    t.apps += l.apps;
    t.minutes += l.minutes;
    t.goals += l.goals;
    t.assists += l.assists;
    t.yellows = addN(t.yellows, l.yellows);
    t.subIn = addN(t.subIn, l.subIn);
    t.subOut = addN(t.subOut, l.subOut);
    if (l.rating != null && l.minutes > 0) {
      rt += l.rating * l.minutes;
      rtMin += l.minutes;
    }
  }
  return { ...t, rating: rtMin > 0 ? rt / rtMin : null };
}

/**
 * Career card rows (SPEC_REPORTS §4.2), newest first, one per season and club.
 * Opta wins for the seasons and clubs it has; Soccerdonna fills every other one (no rating) and, on the shared
 * ones, only the "subbed out" that Opta rows do not store.
 * scope "league": league lines only, with the other competitions as tags; "all": everything added up.
 */
export function buildCareer(
  opta: Line[],
  sd: SdCareerRow[] | null | undefined,
  scope: "league" | "all"
): CareerRow[] {
  const id = (l: Line) => `${seasonYear(l.season)}|${careerClubKey(l.team)}`;
  const groups = new Map<string, Line[]>();
  for (const l of opta) groups.set(id(l), [...(groups.get(id(l)) || []), l]);
  const fromOpta = new Set(groups.keys());
  const sdRows = sdLines(sd || []);
  for (const l of sdRows) {
    const k = id(l);
    if (!fromOpta.has(k)) {
      groups.set(k, [...(groups.get(k) || []), l]);
      continue;
    }
    const own = groups.get(k)!;
    const same = own.find((o) => o.isLeague && l.isLeague);
    if (same && same.subOut == null) same.subOut = l.subOut;
    // A competition Opta does not cover (a national cup) still counts
    else if (!l.isLeague && !own.some((o) => !o.isLeague && shortComp(o.compName) === shortComp(l.compName))) own.push(l);
  }

  const out: CareerRow[] = [];
  for (const [key, lines] of Array.from(groups.entries())) {
    const league = lines.filter((l) => l.isLeague);
    const others = lines.filter((l) => !l.isLeague);
    const used = scope === "league" ? league : lines;
    if (!used.length) continue;
    const main = [...league].sort((a, b) => b.minutes - a.minutes)[0] || used[0];
    const tags = new Map<string, number>();
    for (const o of others) tags.set(shortComp(o.compName), (tags.get(shortComp(o.compName)) || 0) + o.apps);
    out.push({
      key,
      season: main.season,
      seasonName: shortSeason(main.season),
      teamId: main.teamId,
      teamName: main.team,
      badgeUrl: main.badgeUrl,
      leagueName: league.length ? main.compName : null,
      level: main.level,
      ...merge(used),
      otherComps: scope === "league" ? Array.from(tags, ([n, a]) => `+${n} ${a}`) : [],
      comps: lines.map(({ season: _s, team: _t, teamId: _i, badgeUrl: _b, ...c }) => c),
    });
  }
  return out.sort((a, b) => seasonYear(b.season) - seasonYear(a.season) || 0);
}

export interface CareerClub {
  key: string;
  teamId: string | null;
  teamName: string;
  badgeUrl: string | null;
  span: string;
  level: string | null;
  inclB: boolean;
  isCurrent: boolean;
  apps: number;
  goals: number;
  rating: number | null;
}

/** Summary: each club once, oldest first; a B team is merged with its club ("incl. B"). */
export function buildCareerClubs(rows: CareerRow[], currentTeam?: string | null): CareerClub[] {
  const byClub = new Map<string, CareerRow[]>();
  for (const r of [...rows].reverse()) {
    const k = careerClubKey(mainClubName(r.teamName));
    byClub.set(k, [...(byClub.get(k) || []), r]);
  }
  const currentKey = currentTeam ? careerClubKey(mainClubName(currentTeam)) : null;
  return Array.from(byClub.entries()).map(([key, list]) => {
    const first = list.find((r) => !isBTeam(r.teamName)) || list[0];
    const last = list[list.length - 1];
    const isCurrent = key === currentKey;
    const from = list[0].seasonName;
    const m = merge(list.map((r) => ({ ...r, compName: "", isLeague: true })));
    return {
      key,
      teamId: list.find((r) => r.teamId)?.teamId || null,
      teamName: mainClubName(first.teamName),
      badgeUrl: first.badgeUrl,
      span: isCurrent ? `${from} – now` : from === last.seasonName ? from : `${from} – ${last.seasonName}`,
      level: last.level || null,
      inclB: list.some((r) => isBTeam(r.teamName)),
      isCurrent,
      apps: m.apps,
      goals: m.goals,
      rating: m.rating,
    };
  });
}

export const careerTotals = (rows: CareerRow[]) => merge(rows.map((r) => ({ ...r, compName: "", isLeague: true })));
