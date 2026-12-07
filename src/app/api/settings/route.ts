import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { byOrg, orgOf } from "@/lib/orgScope";
import { DEFAULT_SCALE_COLORS, isValidScale, RESERVED_RED } from "@/lib/scorePalette";

export const dynamic = "force-dynamic";

/** Organisation settings (SPEC v3.7 §5f): scale colours. ("My club" stays hidden for now.) */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ scaleColors: DEFAULT_SCALE_COLORS });
  const orgId = orgOf(req);
  const { data, error } = await byOrg(db.from("org_settings").select("scale_colors"), orgId).maybeSingle();
  if (error && !isMissingTable(error)) return NextResponse.json({ error: error.message }, { status: 500 });
  const colors = isValidScale(data?.scale_colors) ? data.scale_colors : DEFAULT_SCALE_COLORS;
  return NextResponse.json({ scaleColors: colors, pendingMigration: !!error });
}

export async function PUT(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const orgId = orgOf(req);
  const body = await req.json().catch(() => ({}));
  const colors = body.scaleColors;
  if (!isValidScale(colors)) return NextResponse.json({ error: "scaleColors must be 5 hex colours (#RRGGBB)" }, { status: 400 });
  if (colors.some((c: string) => c.toUpperCase() === RESERVED_RED.toUpperCase()))
    return NextResponse.json({ error: "Red #D21F12 is reserved for alerts" }, { status: 400 });

  const row = { organization_id: orgId, scale_colors: colors.map((c: string) => c.toUpperCase()), updated_at: new Date().toISOString() };
  const { data: existing, error: selErr } = await byOrg(db.from("org_settings").select("id"), orgId).maybeSingle();
  if (selErr) return NextResponse.json({ error: selErr.message }, { status: isMissingTable(selErr) ? 409 : 500 });
  const { error } = existing
    ? await db.from("org_settings").update(row).eq("id", existing.id)
    : await db.from("org_settings").insert(row);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ scaleColors: row.scale_colors });
}
