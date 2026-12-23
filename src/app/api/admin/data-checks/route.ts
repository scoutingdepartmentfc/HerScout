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
    const [file, weights] = await Promise.all([current ? checksFile(current.run) : null, loadOfficialWeights(supabaseAdmin as any)]);
    return NextResponse.json({
      settings,
      limits: LIMITS,
      run: current ? { at: current.at, weightsVersion: current.weightsVersion, displayMin: current.displayMin } : null,
      recalculating: !!current && (current.weightsVersion !== weights.version || current.displayMin !== settings.displayMin),
      checks: file?.checks ?? [],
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
