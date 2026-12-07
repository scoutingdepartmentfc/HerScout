import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { defaultStatusId, listAccess, touchList } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";

/**
 * ☆ "Add to watchlist" popover (SPEC v3.7 §5e, mockup 11d)
 * GET  ?playerId= → every list the scout can edit, with whether she is in it
 * POST { playerId, listIds: [...], statusId?, note? } → she ends up in exactly those lists (of the editable ones)
 */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const playerId = req.nextUrl.searchParams.get("playerId") || "";
  const { data: lists, error } = await byOrg(db.from("watchlists").select("id, name, visibility, owner_scout_id"), orgId).order("sort_order").order("created_at");
  if (error) return NextResponse.json(isMissingTable(error) || /visibility|owner_scout_id/.test(error.message) ? { lists: [], pendingMigration: true } : { error: error.message });
  const { data: members } = scoutId ? await db.from("watchlist_members").select("watchlist_id, role").eq("scout_id", scoutId) : { data: [] };
  const roleOf = new Map((members || []).map((m: any) => [m.watchlist_id, m.role]));
  const editable = (lists || []).filter((l: any) => !scoutId || !l.owner_scout_id || l.owner_scout_id === scoutId || roleOf.get(l.id) === "edit");
  const { data: items } = playerId
    ? await db.from("watchlist_players").select("watchlist_id, status_id").eq("player_id", playerId).in("watchlist_id", editable.map((l: any) => l.id))
    : { data: [] };
  const inList = new Map((items || []).map((i: any) => [i.watchlist_id, i.status_id]));
  return NextResponse.json({
    lists: editable.map((l: any) => ({ id: l.id, name: l.name, member: inList.has(l.id), statusId: inList.get(l.id) || null })),
  });
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const body = await req.json().catch(() => ({}));
  const playerId = String(body.playerId || "");
  if (!playerId) return NextResponse.json({ error: "playerId is required" }, { status: 400 });
  const wanted = new Set<string>((Array.isArray(body.listIds) ? body.listIds : []).map(String));
  const statusId = body.statusId || (await defaultStatusId(db, orgId));
  const note = body.note ? String(body.note).trim().slice(0, 2000) : "";

  const { data: lists } = await byOrg(db.from("watchlists").select("id"), orgId);
  const { data: current } = await db.from("watchlist_players").select("id, watchlist_id, status_id").eq("player_id", playerId);
  const currentBy = new Map((current || []).map((c: any) => [c.watchlist_id, c]));
  let added = 0;
  let removed = 0;
  for (const l of lists || []) {
    const acc = await listAccess(db, l.id, orgId, scoutId);
    if (!acc?.canEdit) continue;
    const cur: any = currentBy.get(l.id);
    if (wanted.has(l.id) && !cur) {
      const { count } = await db.from("watchlist_players").select("id", { count: "exact", head: true }).eq("watchlist_id", l.id);
      const { data: item } = await db
        .from("watchlist_players")
        .insert({ watchlist_id: l.id, organization_id: orgId, player_id: playerId, status_id: statusId, position_order: count || 0, added_by_scout_id: scoutId })
        .select("id")
        .single();
      if (item) {
        added++;
        await db.from("watchlist_events").insert({ item_id: item.id, type: "added", payload: { statusId }, scout_id: scoutId });
        if (note) await db.from("watchlist_notes").insert({ item_id: item.id, scout_id: scoutId, text: note });
        await touchList(db, l.id);
      }
    } else if (wanted.has(l.id) && cur) {
      if (body.statusId && cur.status_id !== body.statusId) {
        await db.from("watchlist_players").update({ status_id: body.statusId }).eq("id", cur.id);
        await db.from("watchlist_events").insert({ item_id: cur.id, type: "status", payload: { from: cur.status_id, to: body.statusId }, scout_id: scoutId });
      }
      if (note) await db.from("watchlist_notes").insert({ item_id: cur.id, scout_id: scoutId, text: note });
    } else if (!wanted.has(l.id) && cur) {
      await db.from("watchlist_players").delete().eq("id", cur.id);
      removed++;
      await touchList(db, l.id);
    }
  }
  return NextResponse.json({ ok: true, added, removed });
}
