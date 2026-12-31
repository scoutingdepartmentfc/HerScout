import { NextRequest, NextResponse } from "next/server";
import {
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ error: "No club linked" }, { status: 400 });
  }

  const { db, organizationId, clubId, scoutId } = session;
  const url = new URL(req.url);
  const monthParam = url.searchParams.get("month"); // YYYY-MM
  const now = new Date();
  const [yr, mo] = monthParam && /^\d{4}-\d{2}$/.test(monthParam)
    ? monthParam.split("-").map(Number)
    : [now.getUTCFullYear(), now.getUTCMonth() + 1];

  const startIso = new Date(Date.UTC(yr, mo - 1, 1, 0, 0, 0)).toISOString();
  const endIso = new Date(Date.UTC(yr, mo, 1, 0, 0, 0)).toISOString();

  const { allTeamIds } = await resolveClubTeamIds(db, clubId);

  const [matchesRes, meetingsRes, tripsRes] = await Promise.all([
    db
      .from("matches")
      .select(
        `id, match_date, status, week, venue_name, home_score, away_score,
         competitions(id, name),
         home_team:teams!home_team_id(id, name, short_name, badge_url),
         away_team:teams!away_team_id(id, name, short_name, badge_url)`
      )
      .or(`home_team_id.in.(${allTeamIds.join(",")}),away_team_id.in.(${allTeamIds.join(",")})`)
      .gte("match_date", startIso)
      .lt("match_date", endIso)
      .order("match_date", { ascending: true }),
    db
      .from("club_meetings")
      .select("*")
      .eq("organization_id", organizationId)
      .gte("meeting_at", startIso)
      .lt("meeting_at", endIso)
      .order("meeting_at", { ascending: true }),
    db
      .from("club_trips")
      .select("*")
      .eq("organization_id", organizationId)
      .gte("out_at", startIso)
      .lt("out_at", endIso)
      .order("out_at", { ascending: true }),
  ]);

  const matches = (matchesRes.data || []).map((m: any) => {
    const isHome = allTeamIds.includes(m.home_team?.id);
    const rival = isHome ? m.away_team : m.home_team;
    return {
      id: m.id,
      date: m.match_date,
      status: m.status,
      week: m.week,
      venue: m.venue_name || null,
      competition: m.competitions?.name || null,
      isHome,
      homeScore: m.home_score,
      awayScore: m.away_score,
      rivalId: rival?.id || null,
      rivalName: rival?.short_name || rival?.name || "Opponent",
      rivalFullName: rival?.name || "Opponent",
      rivalBadgeUrl: rival?.badge_url || null,
    };
  });

  // Resolve player & agent details for meetings
  const rawMeetings = (meetingsRes.data || []).filter(
    (mt: any) => !mt.is_private || !scoutId || mt.created_by_scout_id === scoutId
  );
  const pIds = Array.from(new Set(rawMeetings.map((m: any) => m.player_id).filter(Boolean)));
  const aIds = Array.from(new Set(rawMeetings.map((m: any) => m.agent_id).filter(Boolean)));

  const [pRes, aRes] = await Promise.all([
    pIds.length
      ? db.from("players").select("id, name, match_name, photo_url, fotmob_photo_url").in("id", pIds)
      : Promise.resolve({ data: [] }),
    aIds.length
      ? db.from("agents").select("id, name, agency_id").in("id", aIds)
      : Promise.resolve({ data: [] }),
  ]);
  const pMap = new Map<string, any>((pRes.data || []).map((p: any) => [p.id, p]));
  const aMap = new Map<string, any>((aRes.data || []).map((a: any) => [a.id, a]));

  const meetings = rawMeetings.map((m: any) => {
    const pl = m.player_id ? pMap.get(m.player_id) : null;
    const ag = m.agent_id ? aMap.get(m.agent_id) : null;
    const displayName =
      m.with_type === "agent"
        ? ag?.name || m.other_name || "Agent"
        : m.with_type === "player"
        ? pl?.match_name || pl?.name || m.other_name || "Player"
        : m.other_name || "Meeting";
    const photoUrl =
      m.with_type === "player"
        ? pl?.fotmob_photo_url || pl?.photo_url || null
        : m.other_photo_url || null;
    return {
      ...m,
      displayName,
      playerName: pl ? pl.match_name || pl.name : null,
      agentName: ag?.name || null,
      photoUrl,
    };
  });

  return NextResponse.json({
    month: `${yr}-${String(mo).padStart(2, "0")}`,
    matches,
    meetings,
    trips: tripsRes.data || [],
  });
}

export async function POST(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId) {
    return NextResponse.json({ error: "No organization" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const { db, organizationId, scoutId, userName } = session;

  if (body.kind === "meeting") {
    const { data, error } = await db
      .from("club_meetings")
      .insert({
        organization_id: organizationId,
        with_type: body.withType || "player",
        player_id: body.playerId || null,
        agent_id: body.agentId || null,
        other_name: body.otherName || null,
        other_photo_url: body.otherPhotoUrl || null,
        meeting_at: body.meetingAt,
        location: body.location || null,
        meeting_type: body.meetingType || "1on1",
        attendees: Array.isArray(body.attendees) ? body.attendees : [],
        topics_before: body.topicsBefore || null,
        summary_after: body.summaryAfter || null,
        is_private: Boolean(body.isPrivate),
        created_by: userName,
        created_by_scout_id: scoutId,
      })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ meeting: data });
  }

  if (body.kind === "trip") {
    const { data, error } = await db
      .from("club_trips")
      .insert({
        organization_id: organizationId,
        match_id: body.matchId || null,
        title: body.title || "Away trip",
        out_at: body.outAt,
        out_transport: body.outTransport || "plane",
        out_from: body.outFrom || null,
        out_to: body.outTo || null,
        back_at: body.backAt || null,
        back_transport: body.backTransport || "plane",
        back_from: body.backFrom || null,
        back_to: body.backTo || null,
        hotel_name: body.hotelName || null,
        hotel_nights: Number(body.hotelNights ?? 1),
        players_count: Number(body.playersCount ?? 20),
        staff_count: Number(body.staffCount ?? 8),
        travelers_note: body.travelersNote || null,
        cost: Number(body.cost ?? 0),
        created_by: userName,
      })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ trip: data });
  }

  return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
}

export async function PATCH(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId) return NextResponse.json({ error: "No organization" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const { db, organizationId } = session;

  if (body.kind === "meeting" && body.id) {
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.topicsBefore !== undefined) patch.topics_before = body.topicsBefore;
    if (body.summaryAfter !== undefined) patch.summary_after = body.summaryAfter;
    if (body.location !== undefined) patch.location = body.location;
    if (body.meetingAt !== undefined) patch.meeting_at = body.meetingAt;
    const { error } = await db
      .from("club_meetings")
      .update(patch)
      .eq("id", body.id)
      .eq("organization_id", organizationId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.kind === "trip" && body.id) {
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.cost !== undefined) patch.cost = Number(body.cost);
    if (body.hotelName !== undefined) patch.hotel_name = body.hotelName;
    const { error } = await db
      .from("club_trips")
      .update(patch)
      .eq("id", body.id)
      .eq("organization_id", organizationId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId) return NextResponse.json({ error: "No organization" }, { status: 400 });

  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const id = url.searchParams.get("id");
  if (!id || !kind) return NextResponse.json({ error: "Missing kind or id" }, { status: 400 });

  const table = kind === "meeting" ? "club_meetings" : kind === "trip" ? "club_trips" : null;
  if (!table) return NextResponse.json({ error: "Invalid kind" }, { status: 400 });

  await session.db.from(table).delete().eq("id", id).eq("organization_id", session.organizationId);
  return NextResponse.json({ ok: true });
}
