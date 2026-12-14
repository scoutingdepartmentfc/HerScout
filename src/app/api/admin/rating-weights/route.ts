import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/adminGuard";
import { recomputeWorldScores } from "@/lib/worldRecompute";
import { listVersions, loadOfficialWeights, makeCurrent, normaliseWeights, restoreDefault, saveVersion } from "@/lib/ratingWeightsServer";
import { DEFAULT_WEIGHTS, RATING_METRICS } from "@/lib/ratingCatalogue";

export const dynamic = "force-dynamic";

/** RATING_SPEC Administration › Rating weights: official weights, versions and the metric catalogue. */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  try {
    const [{ set, version }, { versions, tableMissing }] = await Promise.all([loadOfficialWeights(db), listVersions(db)]);
    return NextResponse.json({
      current: set,
      currentVersion: version,
      versions,
      tableMissing,
      defaults: normaliseWeights(DEFAULT_WEIGHTS),
      catalogue: Object.values(RATING_METRICS),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed" }, { status: 500 });
  }
}

/**
 * POST { action: "save", weights, position, comment } → new version, current, recompute of every score.
 * POST { action: "restore", id } → an older version becomes current, recompute.
 * POST { action: "reset" } → new version with the Sponda default, recompute.
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const createdBy = String(body.createdBy || "Administrator");
  try {
    let saved: any = null;
    if (action === "save") {
      saved = await saveVersion(db, normaliseWeights(body.weights), { position: body.position ?? null, comment: body.comment ?? null, createdBy });
    } else if (action === "restore") {
      if (!body.id) return NextResponse.json({ error: "id is required" }, { status: 400 });
      await makeCurrent(db, String(body.id));
    } else if (action === "reset") {
      saved = await restoreDefault(db, createdBy);
    } else {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
    // Every stored score (Player Database, Clubs, Lab, 11 Builder…) is recomputed by the pipeline ("puntuar")
    const recompute = await recomputeWorldScores().catch((e: any) => ({ started: false, error: e?.message }));
    return NextResponse.json({ ok: true, saved, recompute });
  } catch (e: any) {
    const missing = /rating_weights|set_current_rating_weights/.test(String(e?.message));
    return NextResponse.json(
      { error: missing ? "The rating_weights table is not in the database yet (migration 20261214120000)." : e?.message || "Failed" },
      { status: 500 }
    );
  }
}
