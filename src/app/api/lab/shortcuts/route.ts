import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { DEFAULT_SHORTCUTS } from "@/components/lab/insightsQuestions";

export const dynamic = "force-dynamic";

/**
 * Insights shortcuts = saved questions per organisation (SPEC v3.8 §5d).
 * GET → { shortcuts } (the defaults until the organisation edits one)
 * POST { name, icon, question } · PATCH { id, name?, icon?, question?, hidden? } | { order: [id…] } · DELETE ?id=
 * The first edit copies the defaults into the table so they become the organisation's own.
 */
const shape = (r: any) => ({ id: r.id, name: r.name, icon: r.icon, question: r.question_json, hidden: r.hidden, order: r.sort_order });

async function own(db: any, orgId: string | null) {
  const { data, error } = await byOrg(db.from("insight_shortcuts").select("*"), orgId).order("sort_order");
  if (error) return { error };
  return { rows: data || [] };
}

async function seed(db: any, orgId: string | null, scoutId: string | null) {
  const r = await own(db, orgId);
  if (r.error) return r;
  if (r.rows!.length) return r;
  const { error } = await db.from("insight_shortcuts").insert(
    DEFAULT_SHORTCUTS.map((s, i) => ({ organization_id: orgId, owner_scout_id: scoutId, name: s.name, icon: s.icon, question_json: { ...s.question, builtin: s.id }, sort_order: i }))
  );
  if (error) return { error };
  return own(db, orgId);
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  const defaults = DEFAULT_SHORTCUTS.map((s, i) => ({ id: s.id, name: s.name, icon: s.icon, question: { ...s.question, builtin: s.id }, hidden: false, order: i }));
  if (!db) return NextResponse.json({ shortcuts: defaults, builtin: true });
  const r = await own(db, orgOf(req));
  if (r.error) return NextResponse.json({ shortcuts: defaults, builtin: true, pendingMigration: isMissingTable(r.error) });
  if (!r.rows!.length) return NextResponse.json({ shortcuts: defaults, builtin: true });
  // Built-in shortcuts added after the organisation copied the defaults ("Overperformers", "Bargains") join once
  const have = new Set(r.rows!.map((x: any) => x.question_json?.builtin).filter(Boolean));
  const missing = DEFAULT_SHORTCUTS.filter((s) => ["overperformers", "bargains"].includes(s.id) && !have.has(s.id));
  if (missing.length) {
    const { data: added } = await db
      .from("insight_shortcuts")
      .insert(missing.map((s, i) => ({ organization_id: orgOf(req), owner_scout_id: scoutOf(req), name: s.name, icon: s.icon, question_json: { ...s.question, builtin: s.id }, sort_order: r.rows!.length + i })))
      .select();
    if (added?.length) r.rows!.push(...added);
  }
  return NextResponse.json({ shortcuts: r.rows!.map(shape) });
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const scoutId = scoutOf(req);
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim().slice(0, 80);
  if (!name || !body.question) return NextResponse.json({ error: "name and question are required" }, { status: 400 });
  const s = await seed(db, orgId, scoutId);
  if (s.error) return NextResponse.json({ error: isMissingTable(s.error) ? "Apply the v3.8 database migration to save shortcuts" : s.error.message }, { status: 409 });
  const { data, error } = await db
    .from("insight_shortcuts")
    .insert({ organization_id: orgId, owner_scout_id: scoutId, name, icon: String(body.icon || "sparkles").slice(0, 30), question_json: body.question, sort_order: s.rows!.length })
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ shortcut: shape(data) });
}

export async function PATCH(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const body = await req.json().catch(() => ({}));
  const s = await seed(db, orgId, scoutOf(req));
  if (s.error) return NextResponse.json({ error: isMissingTable(s.error) ? "Apply the v3.8 database migration to edit shortcuts" : s.error.message }, { status: 409 });
  // ids of built-in shortcuts map to their seeded rows
  const resolve = (id: string) => s.rows!.find((r: any) => r.id === id || r.question_json?.builtin === id)?.id;

  if (Array.isArray(body.order)) {
    for (let i = 0; i < body.order.length; i++) {
      const id = resolve(String(body.order[i]));
      if (id) await db.from("insight_shortcuts").update({ sort_order: i }).eq("id", id);
    }
    return NextResponse.json({ ok: true });
  }
  const id = resolve(String(body.id || ""));
  if (!id) return NextResponse.json({ error: "Shortcut not found" }, { status: 404 });
  const patch: Record<string, any> = {};
  if (body.name !== undefined) patch.name = String(body.name).trim().slice(0, 80) || "Shortcut";
  if (body.icon !== undefined) patch.icon = String(body.icon).slice(0, 30);
  if (body.question !== undefined) patch.question_json = body.question;
  if (body.hidden !== undefined) patch.hidden = !!body.hidden;
  const { error } = await db.from("insight_shortcuts").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = supabaseAdmin as any;
  const orgId = orgOf(req);
  const s = await seed(db, orgId, scoutOf(req));
  if (s.error) return NextResponse.json({ error: s.error.message }, { status: 409 });
  const raw = req.nextUrl.searchParams.get("id") || "";
  const id = s.rows!.find((r: any) => r.id === raw || r.question_json?.builtin === raw)?.id;
  if (!id) return NextResponse.json({ error: "Shortcut not found" }, { status: 404 });
  await db.from("insight_shortcuts").delete().eq("id", id);
  return NextResponse.json({ ok: true });
}
