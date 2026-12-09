import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { videosFeed } from "@/lib/hub/videoServer";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const KINDS = new Set(["highlights", "interview", "press", "other"]);

/** Highlights for the tile and the expanded view (SPEC_HUB §7). ?league=a,b &teams=x,y &kinds=highlights,interview &q= &limit= (+ global lg) */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ items: [] });
  const p = new URL(req.url).searchParams;
  const list = (k: string) => (p.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);
  const kinds = list("kinds").filter((k) => KINDS.has(k));
  try {
    return NextResponse.json(
      await videosFeed(s, {
        league: list("league").length ? list("league") : null,
        teams: list("teams"),
        kinds: kinds.length ? kinds : ["highlights"],
        q: (p.get("q") || "").slice(0, 80),
        limit: Math.min(60, Math.max(1, Number(p.get("limit")) || 24)),
      }),
    );
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Highlights failed" }, { status: 500 });
  }
}
