import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/adminGuard";
import { recomputeWorldScores, suggestLeagueCoefficients } from "@/lib/worldRecompute";

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  let query = db
    .from("competitions")
    .select("id, name, country, logo_url, tier, strength_coef, strength_coef_suggested, coef_updated_at")
    .order("name")
    .limit(1000);
  if (q) query = query.ilike("name", `%${q}%`);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ leagues: data || [] });
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const competitionId = String(body.competitionId || "");
  if (!competitionId) return NextResponse.json({ error: "competitionId is required" }, { status: 400 });

  const patch: Record<string, any> = { coef_updated_at: new Date().toISOString() };
  if (body.approveSuggested) {
    const { data: cur } = await db.from("competitions").select("strength_coef_suggested").eq("id", competitionId).maybeSingle();
    if (cur?.strength_coef_suggested == null) {
      return NextResponse.json({ error: "No suggested coefficient to approve" }, { status: 400 });
    }
    patch.strength_coef = Number(cur.strength_coef_suggested);
    patch.strength_coef_suggested = null;
  } else if (body.strengthCoef === null) {
    patch.strength_coef = null; // back to the value of the league level
  } else {
    const val = Number(body.strengthCoef);
    if (!Number.isFinite(val) || val < 0.1 || val > 1.0) {
      return NextResponse.json({ error: "strengthCoef must be between 0.10 and 1.00" }, { status: 400 });
    }
    patch.strength_coef = Math.round(val * 1000) / 1000;
  }

  const { data, error } = await db
    .from("competitions")
    .update(patch)
    .eq("id", competitionId)
    .select("id, name, tier, strength_coef, strength_coef_suggested, coef_updated_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ league: data });
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  try {
    if (action === "calibrate") {
      const res = await suggestLeagueCoefficients(db);
      return NextResponse.json({ ok: true, ...res });
    }
    if (action === "recompute") {
      const res = await recomputeWorldScores();
      return NextResponse.json({ ok: true, ...res });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed" }, { status: 500 });
  }
}
