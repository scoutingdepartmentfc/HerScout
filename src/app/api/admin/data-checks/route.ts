import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { supabaseAdmin } from "@/lib/supabase";
import { loadOfficialWeights } from "@/lib/ratingWeightsServer";
import { recomputeWorldScores } from "@/lib/worldRecompute";
import { checksFile, saveV2Settings, v2State } from "@/lib/scoringV2/server";

export const dynamic = "force-dynamic";

const LIMITS: [number, number] = [90, 450];

/** SPEC_SCORING_V2 §3.2 — results of the last run, and the settings of the score. `?summary=1`: only the counts. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    const { settings, current } = await v2State(true);
    if (req.nextUrl.searchParams.get("summary"))
      return NextResponse.json({ failed: current?.failed ?? 0, newFailures: current?.newFailures ?? 0, at: current?.at ?? null });
    const [file, weights, statsRes] = await Promise.all([
      current ? checksFile(current.run) : null,
      loadOfficialWeights(supabaseAdmin as any),
      (supabaseAdmin as any)
        .from("player_season_stats")
        .select("player_id, competition_id, minutes_played, assists_p90, xa_p90, players(name, match_name), competitions(name)")
        .gte("minutes_played", 450)
        .limit(4000),
    ]);
    const assistsVsXa: { playerId: string; name: string; league: string; assists: number; xa: number; ratio: number | null }[] = [];
    for (const r of statsRes.data || []) {
      const mins = Number(r.minutes_played || 0);
      const ast = Math.round(Number(r.assists_p90 || 0) * (mins / 90));
      const xa = Number(r.xa_p90 || 0) * (mins / 90);
      if (ast >= 3 && (xa === 0 || ast / xa >= 3)) {
        assistsVsXa.push({
          playerId: r.player_id,
          name: r.players?.match_name || r.players?.name || r.player_id,
          league: r.competitions?.name || r.competition_id || "—",
          assists: ast,
          xa: Number(xa.toFixed(2)),
          ratio: xa > 0 ? Number((ast / xa).toFixed(1)) : null,
        });
      }
    }
    assistsVsXa.sort((a, b) => (b.ratio ?? 999) - (a.ratio ?? 999));

    return NextResponse.json({
      settings,
      limits: LIMITS,
      run: current ? { at: current.at, weightsVersion: current.weightsVersion, displayMin: current.displayMin } : null,
      recalculating: !!current && (current.weightsVersion !== weights.version || current.displayMin !== settings.displayMin),
      checks: file?.checks ?? [],
      assistsVsXa: assistsVsXa.slice(0, 50),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not load the data checks" }, { status: 500 });
  }
}

/** PUT { displayMin } or { on }. A new minimum starts the recalculation. */
export async function PUT(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const { settings, current } = await v2State(true);
  const next = { ...settings };
  if (body.displayMin !== undefined) {
    const m = Number(body.displayMin);
    if (!Number.isInteger(m) || m < LIMITS[0] || m > LIMITS[1]) return NextResponse.json({ error: `Between ${LIMITS[0]}′ and ${LIMITS[1]}′` }, { status: 400 });
    next.displayMin = m;
  }
  if (typeof body.on === "boolean") {
    if (body.on && !current) return NextResponse.json({ error: "There are no new scores yet: run the recalculation first" }, { status: 400 });
    next.on = body.on;
  }
  try {
    await saveV2Settings(next);
    let warning: string | null = null;
    if (next.displayMin !== settings.displayMin) await recomputeWorldScores().catch((e) => (warning = `Saved, but the recalculation did not start: ${e?.message || e}`));
    return NextResponse.json({ settings: next, warning });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not save" }, { status: 500 });
  }
}
