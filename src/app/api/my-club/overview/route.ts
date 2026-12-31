import { NextRequest, NextResponse } from "next/server";
import {
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";
import { getContractStatus } from "@/lib/scorePalette";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ error: "No club linked" }, { status: 400 });
  }

  const { db, organizationId, clubId, hasFinanceAccess, scoutId } = session;
  const { allTeamIds } = await resolveClubTeamIds(db, clubId);

  const now = new Date();
  const nowIso = now.toISOString();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0)).toISOString();
  const todayEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0)).toISOString();

  const [upcomingRes, todayMeetingsRes, todayTripsRes, metaRes, playersRes] = await Promise.all([
    db
      .from("matches")
      .select(
        `id, match_date, status, week, venue_name,
         competitions(id, name),
         home_team:teams!home_team_id(id, name, short_name, badge_url),
         away_team:teams!away_team_id(id, name, short_name, badge_url)`
      )
      .or(`home_team_id.in.(${allTeamIds.join(",")}),away_team_id.in.(${allTeamIds.join(",")})`)
      .gte("match_date", nowIso)
      .order("match_date", { ascending: true })
      .limit(5),
    db
      .from("club_meetings")
      .select("id, with_type, player_id, other_name, meeting_at, location, meeting_type, is_private, created_by_scout_id")
      .eq("organization_id", organizationId)
      .gte("meeting_at", todayStart)
      .lt("meeting_at", todayEnd)
      .order("meeting_at", { ascending: true }),
    db
      .from("club_trips")
      .select("id, title, out_at, out_from, out_to, out_transport")
      .eq("organization_id", organizationId)
      .gte("out_at", todayStart)
      .lt("out_at", todayEnd)
      .order("out_at", { ascending: true }),
    db.from("club_roster_meta").select("*").eq("organization_id", organizationId),
    db
      .from("players")
      .select("id, name, match_name, photo_url, fotmob_photo_url, contract_expires")
      .in("current_team_id", allTeamIds),
  ]);

  const upcomingMatches = (upcomingRes.data || []).map((m: any) => {
    const isHome = allTeamIds.includes(m.home_team?.id);
    const rival = isHome ? m.away_team : m.home_team;
    const days = Math.max(0, Math.ceil((new Date(m.match_date).getTime() - now.getTime()) / (24 * 3600 * 1000)));
    return {
      id: m.id,
      date: m.match_date,
      daysUntil: days,
      week: m.week,
      venue: m.venue_name || null,
      competition: m.competitions?.name || null,
      isHome,
      rivalId: rival?.id || null,
      rivalName: rival?.short_name || rival?.name || "Opponent",
      rivalFullName: rival?.name || "Opponent",
      rivalBadgeUrl: rival?.badge_url || null,
    };
  });

  // Today's agenda
  const rawTodayMeetings = (todayMeetingsRes.data || []).filter(
    (mt: any) => !mt.is_private || !scoutId || mt.created_by_scout_id === scoutId
  );
  const pMap = new Map<string, any>((playersRes.data || []).map((p: any) => [p.id, p]));
  const agenda = [
    ...rawTodayMeetings.map((m: any) => {
      const pl = m.player_id ? pMap.get(m.player_id) : null;
      return {
        id: m.id,
        kind: "meeting" as const,
        title: pl ? `${m.meeting_type === "1on1" ? "1:1" : "Meeting"} · ${pl.match_name || pl.name}` : m.other_name || "Meeting",
        time: m.meeting_at,
        place: m.location || "Club office",
        type: m.meeting_type,
        photoUrl: pl?.fotmob_photo_url || pl?.photo_url || null,
      };
    }),
    ...(todayTripsRes.data || []).map((t: any) => ({
      id: t.id,
      kind: "trip" as const,
      title: `✈ ${t.title}`,
      time: t.out_at,
      place: `${t.out_from || ""} → ${t.out_to || ""}`,
      type: t.out_transport,
      photoUrl: null,
    })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  // Squad availability
  const metaList = metaRes.data || [];
  const metaByPlayer = new Map<string, any>(metaList.map((m: any) => [m.player_id, m]));
  const allSquad = (playersRes.data || []).filter((p: any) => metaByPlayer.get(p.id)?.squad_role !== "on_loan");

  const unavailable: any[] = [];
  let injuredCount = 0;
  let suspendedCount = 0;
  let contractsEnding = 0;

  for (const p of allSquad) {
    const m = metaByPlayer.get(p.id);
    const st = m?.availability_status || "available";
    if (st === "injured") injuredCount++;
    if (st === "suspended") suspendedCount++;
    if (st !== "available") {
      unavailable.push({
        id: p.id,
        name: p.match_name || p.name,
        photoUrl: p.fotmob_photo_url || p.photo_url || null,
        status: st,
        note: m?.availability_note || null,
        expectedReturn: m?.expected_return || null,
      });
    }
    const cs = getContractStatus(m?.contract_until_override || p.contract_expires);
    if (cs.monthsLeft != null && cs.monthsLeft <= 12) contractsEnding++;
  }

  // Budget snapshot (finance roles only)
  let budgetSnapshot: any = null;
  if (hasFinanceAccess) {
    const [budgetRes, entriesRes, tripsCostRes] = await Promise.all([
      db.from("club_budgets").select("*").eq("organization_id", organizationId).limit(1).maybeSingle(),
      db.from("club_budget_entries").select("amount").eq("organization_id", organizationId),
      db.from("club_trips").select("cost").eq("organization_id", organizationId),
    ]);
    const totalBudget = Number(budgetRes.data?.total_budget || 0);
    const wagesSum = metaList
      .filter((m: any) => m.squad_role !== "on_loan" && m.annual_wage != null)
      .reduce((s: number, m: any) => s + Number(m.annual_wage || 0), 0);
    const entriesSum = (entriesRes.data || []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
    const tripsSum = (tripsCostRes.data || []).reduce((s: number, t: any) => s + Number(t.cost || 0), 0);
    const used = wagesSum + entriesSum + tripsSum;
    budgetSnapshot = {
      totalBudget,
      used,
      left: totalBudget - used,
      contractsEnding,
    };
  }

  return NextResponse.json({
    nextMatch: upcomingMatches[0] || null,
    upcomingMatches: upcomingMatches.slice(0, 4),
    todayAgenda: agenda,
    availability: {
      available: Math.max(0, allSquad.length - injuredCount - suspendedCount),
      injured: injuredCount,
      suspended: suspendedCount,
      unavailable,
    },
    budgetSnapshot,
  });
}
