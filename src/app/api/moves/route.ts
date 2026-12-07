import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/adminGuard";
import { isMissingTable } from "@/lib/movesServer";

export const dynamic = "force-dynamic";

const TYPES = ["permanent", "loan", "free", "return", "unknown"];
const COLS =
  "id, player_id, season_from, season_to, move_date, from_team_id, to_team_id, from_competition_id, to_competition_id, " +
  "from_league_tier, to_league_tier, from_club_tier, to_club_tier, untagged, minutes_from, minutes_to, rating_from, rating_to, " +
  "position_group, source, type, status, detected_by, reviewed_by";

/**
 * Automatic moves (SPEC v3.8 §6.13) for the Moves view and the admin "Detected moves" review list.
 * GET            → every move except ignored ones, with club / league names (compact)
 * GET ?review=1  → admin list: the latest moves, ignored ones included, with player names
 * PATCH          → admin: { id, type? , ignored? } (the pipeline never overwrites a reviewed move)
 */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const review = req.nextUrl.searchParams.get("review") === "1";

  const rows: any[] = [];
  const step = 1000;
  for (let from = 0; from < 50000; from += step) {
    let q = db.from("moves").select(review ? `${COLS}, player:players(name, photo_url)` : COLS);
    if (!review) q = q.neq("status", "ignored");
    const { data, error } = await q.order("season_to", { ascending: false }).order("id").range(from, from + step - 1);
    if (error) {
      if (isMissingTable(error)) return NextResponse.json({ moves: [], teams: {}, leagues: {}, pendingMigration: true });
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    rows.push(...(data || []));
    if (!data || data.length < step || (review && rows.length >= 500)) break;
  }

  // Names for the clubs and leagues involved (one query each)
  const teamIds = Array.from(new Set(rows.flatMap((r) => [r.from_team_id, r.to_team_id]).filter(Boolean)));
  const compIds = Array.from(new Set(rows.flatMap((r) => [r.from_competition_id, r.to_competition_id]).filter(Boolean)));
  const teams: Record<string, { name: string; badgeUrl: string | null; country: string | null }> = {};
  const leagues: Record<string, { name: string; country: string | null }> = {};
  for (let i = 0; i < teamIds.length; i += 300) {
    const { data } = await db.from("teams").select("id, name, badge_url, country").in("id", teamIds.slice(i, i + 300));
    for (const t of data || []) teams[t.id] = { name: t.name, badgeUrl: t.badge_url, country: t.country };
  }
  for (let i = 0; i < compIds.length; i += 300) {
    const { data } = await db.from("competitions").select("id, name, country").in("id", compIds.slice(i, i + 300));
    for (const c of data || []) leagues[c.id] = { name: c.name, country: c.country };
  }

  return NextResponse.json(
    { moves: review ? rows.slice(0, 500) : rows, teams, leagues },
    { headers: { "Cache-Control": "private, max-age=60" } }
  );
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const patch: Record<string, any> = { reviewed_by: "Administrator", reviewed_at: new Date().toISOString() };
  if (body.type != null) {
    if (!TYPES.includes(body.type)) return NextResponse.json({ error: "Invalid type" }, { status: 400 });
    patch.type = body.type;
  }
  if (body.ignored === true) patch.status = "ignored";
  if (body.ignored === false) patch.status = "in_progress"; // the next pipeline run recomputes the outcome

  const { data, error } = await db.from("moves").update(patch).eq("id", id).select(COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: isMissingTable(error) ? 409 : 500 });
  return NextResponse.json({ move: data });
}
