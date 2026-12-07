import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { retagMoves } from "@/lib/movesServer";
import { requireAdmin } from "@/lib/adminGuard";

const LEAGUE_TIERS = ["L1", "L2", "L3", "L4", "L5"];

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const onlyUnset = req.nextUrl.searchParams.get("unset") === "1";

  let query = db.from("competitions").select("id, name, country, logo_url, tier, tier_updated_at").order("name").limit(200);
  if (q) query = query.ilike("name", `%${q}%`);
  if (onlyUnset) query = query.is("tier", null);
  const { data, error } = await query;
  if (error) {
    // Fallback if tier column hasn't been migrated yet
    const { data: fb, error: fbErr } = await db.from("competitions").select("id, name, country, logo_url").order("name").limit(200);
    if (fbErr) return NextResponse.json({ error: fbErr.message }, { status: 500 });
    return NextResponse.json({ leagues: (fb || []).map((l: any) => ({ ...l, tier: null })) });
  }
  return NextResponse.json({ leagues: data || [] });
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const competitionId = String(body.competitionId || "");
  const tier = body.tier == null || body.tier === "" ? null : String(body.tier);
  if (!competitionId) return NextResponse.json({ error: "competitionId is required" }, { status: 400 });
  if (tier !== null && !LEAGUE_TIERS.includes(tier)) return NextResponse.json({ error: "Invalid league tier" }, { status: 400 });

  const { data: prev } = await db.from("competitions").select("tier").eq("id", competitionId).maybeSingle();
  const { data, error } = await db
    .from("competitions")
    .update({ tier, tier_updated_by: "Administrator", tier_updated_at: new Date().toISOString() })
    .eq("id", competitionId)
    .select("id, name, tier, tier_updated_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if ((prev?.tier ?? null) !== tier) {
    await db
      .from("league_tier_history")
      .insert({ competition_id: competitionId, old_tier: prev?.tier ?? null, new_tier: tier, changed_by: "Administrator" })
      .then(() => {}, () => {});
    await retagMoves(db, "league", competitionId, tier).catch(() => null);
  }
  return NextResponse.json({ league: data });
}
