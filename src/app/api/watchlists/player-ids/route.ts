import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";

export const dynamic = "force-dynamic";

/** Ids of every player in a watchlist the scout can see (The Lab "Watchlist highlight"). */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ ids: [] });
  const scoutId = scoutOf(req);
  const { data: lists, error } = await byOrg(db.from("watchlists").select("id, visibility, owner_scout_id"), orgOf(req));
  if (error) return NextResponse.json({ ids: [] });
  const { data: members } = scoutId ? await db.from("watchlist_members").select("watchlist_id").eq("scout_id", scoutId) : { data: [] };
  const mem = new Set((members || []).map((m: any) => m.watchlist_id));
  const vis = (lists || [])
    .filter((l: any) => !scoutId || !l.owner_scout_id || l.owner_scout_id === scoutId || l.visibility === "shared" || mem.has(l.id))
    .map((l: any) => l.id);
  if (!vis.length) return NextResponse.json({ ids: [] });
  const { data: items } = await db.from("watchlist_players").select("player_id").in("watchlist_id", vis);
  return NextResponse.json({ ids: Array.from(new Set((items || []).map((i: any) => i.player_id))) });
}
