import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { bestRows, labBase, metricSelect } from "@/lib/labServer";

export const dynamic = "force-dynamic";

/**
 * The Lab dataset (SPEC v3.7 §5d): one row per player for the current season = her domestic competition with
 * the most minutes, with only the requested metrics (radar_data.metricas[key][0]: per 90 or %).
 *
 * GET ?keys=of_xG_p90,of_xA_p90 →
 *   { keys, comps: [{ id, name, country, tier, window }], rows: [[playerId, compIdx, minutes, grupo, clubTier, v0, v1, …]] }
 * Values are null when the metric is missing. Cached in memory per key set for 10 min.
 */
const KEY_RE = /^[A-Za-z0-9_]{2,60}$/;
const MAX_KEYS = 16;
const cache = new Map<string, { at: number; body: any }>();

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const keys = Array.from(
    new Set((req.nextUrl.searchParams.get("keys") || "").split(",").map((k) => k.trim()).filter((k) => KEY_RE.test(k)))
  )
    .sort()
    .slice(0, MAX_KEYS);
  const ck = keys.join(",");
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return NextResponse.json(hit.body);

  const base = await labBase(db);
  const { comps, teamTier } = base;
  const select = ["player_id", "competition_id", "team_id", "minutes_played", "grupo_demarcacion", ...metricSelect(keys)].join(", ");
  let best: Map<string, any>;
  try {
    best = await bestRows(db, base, select);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }

  const compIds: string[] = [];
  const compIdx = new Map<string, number>();
  const rows: any[] = [];
  for (const r of Array.from(best.values())) {
    let ci = compIdx.get(r.competition_id);
    if (ci == null) {
      ci = compIds.length;
      compIds.push(r.competition_id);
      compIdx.set(r.competition_id, ci);
    }
    const vals = keys.map((_, i) => {
      const v = r[`k${i}`];
      const n = Array.isArray(v) ? Number(v[0]) : null;
      return n != null && Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
    });
    rows.push([r.player_id, ci, Number(r.minutes_played) || 0, r.grupo_demarcacion || "", teamTier.get(r.team_id) || null, ...vals]);
  }
  const body = {
    keys,
    comps: compIds.map((id) => ({ id, ...comps.get(id)! })),
    rows,
  };
  cache.set(ck, { at: Date.now(), body });
  return NextResponse.json(body);
}
