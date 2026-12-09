import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { mustWatchTile } from "@/lib/hub/mustwatch";
import { activityTile, contractsTile, movesTile, reportsTile, spottedTile, standingsTile, tickerData, totwTile } from "@/lib/hub/tiles";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Short server cache per tile × user × filters (heavy tiles longer); ?v= (client refresh counter) busts it
const memo = new Map<string, { at: number; body: any }>();
const TTL: Record<string, number> = { totw: 10 * 60e3, spotted: 10 * 60e3, standings: 5 * 60e3, ticker: 15 * 60e3, mustwatch: 30e3 };

/** One endpoint per tile so each loads on its own (skeleton, then content). ?lg=&wl= global filters, ?full=1 expanded. */
export async function GET(req: NextRequest, { params }: { params: { tile: string } }) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const url = new URL(req.url);
  const key = `${params.tile}|${s.orgId}|${s.userKey}|${url.search}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < (TTL[params.tile] ?? 60e3)) return NextResponse.json(hit.body);
  const res = await build(params.tile, s, url);
  if (res.status === 200) {
    if (memo.size > 500) memo.clear();
    memo.set(key, { at: Date.now(), body: await res.clone().json() });
  }
  return res;
}

async function build(tile: string, s: ReturnType<typeof hubScope>, url: URL) {
  try {
    switch (tile) {
      case "mustwatch":
        return NextResponse.json(await mustWatchTile(s));
      case "contracts":
        return NextResponse.json(await contractsTile(s));
      case "ticker":
        return NextResponse.json(await tickerData(s));
      case "reports":
        return NextResponse.json(await reportsTile(s));
      case "standings":
        return NextResponse.json(await standingsTile(s, url.searchParams.get("league")));
      case "totw":
        return NextResponse.json(await totwTile(s));
      case "spotted":
        return NextResponse.json(await spottedTile(s));
      case "activity":
        return NextResponse.json(await activityTile(s));
      case "moves":
        return NextResponse.json(await movesTile(s));
      default:
        return NextResponse.json({ error: "Unknown tile" }, { status: 404 });
    }
  } catch (e: any) {
    console.error(`Hub tile ${tile} failed:`, e?.message || e);
    return NextResponse.json({ error: e?.message || "Tile failed" }, { status: 500 });
  }
}
