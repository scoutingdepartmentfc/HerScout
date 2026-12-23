import { NextRequest, NextResponse } from "next/server";
import { cdnCacheHeaders } from "@/lib/cdnCache";
import { isLowSample } from "@/lib/sampleSize";
import { fetchTeamMatches } from "@/lib/teamMatches";
import { supabaseAdmin } from "@/lib/supabase";
import { statValue } from "@/lib/positionRadar";
import { positionalConfigFor, withWeights } from "@/lib/positionalStatsConfig";
import { loadOfficialWeights, normaliseWeights } from "@/lib/ratingWeightsServer";
import { hubScope } from "@/lib/hub/server";
import { getPrefs } from "@/lib/hub/prefs";
import { computeRatingTrend } from "@/lib/ratingTrend";
import { getPositionBadge } from "@/lib/positions";
import { ABOVE_TEAM_GAP, TAG_MIN_MINUTES, aboveTeamGap, clinicalInPool, previousSeasonName, teamMeans } from "@/lib/ratingTags";
import { isDomesticRow, ratingRow } from "@/lib/internationalCompetitions";
import { v2Scores, v2State, withV2 } from "@/lib/scoringV2/server";
import { v2Profile } from "@/lib/scoringV2/profile";
import { PoolStats, ScoreRow, addTeamShare, addRatingMetrics, adjustForSample, choosePools, coefFor, broaderGroups, exactPercentile as exactPct, minMaxScore, percentileLinear } from "@/lib/positionalScoring";

/**
 * Positional Stats (Block 3), Similar Players (Block 4), and Positional Radar (Block 5)
 * GET /api/players/[id]/radar?competition=&season=&seasonName=&position=&comparePlayerId=
 *
 * SPEC §6.6 / v3.9 §1: Percentile pool = same position, same league, season, min. 450 minutes (widened to the
 * position group if < 20); League and World percentiles and OVR from src/lib/positionalScoring.ts (same numbers as
 * player_season_stats.ovr_league / ovr_world).
 * SPEC §2.4: Similar players = percentile-gap similarity (100 - RMS) of percentile vectors of block 3 metrics,
 *            same position group, min. 600 minutes.
 */

const MIN_SIMILAR_MINUTES = 600;
const FALLBACK_SIMILAR_MINUTES = 300;

type Row = ScoreRow & {
  season_id: string;
  minutes_played: number | null;
  demarcacion?: string | null;
  metricas: Record<string, [number, number]> | null;
  players?: {
    id?: string;
    name?: string;
    match_name?: string;
    photo_url?: string;
    fotmob_photo_url?: string;
    country?: string;
    birth_date?: string;
    primary_position?: string;
  } | null;
  teams?: { name?: string; badge_url?: string } | null;
  competitions?: { name?: string } | null;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const poolCache = new Map<string, { at: number; rows: Row[] }>();
const poolInflight = new Map<string, Promise<Row[]>>();
const teamCache = new Map<string, { at: number; rows: ScoreRow[] }>();
const teamInflight = new Map<string, Promise<ScoreRow[]>>();
let compCoefCache: { at: number; map: Map<string, number> } | null = null;
let compCoefInflight: Promise<Map<string, number>> | null = null;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function loadCompCoef(db: any): Promise<Map<string, number>> {
  if (compCoefCache && Date.now() - compCoefCache.at < CACHE_TTL_MS) return compCoefCache.map;
  if (compCoefInflight) return compCoefInflight;
  compCoefInflight = (async () => {
    let { data: compRows, error: compErr } = await db.from("competitions").select("id, tier, strength_coef");
    if (compErr) ({ data: compRows } = await db.from("competitions").select("id, tier"));
    const map = new Map<string, number>();
    for (const c of (compRows || []) as any[]) map.set(c.id, coefFor(c));
    compCoefCache = { at: Date.now(), map };
    return map;
  })();
  try {
    return await compCoefInflight;
  } finally {
    compCoefInflight = null;
  }
}

async function loadPool(db: any, seasonIds: string[], grupos: string[]): Promise<Row[]> {
  const resetAt = (globalThis as { __herscoutRadarCacheResetAt?: number }).__herscoutRadarCacheResetAt ?? 0;
  const key = `${grupos.slice().sort().join(",")}|${[...seasonIds].sort().join(",")}`;
  const hit = poolCache.get(key);
  if (hit && hit.at >= resetAt && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;
  const pending = poolInflight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const PAGE = 500;
    const chunks = chunk(seasonIds, 8);
    const parts = await Promise.all(
      chunks.map(async (sIds) => {
        const rows: Row[] = [];
        // Keyset paging (id > last): an offset makes Postgres read the radar_data of every skipped row
        for (let last: string | null = null; ; ) {
          let qb = db
            .from("player_season_stats")
            .select(
              "id, player_id, competition_id, season_id, team_id, grupo_demarcacion, minutes_played, demarcacion, metricas:radar_data->metricas, players ( id, name, match_name, photo_url, fotmob_photo_url, country, birth_date, primary_position ), teams ( name, badge_url ), competitions ( name )"
            )
            .in("season_id", sIds)
            .in("grupo_demarcacion", grupos)
            .not("radar_data", "is", null);
          if (last) qb = qb.gt("id", last);
          const { data, error } = await qb.order("id").limit(PAGE);
          if (error) throw new Error(error.message);
          rows.push(...(data || []));
          if (!data || data.length < PAGE) break;
          last = data[data.length - 1].id;
        }
        return rows;
      })
    );
    const rows = parts.flat();
    poolCache.set(key, { at: Date.now(), rows });
    return rows;
  })();

  poolInflight.set(key, job);
  try {
    return await job;
  } finally {
    poolInflight.delete(key);
  }
}

/** Percentile (0-100) of v within vals: best = 100, last = 0, ties share higher (§1A.1) */
function percentile(vals: number[], v: number, invert = false): number | null {
  return exactPct([...vals].sort((a, b) => a - b), v, invert);
}

/** Goals of every team in these seasons (all positions), for the "share of team G+A" metric. */
async function loadTeamRows(db: any, seasonIds: string[]): Promise<ScoreRow[]> {
  const key = [...seasonIds].sort().join(",");
  const hit = teamCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;
  const pending = teamInflight.get(key);
  if (pending) return pending;

  const job = (async () => {
    const PAGE = 500;
    const chunks = chunk(seasonIds, 10);
    const parts = await Promise.all(
      chunks.map(async (sIds) => {
        const rows: ScoreRow[] = [];
        for (let last: string | null = null; ; ) {
          let qb = db
            .from("player_season_stats")
            // goals_p90 / xg_p90 columns = radar_data.metricas values, without reading the whole JSON of every row
            .select("id, player_id, competition_id, season_id, team_id, minutes_played, g:goals_p90, x:xg_p90")
            .in("season_id", sIds)
            .not("team_id", "is", null);
          if (last) qb = qb.gt("id", last);
          const { data, error } = await qb.order("id").limit(PAGE);
          if (error) throw new Error(error.message);
          for (const r of data || []) {
            // The columns are plain numbers; metricas holds [value, note]
            const metricas: Record<string, number[]> = {};
            if (r.g != null) metricas.of_goles_p90 = [Number(r.g)];
            if (r.x != null) metricas.of_xG_p90 = [Number(r.x)];
            rows.push({ ...r, metricas });
          }
          if (!data || data.length < PAGE) break;
          last = data[data.length - 1].id;
        }
        return rows;
      })
    );
    const rows = parts.flat();
    teamCache.set(key, { at: Date.now(), rows });
    return rows;
  })();

  teamInflight.set(key, job);
  try {
    return await job;
  } finally {
    teamInflight.delete(key);
  }
}

/**
 * Similarity 0-100 between two percentile vectors: 100 - RMS of the percentile gaps, only over the metrics both
 * players have (null = no data, e.g. Wyscout leagues without big chances). Cosine over raw 0-100 percentiles
 * gave ~100% to any two strong players. Fewer than 3 shared metrics → 0 (not comparable).
 */
function percentileSimilarity(a: (number | null)[], b: (number | null)[]): number {
  let sq = 0;
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x == null || y == null) continue;
    sq += (x - y) * (x - y);
    n++;
  }
  if (n < 3) return 0;
  return Math.max(0, 100 - Math.sqrt(sq / n));
}

/**
 * RATING_SPEC tags (never change the score). "Above her team": stored League score − mean of her team (≥ 450′, same
 * competition and season) ≥ +12. "Clinical finisher": (goals − xG) per shot positive and top 20 % of her position in
 * her league, this season and the previous one.
 */
async function loadTags(db: any, mine: any, allOwn: any[], grupo: string, v2: Awaited<ReturnType<typeof v2Scores>> = null) {
  const tags: { id: string; label: string; detail: string }[] = [];
  const finishPool = async (row: any, g: string) => {
    const { data } = await db
      .from("player_season_stats")
      .select("player_id, minutes_played, g:radar_data->metricas->of_goles_p90, x:radar_data->metricas->of_xG_p90, s:radar_data->metricas->of_tiros_p90")
      .eq("competition_id", row.competition_id)
      .eq("season_id", row.season_id)
      .eq("grupo_demarcacion", g)
      .gte("minutes_played", TAG_MIN_MINUTES)
      .limit(2000);
    return clinicalInPool(
      (data || []).map((r: any) => ({ playerId: r.player_id, minutes: Number(r.minutes_played) || 0, metricas: { of_goles_p90: r.g, of_xG_p90: r.x, of_tiros_p90: r.s } }))
    );
  };
  const prevName = previousSeasonName(mine.seasons?.name);
  const prevRows = prevName ? allOwn.filter((r) => r.seasons?.name === prevName) : [];
  const prev = prevRows.length ? ratingRow(prevRows) : null;

  const [team, nowClinical, prevClinical] = await Promise.all([
    mine.team_id
      ? db
          .from("player_season_stats")
          .select("id, player_id, team_id, ovr_league, minutes_played")
          .eq("team_id", mine.team_id)
          .eq("competition_id", mine.competition_id)
          .eq("season_id", mine.season_id)
          .gte("minutes_played", TAG_MIN_MINUTES)
          .then((r: any) => withV2(r.data || [], v2))
      : Promise.resolve([]),
    Number(mine.minutes_played) >= TAG_MIN_MINUTES ? finishPool(mine, grupo) : Promise.resolve(new Set<string>()),
    prev && Number(prev.minutes_played) >= TAG_MIN_MINUTES ? finishPool(prev, prev.grupo_demarcacion || grupo) : Promise.resolve(new Set<string>()),
  ]);

  const means = teamMeans(team.map((r: any) => ({ playerId: r.player_id, teamId: r.team_id, score: r.ovr_league, minutes: Number(r.minutes_played) || 0 })));
  const gap = aboveTeamGap(mine.ovr_league, Number(mine.minutes_played) || 0, means.get(mine.team_id));
  if (gap != null && gap >= ABOVE_TEAM_GAP)
    tags.push({ id: "above_team", label: "Above her team", detail: `+${Math.round(gap)} over her team's average score (${Math.round(means.get(mine.team_id)!.mean)})` });
  if (nowClinical.has(mine.player_id) && prevClinical.has(mine.player_id))
    tags.push({ id: "clinical", label: "Clinical finisher", detail: `Goals − xG per shot in the top 20 % of her position in ${prevName} and ${mine.seasons?.name}` });
  return { tags, aboveTeamGap: gap };
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const q = req.nextUrl.searchParams;
  const playerId = params.id;

  try {
    // 1. Fetch all player-season rows with radar_data for this player
    const { data: own, error: ownErr } = await db
      .from("player_season_stats")
      .select(
        "id, player_id, competition_id, season_id, team_id, ovr_league, minutes_played, matches_played, grupo_demarcacion, metricas:radar_data->metricas, seasons ( name, start_date ), competitions ( name, country ), players ( name, match_name, photo_url, fotmob_photo_url ), teams ( name, badge_url )"
      )
      .eq("player_id", playerId)
      .not("radar_data", "is", null);

    if (ownErr) throw new Error(ownErr.message);
    const v2 = await v2Scores();
    const allOwn: any[] = withV2((own || []) as any[], v2).sort(
      (a: any, b: any) =>
        String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")) ||
        (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0)
    );
    if (!allOwn.length) return NextResponse.json({ available: false }, { headers: cdnCacheHeaders() });

    const reqComp = q.get("competition");
    const reqSeason = q.get("season");
    const reqSeasonName = q.get("seasonName");

    let mine: any = null;
    if (reqComp && reqComp !== "all" && reqSeason && reqSeason !== "all") {
      mine = allOwn.find((r) => r.competition_id === reqComp && r.season_id === reqSeason);
    }
    if (!mine && reqComp && reqComp !== "all" && reqSeasonName) {
      mine = allOwn.find((r) => r.competition_id === reqComp && r.seasons?.name === reqSeasonName);
    }
    if (!mine && reqComp && reqComp !== "all") {
      mine = allOwn.find((r) => r.competition_id === reqComp);
    }
    // No competition requested: the rating row (v3.9), her domestic league of the season, the same row Player
    // Database, the club squad and the Lab show
    // Scoring v2: the stored header row, unless another season is asked for
    const header = allOwn.find((r) => r.v2?.header);
    if (!mine && header && (!reqSeasonName || reqSeasonName === "all" || header.seasons?.name === reqSeasonName)) mine = header;
    if (!mine && reqSeasonName && reqSeasonName !== "all") {
      mine = ratingRow(allOwn.filter((r) => r.seasons?.name === reqSeasonName));
    }
    if (!mine) {
      const latestDomestic = allOwn.find((r) => isDomesticRow(r));
      mine = latestDomestic ? ratingRow(allOwn.filter((r) => r.seasons?.name === latestDomestic.seasons?.name)) : allOwn[0];
    }

    // RATING_SPEC: official weights (Administration › Rating weights); `tw=1` = the user's "Try for me only" weights
    const official = await loadOfficialWeights(db, Number(q.get("wv")) || 0);
    let weights: any = official.set;
    let customWeights = false;
    if (q.get("tw") === "1") {
      const sc = hubScope(req);
      const test = sc.db ? (await getPrefs(sc, "app"))?.rating_weights_test : null;
      if (test?.active && test.weights) {
        weights = normaliseWeights(test.weights);
        customWeights = true;
      }
    }
    const cfg = withWeights(positionalConfigFor(q.get("position"), mine.grupo_demarcacion), weights);
    const seasonName: string | null = mine.seasons?.name ?? null;

    // Scoring v2: everything comes from the stored run, so the profile and the lists cannot differ
    if (v2) {
      const [coefs, { settings }, compNames, tagInfo] = await Promise.all([
        loadCompCoef(db),
        v2State(),
        db.from("competitions").select("id, name").then((r: any) => new Map<string, string>((r.data || []).map((c: any) => [c.id, c.name]))),
        loadTags(db, mine, allOwn, cfg.grupo, v2).catch(() => ({ tags: [], aboveTeamGap: null })),
      ]);
      const coef = (id: string) => coefs.get(id) ?? coefFor(null);
      const profile = await v2Profile({
        db, v2, mine, cfg, customWeights, coefOf: coef, compName: (id) => compNames.get(id) || id, comparePlayerId: q.get("comparePlayerId"),
        recalculating: official.version !== v2.meta.weightsVersion || settings.displayMin !== v2.meta.displayMin,
      });
      if (!profile) return NextResponse.json({ available: false }, { headers: cdnCacheHeaders() });
      return NextResponse.json(
        {
          available: true,
          template: { id: cfg.id, shortCode: cfg.shortCode, name: cfg.name, grupo: cfg.grupo },
          season: mine.seasons?.name ?? null,
          competition: { id: mine.competition_id, name: mine.competitions?.name || null, coef: coef(mine.competition_id) },
          customWeights,
          tags: tagInfo.tags,
          aboveTeamGap: tagInfo.aboveTeamGap,
          weightsVersion: official.version,
          ...profile.body,
        },
        { headers: customWeights || profile.body.breakdown.recalculating ? { "Cache-Control": "private, no-store" } : cdnCacheHeaders() }
      );
    }

    // 2. Same season (by name) in every competition
    let seasonIds = [mine.season_id];
    if (seasonName) {
      const { data: ss } = await db.from("seasons").select("id").eq("name", seasonName);
      if (ss?.length) seasonIds = ss.map((s: any) => s.id);
    }

    // 3. Pools of this season (v3.9 §1: ≥ 450′, widened to the position group if < 20 in her league)
    const [compCoefMap, loaded, teamRows, tagInfo, teamMatches] = await Promise.all([
      loadCompCoef(db),
      loadPool(db, seasonIds, broaderGroups(cfg.grupo).groups),
      loadTeamRows(db, seasonIds),
      loadTags(db, mine, allOwn, cfg.grupo).catch(() => ({ tags: [], aboveTeamGap: null })),
      fetchTeamMatches(db, [mine]),
    ]);
    const coefOf = (id: string) => compCoefMap.get(id) ?? coefFor(null);
    const myCoef = coefOf(mine.competition_id);
    // Copies: the share-of-team metric is added to metricas without touching the cached rows
    const all: Row[] = loaded.map((r) => ({ ...r }));
    const ownRow: Row = all.find((r) => r.player_id === playerId && r.competition_id === mine.competition_id && r.season_id === mine.season_id) ||
      ({ ...mine } as Row); // own position group kept: same pools as computeScores (stored scores)
    if (!all.includes(ownRow)) all.push(ownRow);
    addTeamShare(all, teamRows);
    addRatingMetrics(all, teamRows); // RATING_SPEC: rt_… metrics (catalogue), share of team xG

    const tmCount = teamMatches.of(mine);
    const dynamicMinMinutes =
      tmCount != null && tmCount > 0 && tmCount < 13
        ? Math.min(450, Math.max(90, Math.round(0.4 * tmCount * 90)))
        : undefined;
    const pools = choosePools(all, cfg.grupo, mine.competition_id, { dynamicMinMinutes });
    const poolStats = new PoolStats(pools, coefOf);
    const meRow = ownRow;
    const scored = poolStats.score(meRow, cfg.metrics, cfg.bonus);
    const effectiveMinMinutes = pools.minMinutes;
    const earlySeason = pools.league.length < 15 || (tmCount != null && tmCount > 0 && tmCount < 6);
    const scaleSourceLabel = pools.scaleSourceLabel || (earlySeason ? `Early season` : null);
    const poolWidened = pools.widened;
    const poolLabel = pools.label;
    const leaguePool = pools.league;
    const overallPool = pools.world.some((r) => r.player_id === playerId) ? pools.world : [...pools.world, meRow];

    // Pre-group `all` by competition for "In other leagues" tab (§2.6)
    const byCompAll = new Map<string, Row[]>();
    for (const r of all) {
      if ((Number(r.minutes_played) || 0) < effectiveMinMinutes) continue;
      if (r.grupo_demarcacion !== cfg.grupo) continue;
      const arr = byCompAll.get(r.competition_id);
      if (arr) arr.push(r);
      else byCompAll.set(r.competition_id, [r]);
    }

    // 4. Block 3 & Block 5 stats (league/world P5-P95 score, median reference, rank, distribution)
    const stats = cfg.metrics.map((st, i) => {
      const sc = scored.metrics[i];
      const Ldist = poolStats.leagueDist(st);
      const lP5 = sc.leagueP5 ?? percentileLinear(Ldist.vals, 5);
      const lP95 = sc.leagueP95 ?? percentileLinear(Ldist.vals, 95);
      const playerMins = Number(meRow.minutes_played) || 0;
      const belowPoolMin = playerMins < effectiveMinMinutes;

      const distribution = leaguePool
        .map((r) => {
          const val = statValue(r.metricas as any, st.key);
          const adj = adjustForSample(r, st, Ldist.mean) ?? val;
          return val == null || adj == null
            ? null
            : {
                playerId: r.player_id,
                name: r.players?.match_name || r.players?.name || "Player",
                teamName: r.teams?.name || "",
                badgeUrl: r.teams?.badge_url || null,
                value: val,
                adjustedValue: adj,
                minutes: Number(r.minutes_played) || 0,
                percentile: minMaxScore(Ldist.vals, adj, st.invert, lP5, lP95) ?? 0,
              };
        })
        .filter((e): e is NonNullable<typeof e> => e != null)
        .sort((a, b) => (st.invert ? a.adjustedValue - b.adjustedValue : b.adjustedValue - a.adjustedValue));

      // Ensure header rank always matches the exact row number in `distribution`
      const idxInDist = distribution.findIndex((d) => d.playerId === playerId);
      const exactHeaderRank = idxInDist >= 0 ? idxInDist + 1 : sc.leagueRank;

      // "In other leagues" (§2.6): leagues with >= 8 qualified players in this position group
      const otherLeagues = Array.from(byCompAll.entries())
        .filter(([, rows]) => rows.length >= 8)
        .map(([cid, rows]) => {
          const vals = rows
            .map((r) => statValue(r.metricas as any, st.key))
            .filter((v): v is number => v != null)
            .sort((a, b) => a - b);
          const p5 = percentileLinear(vals, 5);
          const p95 = percentileLinear(vals, 95);
          const sampleRow = rows[0];
          return {
            compId: cid,
            name: sampleRow?.competitions?.name || cid,
            coef: coefOf(cid),
            isOwn: cid === mine.competition_id,
            count: vals.length,
            p5,
            p95,
            values: vals,
          };
        })
        .filter((lg) => lg.count >= 8)
        .sort((a, b) => (a.isOwn === b.isOwn ? b.coef - a.coef : a.isOwn ? -1 : 1))
        .slice(0, 14);

      return {
        ...st,
        value: sc.value,
        adjustedValue: sc.adjustedValue,
        worldValue: sc.worldValue,
        playerMinutes: playerMins,
        belowPoolMin,
        leagueRank: exactHeaderRank,
        leagueTotal: sc.leagueTotal,
        overallRank: sc.worldRank,
        overallTotal: sc.worldTotal,
        worldRank: sc.worldRank,
        worldTotal: sc.worldTotal,
        leagueP5: lP5,
        leagueP95: lP95,
        leagueAvg: sc.leagueMedian,
        leagueMedian: sc.leagueMedian,
        leagueAvgPercentile: sc.leagueMedianPct,
        leagueMedianPercentile: sc.leagueMedianPct,
        leaguePercentile: sc.leaguePct,
        overallPercentile: sc.worldPct,
        worldPercentile: sc.worldPct,
        worldMedian: sc.worldMedian,
        worldMedianPercentile: sc.worldMedianPct,
        distribution,
        otherLeagues,
      };
    });

    // 5. Block 4: Similar players (percentile-gap similarity of the positional metrics, min. 600 min)
    const allSortedByMetric = cfg.metrics.map((st) => ({
      key: st.key,
      invert: !!st.invert,
      vals: overallPool
        .map((r) => statValue(r.metricas, st.key))
        .filter((v): v is number => v != null)
        .sort((a, b) => a - b),
    }));

    const simPool600 = overallPool.filter(
      (r) => r.player_id !== playerId && (Number(r.minutes_played) || 0) >= MIN_SIMILAR_MINUTES
    );
    const simPool =
      simPool600.length >= 6
        ? simPool600
        : overallPool.filter(
            (r) => r.player_id !== playerId && (Number(r.minutes_played) || 0) >= FALLBACK_SIMILAR_MINUTES
          );

    const vectorFor = (r: Row): (number | null)[] =>
      allSortedByMetric.map(({ key, invert, vals }) => {
        const val = statValue(r.metricas, key);
        if (val == null || !vals.length) return null;
        return percentile(vals, val, invert) ?? null;
      });

    const targetVec = vectorFor(meRow);
    const scoredSimilar = simPool
      .map((r) => {
        const sim = percentileSimilarity(targetVec, vectorFor(r));
        const posBadge = getPositionBadge(r.demarcacion || r.players?.primary_position);
        const dob = r.players?.birth_date;
        const age = dob
          ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000))
          : null;
        return {
          id: r.player_id,
          name: r.players?.match_name || r.players?.name || "Player",
          photoUrl: r.players?.fotmob_photo_url || r.players?.photo_url || null,
          country: r.players?.country || null,
          teamName: r.teams?.name || "",
          badgeUrl: r.teams?.badge_url || null,
          age,
          position: posBadge.code,
          similarity: Math.round(sim),
        };
      })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 15);

    // Fetch 3-month form for those top 15 similar players
    const formMap = new Map<string, "up" | "neutral" | "down">();
    if (scoredSimilar.length > 0) {
      const simIds = scoredSimilar.map((s) => s.id);
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
      const { data: simScores } = await db
        .from("player_match_scores")
        .select("player_id, score_general, match_date")
        .in("player_id", simIds)
        .gte("match_date", threeMonthsAgo.toISOString().slice(0, 10))
        .order("match_date", { ascending: true });

      const grouped = new Map<string, number[]>();
      for (const sc of simScores || []) {
        if (sc.score_general == null) continue;
        const arr = grouped.get(sc.player_id) || [];
        arr.push(Number(sc.score_general));
        grouped.set(sc.player_id, arr);
      }
      for (const [pid, arr] of Array.from(grouped.entries())) {
        const t = computeRatingTrend(arr);
        if (t) formMap.set(pid, t);
      }
    }

    const similarPlayers = scoredSimilar.map((s) => ({
      ...s,
      form: formMap.get(s.id) || null,
    }));

    // 6. Optional comparison player overlay for Block 5
    const comparePlayerId = q.get("comparePlayerId");
    let comparePlayer: {
      id: string;
      name: string;
      percentiles: (number | null)[];
    } | null = null;
    if (comparePlayerId) {
      const cmpRow = overallPool.find((r) => r.player_id === comparePlayerId);
      if (cmpRow) {
        comparePlayer = {
          id: cmpRow.player_id,
          name: cmpRow.players?.match_name || cmpRow.players?.name || "Player",
          percentiles: cfg.metrics.map((st, idx) => {
            const val = statValue(cmpRow.metricas, st.key);
            const vals = allSortedByMetric[idx].vals;
            return val == null ? null : Math.round(percentile(vals, val, st.invert) ?? 0);
          }),
        };
      }
    }

    // Pool player options for the "Compare with…" selector in Block 5
    const compareCandidates = overallPool
      .filter((r) => r.player_id !== playerId && (Number(r.minutes_played) || 0) >= effectiveMinMinutes)
      .map((r) => ({
        id: r.player_id,
        name: r.players?.match_name || r.players?.name || "Player",
        teamName: r.teams?.name || "",
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 120);

    return NextResponse.json({
      available: true,
      template: {
        id: cfg.id,
        shortCode: cfg.shortCode,
        name: cfg.name,
        grupo: cfg.grupo,
      },
      season: seasonName,
      competition: { id: mine.competition_id, name: mine.competitions?.name || null, coef: myCoef },
      ovrLeague: scored.ovrLeague,
      ovrWorld: scored.ovrWorld,
      // RATING_SPEC: goal bonus (CB, FB, CDM), Low sample tag and reliability dots (●○○ / ●●○ / ●●●)
      customWeights,
      tags: tagInfo.tags,
      aboveTeamGap: tagInfo.aboveTeamGap,
      weightsVersion: official.version,
      bonusLeague: scored.bonusLeague,
      bonusWorld: scored.bonusWorld,
      lowSample: isLowSample(mine.minutes_played, teamMatches.of(mine), mine.matches_played),
      reliability: scored.reliability,
      minMinutes: effectiveMinMinutes,
      earlySeason,
      scaleSourceLabel,
      poolWidened,
      poolLabel,
      playerMinutes: Number(meRow.minutes_played) || 0,
      stats,
      similarPlayers,
      comparePlayer,
      compareCandidates,
    }, { headers: customWeights ? { "Cache-Control": "private, no-store" } : cdnCacheHeaders() });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
