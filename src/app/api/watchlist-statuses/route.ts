import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { byOrg, orgOf } from "@/lib/orgScope";
import { DEFAULT_STATUSES, STATUS_PALETTE, loadStatuses } from "@/lib/watchlistStatuses";

export const dynamic = "force-dynamic";

/**
 * Watchlist statuses per organisation (SPEC v3.7 §5f). The order drives the status filter and the Board columns.
 * GET    → list (a workspace without statuses gets the defaults)
 * POST   → { name, color }
 * PATCH  → { id, name?, color?, is_default?, is_discarded? } or { order: [id, …] }
 * DELETE → ?id=…&moveTo=… (players with that status move to another one)
 */
const fail = (e: any) =>
  NextResponse.json(
    isMissingTable(e) ? { statuses: DEFAULT_STATUSES.map((s, i) => ({ ...s, id: `default-${i}` })), pendingMigration: true } : { error: e.message },
    { status: isMissingTable(e) ? 200 : 500 }
  );

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  try {
    return NextResponse.json({ statuses: await loadStatuses(db, orgOf(req)) });
  } catch (e) {
    return fail(e);
  }
}

const cleanName = (v: unknown) => String(v ?? "").trim().slice(0, 60);
const validColor = (c: unknown) => typeof c === "string" && STATUS_PALETTE.includes(c);

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const body = await req.json().catch(() => ({}));
  const name = cleanName(body.name);
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const color = validColor(body.color) ? body.color : "#8A8A86";
  try {
    const list = await loadStatuses(db, orgId);
    const { data, error } = await db
      .from("watchlist_statuses")
      .insert({ organization_id: orgId, name, color, sort_order: list.length, is_default: false, is_discarded: false })
      .select()
      .single();
    if (error) throw error;
    return NextResponse.json({ status: data });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const body = await req.json().catch(() => ({}));
  try {
    if (Array.isArray(body.order)) {
      for (let i = 0; i < body.order.length; i++) {
        await byOrg(db.from("watchlist_statuses").update({ sort_order: i }).eq("id", String(body.order[i])), orgId);
      }
      return NextResponse.json({ statuses: await loadStatuses(db, orgId) });
    }
    const id = String(body.id || "");
    if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
    const patch: Record<string, any> = {};
    if (body.name !== undefined) {
      const name = cleanName(body.name);
      if (!name) return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
      patch.name = name;
    }
    if (body.color !== undefined) {
      if (!validColor(body.color)) return NextResponse.json({ error: "Colour must come from the status palette (no red)" }, { status: 400 });
      patch.color = body.color;
    }
    if (body.is_discarded !== undefined) patch.is_discarded = !!body.is_discarded;
    if (body.is_default === true) {
      // Only one default per organisation
      await byOrg(db.from("watchlist_statuses").update({ is_default: false }), orgId);
      patch.is_default = true;
    }
    const { error } = await byOrg(db.from("watchlist_statuses").update(patch).eq("id", id), orgId);
    if (error) throw error;
    return NextResponse.json({ statuses: await loadStatuses(db, orgId) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const id = req.nextUrl.searchParams.get("id") || "";
  const moveTo = req.nextUrl.searchParams.get("moveTo") || "";
  try {
    const list = await loadStatuses(db, orgId);
    if (!list.some((s) => s.id === id)) return NextResponse.json({ error: "Unknown status" }, { status: 404 });
    if (list.length <= 1) return NextResponse.json({ error: "Keep at least one status" }, { status: 400 });
    const target = list.find((s) => s.id === moveTo && s.id !== id);
    if (!target) return NextResponse.json({ error: "Choose where to move its players" }, { status: 400 });

    const { error: mvErr } = await db.from("watchlist_players").update({ status_id: target.id }).eq("status_id", id);
    if (mvErr) throw mvErr;
    const removed = list.find((s) => s.id === id)!;
    const { error } = await db.from("watchlist_statuses").delete().eq("id", id);
    if (error) throw error;
    if (removed.is_default) await db.from("watchlist_statuses").update({ is_default: true }).eq("id", target.id);
    const rest = list.filter((s) => s.id !== id);
    for (let i = 0; i < rest.length; i++) await db.from("watchlist_statuses").update({ sort_order: i }).eq("id", rest[i].id);
    return NextResponse.json({ statuses: await loadStatuses(db, orgId) });
  } catch (e) {
    return fail(e);
  }
}
