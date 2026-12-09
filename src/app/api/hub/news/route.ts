import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { newsFeed, NewsQuery } from "@/lib/hub/newsServer";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TOPICS = new Set(["all", "watchlists", "transfers", "contracts", "injuries", "national"]);
const PERIODS = new Set(["today", "3d", "7d", "30d"]);

/**
 * News for the tile (limit ≤ 10: top stories first) and the expanded view (SPEC_HUB §6).
 * ?period=today|3d|7d|30d &league=a,b &teams=x,y &topic= &q= &limit= &watch=1 &women=0 &saved=1 (+ global lg / wl)
 */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ items: [] });
  const p = new URL(req.url).searchParams;
  const list = (k: string) => (p.get(k) || "").split(",").map((x) => x.trim()).filter(Boolean);
  const nq: NewsQuery = {
    period: (PERIODS.has(p.get("period") || "") ? p.get("period") : "3d") as NewsQuery["period"],
    league: list("league").length ? list("league") : null,
    teams: list("teams"),
    topic: (TOPICS.has(p.get("topic") || "") ? p.get("topic") : "all") as NewsQuery["topic"],
    q: (p.get("q") || "").slice(0, 80),
    limit: Math.min(100, Math.max(1, Number(p.get("limit")) || 40)),
    watchOnly: p.get("watch") === "1",
    womenOnly: p.get("women") !== "0",
    savedOnly: p.get("saved") === "1",
  };
  try {
    return NextResponse.json(await newsFeed(s, nq));
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "News failed" }, { status: 500 });
  }
}
