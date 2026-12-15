import { isCurrentSeason } from "@/lib/currentSeason";
import { INTERNATIONAL_IDS, INTERNATIONAL_REGIONS } from "@/lib/internationalCompetitions";

/**
 * Server helpers of The Lab: the "current season row" of each player (her domestic competition with the most
 * minutes in an active season) and the base maps (competitions, club tiers, seasons).
 */
export type LabComp = { name: string; country: string | null; tier: string | null; window: string | null };
export interface LabBase {
  at: number;
  seasonIds: string[];
  /** season id → start year ("2025/2026" → 2025, "2026" → 2026) */
  seasonYear: Map<string, number>;
  comps: Map<string, LabComp>;
  teamTier: Map<string, string>;
}

let baseCache: LabBase | null = null;

export async function labBase(db: any): Promise<LabBase> {
  if (baseCache && Date.now() - baseCache.at < 10 * 60 * 1000) return baseCache;
  const [{ data: seasons, error: seasonsError }, compsRes, { data: teams }] = await Promise.all([
    db.from("seasons").select("id, name, is_active, end_date"),
    db.from("competitions").select("id, name, country, tier, transfer_window"),
    db.from("teams").select("id, tier").not("tier", "is", null).limit(20000),
  ]);
  // Without seasons every view would come out empty, and stay so for 10 min
  if (seasonsError || !seasons?.length) throw new Error(seasonsError?.message || "No seasons");
  // transfer_window arrives with the v3.8 migration
  const comps = compsRes.error ? (await db.from("competitions").select("id, name, country, tier")).data : compsRes.data;
  const seasonIds = (seasons || []).filter((s: any) => isCurrentSeason(s)).map((s: any) => s.id);
  const seasonYear = new Map<string, number>();
  for (const s of seasons || []) {
    const m = /(\d{4})/.exec(String(s.name || ""));
    if (m) seasonYear.set(s.id, Number(m[1]));
  }
  const map = new Map<string, LabComp>();
  for (const c of comps || []) {
    if (INTERNATIONAL_IDS.has(c.id) || INTERNATIONAL_REGIONS.has(c.country || "")) continue;
    map.set(c.id, { name: c.name, country: c.country || null, tier: c.tier || null, window: c.transfer_window || null });
  }
  const teamTier = new Map<string, string>((teams || []).map((t: any) => [t.id, t.tier]));
  baseCache = { at: Date.now(), seasonIds, seasonYear, comps: map, teamTier };
  return baseCache;
}

/**
 * Best (most minutes, domestic) row per player in the given seasons. `select` must include player_id,
 * competition_id and minutes_played. `playerIds` narrows the query (chunks of 200).
 */
export async function bestRows(db: any, base: LabBase, select: string, opts: { seasonIds?: string[]; playerIds?: string[] } = {}): Promise<Map<string, any>> {
  const best = new Map<string, any>();
  const keep = (r: any) => {
    if (!base.comps.has(r.competition_id)) return;
    const prev = best.get(r.player_id);
    if (!prev || (Number(r.minutes_played) || 0) > (Number(prev.minutes_played) || 0)) best.set(r.player_id, r);
  };
  const seasonIds = opts.seasonIds || base.seasonIds;

  if (opts.playerIds) {
    for (let i = 0; i < opts.playerIds.length; i += 200) {
      const { data, error } = await db
        .from("player_season_stats")
        .select(select)
        .in("player_id", opts.playerIds.slice(i, i + 200))
        .in("season_id", seasonIds)
        .gt("minutes_played", 0)
        .not("radar_data", "is", null)
        .limit(5000);
      if (error) throw new Error(error.message);
      (data || []).forEach(keep);
    }
    return best;
  }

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
        (data || []).forEach(keep);
        if (!data || data.length < 1000) break;
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return best;
}

export const metricSelect = (keys: string[]) => keys.map((k, i) => `k${i}:radar_data->metricas->${k}`);
