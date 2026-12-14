import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { hubScope } from "@/lib/hub/server";
import { getPrefs, setPrefs } from "@/lib/hub/prefs";
import { loadOfficialWeights, normaliseWeights } from "@/lib/ratingWeightsServer";
import { DEFAULT_WEIGHTS, RATING_METRICS, RATING_POSITIONS, validateWeights } from "@/lib/ratingCatalogue";

export const dynamic = "force-dynamic";

const VIEW_KEY = "app";

/**
 * RATING_SPEC — weights for every signed-in user: official (read only), the metric catalogue, and the user's
 * "Try for me only" weights (user_view_prefs.rating_weights_test = { active, weights }).
 */
export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  const { set, version } = await loadOfficialWeights(db);
  const s = hubScope(req);
  const prefs = s.db ? await getPrefs(s, VIEW_KEY) : {};
  const test = prefs?.rating_weights_test || null;
  return NextResponse.json({
    official: set,
    officialVersion: version,
    defaults: normaliseWeights(DEFAULT_WEIGHTS),
    catalogue: Object.values(RATING_METRICS),
    test: test ? { active: !!test.active, weights: normaliseWeights(test.weights) } : { active: false, weights: null },
  });
}

/** PUT { active, weights } — the user's test weights (never change the official score). */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ ok: false }, { status: 500 });
  let weights = null;
  if (body.weights) {
    for (const p of RATING_POSITIONS) {
      const err = body.weights[p] ? validateWeights(body.weights[p]) : null;
      if (err) return NextResponse.json({ error: `${p}: ${err}` }, { status: 400 });
    }
    weights = normaliseWeights(body.weights);
  }
  try {
    await setPrefs(s, VIEW_KEY, { rating_weights_test: weights || body.active ? { active: !!body.active, weights } : null });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Failed" }, { status: 500 });
  }
}
