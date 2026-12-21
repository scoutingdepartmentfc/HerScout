import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ABSENCE_REASONS } from "@/lib/absence";

const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * PATCH /api/players/[id]/absence { reason, since, until } · reason null = remove it.
 * Why she is not playing, set by a scout (SPEC_REPORTS §4.1). Any signed-in user (middleware), unlike the rest of
 * her manual data, which only admins edit.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  const reason = body.reason == null ? null : String(body.reason);
  if (reason != null && !(ABSENCE_REASONS as readonly string[]).includes(reason)) {
    return NextResponse.json({ error: "Unknown reason" }, { status: 400 });
  }
  const { data, error } = await db.from("players").select("manual_overrides").eq("id", params.id).maybeSingle();
  if (error || !data) return NextResponse.json({ error: error?.message || "Player not found" }, { status: 404 });
  const overrides = { ...(data.manual_overrides || {}) };
  if (reason) overrides.absence = { reason, since: day(body.since), until: day(body.until), setAt: new Date().toISOString() };
  else delete overrides.absence;
  const { error: upErr } = await db.from("players").update({ manual_overrides: overrides }).eq("id", params.id);
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });
  return NextResponse.json({ ok: true, absence: overrides.absence || null });
}
