import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { scoutInbox } from "@/lib/hub/mustwatch";

export const dynamic = "force-dynamic";

/**
 * Header bell: latest watchlist alerts of the lists the scout can see, plus next matches of watched players.
 * GET  → { alerts, unread, nextMatches }
 * POST { markRead: true } → mark every visible alert as read
 */
async function visibleItems(db: any, req: NextRequest) {
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const { data: lists, error } = await byOrg(db.from("watchlists").select("id, name, visibility, owner_scout_id"), orgId);
  if (error) return null;
  const { data: members } = scoutId ? await db.from("watchlist_members").select("watchlist_id").eq("scout_id", scoutId) : { data: [] };
  const mem = new Set((members || []).map((m: any) => m.watchlist_id));
  const vis = (lists || []).filter((l: any) => !scoutId || !l.owner_scout_id || l.owner_scout_id === scoutId || l.visibility === "shared" || mem.has(l.id));
  if (!vis.length) return { lists: vis, items: [] as any[] };
  const { data: items } = await db.from("watchlist_players").select("id, watchlist_id, player_id").in("watchlist_id", vis.map((l: any) => l.id));
  return { lists: vis, items: items || [] };
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ alerts: [], unread: 0, nextMatches: [] });
  // The Hub: the scout's own notifications (match assignments) and agenda go in the same bell
  const inbox = await scoutInbox(db, orgOf(req), scoutOf(req)).catch(() => ({ notifications: [], agenda: [], unread: 0 }));
  const res = await watchlistPart(db, req);
  return NextResponse.json({ ...res, unread: res.unread + inbox.unread, notifications: inbox.notifications, agenda: inbox.agenda });
}

async function watchlistPart(db: any, req: NextRequest) {
  const vis = await visibleItems(db, req);
  if (!vis || !vis.items.length) return { alerts: [] as any[], unread: 0, nextMatches: [] as any[] };
  const itemIds = vis.items.map((i: any) => i.id).slice(0, 1000);
  const { data: ev } = await db
    .from("watchlist_events")
    .select("id, item_id, payload, read_at, created_at")
    .eq("type", "alert")
    .in("item_id", itemIds)
    .order("created_at", { ascending: false })
    .limit(40);
  const itemBy = new Map(vis.items.map((i: any) => [i.id, i]));
  const listName = new Map(vis.lists.map((l: any) => [l.id, l.name]));
  const playerIds = Array.from(new Set(vis.items.map((i: any) => i.player_id)));
  const { data: players } = await db.from("players").select("id, name, current_team_id").in("id", playerIds.slice(0, 1000));
  const pBy = new Map((players || []).map((p: any) => [p.id, p]));

  // Next matches of watched players' clubs (7 days)
  const teamIds = Array.from(new Set((players || []).map((p: any) => p.current_team_id).filter(Boolean))) as string[];
  let nextMatches: any[] = [];
  if (teamIds.length) {
    const now = new Date();
    const week = new Date(now.getTime() + 7 * 864e5);
    const ors = teamIds.slice(0, 150).map((t) => `home_team_id.eq.${t},away_team_id.eq.${t}`).join(",");
    const { data: ms } = await db
      .from("matches")
      .select("id, match_date, home_team_id, away_team_id")
      .or(ors)
      .gte("match_date", now.toISOString())
      .lte("match_date", week.toISOString())
      .order("match_date")
      .limit(20);
    const tIds = Array.from(new Set((ms || []).flatMap((m: any) => [m.home_team_id, m.away_team_id])));
    const { data: tms } = tIds.length ? await db.from("teams").select("id, name").in("id", tIds) : { data: [] };
    const tn = (id: string) => (tms || []).find((t: any) => t.id === id)?.name || "—";
    nextMatches = (ms || []).map((m: any) => ({
      matchId: m.id,
      date: m.match_date,
      home: tn(m.home_team_id),
      away: tn(m.away_team_id),
      players: (players || [])
        .filter((p: any) => p.current_team_id === m.home_team_id || p.current_team_id === m.away_team_id)
        .map((p: any) => ({ id: p.id, name: p.name })),
    }));
  }

  const { count } = await db.from("watchlist_events").select("id", { count: "exact", head: true }).eq("type", "alert").is("read_at", null).in("item_id", itemIds);
  return {
    unread: count || 0,
    alerts: (ev || []).map((e: any) => {
      const it: any = itemBy.get(e.item_id);
      const p: any = pBy.get(it?.player_id);
      return {
        id: e.id,
        ...e.payload,
        read: !!e.read_at,
        createdAt: e.created_at,
        playerId: it?.player_id,
        playerName: p?.name || "—",
        listId: it?.watchlist_id,
        listName: listName.get(it?.watchlist_id) || "",
      };
    }),
    nextMatches,
  };
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  const scoutId = scoutOf(req);
  if (scoutId) await db.from("notifications").update({ read_at: new Date().toISOString() }).eq("scout_id", scoutId).is("read_at", null).then(() => {}, () => {});
  const vis = await visibleItems(db, req);
  if (!vis?.items.length) return NextResponse.json({ ok: true });
  const ids = vis.items.map((i: any) => i.id);
  for (let k = 0; k < ids.length; k += 300)
    await db.from("watchlist_events").update({ read_at: new Date().toISOString() }).eq("type", "alert").is("read_at", null).in("item_id", ids.slice(k, k + 300));
  return NextResponse.json({ ok: true });
}
