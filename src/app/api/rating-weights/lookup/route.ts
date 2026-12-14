import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isDomesticRow } from "@/lib/internationalCompetitions";

export const dynamic = "force-dynamic";

/**
 * Rating weights preview pickers: GET ?type=players&q=… (8 players by name) · GET ?type=leagues (leagues with an
 * active season, by level then name).
 */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ items: [] });
  const type = req.nextUrl.searchParams.get("type");
  if (type === "leagues") {
    const { data } = await db
      .from("competitions")
      .select("id, name, country, tier, active_season_id")
      .not("active_season_id", "is", null)
      .order("name")
      .limit(500);
    const items = (data || [])
      // Domestic leagues only (no international cups, national-team tournaments or friendlies)
      .filter((c: any) => c.tier && isDomesticRow({ competition_id: c.id, competitions: { country: c.country } } as any) && !/friendl/i.test(c.name))
      .sort((a: any, b: any) => String(a.tier).localeCompare(String(b.tier)) || a.name.localeCompare(b.name));
    return NextResponse.json({ items });
  }
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) return NextResponse.json({ items: [] });
  const { data } = await db
    .from("players")
    .select("id, name, match_name, photo_url, fotmob_photo_url, primary_position, current_league_name")
    .or(`name.ilike.%${q.replace(/[%,()]/g, " ")}%,match_name.ilike.%${q.replace(/[%,()]/g, " ")}%`)
    .limit(8);
  return NextResponse.json({ items: data || [] });
}
