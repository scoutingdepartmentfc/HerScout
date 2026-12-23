import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { labBase } from "@/lib/labServer";
import { labCommonScale } from "@/lib/scoringV2/labScale";
import { v2Scores } from "@/lib/scoringV2/server";
import { LAB_WARM_KEYS, labDataset } from "@/lib/labDataset";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The Lab dataset (SPEC v3.7 §5d): one row per player for the current season = her domestic competition with
 * the most minutes, with only the requested metrics (radar_data.metricas[key][0]: per 90 or %).
 *
 * GET ?keys=of_xG_p90,of_xA_p90 →
 *   { keys, comps: [{ id, name, country, tier, window }], rows: [[playerId, compIdx, minutes, grupo, clubTier, v0, v1, …]] }
 * Values are null when the metric is missing. Read once per metric and kept: see lib/labDataset.
 */
const KEY_RE = /^[A-Za-z0-9_]{2,60}$/;
const MAX_KEYS = 16;
let warming = false;

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const keys = Array.from(
    new Set((req.nextUrl.searchParams.get("keys") || "").split(",").map((k) => k.trim()).filter((k) => KEY_RE.test(k)))
  )
    .sort()
    .slice(0, MAX_KEYS);

  try {
    const base = await labBase(db);
    const ds = await labDataset(db, base, keys);
    const { comps, teamTier } = base;
    // Scoring v2 §3.7: never raw values of two providers on one axis
    const values = (await v2Scores()) ? labCommonScale(ds, keys) : ds.values;

    const compIds: string[] = [];
    const compIdx = new Map<string, number>();
    const rows: any[] = [];
    ds.rows.forEach(([, playerId, competitionId, teamId, minutes, grupo], i) => {
      if (!comps.has(competitionId)) return;
      let ci = compIdx.get(competitionId);
      if (ci == null) {
        ci = compIds.length;
        compIds.push(competitionId);
        compIdx.set(competitionId, ci);
      }
      rows.push([playerId, ci, minutes, grupo, (teamId && teamTier.get(teamId)) || null, ...keys.map((k) => values[k]?.[i] ?? null)]);
    });

    // The metrics of the role presets, read in the background so the next click does not wait
    if (!warming && LAB_WARM_KEYS.some((k) => !ds.values[k])) {
      warming = true;
      void labDataset(db, base, LAB_WARM_KEYS)
        .catch((e) => console.warn("[LAB] warm failed:", e))
        .finally(() => (warming = false));
    }
    return NextResponse.json({ keys, comps: compIds.map((id) => ({ id, ...comps.get(id)! })), rows });
  } catch (e: any) {
    console.error("[LAB] data:", e);
    return NextResponse.json({ error: "The database is busy and did not answer in time." }, { status: 503 });
  }
}
