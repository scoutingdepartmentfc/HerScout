import { NextRequest, NextResponse } from "next/server";
import {
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";
import { fetchSeasonStatsRows } from "@/lib/seasonStatsRows";
import { isRated, seasonRatingRow } from "@/lib/currentSeason";

export const runtime = "nodejs";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return (n + (s[(v - 20) % 10] || s[v] || s[0])).toUpperCase();
}

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ error: "No club linked" }, { status: 400 });
  }

  const { db, clubId } = session;
  const { allTeamIds } = await resolveClubTeamIds(db, clubId);
  const requestedTeamId = new URL(req.url).searchParams.get("teamId") || null;

  // 1. Next match (to resolve default rival)
  const nowIso = new Date().toISOString();
  const { data: nextMatches } = await db
    .from("matches")
    .select(
      `id, match_date, status, week, venue_name, competition_id,
       competitions(id, name),
       home_team:teams!home_team_id(id, name, short_name, badge_url),
       away_team:teams!away_team_id(id, name, short_name, badge_url)`
    )
    .or(`home_team_id.in.(${allTeamIds.join(",")}),away_team_id.in.(${allTeamIds.join(",")})`)
    .gte("match_date", nowIso)
    .order("match_date", { ascending: true })
    .limit(1);

  const nextMatch = nextMatches?.[0] || null;
  let rivalId = requestedTeamId;
  if (!rivalId && nextMatch) {
    const isHome = allTeamIds.includes(nextMatch.home_team?.id);
    rivalId = isHome ? nextMatch.away_team?.id : nextMatch.home_team?.id;
  }

  // Also load league teams for "Change team" dropdown
  const { team: ownTeam } = await resolveClubTeamIds(db, clubId);
  const compId = nextMatch?.competition_id || ownTeam?.competition_id || null;
  let leagueTeams: any[] = [];
  if (compId) {
    const { data: lt } = await db
      .from("teams")
      .select("id, name, short_name, badge_url")
      .eq("competition_id", compId)
      .order("name");
    leagueTeams = (lt || []).filter((t: any) => !allTeamIds.includes(t.id));
  }

  if (!rivalId) {
    return NextResponse.json({ rival: null, leagueTeams });
  }

  const { team: rivalTeam, allTeamIds: rivalIds } = await resolveClubTeamIds(db, rivalId);
  if (!rivalTeam) {
    return NextResponse.json({ rival: null, leagueTeams });
  }

  const rivalCompId = rivalTeam.competition_id || compId;
  let compName = rivalTeam.league_name || null;
  let activeSeasonId: string | null = null;
  let position: number | null = null;
  let points: number | null = null;

  if (rivalCompId) {
    const [cRes, sRes] = await Promise.all([
      db.from("competitions").select("id, name").eq("id", rivalCompId).maybeSingle(),
      db
        .from("seasons")
        .select("id, name, is_active, start_date")
        .eq("competition_id", rivalCompId)
        .order("start_date", { ascending: false })
        .limit(3),
    ]);
    if (cRes.data?.name) compName = cRes.data.name;
    const activeSeason = (sRes.data || []).find((s: any) => s.is_active) || sRes.data?.[0] || null;
    activeSeasonId = activeSeason?.id || null;

    if (activeSeasonId) {
      const { data: lm } = await db
        .from("matches")
        .select("home_team_id, away_team_id, home_score, away_score")
        .eq("competition_id", rivalCompId)
        .eq("season_id", activeSeasonId)
        .eq("status", "Played");
      if (lm?.length) {
        const tbl = new Map<string, { pts: number; gd: number; gf: number }>();
        const add = (tid: string, pts: number, gf: number, ga: number) => {
          const c = tbl.get(tid) || { pts: 0, gd: 0, gf: 0 };
          c.pts += pts;
          c.gd += gf - ga;
          c.gf += gf;
          tbl.set(tid, c);
        };
        for (const m of lm) {
          const hs = Number(m.home_score ?? 0);
          const as = Number(m.away_score ?? 0);
          if (hs > as) {
            add(m.home_team_id, 3, hs, as);
            add(m.away_team_id, 0, as, hs);
          } else if (as > hs) {
            add(m.home_team_id, 0, hs, as);
            add(m.away_team_id, 3, as, hs);
          } else {
            add(m.home_team_id, 1, hs, as);
            add(m.away_team_id, 1, as, hs);
          }
        }
        const sorted = Array.from(tbl.entries()).sort(
          (a, b) => b[1].pts - a[1].pts || b[1].gd - a[1].gd || b[1].gf - a[1].gf
        );
        const idx = sorted.findIndex(([tid]) => rivalIds.includes(tid));
        if (idx >= 0) {
          position = idx + 1;
          points = sorted[idx][1].pts;
        }
      }
    }
  }

  // 2. Last 5 matches for Probable XI (from player_match_stats starters)
  const { data: recentPlayed } = await db
    .from("matches")
    .select("id, match_date, home_team_id, away_team_id")
    .or(`home_team_id.in.(${rivalIds.join(",")}),away_team_id.in.(${rivalIds.join(",")})`)
    .eq("status", "Played")
    .order("match_date", { ascending: false })
    .limit(5);

  const last5Ids = (recentPlayed || []).map((m: any) => m.id);
  const { data: pmsRows } = last5Ids.length
    ? await db
        .from("player_match_stats")
        .select("match_id, player_id, formation, slot, demarcacion, is_starter")
        .in("match_id", last5Ids)
        .in("team_id", rivalIds)
        .eq("is_starter", true)
    : { data: [] };

  // Most frequent formation
  const formCounts = new Map<string, number>();
  for (const r of pmsRows || []) {
    if (r.formation) formCounts.set(r.formation, (formCounts.get(r.formation) || 0) + 1);
  }
  const formation =
    Array.from(formCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "4-3-3";

  // Pick top 11 starters by appearance count & slot
  const bySlot = new Map<number, Map<string, { count: number; pos: string }>>();
  const playerAppearances = new Map<string, { count: number; pos: string; slot: number }>();
  for (const r of pmsRows || []) {
    const slot = Number(r.slot || 0);
    if (!bySlot.has(slot)) bySlot.set(slot, new Map());
    const sm = bySlot.get(slot)!;
    const prev = sm.get(r.player_id) || { count: 0, pos: r.demarcacion || "CM" };
    prev.count++;
    sm.set(r.player_id, prev);

    const pa = playerAppearances.get(r.player_id) || { count: 0, pos: r.demarcacion || "CM", slot };
    pa.count++;
    playerAppearances.set(r.player_id, pa);
  }

  const chosenIds: string[] = [];
  const xiEntries: { playerId: string; pos: string; slot: number }[] = [];
  for (const [slot, sm] of Array.from(bySlot.entries()).sort((a, b) => a[0] - b[0])) {
    const pick = Array.from(sm.entries())
      .filter(([pid]) => !chosenIds.includes(pid))
      .sort((a, b) => b[1].count - a[1].count)[0];
    if (pick && xiEntries.length < 11) {
      chosenIds.push(pick[0]);
      xiEntries.push({ playerId: pick[0], pos: pick[1].pos, slot });
    }
  }
  if (xiEntries.length < 11) {
    for (const [pid, info] of Array.from(playerAppearances.entries()).sort((a, b) => b[1].count - a[1].count)) {
      if (xiEntries.length >= 11) break;
      if (!chosenIds.includes(pid)) {
        chosenIds.push(pid);
        xiEntries.push({ playerId: pid, pos: info.pos, slot: info.slot });
      }
    }
  }

  // 3. Load rival squad players & season stats (for Probable XI scores, Key players, Missing, and Team style)
  const { data: rivalPlayers } = await db
    .from("players")
    .select("id, name, match_name, photo_url, fotmob_photo_url, primary_position")
    .in("current_team_id", rivalIds);

  const allRivalPlayerIds = Array.from(
    new Set<string>([...chosenIds, ...(rivalPlayers || []).map((p: any) => p.id)])
  );

  const [rivalSeasonRows, injuriesRes] = await Promise.all([
    allRivalPlayerIds.length
      ? fetchSeasonStatsRows(
          db,
          "id, player_id, team_id, competition_id, demarcacion, nota_global:ovr_league, minutes_played, goals, assists, aerials_pct, recoveries_p90, passes_pct, seasons(name, start_date, is_active, end_date), competitions(name)",
          (q) => q.in("player_id", allRivalPlayerIds)
        )
      : Promise.resolve([]),
    allRivalPlayerIds.length
      ? db
          .from("player_injuries")
          .select("player_id, injury, until_date")
          .in("player_id", allRivalPlayerIds)
          .is("until_date", null)
      : Promise.resolve({ data: [] }),
  ]);

  const pMap = new Map<string, any>((rivalPlayers || []).map((p: any) => [p.id, p]));
  const statsByPlayer = new Map<string, any[]>();
  for (const r of rivalSeasonRows || []) {
    statsByPlayer.set(r.player_id, [...(statsByPlayer.get(r.player_id) || []), r]);
  }
  const scoreOf = (pid: string) => {
    const rows = statsByPlayer.get(pid) || [];
    const best = seasonRatingRow(rows.filter((r) => isRated(r, "nota_global"))) || rows[0];
    return best ? { score: best.nota_global != null ? Math.round(Number(best.nota_global)) : null, row: best } : { score: null, row: null };
  };

  const probableXI = xiEntries.map((e) => {
    const p = pMap.get(e.playerId);
    const { score } = scoreOf(e.playerId);
    return {
      id: e.playerId,
      name: p?.match_name || p?.name || "Player",
      photoUrl: p?.fotmob_photo_url || p?.photo_url || null,
      pos: e.pos || p?.primary_position || "CM",
      slot: e.slot,
      score,
    };
  });

  const missing = (injuriesRes.data || []).slice(0, 4).map((inj: any) => {
    const p = pMap.get(inj.player_id);
    return `${p?.match_name || p?.name || "Player"} (${p?.primary_position || ""}) injured`;
  });

  const keyPlayers = (rivalPlayers || [])
    .map((p: any) => {
      const { score, row } = scoreOf(p.id);
      const ctxParts: string[] = [];
      if (row?.goals) ctxParts.push(`${row.goals} goals`);
      if (row?.assists) ctxParts.push(`${row.assists} assists`);
      if (row?.aerials_pct) ctxParts.push(`aerials ${Math.round(row.aerials_pct)}%`);
      return {
        id: p.id,
        name: p.match_name || p.name,
        photoUrl: p.fotmob_photo_url || p.photo_url || null,
        pos: p.primary_position || "—",
        score,
        context: ctxParts.slice(0, 2).join(" · ") || "Key contributor",
      };
    })
    .filter((p: any) => p.score != null)
    .sort((a: any, b: any) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 3);

  // 4. How they play vs the league (aggregate available metrics across league teams)
  const howTheyPlay: {
    key: string;
    label: string;
    value: string;
    rank: string | null;
    rankNum: number | null;
    pctOfBar: number;
    avgPctOfBar: number;
    available: boolean;
  }[] = [];

  if (rivalCompId && activeSeasonId) {
    const { data: compStats } = await db
      .from("player_season_stats")
      .select("team_id, minutes_played, xg_p90, passes_pct, recoveries_p90")
      .eq("competition_id", rivalCompId)
      .eq("season_id", activeSeasonId);

    if (compStats?.length) {
      const byTeam = new Map<string, { mins: number; passSum: number; recSum: number; xgSum: number }>();
      for (const r of compStats) {
        const m = Number(r.minutes_played || 0);
        if (m <= 0) continue;
        const cur = byTeam.get(r.team_id) || { mins: 0, passSum: 0, recSum: 0, xgSum: 0 };
        cur.mins += m;
        cur.passSum += Number(r.passes_pct || 0) * m;
        cur.recSum += Number(r.recoveries_p90 || 0) * (m / 90);
        cur.xgSum += Number(r.xg_p90 || 0) * (m / 90);
        byTeam.set(r.team_id, cur);
      }

      const teamEntries = Array.from(byTeam.entries()).filter(([, v]) => v.mins > 0);
      const rankMetric = (
        key: string,
        label: string,
        getter: (v: { mins: number; passSum: number; recSum: number; xgSum: number }) => number,
        format: (val: number) => string,
        higherIsBetter = true
      ) => {
        const vals = teamEntries.map(([tid, v]) => ({ tid, val: getter(v) }));
        vals.sort((a, b) => (higherIsBetter ? b.val - a.val : a.val - b.val));
        const idx = vals.findIndex((x) => rivalIds.includes(x.tid));
        const rivalVal = idx >= 0 ? vals[idx].val : null;
        const avg = vals.reduce((s, x) => s + x.val, 0) / Math.max(1, vals.length);
        const max = Math.max(...vals.map((x) => x.val), 1e-6);
        howTheyPlay.push({
          key,
          label,
          value: rivalVal != null ? format(rivalVal) : "—",
          rank: idx >= 0 ? ordinal(idx + 1) : null,
          rankNum: idx >= 0 ? idx + 1 : null,
          pctOfBar: rivalVal != null ? Math.min(100, Math.round((rivalVal / max) * 100)) : 0,
          avgPctOfBar: Math.min(100, Math.round((avg / max) * 100)),
          available: rivalVal != null,
        });
      };

      rankMetric("pass_pct", "PASSING ACCURACY", (v) => v.passSum / v.mins, (x) => `${x.toFixed(1)}%`);
      rankMetric("recoveries", "RECOVERIES / 90", (v) => (v.recSum / v.mins) * 90 * 11, (x) => x.toFixed(1));
      rankMetric("xg", "TEAM XG / 90", (v) => (v.xgSum / v.mins) * 90 * 11, (x) => x.toFixed(2));
    }
  }

  // Explicitly list unavailable provider metrics from SPEC §3
  const missingLabels = [
    ["possession", "POSSESSION"],
    ["directness", "DIRECTNESS"],
    ["ppda", "PRESSING · PPDA"],
    ["def_line", "DEFENSIVE LINE"],
    ["crosses", "CROSSES / 90"],
    ["set_piece_xg", "SET-PIECE XG / 90"],
    ["counters", "COUNTERS / 90"],
  ];
  for (const [k, label] of missingLabels) {
    if (!howTheyPlay.some((m) => m.key === k)) {
      howTheyPlay.push({
        key: k,
        label,
        value: "—",
        rank: null,
        rankNum: null,
        pctOfBar: 0,
        avgPctOfBar: 50,
        available: false,
      });
    }
  }

  const ranked = howTheyPlay.filter((m) => m.rankNum != null).sort((a, b) => (a.rankNum ?? 99) - (b.rankNum ?? 99));
  const strengths = ranked.slice(0, 3).map((m) => m.label);
  const weaknesses = ranked.slice(-3).reverse().map((m) => m.label);

  return NextResponse.json({
    rival: {
      id: rivalTeam.id,
      name: rivalTeam.name,
      badgeUrl: rivalTeam.badge_url || null,
      leagueName: compName,
      position,
      points,
      nextMatch: nextMatch
        ? {
            date: nextMatch.match_date,
            venue: nextMatch.venue_name || null,
          }
        : null,
    },
    formation,
    probableXI,
    missing,
    howTheyPlay,
    strengths,
    weaknesses,
    keyPlayers,
    leagueTeams,
  });
}
