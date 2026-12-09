import { NextRequest, NextResponse } from "next/server";
import { hubScope, scoutProfile } from "@/lib/hub/server";
import { assignMatch, assignOptions, unassignMatch } from "@/lib/hub/mustwatch";

export const dynamic = "force-dynamic";

/**
 * Must-watch › Assign (SPEC_HUB §5, 12d)
 * GET ?matchId= → { current, scouts: [{ id, name, initials, load, busy, baseCity }] }
 * POST { matchId, scoutId, mode: video|live } → assign or re-assign (notifies the scout)
 * DELETE ?matchId= → unassign
 */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  const matchId = new URL(req.url).searchParams.get("matchId");
  if (!s.db || !matchId) return NextResponse.json({ error: "matchId required" }, { status: 400 });
  return NextResponse.json(await assignOptions(s, matchId));
}

export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const body = await req.json().catch(() => ({}));
  if (!s.db || typeof body.matchId !== "string" || typeof body.scoutId !== "string" || !["video", "live"].includes(body.mode))
    return NextResponse.json({ error: "matchId, scoutId and mode (video|live) required" }, { status: 400 });
  try {
    const me = await scoutProfile(s);
    return NextResponse.json(await assignMatch(s, body.matchId, body.scoutId, body.mode, me.name || "Administrator"));
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Could not assign" }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const s = hubScope(req);
  const matchId = new URL(req.url).searchParams.get("matchId");
  if (!s.db || !matchId) return NextResponse.json({ error: "matchId required" }, { status: 400 });
  return NextResponse.json(await unassignMatch(s, matchId));
}
