import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isCurrentSeason } from "@/lib/currentSeason";
import { INTERNATIONAL_IDS, INTERNATIONAL_REGIONS } from "@/lib/internationalCompetitions";

export const dynamic = "force-dynamic";

/**
 * The Lab dataset (SPEC v3.7 §5d): one row per player for the current season = her domestic competition with
 * the most minutes, with only the requested metrics (radar_data.metricas[key][0]: per 90 or %).
 *
 * GET ?keys=of_xG_p90,of_xA_p90 →
 *   { keys, comps: [{ id, name, country }], rows: [[playerId, compIdx, minutes, grupo, v0, v1, …]] }
 * Values are null when the metric is missing. Cached in memory per key set for 10 min.
 */
const KEY_RE = /^[A-Za-z0-9_]{2,60}$/;
const MAX_KEYS = 16;
const cache = new Map<string, { at: number; body: any }>();
let baseCache: { at: number; seasonIds: string[]; comps: Map<string, { name: string; country: string | null }> } | null = null;

async function base(db: any) {
  if (baseCache && Date.now() - baseCache.at < 10 * 60 * 1000) return baseCache;
  const [{ data: seasons }, { data: comps }] = await Promise.all([
    db.from("seasons").select("id, is_active, end_date"),
    db.from("competitions").select("id, name, country"),
  ]);
  const seasonIds = (seasons || []).filter((s: any) => isCurrentSeason(s)).map((s: any) => s.id);
  const map = new Map<string, { name: string; country: string | null }>();
  for (const c of comps || []) {
    if (INTERNATIONAL_IDS.has(c.id) || INTERNATIONAL_REGIONS.has(c.country || "")) continue;
    map.set(c.id, { name: c.name, country: c.country || null });
  }
  baseCache = { at: Date.now(), seasonIds, comps: map };
  return baseCache;
}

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

  const { seasonIds, comps } = await base(db);
  const select = ["player_id", "competition_id", "minutes_played", "grupo_demarcacion", ...keys.map((k, i) => `k${i}:radar_data->metricas->${k}`)].join(", ");

  const best = new Map<string, any>();
  // 8 seasons at a time (there are ~70 active seasons across leagues)
  let next = 0;
  const worker = async () => {
    while (next < seasonIds.length) {
      const sid = seasonIds[next++];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db
          .from("player_season_stats")
          .select(select)
          .eq("season_id", sid)
          .gt("minutes_played", 0)
          .not("radar_data", "is", null)
          .order("id")
          .range(from, from + 999);
        if (error) throw new Error(error.message);
        for (const r of data || []) {
          if (!comps.has(r.competition_id)) continue;
          const prev = best.get(r.player_id);
          if (!prev || (Number(r.minutes_played) || 0) > (Number(prev.minutes_played) || 0)) best.set(r.player_id, r);
        }
        if (!data || data.length < 1000) break;
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: 8 }, worker));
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
    rows.push([r.player_id, ci, Number(r.minutes_played) || 0, r.grupo_demarcacion || "", ...vals]);
  }
  const body = {
    keys,
    comps: compIds.map((id) => ({ id, name: comps.get(id)!.name, country: comps.get(id)!.country })),
    rows,
  };
  cache.set(ck, { at: Date.now(), body });
  return NextResponse.json(body);
}
