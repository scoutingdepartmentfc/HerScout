import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { mustWatchTile } from "@/lib/hub/mustwatch";
import { cachedHubTile, HUB_TILE_TTL } from "@/lib/hub/tileCache";
import { activityTile, contractsTile, movesTile, reportsTile, spottedTile, standingsTile, tickerData, totwTile } from "@/lib/hub/tiles";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** One endpoint per tile so each loads on its own (skeleton, then content). ?lg=&wl= global filters, ?full=1 expanded. */
export async function GET(req: NextRequest, { params }: { params: { tile: string } }) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const url = new URL(req.url);
  const bypass = url.searchParams.has("v") && url.searchParams.get("v") !== "0";
  const scopeKey = [
    params.tile,
    s.orgId,
    s.userKey,
    s.leagues?.join(",") || "",
    s.watchlists?.join(",") || "",
    s.full ? "1" : "0",
    params.tile === "standings" || params.tile === "totw" ? url.searchParams.get("league") || "" : "",
  ].join("|");
  try {
    const body = await cachedHubTile(scopeKey, HUB_TILE_TTL[params.tile] ?? 60e3, bypass, () => build(params.tile, s, url));
    if (body === null) return NextResponse.json({ error: "Unknown tile" }, { status: 404 });
    return NextResponse.json(body);
  } catch (e: any) {
    console.error(`Hub tile ${params.tile} failed:`, e?.message || e);
    return NextResponse.json({ error: e?.message || "Tile failed" }, { status: 500 });
  }
}

async function build(tile: string, s: ReturnType<typeof hubScope>, url: URL) {
  switch (tile) {
    case "mustwatch":
      return mustWatchTile(s);
    case "contracts":
      return contractsTile(s);
    case "ticker":
      return tickerData(s);
    case "reports":
      return reportsTile(s);
    case "standings":
      return standingsTile(s, url.searchParams.get("league"));
    case "totw":
      return totwTile(s, url.searchParams.get("league")?.split(",").filter(Boolean) || null);
    case "spotted":
      return spottedTile(s);
    case "activity":
      return activityTile(s);
    case "moves":
      return movesTile(s);
    default:
      return null;
  }
}
