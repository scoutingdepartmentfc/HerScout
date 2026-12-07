import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { orgOf, scoutOf } from "@/lib/orgScope";
import { DEFAULT_RULES, defaultStatusId, listAccess, refreshAlerts, rulesFor, touchList } from "@/lib/watchlistServer";

export const dynamic = "force-dynamic";

/**
 * One watchlist (SPEC v3.7 §5e)
 * GET    → items with status, order, latest report, latest unread alert; alerts rules
 * POST   → { playerId, statusId?, note? } add a player
 * PATCH  → { itemId, statusId } · { order: [itemId, …] } · { rules: [{ type, threshold, active }] } · { markAlertsRead: true }
 * DELETE → ?itemId=
 */
type Ctx = { params: { id: string } };

export async function GET(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const acc = await listAccess(db, params.id, orgOf(req), scoutOf(req));
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });

  const { data: items, error } = await db
    .from("watchlist_players")
    .select("id, player_id, status_id, position_order, added_at, added_by_scout_id")
    .eq("watchlist_id", params.id)
    .order("position_order")
    .order("added_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await refreshAlerts(db, params.id, items || []);

  const itemIds = (items || []).map((i: any) => i.id);
  const playerIds = Array.from(new Set((items || []).map((i: any) => i.player_id)));
  const [alertsRes, reportsRes, rules, playersRes] = await Promise.all([
    itemIds.length
      ? db.from("watchlist_events").select("id, item_id, payload, read_at, created_at").eq("type", "alert").in("item_id", itemIds).order("created_at", { ascending: false }).limit(1000)
      : { data: [] },
    playerIds.length
      ? db.from("scouting_reports").select("player_id, rating, recommendation, created_at").in("player_id", playerIds).order("created_at", { ascending: false })
      : { data: [] },
    rulesFor(db, params.id),
    playerIds.length
      ? db.from("players").select("id, name, photo_url, primary_position, birth_date, contract_expires, current_team_id, country").in("id", playerIds)
      : { data: [] },
  ]);
  const teamIds = Array.from(new Set((playersRes.data || []).map((p: any) => p.current_team_id).filter(Boolean)));
  const { data: teamRows } = teamIds.length ? await db.from("teams").select("id, name, badge_url, tier").in("id", teamIds) : { data: [] };
  const teamBy = new Map((teamRows || []).map((t: any) => [t.id, t]));
  const basic = new Map(
    (playersRes.data || []).map((p: any) => {
      const t: any = teamBy.get(p.current_team_id);
      return [
        p.id,
        {
          name: p.name,
          photoUrl: p.photo_url,
          position: p.primary_position,
          birthDate: p.birth_date,
          contractUntil: p.contract_expires,
          country: p.country,
          teamId: p.current_team_id,
          teamName: t?.name || null,
          badgeUrl: t?.badge_url || null,
          clubTier: t?.tier || null,
        },
      ];
    })
  );
  const latestReport = new Map<string, any>();
  for (const r of reportsRes.data || []) if (!latestReport.has(r.player_id)) latestReport.set(r.player_id, r);
  const alertsByItem = new Map<string, any[]>();
  for (const a of alertsRes.data || []) alertsByItem.set(a.item_id, [...(alertsByItem.get(a.item_id) || []), a]);

  return NextResponse.json({
    list: { id: acc.list.id, name: acc.list.name, visibility: acc.list.visibility, updatedAt: acc.list.updated_at },
    canEdit: acc.canEdit,
    rules,
    items: (items || []).map((i: any) => {
      const alerts = alertsByItem.get(i.id) || [];
      const unread = alerts.filter((a) => !a.read_at);
      return {
        id: i.id,
        playerId: i.player_id,
        player: basic.get(i.player_id) || null,
        statusId: i.status_id,
        order: i.position_order,
        addedAt: i.added_at,
        report: latestReport.get(i.player_id) || null,
        alert: (unread[0] || alerts[0])?.payload || null,
        alertUnread: unread.length > 0,
      };
    }),
    alerts: (alertsRes.data || []).slice(0, 50).map((a: any) => ({ id: a.id, itemId: a.item_id, ...a.payload, read: !!a.read_at, createdAt: a.created_at })),
  });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const acc = await listAccess(db, params.id, orgId, scoutId);
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
  if (!acc.canEdit) return NextResponse.json({ error: "You can only view this list" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const playerId = String(body.playerId || "");
  if (!playerId) return NextResponse.json({ error: "playerId is required" }, { status: 400 });

  const { data: existing } = await db.from("watchlist_players").select("id").eq("watchlist_id", params.id).eq("player_id", playerId).maybeSingle();
  if (existing) return NextResponse.json({ item: existing, existed: true });
  const statusId = body.statusId || (await defaultStatusId(db, orgId));
  const { count } = await db.from("watchlist_players").select("id", { count: "exact", head: true }).eq("watchlist_id", params.id);
  const { data: item, error } = await db
    .from("watchlist_players")
    .insert({ watchlist_id: params.id, organization_id: orgId, player_id: playerId, status_id: statusId, position_order: count || 0, added_by_scout_id: scoutId })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await db.from("watchlist_events").insert({ item_id: item.id, type: "added", payload: { statusId }, scout_id: scoutId });
  if (body.note && String(body.note).trim())
    await db.from("watchlist_notes").insert({ item_id: item.id, scout_id: scoutId, text: String(body.note).trim().slice(0, 2000) });
  await touchList(db, params.id);
  return NextResponse.json({ item });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const scoutId = scoutOf(req);
  const acc = await listAccess(db, params.id, orgOf(req), scoutId);
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  if (body.markAlertsRead) {
    const { data: items } = await db.from("watchlist_players").select("id").eq("watchlist_id", params.id);
    const ids = (items || []).map((i: any) => i.id);
    if (ids.length) await db.from("watchlist_events").update({ read_at: new Date().toISOString() }).eq("type", "alert").is("read_at", null).in("item_id", ids);
    return NextResponse.json({ ok: true });
  }
  if (!acc.canEdit) return NextResponse.json({ error: "You can only view this list" }, { status: 403 });

  if (Array.isArray(body.order)) {
    for (let i = 0; i < body.order.length; i++)
      await db.from("watchlist_players").update({ position_order: i }).eq("id", String(body.order[i])).eq("watchlist_id", params.id);
    await touchList(db, params.id);
    return NextResponse.json({ ok: true });
  }
  if (Array.isArray(body.rules)) {
    for (const r of body.rules) {
      if (!DEFAULT_RULES.some((d) => d.type === r.type)) continue;
      const row = { watchlist_id: params.id, type: r.type, threshold: r.threshold == null ? null : Number(r.threshold), active: !!r.active };
      const { data: ex } = await db.from("alert_rules").select("id").eq("watchlist_id", params.id).eq("type", r.type).maybeSingle();
      if (ex) await db.from("alert_rules").update(row).eq("id", ex.id);
      else await db.from("alert_rules").insert(row);
    }
    return NextResponse.json({ rules: await rulesFor(db, params.id) });
  }
  const itemId = String(body.itemId || "");
  if (itemId && body.statusId) {
    const { data: prev } = await db.from("watchlist_players").select("status_id").eq("id", itemId).eq("watchlist_id", params.id).maybeSingle();
    if (!prev) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    if (prev.status_id !== body.statusId) {
      const { error } = await db.from("watchlist_players").update({ status_id: body.statusId, updated_at: new Date().toISOString() }).eq("id", itemId);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      await db.from("watchlist_events").insert({ item_id: itemId, type: "status", payload: { from: prev.status_id, to: body.statusId }, scout_id: scoutId });
      await touchList(db, params.id);
    }
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const db = supabaseAdmin as any;
  const acc = await listAccess(db, params.id, orgOf(req), scoutOf(req));
  if (!acc) return NextResponse.json({ error: "List not found" }, { status: 404 });
  if (!acc.canEdit) return NextResponse.json({ error: "You can only view this list" }, { status: 403 });
  const itemId = req.nextUrl.searchParams.get("itemId") || "";
  const { error } = await db.from("watchlist_players").delete().eq("id", itemId).eq("watchlist_id", params.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await touchList(db, params.id);
  return NextResponse.json({ ok: true });
}
