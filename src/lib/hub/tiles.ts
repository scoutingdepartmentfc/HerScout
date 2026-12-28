import { byOrg } from "@/lib/orgScope";
import { getPositionBadge } from "@/lib/positions";
import {
  HubScope,
  isMissingTable,
  myLeagues,
  playersById,
  scopedLeagues,
  seasonResults,
  teamLabel,
  teamsById,
  visibleWatchlists,
  watchTargets,
} from "@/lib/hub/server";
import {
  clubCode,
  computeStandings,
  dateRange,
  formDeltas,
  FormRow,
  interleave,
  shortName,
  topMovers,
  inBestFormRun,
  inContractWindow,
  leagueCode,
  monthYear,
  teamOfTheWeek,
  totwRound,
  TotwCandidate,
} from "@/lib/hub/logic";

import { hubMoves, MoveClub, MOVES_DAYS_AHEAD, MOVES_DAYS_BACK, sdTeamId, TransferRow } from "@/lib/hub/transfers";

/**
 * The Hub tiles built from existing data (SPEC_HUB §2). Each returns its own JSON so tiles load independently.
 */

const DAY = 864e5;
const posCode = (p: any) => {
  const code = getPositionBadge(p?.primary_position || p?.tm_position_main).code;
  return code === "—" ? "" : code;
};
const displayName = (p: any) => p?.match_name || p?.name || "—";

/** Is a player (via her current club) in the scoped leagues? true when no league filter is set. */
async function leagueFilterFor(s: HubScope) {
  if (!s.leagues) return null;
  const ids = new Set((await scopedLeagues(s)).map((l) => l.id));
  return (team: any) => !!team && ids.has(team.competition_id);
}

// ───────────────────────────── Contracts ─────────────────────────────

/** Players of these leagues whose contract ends within 12 months. */
async function expiringIn(s: HubScope, leagueIds: string[]): Promise<any[]> {
  if (!leagueIds.length) return [];
  const teamIds: string[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await s.db.from("teams").select("id").in("competition_id", leagueIds).order("id").range(off, off + 999);
    if (error) throw error;
    teamIds.push(...((data || []) as any[]).map((t) => t.id));
    if ((data || []).length < 1000) break;
  }
  const from = new Date();
  const to = new Date(from);
  to.setMonth(to.getMonth() + 12);
  const chunks: string[][] = [];
  for (let i = 0; i < teamIds.length; i += 100) chunks.push(teamIds.slice(i, i + 100));
  const read = async (ids: string[]) => {
    const out: any[] = [];
    for (let off = 0; ; off += 1000) {
      const { data, error } = await s.db
        .from("players")
        .select("id, name, match_name, photo_url, current_team_id, contract_expires, primary_position, tm_position_main, market_value")
        .in("current_team_id", ids)
        .gte("contract_expires", from.toISOString().slice(0, 10))
        .lte("contract_expires", to.toISOString().slice(0, 10))
        .order("id")
        .range(off, off + 999);
      if (error) throw error;
      out.push(...(data || []));
      if ((data || []).length < 1000) return out;
    }
  };
  return (await Promise.all(chunks.map(read))).flat();
}

export async function contractsTile(s: HubScope) {
  // Every player of the scoped leagues, the watched ones first; only the watched ones when a watchlist is chosen
  const watched = new Set((await watchTargets(s)).map((t) => t.playerId));
  const onlyWatched = !!s.watchlists;
  const since = new Date(Date.now() - 7 * DAY).toISOString();
  const { data: changes, error } = await s.db
    .from("contract_changes")
    .select("player_id, old_date, new_date, detected_at")
    .gte("detected_at", since)
    .order("detected_at", { ascending: false })
    .limit(1000);
  const players = await playersById(s.db, [...Array.from(watched), ...((changes || []) as any[]).map((c) => c.player_id)]);
  if (!onlyWatched) for (const p of await expiringIn(s, (await scopedLeagues(s)).map((l) => l.id))) players.set(p.id, p);
  const teams = await teamsById(s.db, Array.from(players.values()).map((p) => p.current_team_id));
  const leagueIds = new Set((await scopedLeagues(s)).map((l) => l.id));
  const inScope = (p: any) => {
    const mine = watched.has(p.id);
    if (onlyWatched && !mine) return false;
    return leagueIds.has(teams.get(p.current_team_id)?.competition_id) || (mine && !s.leagues);
  };
  const pool = Array.from(players.values()).filter(inScope);
  const row = (p: any, extra: any) => ({
    playerId: p.id,
    name: displayName(p),
    photoUrl: p.photo_url || null,
    club: teamLabel(teams.get(p.current_team_id)),
    position: posCode(p),
    watched: watched.has(p.id),
    ...extra,
  });
  const expiring = pool
    .filter((p) => inContractWindow(p.contract_expires, 12))
    .sort(
      (a, b) =>
        Number(watched.has(b.id)) - Number(watched.has(a.id)) ||
        String(a.contract_expires).localeCompare(String(b.contract_expires)) ||
        (Number(b.market_value) || 0) - (Number(a.market_value) || 0) ||
        displayName(a).localeCompare(displayName(b)),
    )
    .map((p) => row(p, { date: monthYear(p.contract_expires), kind: "expiring" }));

  let renewed: any[] = [];
  if (!error) {
    const inPool = new Set(pool.map((p) => p.id));
    const seen = new Set<string>();
    for (const c of (changes || []) as any[]) {
      if (seen.has(c.player_id) || !inPool.has(c.player_id) || !c.new_date || (c.old_date && c.new_date <= c.old_date)) continue;
      seen.add(c.player_id);
      renewed.push(row(players.get(c.player_id), { date: monthYear(c.new_date), kind: "renewed" }));
    }
  }
  const n = s.full ? 40 : 5;
  const shownRenewed = renewed.slice(0, s.full ? 20 : Math.min(renewed.length, 2));
  return {
    expiring: expiring.slice(0, Math.max(0, n - shownRenewed.length)),
    renewed: shownRenewed,
    expiringCount: expiring.length,
    renewedCount: renewed.length,
    pendingMigration: !!error && isMissingTable(error),
  };
}

// ───────────────────────────── New reports ─────────────────────────────

export async function reportsTile(s: HubScope) {
  let q = s.db
    .from("scouting_reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(s.full ? 30 : 60);
  if (s.orgId) q = q.eq("organization_id", s.orgId);
  const { data, error } = await q;
  if (error) return { reports: [], weekCount: 0, unread: 0 };
  let rows = (data || []) as any[];
  const players = await playersById(s.db, rows.map((r) => r.player_id));
  const teams = await teamsById(s.db, Array.from(players.values()).map((p) => p.current_team_id));
  const inLeague = await leagueFilterFor(s);
  if (inLeague) rows = rows.filter((r) => inLeague(teams.get(players.get(r.player_id)?.current_team_id)));
  if (s.watchlists) {
    const ids = new Set((await watchTargets(s)).map((t) => t.playerId));
    rows = rows.filter((r) => ids.has(r.player_id));
  }
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString();
  const week = rows.filter((r) => r.created_at >= weekAgo);
  const { data: reads } = await s.db
    .from("report_reads")
    .select("report_id")
    .eq("user_key", s.userKey)
    .in("report_id", rows.map((r) => r.id).slice(0, 300));
  const read = new Set(((reads || []) as any[]).map((r) => r.report_id));
  const mine = (r: any) => s.scoutId && r.scout_id === s.scoutId;
  return {
    weekCount: week.length,
    unread: week.filter((r) => !read.has(r.id) && !mine(r)).length,
    reports: rows.slice(0, s.full ? 30 : 5).map((r) => {
      const p = players.get(r.player_id);
      return {
        id: r.id,
        playerId: r.player_id,
        name: r.player_name || displayName(p),
        photoUrl: p?.photo_url || null,
        club: r.player_club || teamLabel(teams.get(p?.current_team_id)),
        position: posCode({ primary_position: r.primary_position || p?.primary_position }),
        scout: r.scout_name || "",
        createdAt: r.created_at,
        rating: r.rating != null ? Number(r.rating) : null,
        unread: !read.has(r.id) && !mine(r),
      };
    }),
  };
}

/** Mark a report as read by the current user. */
export async function markReportRead(s: HubScope, reportId: string) {
  await s.db.from("report_reads").upsert({ user_key: s.userKey, report_id: reportId, read_at: new Date().toISOString() });
}

// ───────────────────────────── Standings ─────────────────────────────

export async function standingsTable(s: HubScope, leagueId: string) {
  const rows = await seasonResults(s.db, leagueId);
  const table = computeStandings(rows.map((m) => ({ homeId: m.home_team_id, awayId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score })));
  return table;
}

export async function standingsTile(s: HubScope, leagueParam: string | null) {
  const leagues = await scopedLeagues(s);
  const all = await myLeagues(s.db, s.orgId);
  const league = all.find((l) => l.id === leagueParam) || leagues[0] || all[0];
  if (!league) return { leagues: all, league: null, rows: [] };
  const table = await standingsTable(s, league.id);
  const teams = await teamsById(s.db, table.map((r) => r.teamId));
  return {
    leagues: all,
    league,
    rows: table.slice(0, s.full ? 30 : 6).map((r, i) => {
      const t = teams.get(r.teamId);
      return { pos: i + 1, teamId: r.teamId, name: teamLabel(t), badgeUrl: t?.badge_url || null, played: r.played, gd: r.gd, pts: r.pts };
    }),
  };
}

// ───────────────────────────── Match scores (TOTW, ticker, spotted) ─────────────────────────────

export interface ScoreRow extends FormRow {
  matchId: string;
  group: string;
  position: string;
}

const scoresCache = new Map<string, { at: number; rows: ScoreRow[] }>();

/** Per-match ratings (1–10) of the leagues in the last `days`, with minutes and matchday. Cached 30 min. */
export async function recentScores(db: any, leagueIds: string[], days = 75): Promise<ScoreRow[]> {
  const key = `${[...leagueIds].sort().join(",")}|${days}`;
  const hit = scoresCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.rows;
  if (!leagueIds.length) return [];
  const since = new Date(Date.now() - days * DAY).toISOString();
  const raw: any[] = [];
  for (let off = 0; off < 40000; off += 1000) {
    const { data, error } = await db
      .from("player_match_scores")
      .select("player_id, match_id, score_general, match_date, competition_id, demarcacion, grupo_demarcacion")
      .in("competition_id", leagueIds)
      .gte("match_date", since)
      .order("match_date", { ascending: false })
      .order("id")
      .range(off, off + 999);
    if (error || !data?.length) break;
    raw.push(...data);
    if (data.length < 1000) break;
  }
  const matchIds = Array.from(new Set(raw.map((r) => r.match_id)));
  const week = new Map<string, string>();
  const minutes = new Map<string, number>();
  for (let i = 0; i < matchIds.length; i += 100) {
    const chunk = matchIds.slice(i, i + 100);
    const [m, st] = await Promise.all([
      db.from("matches").select("id, week").in("id", chunk),
      db.from("player_match_stats").select("player_id, match_id, minutes_played").in("match_id", chunk).limit(5000),
    ]);
    for (const x of (m.data || []) as any[]) if (x.week) week.set(x.id, String(x.week));
    for (const x of (st.data || []) as any[]) minutes.set(`${x.match_id}|${x.player_id}`, Number(x.minutes_played) || 0);
  }
  const rows: ScoreRow[] = raw.map((r) => ({
    playerId: r.player_id,
    matchId: r.match_id,
    competitionId: r.competition_id,
    matchday: week.get(r.match_id) || String(r.match_date).slice(0, 10),
    date: r.match_date,
    rating: Number(r.score_general),
    minutes: minutes.get(`${r.match_id}|${r.player_id}`) ?? 90,
    group: r.grupo_demarcacion || "",
    position: r.demarcacion || "",
  }));
  scoresCache.set(key, { at: Date.now(), rows });
  return rows;
}

// ───────────────────────────── Team of the week ─────────────────────────────

/** Rows of these matches, in parallel and by pages (the API returns at most 1000 rows per request). */
async function rowsOfMatches(db: any, table: string, cols: string, matchIds: string[]): Promise<any[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < matchIds.length; i += 50) chunks.push(matchIds.slice(i, i + 50));
  const out: any[] = [];
  const worker = async () => {
    for (let ids = chunks.shift(); ids; ids = chunks.shift()) {
      for (let off = 0; ; off += 1000) {
        const { data, error } = await db.from(table).select(cols).in("match_id", ids).order("match_id").order("player_id").range(off, off + 999);
        if (error) throw error;
        out.push(...(data || []));
        if ((data || []).length < 1000) break;
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

/** Latest played matches of some leagues (enough for their last weeks), also from a season already over. */
async function lastResults(db: any, leagueIds: string[]): Promise<any[]> {
  const { data, error } = await db
    .from("matches")
    .select("id, week, match_date")
    .in("competition_id", leagueIds)
    .eq("status", "Played")
    .order("match_date", { ascending: false })
    .limit(Math.min(1000, 60 * leagueIds.length));
  if (error) throw error;
  return (data || []) as any[];
}

/** `only`: the leagues picked in the tile (a country or one competition); null = all the scoped ones. */
export async function totwTile(s: HubScope, only: string[] | null = null) {
  const leagues = (await scopedLeagues(s)).filter((l) => !only || only.includes(l.id));
  const label = leagues.length === 1 ? leagues[0].code : s.leagues || only ? `${leagues.length} LEAGUES` : "ALL LEAGUES";
  const none = { players: [], matchday: null, dates: null, label };
  if (!leagues.length) return none;
  // A picked country or competition may be between seasons: then its last matches, whatever the season
  const played = only ? await lastResults(s.db, leagues.map((l) => l.id)) : (await Promise.all(leagues.map((l) => seasonResults(s.db, l.id)))).flat();
  // … and the three weeks count back from the last one
  const last = only ? Math.max(0, ...played.map((m) => Date.parse(m.match_date) || 0)) : 0;
  const since = new Date((last || Date.now()) - 21 * DAY).toISOString();
  const recent = played.filter((m) => new Date(m.match_date).toISOString() >= since);
  const allScores = await rowsOfMatches(s.db, "player_match_scores", "player_id, match_id, score_general, demarcacion, grupo_demarcacion", recent.map((m) => m.id));
  // Only matches with ratings decide the week: calendar-only leagues would hold it back or push it forward
  const rated = new Set(allScores.map((r) => r.match_id));
  const round = totwRound(
    recent.filter((m) => rated.has(m.id)).map((m) => ({ id: m.id, week: m.week, date: m.match_date })),
    leagues.length === 1,
  );
  if (!round) return none;
  const inRound = new Set(round.ids);
  const scores = allScores.filter((r) => inRound.has(r.match_id));
  const minutes = new Map<string, number>();
  const matchTeams = new Map<string, string>();
  for (const x of await rowsOfMatches(s.db, "player_match_stats", "player_id, match_id, team_id, minutes_played", round.ids)) {
    minutes.set(`${x.match_id}|${x.player_id}`, Number(x.minutes_played) || 0);
    if (x.team_id) matchTeams.set(`${x.match_id}|${x.player_id}`, x.team_id);
  }
  const players = await playersById(s.db, scores.map((r) => r.player_id), "id, name, match_name, current_team_id, fm_team_name, fm_team_badge_url");
  const cands: TotwCandidate[] = scores.map((r) => ({
    playerId: r.player_id,
    name: players.get(r.player_id)?.match_name || shortName(players.get(r.player_id)?.name) || "—",
    teamId: matchTeams.get(`${r.match_id}|${r.player_id}`) || players.get(r.player_id)?.current_team_id || null,
    group: r.grupo_demarcacion || "",
    position: r.demarcacion || "",
    rating: Number(r.score_general),
    minutes: minutes.get(`${r.match_id}|${r.player_id}`) ?? 90,
  }));
  const xi = teamOfTheWeek(cands);
  const xiTeams = await teamsById(
    s.db,
    xi.map((p) => p.teamId || players.get(p.playerId)?.current_team_id)
  );
  return {
    matchday: round.matchday,
    dates: dateRange(round.from, round.to),
    label,
    players: xi.map((p) => {
      const pl = players.get(p.playerId);
      const t = xiTeams.get(p.teamId || pl?.current_team_id);
      const badgeUrl = pl?.fm_team_badge_url || t?.badge_url || null;
      return {
        role: p.role,
        playerId: p.playerId,
        name: p.name,
        badgeUrl,
        clubCode: clubCode(teamLabel(t) || pl?.fm_team_name || ""),
        rating: Math.round(p.rating * 10) / 10,
      };
    }),
  };
}

// ───────────────────────────── Sponda spotted ─────────────────────────────

/** End of the next transfer window: summer → 30 Jun, winter/calendar → 31 Dec (or 31 Jan when in the window). */
function nextWindowEnd(kind: string | null, now = new Date()): Date {
  const y = now.getFullYear();
  if (kind === "winter" || kind === "calendar") {
    const end = new Date(y, 11, 31);
    return now <= end ? end : new Date(y + 1, 11, 31);
  }
  const jun = new Date(y, 5, 30);
  return now <= jun ? jun : new Date(y + 1, 5, 30);
}

export async function spottedTile(s: HubScope) {
  const leagues = await scopedLeagues(s);
  const leagueIds = leagues.map((l) => l.id);
  const { data: teamRows } = leagueIds.length ? await s.db.from("teams").select("id, competition_id").in("competition_id", leagueIds) : { data: [] };
  const teamIds = ((teamRows || []) as any[]).map((t) => t.id);
  const cards: any[] = [];

  // 1. Crossed 80 this week (weekly snapshots of the season rating)
  const monday = (d: Date) => {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
    return x.toISOString().slice(0, 10);
  };
  const thisWeek = monday(new Date());
  const lastWeek = monday(new Date(Date.now() - 7 * DAY));
  const { data: snaps, error: snapErr } = await s.db
    .from("rating_snapshots")
    .select("player_id, week, rating")
    .in("week", [thisWeek, lastWeek])
    .gte("rating", 70)
    .limit(10000);
  if (!snapErr && snaps?.length) {
    const by = new Map<string, { now?: number; prev?: number }>();
    for (const r of snaps as any[]) {
      const e = by.get(r.player_id) || {};
      if (r.week === thisWeek) e.now = Number(r.rating);
      else e.prev = Number(r.rating);
      by.set(r.player_id, e);
    }
    let crossed = Array.from(by.entries()).filter(([, e]) => (e.now ?? 0) >= 80 && e.prev != null && e.prev < 80).map(([id]) => id);
    if (crossed.length) {
      const ps = await playersById(s.db, crossed, "id, name, photo_url, current_team_id");
      if (teamIds.length) crossed = crossed.filter((id) => teamIds.includes(ps.get(id)?.current_team_id));
      if (crossed.length)
        cards.push({ key: "crossed80", value: crossed.length, label: `player${crossed.length === 1 ? "" : "s"} crossed 80 this week`, highlight: true, faces: crossed.slice(0, 4).map((id) => ({ id, photoUrl: ps.get(id)?.photo_url || null })) });
    }
  }

  // 2. Best form run of the season (rolling 3-game average at its best right now), among my watchlist players
  const watched = new Set((await watchTargets(s)).map((t) => t.playerId));
  if (leagueIds.length && watched.size) {
    const rows = await recentScores(s.db, leagueIds);
    const per = new Map<string, ScoreRow[]>();
    for (const r of rows) if (r.minutes >= 45 && watched.has(r.playerId)) per.set(r.playerId, [...(per.get(r.playerId) || []), r]);
    const best = Array.from(per.entries())
      .filter(([, rs]) => inBestFormRun(rs.sort((a, b) => a.date.localeCompare(b.date)).map((r) => r.rating)))
      .map(([id]) => id);
    if (best.length) {
      const ps = await playersById(s.db, best.slice(0, 4), "id, photo_url");
      cards.push({ key: "bestform", value: best.length, label: "in their best form run of the season", faces: best.slice(0, 4).map((id) => ({ id, photoUrl: ps.get(id)?.photo_url || null })) });
    }
  }

  // 3. Free agents next window (contract ends before the end of the next window)
  if (teamIds.length) {
    const { data: comps } = await s.db.from("competitions").select("id, transfer_window").in("id", leagueIds);
    const kinds = ((comps || []) as any[]).map((c) => c.transfer_window);
    const end = nextWindowEnd(kinds.filter(Boolean).length && kinds.every((k) => k === kinds[0]) ? kinds[0] : "summer");
    const today = new Date().toISOString().slice(0, 10);
    let count = 0;
    const faces: any[] = [];
    for (let i = 0; i < teamIds.length; i += 200) {
      const { data, count: c } = await s.db
        .from("players")
        .select("id, photo_url", { count: "exact" })
        .in("current_team_id", teamIds.slice(i, i + 200))
        .gte("contract_expires", today)
        .lte("contract_expires", end.toISOString().slice(0, 10))
        .limit(4);
      count += c || 0;
      for (const p of (data || []) as any[]) if (faces.length < 4) faces.push({ id: p.id, photoUrl: p.photo_url || null });
    }
    if (count) cards.push({ key: "freeagents", value: count, label: "free agents next window", faces });
  }

  // Saved Insight shortcuts (The Lab)
  const { data: sc } = await byOrg(s.db.from("insight_shortcuts").select("id, name, hidden, sort_order"), s.orgId).eq("hidden", false).order("sort_order").limit(8);
  return { cards: cards.slice(0, 3), shortcuts: ((sc || []) as any[]).map((x) => ({ id: x.id, name: x.name })) };
}

// ───────────────────────────── Watchlist activity ─────────────────────────────

export async function activityTile(s: HubScope) {
  const targets = await watchTargets(s);
  if (!targets.length) return { events: [] };
  const itemIds = targets.map((t) => t.itemId);
  const lists = new Map((await visibleWatchlists(s)).map((l) => [l.id, l.name]));
  const byItem = new Map(targets.map((t) => [t.itemId, t]));
  const limit = s.full ? 30 : 4;
  const evs: any[] = [];
  for (let i = 0; i < Math.min(itemIds.length, 2000); i += 300) {
    const { data } = await s.db
      .from("watchlist_events")
      .select("id, item_id, type, payload, scout_id, created_at")
      .in("item_id", itemIds.slice(i, i + 300))
      .neq("type", "note")
      .order("created_at", { ascending: false })
      .limit(limit);
    evs.push(...(data || []));
  }
  const playerIds = Array.from(new Set(targets.map((t) => t.playerId)));
  const { data: moves } = await s.db
    .from("moves")
    .select("id, player_id, to_team_id, to_club_tier, created_at")
    .in("player_id", playerIds.slice(0, 1000))
    .neq("status", "ignored")
    .order("created_at", { ascending: false })
    .limit(limit);

  const players = await playersById(s.db, playerIds, "id, name, match_name, current_team_id");
  const inLeague = await leagueFilterFor(s);
  const teams = await teamsById(s.db, [
    ...Array.from(players.values()).map((p) => p.current_team_id),
    ...((moves || []) as any[]).map((m) => m.to_team_id),
  ]);
  const okPlayer = (pid: string) => !inLeague || inLeague(teams.get(players.get(pid)?.current_team_id));

  // Opponents of rating alerts ("rated 8.4 vs Malmö")
  const ratingMatchIds = evs.map((e) => String(e.payload?.key || "")).filter((k) => k.startsWith("rating:")).map((k) => k.slice(7));
  const { data: rm } = ratingMatchIds.length
    ? await s.db.from("matches").select("id, home_team_id, away_team_id").in("id", ratingMatchIds)
    : { data: [] };
  const mt = await teamsById(s.db, ((rm || []) as any[]).flatMap((m) => [m.home_team_id, m.away_team_id]));
  const mBy = new Map(((rm || []) as any[]).map((m) => [m.id, m]));
  const { data: statuses } = await byOrg(s.db.from("watchlist_statuses").select("id, name"), s.orgId);
  const stName = new Map(((statuses || []) as any[]).map((x) => [x.id, x.name]));
  const { data: scoutRows } = await byOrg(s.db.from("scouts").select("id, name"), s.orgId);
  const scoutName = new Map(((scoutRows || []) as any[]).map((x) => [x.id, x.name]));

  const out: any[] = [];
  for (const e of evs) {
    const t = byItem.get(e.item_id);
    if (!t || !okPlayer(t.playerId)) continue;
    const p = players.get(t.playerId);
    const base = { id: e.id, playerId: t.playerId, name: displayName(p), at: e.created_at, scout: e.scout_id ? scoutName.get(e.scout_id) || null : null };
    const pl = e.payload || {};
    if (e.type === "alert") {
      if (pl.kind === "match_rating") {
        const m: any = mBy.get(String(pl.key).slice(7));
        const own = p?.current_team_id;
        const opp = m ? teamLabel(mt.get(m.home_team_id === own ? m.away_team_id : m.home_team_id)) : null;
        const val = Number(String(pl.text).match(/[\d.]+/)?.[0]);
        out.push({ ...base, icon: "rating", text: opp ? `rated ${val.toFixed(1)} vs ${opp}` : `rated ${val.toFixed(1)}`, rating: Number.isFinite(val) ? val : null });
      } else if (pl.kind === "injury") {
        out.push({ ...base, icon: "injury", text: `injured · ${String(pl.text || "").replace(/^Injury:\s*/i, "").toLowerCase()}`, tag: "OUT", alert: true });
      } else if (pl.kind === "contract") {
        out.push({ ...base, icon: "contract", text: String(pl.text || "contract window").replace(/^Contract/, "contract"), alert: true });
      } else if (pl.kind === "new_report") {
        out.push({ ...base, icon: "report", text: "has a new scouting report" });
      }
    } else if (e.type === "status") {
      out.push({ ...base, icon: "status", text: `moved to ${stName.get(pl.to) || "a new status"}` });
    } else if (e.type === "added") {
      out.push({ ...base, icon: "added", text: `added to ${stName.get(pl.statusId) || lists.get(t.watchlistId) || "a watchlist"}` });
    }
  }
  for (const m of (moves || []) as any[]) {
    if (!okPlayer(m.player_id)) continue;
    out.push({
      id: `move-${m.id}`,
      playerId: m.player_id,
      name: displayName(players.get(m.player_id)),
      at: m.created_at,
      icon: "move",
      text: `moved to ${teamLabel(teams.get(m.to_team_id))}`,
      tier: m.to_club_tier || null,
    });
  }
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { events: out.slice(0, limit) };
}

// ───────────────────────────── Moves ─────────────────────────────

/** Clubs of these Soccerdonna ids with their tier and league; the linked Opta club fills in a missing tier. */
async function moveClubs(db: any, ids: string[]): Promise<Map<string, MoveClub>> {
  const [{ data: leagues }, teams] = await Promise.all([
    db.from("sd_leagues").select("code, opta_competition_id").not("opta_competition_id", "is", null),
    (async () => {
      const rows: any[] = [];
      for (let i = 0; i < ids.length; i += 150) {
        const part = ids.slice(i, i + 150);
        const [own, linked] = await Promise.all([
          db.from("teams").select("id, name, tier, sd_league_code").in("id", part),
          db.from("teams").select("id, name, sd_name, tier, sd_team_id, competition_id").in("sd_team_id", part),
        ]);
        rows.push(...(own.data || []), ...(linked.data || []));
      }
      return rows;
    })(),
  ]);
  const compOf = new Map(((leagues || []) as any[]).map((l) => [l.code, l.opta_competition_id]));
  const out = new Map<string, MoveClub>();
  for (const t of teams.filter((x) => !x.sd_team_id)) out.set(t.id, { name: t.name, tier: t.tier || null, leagueId: compOf.get(t.sd_league_code) || null });
  for (const t of teams.filter((x) => x.sd_team_id)) {
    const c = out.get(t.sd_team_id);
    out.set(t.sd_team_id, {
      name: t.sd_name || c?.name || t.name,
      tier: c?.tier || t.tier || null,
      leagueId: c?.leagueId || t.competition_id || null,
    });
  }
  return out;
}

/** Transfers published by Soccerdonna: the last 30 days and the signed ones of the next two weeks. */
export async function movesTile(s: HubScope) {
  const day = (d: number) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
  const rows: TransferRow[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await s.db
      .from("player_transfers")
      .select("tm_transfer_id, player_id, date, club_from, club_to, club_from_badge_url, club_to_badge_url, loan")
      .gte("date", day(-MOVES_DAYS_BACK))
      .lte("date", day(MOVES_DAYS_AHEAD))
      .order("date", { ascending: false })
      .order("tm_transfer_id")
      .range(off, off + 999);
    if (error) throw error;
    rows.push(...((data || []) as TransferRow[]));
    if ((data || []).length < 1000) break;
  }
  const clubIds = Array.from(new Set(rows.flatMap((r) => [sdTeamId(r.club_from_badge_url), sdTeamId(r.club_to_badge_url)]))).filter(Boolean) as string[];
  const onLoan = Array.from(new Set(rows.filter((r) => r.loan).map((r) => r.player_id)));
  const loanChunks: string[][] = [];
  for (let i = 0; i < onLoan.length; i += 100) loanChunks.push(onLoan.slice(i, i + 100));
  const [clubs, leagues, loans] = await Promise.all([
    moveClubs(s.db, clubIds),
    scopedLeagues(s),
    Promise.all(
      loanChunks.map((ids) =>
        s.db
          .from("player_transfers")
          .select("tm_transfer_id, player_id, date, club_from, club_to, club_from_badge_url, club_to_badge_url, loan")
          .in("player_id", ids)
          .eq("loan", true)
          .limit(1000)
      )
    ),
  ]);
  let moves = hubMoves(rows, clubs, s.leagues || leagues.length ? new Set(leagues.map((l) => l.id)) : null, loans.flatMap((r: any) => r.data || []));
  if (s.watchlists) {
    const w = new Set((await watchTargets(s)).map((t) => t.playerId));
    moves = moves.filter((m) => w.has(m.playerId));
  }
  const shown = moves.slice(0, s.full ? 200 : 5);
  const players = await playersById(s.db, shown.map((m) => m.playerId), "id, name, match_name, photo_url");
  return {
    count: moves.length,
    moves: shown.map((m) => ({
      ...m,
      name: displayName(players.get(m.playerId)),
      photoUrl: players.get(m.playerId)?.photo_url || null,
    })),
  };
}

export { leagueCode };

// ───────────────────────────── Form ticker (§4) ─────────────────────────────

/** Top 10 risers and fallers (last 3 matchdays vs the 3 before) in my leagues, or my watchlists when filtered. */
export async function tickerData(s: HubScope) {
  const leagues = await scopedLeagues(s);
  if (!leagues.length) return { items: [] };
  let rows: FormRow[] = await recentScores(s.db, leagues.map((l) => l.id));
  if (s.watchlists) {
    const w = new Set((await watchTargets(s)).map((t) => t.playerId));
    rows = rows.filter((r) => w.has(r.playerId));
  }
  const { risers, fallers } = topMovers(formDeltas(rows), 10);
  const ids = [...risers, ...fallers].map((d) => d.playerId);
  const players = await playersById(s.db, ids, "id, name, match_name, current_team_id");
  const teams = await teamsById(s.db, Array.from(players.values()).map((p) => p.current_team_id));
  const item = (d: any) => {
    const p = players.get(d.playerId);
    return { playerId: d.playerId, name: shortName(displayName(p)), club: clubCode(teamLabel(teams.get(p?.current_team_id))), rating: d.recent, delta: d.delta };
  };
  return { items: interleave(risers.map(item), fallers.map(item)) };
}
