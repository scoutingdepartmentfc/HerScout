import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { addChannel, ingestVideos, moveChannel, switchChannel } from "@/lib/hub/videoServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Highlights › Channels panel.
 * POST  { url, leagueId }          → + Add channel (YouTube URL) for this workspace
 * PUT   { channelId, on }          → on/off for this user
 * PUT   { channelId, move: -1|1 }  → ↑↓ within its league for this user
 * PATCH                             → read the feeds now (channels not read in the last 25 min)
 */
export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const b = await req.json().catch(() => ({}));
  if (!s.db || typeof b.url !== "string" || typeof b.leagueId !== "string") return NextResponse.json({ error: "url and leagueId required" }, { status: 400 });
  try {
    return NextResponse.json({ channel: await addChannel(s, b.url, b.leagueId) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Could not add the channel" }, { status: 400 });
  }
}

export async function PUT(req: NextRequest) {
  const s = hubScope(req);
  const b = await req.json().catch(() => ({}));
  if (!s.db || typeof b.channelId !== "string") return NextResponse.json({ error: "channelId required" }, { status: 400 });
  try {
    if (b.move === -1 || b.move === 1) await moveChannel(s, b.channelId, b.move);
    else await switchChannel(s, b.channelId, !!b.on);
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  return NextResponse.json({ report: await ingestVideos(s.db) });
}
