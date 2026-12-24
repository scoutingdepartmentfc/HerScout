import { NextRequest, NextResponse } from "next/server";
import { normalizeSearchText } from "@/lib/textNormalize";
import { supabaseAdmin } from "@/lib/supabase";
import { isRetired } from "@/lib/utils";
import { INTERNATIONAL_IDS, INTERNATIONAL_REGIONS } from "@/lib/internationalCompetitions";
import { computeRatingTrend, PlayerTrend } from "@/lib/ratingTrend";
import { NO_CLUB_DATA, preferOptaClub } from "@/lib/playerClub";
import { fewMinutesLast, hasFewMinutes, isLowSample } from "@/lib/sampleSize";
import { TeamMatches, fetchPlayedMatches } from "@/lib/teamMatches";
import { leagueId, playerInLeagues } from "@/lib/leagueId";
import { scoreTie } from "@/lib/playerSort";
import { isCurrentSeason, isRated, pickScoreSeason } from "@/lib/currentSeason";
import { scoresTag, v2Scores, withV2 } from "@/lib/scoringV2/server";
import { isDomesticRow, ratingRow } from "@/lib/internationalCompetitions";
import { getLeagueSubPriority } from "@/lib/leagueCountry";
import { fetchSeasonStatsRows, perfilSelect } from "@/lib/seasonStatsRows";
import { playersInvalidatedAt, readPlayersSnapshot, writePlayersSnapshot } from "@/lib/playersSnapshot";
import { encodeRows } from "@/lib/compactRows";
import { coefFor } from "@/lib/positionalScoring";
import { POSITION_GROUPS, knownPosition } from "@/lib/mainPosition";
import { leagueLevelResolver, type LevelResolver } from "@/lib/leagueLevels";
import { loadPlayerValues, valueFieldsOf, type PlayerValues } from "@/lib/marketValueServer";

/** Country shown for international competitions in the league filter (grouped apart from countries) */
const INTERNATIONAL_COUNTRY = "Internacional";
const isInternational = (id?: string | null, country?: string | null) =>
  Boolean((id && INTERNATIONAL_IDS.has(id)) || (country && INTERNATIONAL_REGIONS.has(country)));
// Lowercase, typographic apostrophes → straight, collapsed spaces ("Women’s" == "Women's")

// Jugadoras con ficha de club: de Soccerdonna (sd_id) o, en las ligas que Soccerdonna no tiene (Argentina,
// Brasil...), de ceroacero (cz_id)
const CON_FICHA = "sd_id.not.is.null,cz_id.not.is.null";
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache
const TREND_FROM_DATE = "2026-08-01";
const PAGE = 1000;
const LEVEL_RE = /^L[1-5]$/;
// Formato compacto: textos que se repiten entre jugadoras (van una vez en un diccionario) y campos sin uso en /players
const COMPACT_DICT_KEYS = [
  "country", "position", "grupoDemarcacion", "perfil", "recentSeason", "teamId", "teamName", "badgeUrl",
  "leagueName", "leagueLogoUrl", "leagueCountry", "leagueTier", "leagueLevel", "seasonName", "trend", "preferredFoot", "valueDate",
];
const COMPACT_OMIT = ["isSdClub", "isCurrentSeasonPlayer", "hasRatings", "contractDays"];
// La primera construcción del listado (sin listado guardado) tarda ~15 s
export const maxDuration = 60;

type BaseData = {
  rows: any[];
  teamMatches: TeamMatches;
  leagueCountryByCode: Map<string, string>;
  leagueCountryByName: Map<string, string>;
  leagueLevelByCode: Map<string, string>;
  // v3.9 §2: league level L1–L5 (competitions.tier, set in Administration), by Soccerdonna code and league name
  levelOf: LevelResolver;
  // Estimated and performance values, Bargain thresholds (lib/marketValueServer)
  values: PlayerValues;
  trendByPlayer: Map<string, "up" | "neutral" | "down">;
  last5ByPlayer: Map<string, number[]>;
  // Every player (stats or not): the ones without season stats are listed without ratings
  allPlayers: any[];
  // Players without a current club: club of their latest match, only if played in the last 3 months
  recentTeamByPlayer: Map<string, { id: string; name: string; badge_url: string | null }>;
  // Teams master from teams table for unambiguous team -> league mapping
  teamsMaster: {
    id: string;
    name: string;
    badgeUrl?: string | null;
    leagueName?: string | null;
    sdLeagueCode?: string | null;
    sdTeamId?: string | null;
  }[];
  sdLeagues: {
    code: string;
    name: string;
    country: string | null;
    level: string | null;
    logoUrl: string | null;
    optaCompetitionId: string | null;
  }[];
  incomplete?: boolean;
};

const RECENT_CLUB_MONTHS = 3;

async function fetchRecentTeams(db: any, playerIds: string[]) {
  const out = new Map<string, { id: string; name: string; badge_url: string | null }>();
  if (!playerIds.length) return out;
  const since = new Date();
  since.setMonth(since.getMonth() - RECENT_CLUB_MONTHS);
  const chunks: string[][] = [];
  for (let i = 0; i < playerIds.length; i += 100) chunks.push(playerIds.slice(i, i + 100));
  const res = await Promise.all(
    chunks.map((ids) =>
      db.from("player_match_stats")
        .select("player_id, match_date, teams:team_id ( id, name, badge_url )")
        .in("player_id", ids)
        .gte("match_date", since.toISOString())
        .order("match_date", { ascending: false })
    )
  );
  for (const r of res as any[]) {
    if (r.error) { console.warn("[RECENT_TEAMS]", r.error.message); continue; }
    // Rows come latest first: keep the first club seen per player
    for (const row of r.data || []) if (row.teams && !out.has(row.player_id)) out.set(row.player_id, row.teams);
  }
  return out;
}

// An incomplete list (some players could not be read) must not stay in the CDN or the browser
const NO_STORE = { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store" };

type ProcessedSeason = {
  /** Which scores it was built with (scoresTag); copies of before v2 have none */
  scoring?: string;
  list: any[];
  /** Built while some players could not be read (database overloaded): served, never cached */
  incomplete?: boolean;
  filters: {
    teams: string[];
    teamsDetailed: any[];
    leagues: string[];
    leaguesDetailed: any[];
    seasons: string[];
  };
};

// In-memory caches: raw DB data + fully processed list per season.
// Each request then only filters/sorts in memory.
let baseCache: { timestamp: number; readStartedAt: number; data: BaseData } | null = null;
let baseInflight: Promise<BaseData> | null = null;
const processedCache = new Map<string, { timestamp: number; value: ProcessedSeason }>();
const cacheResetStore = globalThis as { __herscoutPlayersCacheResetAt?: number };

async function fetchTrends(db: any): Promise<{
  trendByPlayer: Map<string, "up" | "neutral" | "down">;
  last5ByPlayer: Map<string, number[]>;
}> {
  const trendByPlayer = new Map<string, "up" | "neutral" | "down">();
  const last5ByPlayer = new Map<string, number[]>();
  try {
    const d = new Date();
    d.setMonth(d.getMonth() - 3);
    const trendFromDate = d.toISOString().split("T")[0];

    // Fetch in parallel chunks ordered by match_date descending so we cover all active players
    const CHUNK_SIZE = 1000;
    const NUM_CHUNKS = 25; // 25,000 most recent scores covers the last 7+ months of football
    const offsets = Array.from({ length: NUM_CHUNKS }, (_, i) => i * CHUNK_SIZE);

    const chunkResults = await Promise.all(
      offsets.map((off) =>
        db
          .from("player_match_scores")
          .select("player_id, score_general, match_date")
          .order("match_date", { ascending: false })
          .order("id") // desempate estable entre páginas (índice idx_pm_scores_date)
          .range(off, off + CHUNK_SIZE - 1)
      )
    );

    const playerMatchesMap = new Map<string, Array<{ date: string; score: number }>>();
    for (const res of chunkResults) {
      if (res.error || !res.data) continue;
      for (const row of res.data) {
        if (row.score_general != null && !isNaN(Number(row.score_general)) && row.match_date) {
          const arr = playerMatchesMap.get(row.player_id) || [];
          arr.push({ date: row.match_date, score: Number(row.score_general) });
          playerMatchesMap.set(row.player_id, arr);
        }
      }
    }

    // Exact replica of the player profile logic (/players/[id]/page.tsx):
    // If player has matches in the last 3 months, use those; otherwise use her most recent up to 8 matches
    for (const [playerId, matches] of Array.from(playerMatchesMap.entries())) {
      if (matches.length === 0) continue;
      matches.sort((a, b) => String(a.date).localeCompare(String(b.date)));

      const recent3m = matches.filter((m) => m.date >= trendFromDate);
      const targetMatches = recent3m.length > 0 ? recent3m : matches.slice(-8);

      if (targetMatches.length > 0) {
        const trend = computeRatingTrend(targetMatches.map((m) => m.score));
        if (trend) trendByPlayer.set(playerId, trend);
      }
      last5ByPlayer.set(playerId, matches.slice(-5).map((m) => Number(m.score.toFixed(2))));
    }
  } catch (trendErr) {
    console.warn("Could not compute player trends:", trendErr);
  }
  return { trendByPlayer, last5ByPlayer };
}

async function loadBaseData(db: any): Promise<BaseData> {
  const now = Date.now();
  const resetAt = cacheResetStore.__herscoutPlayersCacheResetAt ?? 0;
  if (baseCache && baseCache.timestamp >= resetAt && now - baseCache.timestamp < CACHE_TTL_MS) return baseCache.data;
  if (baseInflight) return baseInflight;

  baseInflight = (async () => {
    const readStartedAt = Date.now();
    const STATS_SELECT = `
        id,
        player_id,
        season_id,
        competition_id,
        team_id,
        seasons:season_id ( name, is_active, start_date, end_date ),
        competitions:competition_id ( name, country, logo_url, tier, strength_coef ),
        demarcacion,
        grupo_demarcacion,
        matches_played,
        minutes_played,
        goals_p90,
        assists_p90,
        starter_pct,
        nota_global,
        ovr_league,
        ovr_world,
        nota_ataque,
        nota_construccion,
        nota_defensa,
        nota_balon_parado,
        nota_disponibilidad,
        score_general,
        ${await perfilSelect(db)},
        players:player_id (
          id,
          name,
          match_name,
          first_name,
          last_name,
          country,
          birth_date,
          photo_url,
          fotmob_photo_url,
          primary_position,
          grupo_demarcacion,
          manual_overrides,
          shirt_number,
          height,
          weight,
          preferred_foot,
          market_value,
          market_value_updated_at,
          contract_expires,
          fm_team_name, fm_team_badge_url, current_league_name, current_league_logo_url,
          sd_league_code,
          teams:current_team_id ( id, name, badge_url, league_name, league_logo_url ),
          player_ea_ratings ( pace, physicality )
        )
      `;
    const onlyWithFicha = (q: any) => q.or(CON_FICHA, { referencedTable: "players" });

    // Season stats, sd_leagues, trends, players and teams all run in parallel
    const PLAYER_FIELDS = `id, name, match_name, country, birth_date, photo_url, fotmob_photo_url, primary_position, grupo_demarcacion, manual_overrides,
      shirt_number, height, weight, preferred_foot, market_value, market_value_updated_at, contract_expires,
      fm_team_name, fm_team_badge_url, current_league_name, current_league_logo_url, sd_league_code,
      teams:current_team_id ( id, name, badge_url, league_name, league_logo_url ),
      player_ea_ratings ( pace, physicality )`;
    let playersIncomplete = false;
    const fetchAllPlayers = async () => {
      try {
        const { count, error: cErr } = await db.from("players").select("id", { count: "exact", head: true }).or(CON_FICHA);
        if (cErr) throw cErr;
        const offs: number[] = [];
        for (let from = 0; from < (count || 0); from += PAGE) offs.push(from);

        const fetchPage = async (from: number) => {
          let lastErr: any = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            const { data, error } = await db
              .from("players")
              .select(PLAYER_FIELDS)
              .or(CON_FICHA)
              .order("id")
              .range(from, from + PAGE - 1);
            if (!error) return data || [];
            lastErr = error;
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          }
          throw lastErr;
        };

        // Run in batches of 4 to avoid saturating Postgres connections and hitting statement timeout
        const out: any[] = [];
        for (let i = 0; i < offs.length; i += 4) {
          const pages = await Promise.all(offs.slice(i, i + 4).map(fetchPage));
          for (const p of pages) out.push(...p);
        }
        if ((count || 0) > 0 && out.length < (count || 0) * 0.9) {
          playersIncomplete = true;
        }
        return out;
      } catch (e) {
        console.warn("[FETCH_ALL_PLAYERS] Fallback limited:", e);
        playersIncomplete = true;
        const { data } = await db.from("players").select(PLAYER_FIELDS).or(CON_FICHA).limit(5000);
        return data || [];
      }
    };

    // El club reciente de las jugadoras sin club solo depende de la lista de jugadoras: va encadenado a ella
    // y en paralelo con lo demás (antes esperaba a que terminase todo)
    const allPlayersP = fetchAllPlayers();
    const recentTeamsP = allPlayersP.then((ps) =>
      fetchRecentTeams(db, ps.filter((p: any) => !p.fm_team_name && !p.teams).map((p: any) => p.id))
    );
    const [rows, sdLRes, trendsRes, allPlayers, teamsRes, recentTeamByPlayer, compLevelsRes, playedMatches, values] = await Promise.all([
      fetchSeasonStatsRows(db, STATS_SELECT, onlyWithFicha),
      db.from("sd_leagues").select("code, name, country, level, logo_url, opta_competition_id, enabled"),
      fetchTrends(db).catch(() => ({ trendByPlayer: new Map(), last5ByPlayer: new Map() })),
      allPlayersP,
      db.from("teams").select("id, name, badge_url, league_name, sd_league_code, sd_team_id"),
      recentTeamsP,
      db.from("competitions").select("id, name, tier"),
      fetchPlayedMatches(db),
      loadPlayerValues(true),
    ]);
    const v2 = await v2Scores();
    withV2(rows, v2);
    const teamMatches = new TeamMatches(playedMatches, rows);
    const { trendByPlayer, last5ByPlayer } = trendsRes;
    const levelOf = leagueLevelResolver((compLevelsRes as any)?.data || [], (sdLRes as any)?.data || []);

    const leagueCountryByCode = new Map<string, string>();
    const leagueCountryByName = new Map<string, string>();
    const leagueLevelByCode = new Map<string, string>();
    // A name can belong to several countries ("Women's Super League" = England and Switzerland):
    // those names are left out of the by-name map so the league code decides.
    const ambiguousNames = new Set<string>();
    for (const item of sdLRes?.data || []) {
      if (item.code && item.country) leagueCountryByCode.set(item.code, item.country);
      if (item.code && item.level) leagueLevelByCode.set(item.code, item.level);
      if (!item.name || !item.country) continue;
      const k = item.name.toLowerCase();
      const prev = leagueCountryByName.get(k);
      if (prev && prev !== item.country) ambiguousNames.add(k);
      else leagueCountryByName.set(k, item.country);
    }
    for (const k of Array.from(ambiguousNames)) leagueCountryByName.delete(k);


    const teamsMaster = (teamsRes?.data || []).map((t: any) => ({
      id: t.id,
      name: t.name,
      badgeUrl: t.badge_url || null,
      leagueName: t.league_name || null,
      sdLeagueCode: t.sd_league_code || null,
      sdTeamId: t.sd_team_id || null,
    }));

    const sdLeagues = (sdLRes?.data || [])
      .filter((l: any) => l.enabled !== false)
      .map((l: any) => ({
        code: l.code,
        name: l.name,
        country: l.country || null,
        level: l.level || null,
        logoUrl: l.logo_url || null,
        optaCompetitionId: l.opta_competition_id || null,
      }));

    const data: BaseData = { rows, teamMatches, leagueCountryByCode, leagueCountryByName, leagueLevelByCode, levelOf, values, trendByPlayer, last5ByPlayer, allPlayers, recentTeamByPlayer, teamsMaster, sdLeagues, incomplete: playersIncomplete };
    if (!playersIncomplete) baseCache = { timestamp: Date.now(), readStartedAt, data };
    processedCache.clear();
    return data;
  })();

  try {
    return await baseInflight;
  } finally {
    baseInflight = null;
  }
}

/** Listado completo de una temporada ("all" = todas) con sus filtros: solo depende de los datos base. */
function processSeason(base: BaseData, season: string): ProcessedSeason {
  const { rows, teamMatches, leagueCountryByCode, leagueCountryByName, leagueLevelByCode, levelOf, values, trendByPlayer, last5ByPlayer, allPlayers, recentTeamByPlayer, teamsMaster, sdLeagues } = base;

  const NON_DOMESTIC_LEVELS = new Set([
    "International club cup",
    "National team",
    "Youth national team",
    "National team qualifiers",
    "National team friendlies",
  ]);
  const sdLeagueByCode = new Map(sdLeagues.map((l) => [l.code, l]));
  const sdLeagueByOptaCompId = new Map<string, (typeof sdLeagues)[number]>();
  for (const l of sdLeagues) {
    if (!l.optaCompetitionId || NON_DOMESTIC_LEVELS.has(l.level || "")) continue;
    const prev = sdLeagueByOptaCompId.get(l.optaCompetitionId);
    if (!prev || (l.level === "Tier 1" && prev.level !== "Tier 1")) {
      sdLeagueByOptaCompId.set(l.optaCompetitionId, l);
    }
  }
  const sdTeamById = new Map<string, (typeof teamsMaster)[number]>();
  for (const t of teamsMaster) {
    if (t.id.startsWith("sd-")) sdTeamById.set(t.id, t);
  }
  const sdTeamByOptaId = new Map<string, (typeof teamsMaster)[number]>();
  for (const t of teamsMaster) {
    if (!t.id.startsWith("sd-") && t.sdTeamId) {
      const sd = sdTeamById.get(t.sdTeamId);
      if (sd) sdTeamByOptaId.set(t.id, sd);
    }
  }

  // Extract available season names from all rows for the filter dropdown
  const availableSeasons = Array.from(
    new Set(rows.map((r: any) => r.seasons?.name).filter(Boolean))
  ).sort().reverse();

  // Group rows by player
  const rowsByPlayer = new Map<string, any[]>();
  for (const r of rows) {
    if (!r.players || isRetired(r.players)) continue;
    const arr = rowsByPlayer.get(r.player_id) || [];
    arr.push(r);
    rowsByPlayer.set(r.player_id, arr);
  }

  const list: any[] = [];

  // League filter (15g): which provider the stats of each league come from
  const statsFrom = new Map<string, { OP: number; WY: number }>();
  const intlComps = new Map<string, { name: string; logoUrl: string | null }>();
  {
    // Weighted average (by minutes) of every row in scope: all seasons, or every competition of one season
    // (league + Champions League + cups add up)
    Array.from(rowsByPlayer.entries()).forEach(([playerId, allRows]) => {
      const playerRows = season === "all" ? allRows : allRows.filter((r: any) => r.seasons?.name === season);
      if (!playerRows.length) return;
      // International club competitions she played (filterable as their own "league")
      const competitions = Array.from(
        new Set<string>(
          playerRows
            .filter((r: any) => isInternational(r.competition_id, r.competitions?.country))
            .map((r: any) => r.competitions?.name)
            .filter(Boolean)
        )
      );
      for (const r of playerRows) {
        if (
          r.competitions?.name &&
          isInternational(r.competition_id, r.competitions?.country) &&
          (season !== "all" || isCurrentSeason(r.seasons)) &&
          !intlComps.has(r.competitions.name)
        )
          intlComps.set(r.competitions.name, { name: r.competitions.name, logoUrl: r.competitions.logo_url || null });
      }
      const latestRow = [...playerRows].sort((a, b) =>
        String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")) ||
        (b.minutes_played || 0) - (a.minutes_played || 0)
      )[0];
      const p = preferOptaClub(latestRow.players);

      // Her position (most minutes, or fixed by hand) as saved with the ratings (lib/mainPosition): the one behind
      // ovr_league / ovr_world and the one the profile shows
      const manualPos: string | undefined = p.manual_overrides?.primary_position;
      const mostPlayedPosition: string =
        manualPos || knownPosition(p.primary_position) || latestRow.demarcacion || "Centrocampista";
      const positionRow =
        [...playerRows]
          .filter((r: any) => (r.demarcacion || p.primary_position) === mostPlayedPosition)
          .sort((a, b) => (b.perfil ? 1 : 0) - (a.perfil ? 1 : 0) || (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0))[0] ||
        latestRow;

      const ea = Array.isArray(p.player_ea_ratings) ? p.player_ea_ratings[0] : p.player_ea_ratings;
      const notaFisico = (() => {
        if (ea?.pace != null && ea?.physicality != null) {
          return Math.round(Number(ea.pace) * 0.45 + Number(ea.physicality) * 0.55);
        }
        return ea?.pace != null ? Number(ea.pace) : ea?.physicality != null ? Number(ea.physicality) : null;
      })();

      // Calculate totals over all rows in scope, and keep ratings consistent on the evaluated scope
      // (current season across competitions when season="all", or the selected season).
      let totalMins = 0;
      let totalMatches = 0;
      for (const r of playerRows) {
        totalMins += Number(r.minutes_played) || 0;
        totalMatches += Number(r.matches_played) || 0;
      }

      // Most recent season in scope (all its competitions added up): matches, minutes and goals
      // With every season in scope: the current season of each competition she plays (league + cups +
      // international), whatever each one calls it ("2026" / "2026/2027"); otherwise the latest season's name
      const recentSeason = latestRow.seasons?.name || null;
      const currentRows = season === "all" ? playerRows.filter((r: any) => isCurrentSeason(r.seasons)) : [];
      const recentRows = currentRows.length
        ? currentRows
        : playerRows.filter((r: any) => (r.seasons?.name || null) === recentSeason);
      const recentSum = (k: string) => recentRows.reduce((n: number, r: any) => n + (Number(r[k]) || 0), 0);

      // OVR (v3.9): her domestic league's row of the current season (same as the profile), not an average with
      // the Champions League or national-team games. No rated row this season → her latest rated season.
      const rated = (rows: any[]) => rows.filter((r: any) => isRated(r));
      // Every season in scope = exactly the profile header's row
      const chosen = season === "all" ? null : ratingRow(rated(recentRows));
      const picked = chosen ? { row: chosen, lastSeason: false } : pickScoreSeason(rated(playerRows));
      const scoreRow: any = picked.row;
      const latestNotaGlobal = scoreRow?.ovr_league != null ? Number(scoreRow.ovr_league) : null;
      const latestNotaWorld = scoreRow?.ovr_world != null ? Number(scoreRow.ovr_world) : null;
      const getScopeRating = (k: string) => (scoreRow?.[k] != null && Number.isFinite(Number(scoreRow[k])) ? Number(scoreRow[k]) : null);

      // No current club (Soccerdonna / current_team_id): club of her latest match, only if within the last 3 months
      const fallbackTeam = !p.teams && !p.fm_team_name ? recentTeamByPlayer.get(p.id) || null : null;
      const linkedSdClub = !p.fm_team_name && p.teams?.id ? sdTeamByOptaId.get(p.teams.id) || null : null;
      const teamName = p.fm_team_name || linkedSdClub?.name || p.teams?.name || NO_CLUB_DATA;
      const hasClub = !!(p.fm_team_name || linkedSdClub || p.teams);
      const sdLeagueFromOpta = !p.current_league_name && latestRow.competition_id ? sdLeagueByOptaCompId.get(latestRow.competition_id) || null : null;
      const leagueName = p.current_league_name || sdLeagueFromOpta?.name || (latestRow.v2 ? (scoreRow?.competitions?.name ?? playerRows.find((r: any) => isDomesticRow(r))?.competitions?.name) : latestRow.competitions?.name) || null;
      const isCurrentSeasonPlayer = season !== "all" || currentRows.length > 0 || Boolean(p.current_league_name);
      const sdLevel = p.sd_league_code ? leagueLevelByCode.get(p.sd_league_code) || null : null;
      const subPrio = leagueName ? getLeagueSubPriority(leagueName) : 4;
      const leagueTier = (() => {
        const lvl = (sdLevel || "").toLowerCase();
        if (lvl.includes("1st") || lvl.includes("first") || subPrio === 1) return "1st";
        if (lvl.includes("2nd") || lvl.includes("second") || subPrio === 3) return "2nd";
        if (competitions.length > 0 && !leagueName) return "intl";
        return "other";
      })();
      const leagueCountry =
        (leagueName ? leagueCountryByName.get(leagueName.toLowerCase()) : null) ||
        (leagueName && leagueName === latestRow.competitions?.name ? latestRow.competitions?.country : null) ||
        (p.teams?.country && (!leagueName || p.teams?.league_name === leagueName) ? p.teams.country : null) ||
        (p.sd_league_code ? leagueCountryByCode.get(p.sd_league_code) : null) ||
        (p.teams?.league_name ? leagueCountryByName.get(p.teams.league_name.toLowerCase()) : null) ||
        latestRow.competitions?.country ||
        p.teams?.country ||
        null;

      if (leagueName && latestRow.competition_id) {
        const k = leagueId(leagueName, leagueCountry);
        const n = statsFrom.get(k) || { OP: 0, WY: 0 };
        n[/^wyscout[-_]/i.test(latestRow.competition_id) ? "WY" : "OP"]++;
        statsFrom.set(k, n);
      }

      list.push({
        id: p.id,
        name: p.name,
        matchName: p.match_name || p.name,
        country: p.country,
        birthDate: p.birth_date,
        photoUrl: p.manual_overrides?.photoUrl || p.fotmob_photo_url || p.photo_url,
        position: mostPlayedPosition,
        grupoDemarcacion: POSITION_GROUPS[mostPlayedPosition] || positionRow.grupo_demarcacion || p.grupo_demarcacion || "General",
        positionPending: !!p.manual_overrides?.position_pending,
        perfil: positionRow.perfil || latestRow.perfil || null,
        shirtNumber: p.shirt_number,
        height: p.height,
        weight: p.weight,
        preferredFoot: p.preferred_foot,
        ...valueFieldsOf(values, p),
        contractUntil: p.contract_expires,
        recentSeason,
        recentMatches: recentSum("matches_played"),
        recentMinutes: recentSum("minutes_played"),
        // player_season_stats only stores goals per 90: goals = goals_p90 * minutes / 90 (exact after rounding)
        recentGoals: recentRows.reduce(
          (n: number, r: any) => n + Math.round(((Number(r.goals_p90) || 0) * (Number(r.minutes_played) || 0)) / 90),
          0
        ),
        recentAssists: recentRows.reduce(
          (n: number, r: any) => n + Math.round(((Number(r.assists_p90) || 0) * (Number(r.minutes_played) || 0)) / 90),
          0
        ),
        teamId: p.teams?.id || fallbackTeam?.id,
        teamName,
        isSdClub: !!(p.fm_team_name || linkedSdClub),
        badgeUrl: (p.fm_team_name ? p.fm_team_badge_url : null) || linkedSdClub?.badgeUrl || p.teams?.badge_url || fallbackTeam?.badge_url,
        leagueName,
        leagueLogoUrl: p.current_league_logo_url || sdLeagueFromOpta?.logoUrl || p.teams?.league_logo_url || (leagueName === latestRow.competitions?.name ? latestRow.competitions?.logo_url : null),
        leagueCountry,
        isCurrentSeasonPlayer,
        leagueTier,
        leagueLevel:
          levelOf(p.sd_league_code, leagueName) ||
          (leagueName && leagueName === latestRow.competitions?.name && LEVEL_RE.test(latestRow.competitions?.tier || "")
            ? latestRow.competitions.tier
            : null),
        leagueCoef: latestRow.competitions ? coefFor(latestRow.competitions) : null,
        seasonName: season !== "all" ? season : playerRows.length > 1 ? `All seasons (${playerRows.length})` : playerRows[0]?.seasons?.name || null,
        competitions,
        isAccumulated: playerRows.length > 1,
        minutesPlayed: totalMins,
        matchesPlayed: totalMatches,
        // Set only when the score is last season's (under 350′ this one, SPEC_REPORTS §4.1)
        scoreSeason: picked.lastSeason ? scoreRow?.seasons?.name || null : null,
        currentSeasonMinutes: currentRows.reduce((n: number, r: any) => n + (Number(r.minutes_played) || 0), 0),
        notaGlobal: latestNotaGlobal,
        notaWorld: latestNotaWorld,
        notaAtaque: getScopeRating("nota_ataque"),
        notaConstruccion: getScopeRating("nota_construccion"),
        notaDefensa: getScopeRating("nota_defensa"),
        notaBalonParado: getScopeRating("nota_balon_parado"),
        notaDisponibilidad: getScopeRating("nota_disponibilidad"),
        notaFisico,
        hasRatings: true,
        // the rating's own row decides (97′ in her league = low sample, whatever she played elsewhere)
        // Scoring v2: under the league's reference minimum · under the display minimum (no score) · 30 % of the weight missing
        ...(scoreRow?.v2
          ? { scoreMinutes: Number(scoreRow.minutes_played) || 0, scoreNoMinutes: scoreRow.v2.few, scoreIncomplete: scoreRow.v2.incomplete,
              scoreRank: scoreRow.v2.rank, scoreTotal: scoreRow.v2.total,
              scoreFrom: picked.lastSeason ? [`${scoreRow.competitions?.name || ""} ${scoreRow.seasons?.name || ""}`.trim(), scoreRow.teams?.name].filter(Boolean).join(" · ") : null }
          : {}),
        lowSample: scoreRow?.v2 ? scoreRow.v2.low : !!scoreRow && isLowSample(scoreRow.minutes_played, teamMatches.of(scoreRow), scoreRow.matches_played),
        // order by rating: under 450′ or 3 matches after the rest, whether or not she has the tag
        fewMinutes: scoreRow ? hasFewMinutes(scoreRow.minutes_played, scoreRow.matches_played) : hasFewMinutes(totalMins, totalMatches),
      });
    });
  }

  // Players without season stats (e.g. leagues where Opta has no player data): listed without ratings
  for (const p of allPlayers) {
    if (rowsByPlayer.has(p.id) || isRetired(p)) continue;
    preferOptaClub(p);
    const ea = Array.isArray(p.player_ea_ratings) ? p.player_ea_ratings[0] : p.player_ea_ratings;
    const notaFisico =
      ea?.pace != null && ea?.physicality != null
        ? Math.round(Number(ea.pace) * 0.45 + Number(ea.physicality) * 0.55)
        : ea?.pace != null ? Number(ea.pace) : ea?.physicality != null ? Number(ea.physicality) : null;
    const linkedSdClub = !p.fm_team_name && p.teams?.id ? sdTeamByOptaId.get(p.teams.id) || null : null;
    const teamName = p.fm_team_name || linkedSdClub?.name || p.teams?.name || NO_CLUB_DATA;
    // With a Soccerdonna club, its league is Soccerdonna's: the Opta team's league would put a B-team player
    // who played some first-team matches (EDF Logroño B → Liga F) in the first team's league
    const leagueName = p.current_league_name || (p.fm_team_name ? null : p.teams?.league_name) || null;
    const leagueCountry =
      (leagueName ? leagueCountryByName.get(leagueName.toLowerCase()) : null) ||
      (p.teams?.country && (!leagueName || p.teams?.league_name === leagueName) ? p.teams.country : null) ||
      (p.sd_league_code ? leagueCountryByCode.get(p.sd_league_code) : null) ||
      (p.teams?.league_name ? leagueCountryByName.get(p.teams.league_name.toLowerCase()) : null) ||
      p.teams?.country ||
      null;

    list.push({
      id: p.id,
      name: p.name,
      matchName: p.match_name || p.name,
      country: p.country,
      birthDate: p.birth_date,
      photoUrl: p.manual_overrides?.photoUrl || p.fotmob_photo_url || p.photo_url,
      position: p.primary_position || "Centrocampista",
      grupoDemarcacion: p.grupo_demarcacion || "General",
      shirtNumber: p.shirt_number,
      height: p.height,
      weight: p.weight,
      preferredFoot: p.preferred_foot,
      ...valueFieldsOf(values, p),
      contractUntil: p.contract_expires,
      recentSeason: null,
      recentMatches: null,
      recentMinutes: null,
      recentGoals: null,
      recentAssists: null,
      teamId: p.teams?.id,
      teamName,
      isSdClub: !!(p.fm_team_name || linkedSdClub),
      badgeUrl: (p.fm_team_name ? p.fm_team_badge_url : null) || linkedSdClub?.badgeUrl || p.teams?.badge_url,
      leagueName,
      leagueLogoUrl: p.current_league_logo_url || p.teams?.league_logo_url,
      leagueCountry,
      isCurrentSeasonPlayer: true,
      leagueTier: (() => {
        const lvl = (p.sd_league_code ? leagueLevelByCode.get(p.sd_league_code) || "" : "").toLowerCase();
        const subPrio = leagueName ? getLeagueSubPriority(leagueName) : 4;
        if (lvl.includes("1st") || lvl.includes("first") || subPrio === 1) return "1st";
        if (lvl.includes("2nd") || lvl.includes("second") || subPrio === 3) return "2nd";
        return "other";
      })(),
      leagueLevel:
        levelOf(p.sd_league_code, leagueName),
      seasonName: null,
      competitions: [],
      isAccumulated: false,
      minutesPlayed: 0,
      matchesPlayed: 0,
      notaGlobal: null,
      notaWorld: null,
      notaAtaque: null,
      notaConstruccion: null,
      notaDefensa: null,
      notaBalonParado: null,
      notaDisponibilidad: null,
      notaFisico,
      hasRatings: false,
    });
  }

  // Available filter options: prioritize Soccerdonna (sd_leagues / sd-* teams), then current-season non-Soccerdonna clubs & leagues
  const teamsMap = new Map<string, { name: string; teamId?: string | null; badgeUrl?: string | null; leagueName?: string | null }>();
  const leaguesMap = new Map<string, { id: string; name: string; logoUrl?: string | null; country?: string | null }>();

  // 1. Soccerdonna domestic leagues & clubs first
  for (const l of sdLeagues) {
    if (NON_DOMESTIC_LEVELS.has(l.level || "")) continue;
    const lKey = leagueId(l.name, l.country);
    if (!leaguesMap.has(lKey)) {
      leaguesMap.set(lKey, { id: lKey, name: l.name, logoUrl: l.logoUrl || null, country: l.country || null });
    }
  }
  for (const t of teamsMaster) {
    if (!t.id.startsWith("sd-") || !t.sdLeagueCode) continue;
    const sdLeague = sdLeagueByCode.get(t.sdLeagueCode);
    if (!sdLeague || NON_DOMESTIC_LEVELS.has(sdLeague.level || "")) continue;
    if (!teamsMap.has(t.name)) {
      teamsMap.set(t.name, {
        name: t.name,
        teamId: t.id,
        badgeUrl: t.badgeUrl || null,
        leagueName: sdLeague.name || t.leagueName || null,
      });
    }
  }

  // 2. Remaining Soccerdonna players + current-season non-Soccerdonna clubs & leagues
  for (const p of list) {
    if (p.teamName && p.teamName !== NO_CLUB_DATA && (p.isSdClub || p.isCurrentSeasonPlayer) && !teamsMap.has(p.teamName)) {
      teamsMap.set(p.teamName, {
        name: p.teamName,
        teamId: p.teamId || null,
        badgeUrl: p.badgeUrl || null,
        leagueName: p.leagueName,
      });
    }
    const lKey = leagueId(p.leagueName, p.leagueCountry);
    if (p.leagueName && p.isCurrentSeasonPlayer && !leaguesMap.has(lKey)) {
      leaguesMap.set(lKey, {
        id: lKey,
        name: p.leagueName,
        logoUrl: p.leagueLogoUrl || null,
        country: p.leagueCountry || null,
      });
    }
  }

  // An international cup is listed once, by its bare name (which matches every player in it), not again as "…::Europe"
  const intlNames = new Set(Array.from(intlComps.values()).map((c: any) => c.name));
  for (const [key, l] of Array.from(leaguesMap.entries()) as [string, any][]) if (key !== l.name && intlNames.has(l.name)) leaguesMap.delete(key);
  for (const c of Array.from(intlComps.values())) {
    if (!leaguesMap.has(c.name)) leaguesMap.set(c.name, { id: c.name, name: c.name, logoUrl: c.logoUrl, country: INTERNATIONAL_COUNTRY });
  }

  // Level and provider of every league. A name shared by two countries keeps each one's own level through its code.
  const sdCodeByLeague = new Map(sdLeagues.map((l) => [leagueId(l.name, l.country), l.code]));
  for (const l of Array.from(leaguesMap.values()) as any[]) {
    const n = statsFrom.get(l.id);
    l.level = levelOf(sdCodeByLeague.get(l.id), l.name) || list.find((p) => p.leagueLevel && leagueId(p.leagueName, p.leagueCountry) === l.id)?.leagueLevel || null;
    l.source = l.country === INTERNATIONAL_COUNTRY ? "OP" : n ? (n.WY > n.OP ? "WY" : "OP") : null;
  }

  const availableTeamsList = Array.from(teamsMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  const availableLeaguesList = Array.from(leaguesMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  const availableTeams = availableTeamsList.map((t) => t.name);
  const availableLeagues = availableLeaguesList.map((l) => l.name);

  for (const p of list) {
    p.trend = trendByPlayer.get(p.id) ?? null;
    p.last5Ratings = last5ByPlayer.get(p.id) ?? [];
  }

  return {
    list,
    filters: {
      teams: availableTeams,
      teamsDetailed: availableTeamsList,
      leagues: availableLeagues,
      leaguesDetailed: availableLeaguesList,
      seasons: availableSeasons,
    },
  };
}

// Listado por temporada: memoria de la instancia → listado guardado en Storage → cálculo desde la base de datos
const processedInflight = new Map<string, Promise<ProcessedSeason>>();

/**
 * New scores (pipeline) or an edit on another instance: the copies in this instance's memory stop being valid too,
 * so the list never keeps older ratings than the profile. The mark is read at most every 30 s.
 */
let markReadAt = 0;
async function syncInvalidation() {
  if (Date.now() - markReadAt < 30_000) return;
  markReadAt = Date.now();
  const at = await playersInvalidatedAt().catch(() => 0);
  if (at > (cacheResetStore.__herscoutPlayersCacheResetAt ?? 0)) cacheResetStore.__herscoutPlayersCacheResetAt = at;
}

// Short CDN life and no stale copies: ratings must match the profile, which reads the database
const LIST_CACHE = { "Vercel-CDN-Cache-Control": "max-age=60", "Cache-Control": "private, max-age=30" };

async function getProcessed(db: any, season: string): Promise<ProcessedSeason> {
  await syncInvalidation();
  const resetAt = cacheResetStore.__herscoutPlayersCacheResetAt ?? 0;
  const tag = await scoresTag();
  const hit = processedCache.get(season);
  if (hit && (hit.value.scoring ?? "v1") === tag && hit.timestamp >= resetAt && Date.now() - hit.timestamp < CACHE_TTL_MS) return hit.value;
  const pending = processedInflight.get(season);
  if (pending) return pending;

  const job = (async () => {
    const snap = await readPlayersSnapshot<ProcessedSeason>(season);
    if (snap && (snap.value.scoring ?? "v1") === tag && snap.builtFrom >= resetAt) {
      processedCache.set(season, { timestamp: Date.now(), value: snap.value });
      return snap.value;
    }
    return buildAndStore(db, season);
  })();
  processedInflight.set(season, job);
  try {
    return await job;
  } finally {
    processedInflight.delete(season);
  }
}

let baseTag = "";
/** Calcula el listado desde la base de datos y lo deja guardado para las demás instancias. */
async function buildAndStore(db: any, season: string): Promise<ProcessedSeason> {
  const tag = await scoresTag();
  // Scores changed (new run, or the switch): the rows in memory carry the old ones
  if (baseCache && baseTag !== tag) baseCache = null;
  const base = await loadBaseData(db);
  baseTag = tag;
  const builtFrom = baseCache?.readStartedAt ?? Date.now();
  const value: ProcessedSeason = { ...processSeason(base, season), scoring: tag };
  if (!base.incomplete) {
    processedCache.set(season, { timestamp: Date.now(), value });
    await writePlayersSnapshot(season, value, builtFrom);
    return value;
  }
  return { ...value, incomplete: true };
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const search = url.searchParams.get("search") || "";
  const position = url.searchParams.get("position") || "all";
  const team = url.searchParams.get("team") || "all";
  const teamsParam = url.searchParams.get("teams") || "";
  const league = url.searchParams.get("league") || "all";
  const leaguesParam = url.searchParams.get("leagues") || "";
  const minAgeParam = url.searchParams.get("minAge");
  const maxAgeParam = url.searchParams.get("maxAge");
  const minAge = minAgeParam != null && minAgeParam !== "" ? Number(minAgeParam) : null;
  const maxAge = maxAgeParam != null && maxAgeParam !== "" ? Number(maxAgeParam) : null;
  // season: "all" (accumulated by default) | season name e.g. "2026/2027", "2025/2026"
  const season = url.searchParams.get("season") || "all";
  const minRating = url.searchParams.get("minRating") ? Number(url.searchParams.get("minRating")) : null;
  const minValue = url.searchParams.get("minValue") ? Number(url.searchParams.get("minValue")) : null;
  const maxValue = url.searchParams.get("maxValue") ? Number(url.searchParams.get("maxValue")) : null;
  const minMinutes = url.searchParams.get("minMinutes") ? Number(url.searchParams.get("minMinutes")) : null;
  const maxMinutes = url.searchParams.get("maxMinutes") ? Number(url.searchParams.get("maxMinutes")) : null;
  const minGoals = url.searchParams.get("minGoals") ? Number(url.searchParams.get("minGoals")) : null;
  const maxGoals = url.searchParams.get("maxGoals") ? Number(url.searchParams.get("maxGoals")) : null;
  // ratings: "all" | "rated" | "unrated"
  const ratings = url.searchParams.get("ratings") || "all";
  const sortBy = url.searchParams.get("sortBy") || "nota_global";
  const order = url.searchParams.get("order") === "asc" ? "asc" : "desc";
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Math.max(1, Number(limitParam)) : null;
  const compact = url.searchParams.get("format") === "compact";

  if (!supabaseAdmin) {
    return NextResponse.json({ players: [], filters: { teams: [], leagues: [], seasons: [] } });
  }

  try {
    const db = supabaseAdmin as any;

    const validScores = [
      "nota_global",
      "nota_world",
      "nota_ataque",
      "nota_construccion",
      "nota_defensa",
      "nota_balon_parado",
      "nota_disponibilidad",
      "nota_fisico",
    ];

    const now = Date.now();
    // ?rebuild=1 (lo usa /api/players/warm tras el pipeline): recalcular desde la base de datos y guardarlo
    if (url.searchParams.get("rebuild") === "1") cacheResetStore.__herscoutPlayersCacheResetAt = now;
    const processed = await getProcessed(db, season);

    const evaluatedPeriod = "TREND (LAST 3M)";
    let list = processed.list.slice();

    // Filters
    if (search) {
      const s = normalizeSearchText(search);
      if (s) {
        list = list.filter((p: any) =>
          (p.name && normalizeSearchText(p.name).includes(s)) ||
          (p.matchName && normalizeSearchText(p.matchName).includes(s)) ||
          (p.teamName && normalizeSearchText(p.teamName).includes(s)) ||
          (p.leagueName && normalizeSearchText(p.leagueName).includes(s))
        );
      }
    }

    if (position !== "all") {
      const pos = position.toLowerCase();
      list = list.filter((p: any) => p.position.toLowerCase().includes(pos) || p.grupoDemarcacion.toLowerCase().includes(pos));
    }

    // Teams filter (support multiple comma-separated or single)
    const selectedTeams = teamsParam
      ? teamsParam.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)
      : team !== "all"
        ? [team.trim().toLowerCase()]
        : [];

    if (selectedTeams.length > 0) {
      list = list.filter((p: any) => selectedTeams.includes((p.teamName || "").toLowerCase()));
    }

    // Leagues filter (multiple comma-separated or single): her current league, or an international
    // competition she played (Champions League...)
    const selectedLeagues = (leaguesParam ? leaguesParam.split(",") : league !== "all" ? [league] : [])
      .map((l) => l.trim())
      .filter(Boolean);

    if (selectedLeagues.length > 0) {
      list = list.filter((p: any) => playerInLeagues(selectedLeagues, p.leagueName, p.leagueCountry, p.competitions));
    }

    // Age filter (based on birthDate)
    if (minAge != null || maxAge != null) {
      list = list.filter((p: any) => {
        if (!p.birthDate) return false;
        const playerAge = Math.floor((now - new Date(p.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000));
        if (minAge != null && playerAge < minAge) return false;
        if (maxAge != null && playerAge > maxAge) return false;
        return true;
      });
    }

    if (ratings === "rated") list = list.filter((p: any) => p.hasRatings);
    else if (ratings === "unrated") list = list.filter((p: any) => !p.hasRatings);

    if (minRating != null && !isNaN(minRating)) {
      list = list.filter((p: any) => (p.notaGlobal || 0) >= minRating);
    }
    if (minValue != null && !isNaN(minValue)) {
      list = list.filter((p: any) => (p.marketValue || 0) >= minValue);
    }
    if (maxValue != null && !isNaN(maxValue)) {
      list = list.filter((p: any) => (p.marketValue || 0) <= maxValue);
    }
    if (minMinutes != null && !isNaN(minMinutes)) {
      list = list.filter((p: any) => (p.recentMinutes ?? p.minutesPlayed ?? 0) >= minMinutes);
    }
    if (maxMinutes != null && !isNaN(maxMinutes)) {
      list = list.filter((p: any) => (p.recentMinutes ?? p.minutesPlayed ?? 0) <= maxMinutes);
    }
    if (minGoals != null && !isNaN(minGoals)) {
      list = list.filter((p: any) => (p.recentGoals ?? p.goals ?? 0) >= minGoals);
    }
    if (maxGoals != null && !isNaN(maxGoals)) {
      list = list.filter((p: any) => (p.recentGoals ?? p.goals ?? 0) <= maxGoals);
    }

    // Sorting (nulls last)
    const key: Record<string, string> = {
      nota_global: "notaGlobal",
      nota_world: "notaWorld",
      nota_ataque: "notaAtaque",
      nota_construccion: "notaConstruccion",
      nota_defensa: "notaDefensa",
      nota_balon_parado: "notaBalonParado",
      nota_disponibilidad: "notaDisponibilidad",
      nota_fisico: "notaFisico",
      age: "birthDate",
      market_value: "marketValue",
      contract: "contractDays",
      recent_matches: "recentMatches",
      recent_minutes: "recentMinutes",
      recent_goals: "recentGoals",
    };
    for (const p of list) p.contractDays = p.contractUntil ? Date.parse(p.contractUntil) : null;
    const field = key[key[sortBy] ? sortBy : "nota_global"];
    list.sort((a: any, b: any) => {
      if (sortBy === "age") {
        // Higher birthDate = younger, lower birthDate = older
        const valA = a.birthDate ? new Date(a.birthDate).getTime() : null;
        const valB = b.birthDate ? new Date(b.birthDate).getTime() : null;
        if (valA == null || valB == null) return valA == null ? (valB == null ? 0 : 1) : -1;
        // order 'desc' means highest age (oldest) first -> lowest birthDate
        return order === "desc" ? valA - valB : valB - valA;
      }
      // Ratings: players with few minutes (per-90 rating not reliable) after the rest
      if (sortBy.startsWith("nota_") && sortBy !== "nota_fisico") {
        const ls = fewMinutesLast(a, b);
        if (ls) return ls;
      }
      const valA = a[field];
      const valB = b[field];
      if (valA == null || valB == null) return valA == null ? (valB == null ? 0 : 1) : -1;
      if (valA === valB) return scoreTie(a, b, sortBy, order);
      return order === "asc" ? valA - valB : valB - valA;
    });

    const page = limit ? list.slice(0, limit) : list;
    if (compact) {
      // /players: mismo contenido en formato compacto (lib/compactRows), sin los campos que la página no usa
      return NextResponse.json({
        compact: encodeRows(page, COMPACT_DICT_KEYS, COMPACT_OMIT),
        total: list.length,
        evaluatedPeriod,
        filters: processed.filters,
        ...(processed.incomplete ? { incomplete: true } : {}),
      }, {
        headers: processed.incomplete ? NO_STORE : LIST_CACHE,
      });
    }

    return NextResponse.json({
      players: page,
      total: list.length,
      evaluatedPeriod,
      filters: processed.filters,
      ...(processed.incomplete ? { incomplete: true } : {}),
    }, {
      headers: processed.incomplete ? NO_STORE : LIST_CACHE,
    });
  } catch (err: any) {
    console.error("[API_PLAYERS_ERROR]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
