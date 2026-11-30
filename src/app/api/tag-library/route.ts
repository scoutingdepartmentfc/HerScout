import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ items: [] });

  const orgId = req.headers.get("x-user-org-id") || "";
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId);

  try {
    let q = db.from("tag_library").select("*").order("created_at", { ascending: true });
    if (isUuid) q = q.or(`organization_id.eq.${orgId},organization_id.is.null`);
    const { data, error } = await q;
    if (error) return NextResponse.json({ items: [] });
    return NextResponse.json({ items: data || [] });
  } catch {
    return NextResponse.json({ items: [] });
  }
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const kind = body.kind;
  const category = String(body.category || "").trim();
  const label = String(body.label || "").trim();
  if (!["tag", "weakness", "profile"].includes(kind) || !category || !label) {
    return NextResponse.json({ error: "kind, category, and label are required" }, { status: 400 });
  }

  const orgHeader = req.headers.get("x-user-org-id") || "";
  const orgId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgHeader)
    ? orgHeader
    : null;

  const { data, error } = await db
    .from("tag_library")
    .insert({ organization_id: orgId, kind, category, label, active: true })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ item: data });
}

export async function PATCH(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const body = await req.json();
  const { id, label, category, active } = body;
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof label === "string" && label.trim()) patch.label = label.trim();
  if (typeof category === "string" && category.trim()) patch.category = category.trim();
  if (typeof active === "boolean") patch.active = active;

  const { data, error } = await db.from("tag_library").update(patch).eq("id", id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ item: data });
}

export async function DELETE(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const { error } = await db.from("tag_library").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
