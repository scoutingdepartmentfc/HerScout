import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { listAccess } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";

/**
 * Watchlists (SPEC v3.7 §5e)
 * GET    → the lists the scout can see: { mine, shared } with counts, unread alerts and members
 * POST   → { name, visibility? } create · { duplicateOf } duplicate
 * PATCH  → { id, name?, description?, visibility?, members?: [{ scoutId, role }] }
 * DELETE → ?id=
 */
const pending = () => NextResponse.json({ mine: [], shared: [], pendingMigration: true });

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);

  const { data: lists, error } = await byOrg(
    db.from("watchlists").select("id, name, description, visibility, owner_scout_id, sort_order, created_at, updated_at"),
    orgId
  ).order("sort_order").order("created_at");
  if (error) return isMissingTable(error) || /visibility|owner_scout_id/.test(error.message) ? pending() : NextResponse.json({ error: error.message }, { status: 500 });

  const ids = (lists || []).map((l: any) => l.id);
  const [itemsRes, membersRes, scoutsRes] = await Promise.all([
    ids.length ? db.from("watchlist_players").select("id, watchlist_id").in("watchlist_id", ids) : { data: [] },
    ids.length ? db.from("watchlist_members").select("watchlist_id, scout_id, role").in("watchlist_id", ids) : { data: [] },
    byOrg(db.from("scouts").select("id, name"), orgId),
  ]);
  const items = itemsRes.data || [];
  const members = membersRes.data || [];
  const scoutName = new Map((scoutsRes.data || []).map((s: any) => [s.id, s.name]));
  const itemList = new Map(items.map((i: any) => [i.id, i.watchlist_id]));
  const unread = new Map<string, number>();
  if (items.length) {
    const itemIds = items.map((i: any) => i.id);
    for (let k = 0; k < itemIds.length; k += 300) {
      const { data: ev } = await db.from("watchlist_events").select("item_id").eq("type", "alert").is("read_at", null).in("item_id", itemIds.slice(k, k + 300));
      for (const e of ev || []) {
        const l = itemList.get(e.item_id) as string;
        unread.set(l, (unread.get(l) || 0) + 1);
      }
    }
  }

  const visible = (lists || []).filter((l: any) => {
    if (!scoutId || !l.owner_scout_id || l.owner_scout_id === scoutId) return true;
    return l.visibility === "shared" || members.some((m: any) => m.watchlist_id === l.id && m.scout_id === scoutId);
  });
  const shape = (l: any) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    visibility: l.visibility,
    owner: l.owner_scout_id ? { id: l.owner_scout_id, name: scoutName.get(l.owner_scout_id) || "—" } : null,
    members: members
      .filter((m: any) => m.watchlist_id === l.id)
      .map((m: any) => ({ scoutId: m.scout_id, name: scoutName.get(m.scout_id) || "—", role: m.role })),
    count: items.filter((i: any) => i.watchlist_id === l.id).length,
    unreadAlerts: unread.get(l.id) || 0,
    updatedAt: l.updated_at,
  });
  const mine = visible.filter((l: any) => !scoutId || !l.owner_scout_id || l.owner_scout_id === scoutId).map(shape);
  const shared = visible.filter((l: any) => scoutId && l.owner_scout_id && l.owner_scout_id !== scoutId).map(shape);
  return NextResponse.json({ mine, shared });
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const body = await req.json().catch(() => ({}));

  if (body.duplicateOf) {
    const acc = await listAccess(db, String(body.duplicateOf), orgId, scoutId);
    if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
    const { data: copy, error } = await db
      .from("watchlists")
      .insert({ organization_id: orgId, owner_scout_id: scoutId, name: `${acc.list.name} (copy)`.slice(0, 150), description: acc.list.description, visibility: "private" })
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { data: items } = await db.from("watchlist_players").select("player_id, status_id, position_order").eq("watchlist_id", acc.list.id);
    if (items?.length)
      await db.from("watchlist_players").insert(
        items.map((i: any) => ({ ...i, watchlist_id: copy.id, organization_id: orgId, added_by_scout_id: scoutId }))
      );
    return NextResponse.json({ list: copy });
  }

  const name = String(body.name || "").trim().slice(0, 150);
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const { count } = await byOrg(db.from("watchlists").select("id", { count: "exact", head: true }), orgId);
  const { data, error } = await db
    .from("watchlists")
    .insert({
      organization_id: orgId,
      owner_scout_id: scoutId,
      name,
      description: body.description ? String(body.description).slice(0, 500) : null,
      visibility: body.visibility === "shared" ? "shared" : "private",
      sort_order: count || 0,
    })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: isMissingTable(error) ? 409 : 500 });
  return NextResponse.json({ list: data });
}

export async function PATCH(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const body = await req.json().catch(() => ({}));
  const acc = await listAccess(db, String(body.id || ""), orgId, scoutId);
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
  if (!acc.canEdit) return NextResponse.json({ error: "You can only view this list" }, { status: 403 });

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 150);
    if (!name) return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
    patch.name = name;
  }
  if (body.description !== undefined) patch.description = body.description ? String(body.description).slice(0, 500) : null;
  if (body.visibility === "private" || body.visibility === "shared") patch.visibility = body.visibility;
  const { error } = await db.from("watchlists").update(patch).eq("id", acc.list.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (Array.isArray(body.members)) {
    await db.from("watchlist_members").delete().eq("watchlist_id", acc.list.id);
    const rows = body.members
      .filter((m: any) => m && /^[0-9a-f-]{36}$/i.test(String(m.scoutId)) && m.scoutId !== acc.list.owner_scout_id)
      .map((m: any) => ({ watchlist_id: acc.list.id, scout_id: m.scoutId, role: m.role === "edit" ? "edit" : "view" }));
    if (rows.length) await db.from("watchlist_members").insert(rows);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const acc = await listAccess(db, req.nextUrl.searchParams.get("id") || "", orgId, scoutId);
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
  if (scoutId && acc.list.owner_scout_id && acc.list.owner_scout_id !== scoutId)
    return NextResponse.json({ error: "Only the owner can delete a list" }, { status: 403 });
  const { error } = await db.from("watchlists").delete().eq("id", acc.list.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
