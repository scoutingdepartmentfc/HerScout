import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { listAccess } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";

/**
 * Quick view of a watchlist player (SPEC v3.7 §5e, mockup 11b)
 * GET  → notes, history (added / status / note / alerts), next match, latest report
 * POST → { text, mentions?: [scoutId] } add a team note
 */
type Ctx = { params: { itemId: string } };

async function itemAccess(db: any, req: NextRequest, itemId: string) {
  const { data: item } = await db
    .from("watchlist_players")
    .select("id, watchlist_id, player_id, status_id, added_at, added_by_scout_id")
    .eq("id", itemId)
    .maybeSingle();
  if (!item) return null;
  const acc = await listAccess(db, item.watchlist_id, orgOf(req), scoutOf(req));
  return acc ? { item, ...acc } : null;
}

export async function GET(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const acc = await itemAccess(db, req, params.itemId);
  if (!acc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { item } = acc;

  const [notesRes, eventsRes, scoutsRes, reportRes, playerRes] = await Promise.all([
    db.from("watchlist_notes").select("id, scout_id, text, mentions, created_at").eq("item_id", item.id).order("created_at", { ascending: false }),
    db.from("watchlist_events").select("id, type, payload, scout_id, created_at").eq("item_id", item.id).order("created_at", { ascending: true }),
    byOrg(db.from("scouts").select("id, name"), orgOf(req)),
    db.from("scouting_reports").select("rating, recommendation, created_at, scout_id").eq("player_id", item.player_id).order("created_at", { ascending: false }).limit(1),
    db.from("players").select("current_team_id").eq("id", item.player_id).maybeSingle(),
  ]);
  const names = new Map((scoutsRes.data || []).map((s: any) => [s.id, s.name]));

  // Next match of her club
  let nextMatch: any = null;
  const teamId = playerRes.data?.current_team_id;
  if (teamId) {
    const { data: m } = await db
      .from("matches")
      .select("id, match_date, home_team_id, away_team_id")
      .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
      .gte("match_date", new Date().toISOString())
      .order("match_date")
      .limit(1);
    if (m?.[0]) {
      const { data: asg } = await db.from("scout_assignments").select("scout_name").eq("player_id", item.player_id).eq("match_id", m[0].id).maybeSingle();
      const { data: tms } = await db.from("teams").select("id, name").in("id", [m[0].home_team_id, m[0].away_team_id]);
      const tn = (id: string) => (tms || []).find((t: any) => t.id === id)?.name || "—";
      nextMatch = { id: m[0].id, date: m[0].match_date, home: tn(m[0].home_team_id), away: tn(m[0].away_team_id), assignedTo: asg?.scout_name || null };
    }
  }

  const report = reportRes.data?.[0];
  return NextResponse.json({
    item: { id: item.id, playerId: item.player_id, statusId: item.status_id, addedAt: item.added_at },
    canEdit: acc.canEdit,
    notes: (notesRes.data || []).map((n: any) => ({
      id: n.id,
      text: n.text,
      author: n.scout_id ? names.get(n.scout_id) || "—" : "Administrator",
      mentions: (n.mentions || []).map((m: string) => names.get(m)).filter(Boolean),
      createdAt: n.created_at,
    })),
    history: (eventsRes.data || []).map((e: any) => ({
      id: e.id,
      type: e.type,
      payload: e.payload,
      by: e.scout_id ? names.get(e.scout_id) || null : null,
      createdAt: e.created_at,
    })),
    report: report ? { rating: report.rating, recommendation: report.recommendation, createdAt: report.created_at, by: names.get(report.scout_id) || null } : null,
    nextMatch,
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const acc = await itemAccess(db, req, params.itemId);
  if (!acc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const text = String(body.text || "").trim().slice(0, 2000);
  if (!text) return NextResponse.json({ error: "text is required" }, { status: 400 });
  const mentions = Array.isArray(body.mentions) ? body.mentions.filter((m: any) => /^[0-9a-f-]{36}$/i.test(String(m))) : [];
  const scoutId = scoutOf(req);
  const { data, error } = await db.from("watchlist_notes").insert({ item_id: acc.item.id, scout_id: scoutId, text, mentions }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("watchlist_events").insert({ item_id: acc.item.id, type: "note", payload: { noteId: data.id }, scout_id: scoutId });
  return NextResponse.json({ note: data });
}
