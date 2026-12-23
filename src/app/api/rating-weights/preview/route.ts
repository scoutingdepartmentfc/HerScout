import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { PoolStats, addRatingMetrics, addTeamShare, broaderGroups, choosePools, coefFor, type ScoreRow } from "@/lib/positionalScoring";
import { POSITIONAL_CONFIGS, positionalConfigFor, withWeights, type PositionalGroupId } from "@/lib/positionalStatsConfig";
import { normaliseWeights } from "@/lib/ratingWeightsServer";
import { leagueFile, v2Scores } from "@/lib/scoringV2/server";
import { rescore, type Rescored, type ScoreVector } from "@/lib/scoringV2/rescore";
import { RATING_KEYS, validateWeights, type PositionWeights } from "@/lib/ratingCatalogue";

export const dynamic = "force-dynamic";

/**
 * RATING_SPEC live preview before saving (no writes): League score of one player and top 10 of a position in a
 * league, with the current weights ("now") and the draft ("new").
 * POST { position, draft: PositionWeights, base?: PositionWeights, competitionId?, playerId? }
 * The league is the player's rating league when a player is given, else `competitionId`.
 */
export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const body = await req.json().catch(() => ({}));
  const position = String(body.position || "") as PositionalGroupId;
  if (!POSITIONAL_CONFIGS[position]) return NextResponse.json({ error: "Unknown position" }, { status: 400 });
  const draft: PositionWeights = body.draft;
  const err = validateWeights(draft);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  const base: PositionWeights = body.base && !validateWeights(body.base) ? body.base : normaliseWeights(null)[position];

  try {
    const v2 = await v2Scores();
    if (v2) return NextResponse.json(await previewV2(db, v2, { position, draft, base, competitionId: body.competitionId || null, playerId: body.playerId ? String(body.playerId) : null }));
    // 1. League + season: the player's main row (most minutes, latest season) or the league's active season
    let competitionId: string | null = body.competitionId || null;
    let seasonId: string | null = null;
    if (body.playerId) {
      const { data: own } = await db
        .from("player_season_stats")
        .select("competition_id, season_id, minutes_played, seasons ( start_date )")
        .eq("player_id", String(body.playerId))
        .order("minutes_played", { ascending: false })
        .limit(20);
      const best = (own || []).sort(
        (a: any, b: any) =>
          String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")) ||
          (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0)
      )[0];
      if (best && (!competitionId || best.competition_id === competitionId)) {
        competitionId = best.competition_id;
        seasonId = best.season_id;
      }
    }
    if (!competitionId) return NextResponse.json({ error: "Choose a league" }, { status: 400 });
    const { data: comp } = await db.from("competitions").select("id, name, tier, strength_coef, active_season_id").eq("id", competitionId).maybeSingle();
    seasonId = seasonId || comp?.active_season_id || null;
    if (!seasonId) return NextResponse.json({ error: "No season for this league" }, { status: 404 });

    // 2. Rows of that league and season (all positions: team xG and G+A need every player)
    const cfg0 = POSITIONAL_CONFIGS[position];
    const { data: raw, error } = await db
      .from("player_season_stats")
      .select(
        "id, player_id, competition_id, season_id, team_id, grupo_demarcacion, minutes_played, metricas:radar_data->metricas, players ( name, match_name, photo_url, fotmob_photo_url, primary_position ), teams ( name )"
      )
      .eq("competition_id", competitionId)
      .eq("season_id", seasonId)
      .not("radar_data", "is", null)
      .limit(3000);
    if (error) throw new Error(error.message);
    const rows = (raw || []).map((r: any) => ({ ...r })) as (ScoreRow & { players?: any; teams?: any; id: string })[];
    addTeamShare(rows);
    addRatingMetrics(rows);
    const groups = broaderGroups(cfg0.grupo).groups;
    const inGroup = rows.filter((r) => groups.includes(r.grupo_demarcacion || ""));
    const pools = choosePools(inGroup, cfg0.grupo, competitionId);
    const ps = new PoolStats({ ...pools, world: pools.league }, () => coefFor(comp));
    const cfgBase = withWeights(cfg0, { [position]: base });
    const cfgDraft = withWeights(cfg0, { [position]: draft });

    const ofPosition = inGroup.filter((r) => positionalConfigFor(r.players?.primary_position, r.grupo_demarcacion).id === position);
    const scored = ofPosition.map((r) => ({
      r,
      now: ps.score(r, cfgBase.metrics, cfgBase.bonus).ovrLeague,
      next: ps.score(r, cfgDraft.metrics, cfgDraft.bonus).ovrLeague,
      minutes: Number(r.minutes_played) || 0,
    }));
    const eligible = scored.filter((x) => x.minutes >= 450);
    const rankBy = (k: "now" | "next") =>
      [...eligible].filter((x) => x[k] != null).sort((a, b) => (b[k] as number) - (a[k] as number)).map((x) => x.r.player_id);
    const nowRank = rankBy("now");
    const newRank = rankBy("next");
    const view = (x: (typeof scored)[number]) => ({
      playerId: x.r.player_id,
      name: x.r.players?.match_name || x.r.players?.name || "Player",
      photoUrl: x.r.players?.fotmob_photo_url || x.r.players?.photo_url || null,
      team: x.r.teams?.name || null,
      minutes: x.minutes,
      now: x.now,
      next: x.next,
      rankNow: nowRank.indexOf(x.r.player_id) + 1 || null,
      rankNew: newRank.indexOf(x.r.player_id) + 1 || null,
    });
    const byId = new Map(scored.map((x) => [x.r.player_id, x]));
    const top = newRank.slice(0, 10).map((id) => view(byId.get(id)!));
    const leaves = nowRank.slice(0, 10).filter((id) => !newRank.slice(0, 10).includes(id)).map((id) => view(byId.get(id)!));
    // The sample player is scored with this position's template even if she usually plays elsewhere
    let me = body.playerId ? scored.find((x) => x.r.player_id === String(body.playerId)) : null;
    const meRow = !me && body.playerId ? inGroup.find((r) => r.player_id === String(body.playerId)) : null;
    if (meRow) {
      me = {
        r: meRow,
        now: ps.score(meRow, cfgBase.metrics, cfgBase.bonus).ovrLeague,
        next: ps.score(meRow, cfgDraft.metrics, cfgDraft.bonus).ovrLeague,
        minutes: Number(meRow.minutes_played) || 0,
      };
    }
    return NextResponse.json({
      league: { id: competitionId, name: comp?.name || null, seasonId },
      player: me ? view(me) : null,
      top,
      leaves,
      poolSize: eligible.length,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed" }, { status: 500 });
  }
}

/** Scoring v2: the stored metric scores of the league with the two sets of weights, so "now" is the score on screen. */
async function previewV2(
  db: any,
  v2: NonNullable<Awaited<ReturnType<typeof v2Scores>>>,
  x: { position: PositionalGroupId; draft: PositionWeights; base: PositionWeights; competitionId: string | null; playerId: string | null }
) {
  let competitionId = x.competitionId;
  let seasonId: string | null = null;
  const header = x.playerId ? v2.header(x.playerId) : null;
  if (header) {
    const { data } = await db.from("player_season_stats").select("competition_id, season_id").eq("id", header.rowId).maybeSingle();
    if (data && (!competitionId || competitionId === data.competition_id)) {
      competitionId = data.competition_id;
      seasonId = data.season_id;
    }
  }
  if (!competitionId) throw new Error("Choose a league");
  const { data: comp } = await db.from("competitions").select("id, name, active_season_id").eq("id", competitionId).maybeSingle();
  seasonId = seasonId || comp?.active_season_id || null;
  const file = seasonId ? await leagueFile(v2.meta.run, competitionId, seasonId) : null;
  if (!file) throw new Error("No scores for this league and season");

  const cfg = POSITIONAL_CONFIGS[x.position];
  const cfgNow = withWeights(cfg, { [x.position]: x.base });
  const cfgNew = withWeights(cfg, { [x.position]: x.draft });
  const vector = (r: (typeof file.rows)[string]): ScoreVector => {
    const m = new Map([...r.metrics, ...r.others].map((y) => [y.key, y.score]));
    return RATING_KEYS.map((k) => m.get(k) ?? null);
  };
  // Ranks as in the profile: among the players that set the scale, by the average behind the score (no ties at 100)
  const entry = (r: (typeof file.rows)[string], a: Rescored, b: Rescored) => ({ r, now: a.score, next: b.score, cNow: a.c ?? -1, cNext: b.c ?? -1, rankNow: a.rank, rankNew: b.rank });
  const all = Object.values(file.rows);
  const scored = all
    .filter((r) => !r.few && file.groups[r.group]?.position === x.position)
    .map((r) => {
      const v = vector(r);
      const setters = file.groups[r.group].setters;
      return entry(r, rescore(v, setters, cfgNow), rescore(v, setters, cfgNew));
    });
  // The sample player is scored with this position's template even if she usually plays elsewhere
  let me = x.playerId ? scored.find((y) => y.r.player === x.playerId) : undefined;
  if (!me && x.playerId) {
    const r = all.find((y) => y.player === x.playerId && !y.few);
    const setters = r ? (scored[0] ? file.groups[scored[0].r.group].setters : file.groups[r.group].setters) : [];
    if (r) me = entry(r, rescore(vector(r), setters, cfgNow), rescore(vector(r), setters, cfgNew));
  }
  const order = (k: "now" | "next") => scored.filter((y) => y[k] != null).sort((a, b) => (k === "now" ? b.cNow - a.cNow : b.cNext - a.cNext)).map((y) => y.r.id);
  const nowRank = order("now");
  const newRank = order("next");
  const top = newRank.slice(0, 10);
  const leaves = nowRank.slice(0, 10).filter((id) => !top.includes(id));
  const ids = Array.from(new Set([...top, ...leaves, ...(me ? [me.r.id] : [])]));
  const { data: rows, error } = await db
    .from("player_season_stats")
    .select("id, players ( name, match_name, photo_url, fotmob_photo_url ), teams ( name )")
    .in("id", ids);
  if (error) throw new Error(error.message);
  const info = new Map<string, any>((rows || []).map((r: any) => [r.id, r]));
  const byId = new Map(scored.map((y) => [y.r.id, y]));
  const view = (y: (typeof scored)[number]) => {
    const i = info.get(y.r.id);
    return {
      playerId: y.r.player,
      name: i?.players?.match_name || i?.players?.name || "Player",
      photoUrl: i?.players?.fotmob_photo_url || i?.players?.photo_url || null,
      team: i?.teams?.name || null,
      minutes: y.r.minutes,
      now: y.now,
      next: y.next,
      rankNow: y.rankNow,
      rankNew: y.rankNew,
    };
  };
  return {
    league: { id: competitionId, name: comp?.name || null, seasonId },
    player: me ? view(me) : null,
    top: top.map((id) => view(byId.get(id)!)),
    leaves: leaves.map((id) => view(byId.get(id)!)),
    poolSize: scored.length,
  };
}
