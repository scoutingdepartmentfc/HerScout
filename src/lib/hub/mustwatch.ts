import { byOrg } from "@/lib/orgScope";
import {
  HubScope,
  orgSettings,
  playersById,
  scopedLeagues,
  scoutsOf,
  seasonResults,
  teamLabel,
  teamsById,
  todayRange,
  watchTargets,
} from "@/lib/hub/server";
import { clubCode, computeStandings, rankMatches, watchScore } from "@/lib/hub/logic";

/**
 * Must-watch today (SPEC_HUB §5): today's matches ranked by targets playing + match level, with the
 * scout assigned to each one (match_assignments) and the Assign popover data.
 */

const initials = (name: string) => {
  const w = name.split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
};

const ACTIVE = ["planned", "done"];

export async function activeAssignments(s: HubScope, matchIds: string[]) {
  if (!matchIds.length) return new Map<string, any>();
  const { data, error } = await byOrg(s.db.from("match_assignments").select("id, match_id, scout_id, mode, status"), s.orgId)
    .in("match_id", matchIds)
    .in("status", ACTIVE);
  if (error) return new Map<string, any>();
  return new Map(((data || []) as any[]).map((a) => [a.match_id, a]));
}

export async function mustWatchTile(s: HubScope) {
  const [range, leagues, settings, targets] = await Promise.all([todayRange(s), scopedLeagues(s), orgSettings(s), watchTargets(s)]);
  const empty = { date: range.start, timezone: range.timezone, matches: [], priorityPlaying: 0, priorityUnassigned: 0 };
  if (!leagues.length) return empty;
  const { data: ms } = await s.db
    .from("matches")
    .select("id, match_date, status, venue_name, week, time_confirmed, competition_id, home_team_id, away_team_id")
    .in("competition_id", leagues.map((l) => l.id))
    .gte("match_date", range.start)
    .lt("match_date", range.end)
    .order("match_date")
    .limit(300);
  const matches = (ms || []) as any[];
  if (!matches.length) return empty;

  // Targets by club (current team)
  const players = await playersById(s.db, targets.map((t) => t.playerId), "id, current_team_id");
  const byTeam = new Map<string, { priority: Set<string>; others: Set<string> }>();
  for (const t of targets) {
    const team = players.get(t.playerId)?.current_team_id;
    if (!team) continue;
    let e = byTeam.get(team);
    if (!e) byTeam.set(team, (e = { priority: new Set(), others: new Set() }));
    (t.priority ? e.priority : e.others).add(t.playerId);
  }
  for (const e of Array.from(byTeam.values())) for (const id of Array.from(e.priority)) e.others.delete(id);

  // Top 6 of each league playing today
  const top6 = new Map<string, Set<string>>();
  for (const lid of Array.from(new Set(matches.map((m) => m.competition_id)))) {
    const res = await seasonResults(s.db, lid);
    const table = computeStandings(res.map((m: any) => ({ homeId: m.home_team_id, awayId: m.away_team_id, homeScore: m.home_score, awayScore: m.away_score })));
    top6.set(lid, new Set(table.slice(0, 6).map((r) => r.teamId)));
  }
  const leagueBy = new Map(leagues.map((l) => [l.id, l]));
  const teams = await teamsById(s.db, matches.flatMap((m) => [m.home_team_id, m.away_team_id]));
  const assignments = await activeAssignments(s, matches.map((m) => m.id));
  const scouts = new Map(((await scoutsOf(s)) as any[]).map((x) => [x.id, x]));

  const rows = matches.map((m) => {
    const h = byTeam.get(m.home_team_id);
    const a = byTeam.get(m.away_team_id);
    const priority = (h?.priority.size || 0) + (a?.priority.size || 0);
    const others = (h?.others.size || 0) + (a?.others.size || 0);
    const league = leagueBy.get(m.competition_id);
    const t6 = top6.get(m.competition_id);
    const bothTop6 = !!t6 && t6.has(m.home_team_id) && t6.has(m.away_team_id);
    const asg = assignments.get(m.id);
    const scout = asg ? scouts.get(asg.scout_id) : null;
    const team = (id: string) => {
      const t = teams.get(id);
      const name = teamLabel(t);
      return { id, name, code: clubCode(name), badgeUrl: t?.badge_url || null };
    };
    return {
      id: m.id,
      date: m.match_date as string,
      timeConfirmed: m.time_confirmed !== false,
      status: m.status,
      venue: m.venue_name || null,
      matchday: m.week || null,
      league: league ? { id: league.id, name: league.name, code: league.code } : null,
      home: team(m.home_team_id),
      away: team(m.away_team_id),
      targets: priority + others,
      priority,
      priorityIds: [...Array.from(h?.priority || []), ...Array.from(a?.priority || [])],
      score: watchScore({ priority, others, leagueTier: league?.tier, bothTop6 }, settings.weights),
      assignment: asg
        ? { id: asg.id, scoutId: asg.scout_id, scoutName: scout?.name || "Scout", initials: initials(scout?.name || "?"), mode: asg.mode }
        : null,
    };
  });
  const ranked = rankMatches(rows);
  const priorityPlaying = new Set(ranked.flatMap((r) => r.priorityIds)).size;
  const priorityUnassigned = new Set(ranked.filter((r) => !r.assignment).flatMap((r) => r.priorityIds)).size;
  return {
    date: range.start,
    timezone: range.timezone,
    priorityPlaying,
    priorityUnassigned,
    matches: ranked.slice(0, s.full ? 30 : 4).map((r, i) => ({ ...r, rank: i + 1 })),
  };
}

/** Assign popover (§5, 12d): the organisation's scouts with today's load. */
export async function assignOptions(s: HubScope, matchId: string) {
  const range = await todayRange(s);
  const [scouts, matchRes] = await Promise.all([
    scoutsOf(s),
    s.db.from("matches").select("id, match_date, home_team_id, away_team_id").eq("id", matchId).maybeSingle(),
  ]);
  const match = matchRes.data;
  const { data: asg } = await byOrg(s.db.from("match_assignments").select("id, match_id, scout_id, mode, status"), s.orgId).in("status", ACTIVE);
  const ids = Array.from(new Set(((asg || []) as any[]).map((a) => a.match_id)));
  const { data: ms } = ids.length
    ? await s.db.from("matches").select("id, match_date, home_team_id, away_team_id").in("id", ids).gte("match_date", range.start).lt("match_date", range.end)
    : { data: [] };
  const todays = new Map(((ms || []) as any[]).map((m) => [m.id, m]));
  const teams = await teamsById(s.db, [...((ms || []) as any[]).flatMap((m) => [m.home_team_id, m.away_team_id])]);
  const label = (m: any) => `${teamLabel(teams.get(m.home_team_id))} – ${teamLabel(teams.get(m.away_team_id))}`;
  const current = ((asg || []) as any[]).find((a) => a.match_id === matchId) || null;
  const at = match ? new Date(match.match_date).getTime() : 0;
  return {
    current: current ? { scoutId: current.scout_id, mode: current.mode } : null,
    scouts: (scouts as any[]).map((sc) => {
      const mine = ((asg || []) as any[]).filter((a) => a.scout_id === sc.id && a.match_id !== matchId && todays.has(a.match_id));
      // Busy = another match within 3 h of this kick-off (live and video both take the slot)
      const clash = mine.find((a) => Math.abs(new Date(todays.get(a.match_id).match_date).getTime() - at) < 3 * 3600e3);
      let load = "Free";
      if (clash) load = `Busy · ${label(todays.get(clash.match_id))}`;
      else if (mine.length) load = `${mine.length} match${mine.length > 1 ? "es" : ""} today · ${mine.map((a) => a.mode).join(", ")}`;
      return { id: sc.id, name: sc.name, initials: initials(sc.name), load, busy: !!clash, baseCity: sc.base_city || null };
    }),
  };
}

const fmtTime = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));

/** Assign / re-assign a match (one active scout per match) and notify the scouts involved. */
export async function assignMatch(s: HubScope, matchId: string, scoutId: string, mode: "video" | "live", assignedBy: string | null) {
  const { data: match } = await s.db.from("matches").select("id, match_date, home_team_id, away_team_id").eq("id", matchId).maybeSingle();
  if (!match) throw new Error("Match not found");
  const { data: scout } = await byOrg(s.db.from("scouts").select("id, name, timezone"), s.orgId).eq("id", scoutId).maybeSingle();
  if (!scout) throw new Error("Scout not found");
  const prev = (await activeAssignments(s, [matchId])).get(matchId);
  const now = new Date().toISOString();
  if (prev) {
    const { error } = await s.db.from("match_assignments").update({ scout_id: scoutId, mode, assigned_by: assignedBy, status: "planned", updated_at: now }).eq("id", prev.id);
    if (error) throw error;
  } else {
    const { error } = await s.db.from("match_assignments").insert({ organization_id: s.orgId, match_id: matchId, scout_id: scoutId, mode, assigned_by: assignedBy, status: "planned" });
    if (error) throw error;
  }
  const teams = await teamsById(s.db, [match.home_team_id, match.away_team_id]);
  const fixture = `${teamLabel(teams.get(match.home_team_id))} – ${teamLabel(teams.get(match.away_team_id))}`;
  const when = `${new Date(match.match_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: scout.timezone || "Europe/Madrid" })} ${fmtTime(match.match_date, scout.timezone || "Europe/Madrid")}`;
  const notes: any[] = [];
  if (!prev || prev.scout_id !== scoutId || prev.mode !== mode)
    notes.push({ organization_id: s.orgId, scout_id: scoutId, kind: "assignment", text: `Assigned: ${fixture} · ${when} · ${mode}`, link: "/hub" });
  if (prev && prev.scout_id !== scoutId)
    notes.push({ organization_id: s.orgId, scout_id: prev.scout_id, kind: "assignment", text: `Unassigned: ${fixture} · ${when}`, link: "/hub" });
  if (notes.length) await s.db.from("notifications").insert(notes);
  return { ok: true };
}

export async function unassignMatch(s: HubScope, matchId: string) {
  const prev = (await activeAssignments(s, [matchId])).get(matchId);
  if (!prev) return { ok: true };
  await s.db.from("match_assignments").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", prev.id);
  const { data: match } = await s.db.from("matches").select("home_team_id, away_team_id, match_date").eq("id", matchId).maybeSingle();
  if (match) {
    const teams = await teamsById(s.db, [match.home_team_id, match.away_team_id]);
    await s.db.from("notifications").insert({
      organization_id: s.orgId,
      scout_id: prev.scout_id,
      kind: "assignment",
      text: `Unassigned: ${teamLabel(teams.get(match.home_team_id))} – ${teamLabel(teams.get(match.away_team_id))}`,
      link: "/hub",
    });
  }
  return { ok: true };
}

/** Bell: the scout's notifications and agenda (assigned matches, next 7 days). */
export async function scoutInbox(db: any, orgId: string | null, scoutId: string | null) {
  if (!scoutId) return { notifications: [], agenda: [], unread: 0 };
  const now = new Date();
  const [nRes, aRes] = await Promise.all([
    db.from("notifications").select("id, kind, text, link, read_at, created_at").eq("scout_id", scoutId).order("created_at", { ascending: false }).limit(15),
    byOrg(db.from("match_assignments").select("id, match_id, mode, status"), orgId).eq("scout_id", scoutId).eq("status", "planned"),
  ]);
  if (nRes.error) return { notifications: [], agenda: [], unread: 0 };
  const ids = ((aRes.data || []) as any[]).map((a) => a.match_id);
  const { data: ms } = ids.length
    ? await db
        .from("matches")
        .select("id, match_date, home_team_id, away_team_id")
        .in("id", ids)
        .gte("match_date", new Date(now.getTime() - 3 * 3600e3).toISOString())
        .lte("match_date", new Date(now.getTime() + 7 * 864e5).toISOString())
        .order("match_date")
    : { data: [] };
  const teams = await teamsById(db, ((ms || []) as any[]).flatMap((m) => [m.home_team_id, m.away_team_id]));
  const modeBy = new Map(((aRes.data || []) as any[]).map((a) => [a.match_id, a.mode]));
  return {
    unread: ((nRes.data || []) as any[]).filter((n) => !n.read_at).length,
    notifications: ((nRes.data || []) as any[]).map((n) => ({ id: n.id, text: n.text, link: n.link, read: !!n.read_at, createdAt: n.created_at })),
    agenda: ((ms || []) as any[]).map((m) => ({
      matchId: m.id,
      date: m.match_date,
      home: teamLabel(teams.get(m.home_team_id)),
      away: teamLabel(teams.get(m.away_team_id)),
      mode: modeBy.get(m.id) || "video",
    })),
  };
}
