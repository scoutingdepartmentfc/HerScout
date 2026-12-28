import { NextRequest, NextResponse } from "next/server";
import { hubScope, myLeagues, scoutProfile, visibleWatchlists } from "@/lib/hub/server";
import { getPrefs } from "@/lib/hub/prefs";
import { mergeLayout } from "@/lib/hub/logic";

export const dynamic = "force-dynamic";

/** Everything the Hub page needs before the tiles: filters' options, the user, the saved layout, flags. */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ leagues: [], watchlists: [], layout: mergeLayout(null), profile: null, flags: {} });
  const [leagues, watchlists, profile, prefs] = await Promise.all([
    myLeagues(s.db, s.orgId),
    visibleWatchlists(s),
    scoutProfile(s),
    getPrefs(s, "hub"),
  ]);
  return NextResponse.json({
    leagues,
    watchlists,
    profile,
    layout: mergeLayout(prefs.tiles),
    totw: prefs.totw && typeof prefs.totw === "object" ? { country: prefs.totw.country || null, league: prefs.totw.league || null } : null,
    standingsTabs: Array.isArray(prefs.standings) ? prefs.standings : null,
    filters: prefs.filters || { leagues: null, watchlists: null },
    flags: { briefAudio: process.env.NEXT_PUBLIC_HUB_BRIEF_AUDIO === "1" },
  });
}
