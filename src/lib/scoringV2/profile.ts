/**
 * Scoring v2 — Positional Stats, radar, similar players and the score breakdown of a profile, from the stored run:
 * the same numbers Player Database lists, never worked out again (§5.4). Same shape as the v1 answer of
 * /api/players/[id]/radar, so no block of the profile changes.
 */
import { exactPercentile, minMaxScore, percentileLinear } from "@/lib/positionalScoring";
import type { PositionalConfig } from "@/lib/positionalStatsConfig";
import { getPositionBadge } from "@/lib/positions";
import { RATING_KEYS, providerOf } from "@/lib/ratingCatalogue";
import { seasonBucket } from "./headerRow";
import type { MetricOut, PoolPlayer, RowOut } from "./engine";
import { rescore } from "./rescore";
import { onScale } from "./scale";
import { effectiveWeight } from "./missing";
import type { ScoreBreakdown } from "./breakdown";
import { checksFile, leagueFile, poolFile, worldFile, type V2Scores } from "./server";

const MIN_SIMILAR_MINUTES = 600;
const FALLBACK_SIMILAR_MINUTES = 300;
const LEAGUE_MIN_PLAYERS = 8;

export interface Person {
  playerId: string;
  name: string;
  photoUrl: string | null;
  country: string | null;
  birthDate: string | null;
  position: string | null;
  teamName: string;
  badgeUrl: string | null;
}

const people = new Map<string, Person>();
/** Name, photo and club of season rows, kept in memory (they are asked for by the hundred). */
async function peopleOf(db: any, rowIds: string[]): Promise<Map<string, Person>> {
  const missing = Array.from(new Set(rowIds)).filter((id) => !people.has(id));
  if (people.size > 40000) people.clear();
  const chunks: string[][] = [];
  for (let i = 0; i < missing.length; i += 150) chunks.push(missing.slice(i, i + 150));
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, chunks.length) }, async () => {
    while (next < chunks.length) {
      const { data, error } = await db
        .from("player_season_stats")
        .select("id, player_id, demarcacion, players ( name, match_name, photo_url, fotmob_photo_url, country, birth_date, primary_position ), teams ( name, badge_url )")
        .in("id", chunks[next++]);
      if (error) throw new Error(error.message);
      for (const r of data || [])
        people.set(r.id, {
          playerId: r.player_id, name: r.players?.match_name || r.players?.name || "Player", photoUrl: r.players?.fotmob_photo_url || r.players?.photo_url || null,
          country: r.players?.country || null, birthDate: r.players?.birth_date || null, position: r.demarcacion || r.players?.primary_position || null,
          teamName: r.teams?.name || "", badgeUrl: r.teams?.badge_url || null,
        });
    }
  }));
  return people;
}

/** 100 − RMS of the gaps, over the metrics both have; under 3 in common → not comparable. */
function similarity(a: (number | null)[], b: (number | null)[]): number {
  let sq = 0;
  let n = 0;
  a.forEach((x, i) => {
    const y = b[i];
    if (x == null || y == null) return;
    sq += (x - y) ** 2;
    n++;
  });
  return n < 3 ? 0 : Math.max(0, 100 - Math.sqrt(sq / n));
}

const vectorOf = (r: RowOut, pick: (m: MetricOut) => number | null) => {
  const all = new Map([...r.metrics, ...r.others].map((m) => [m.key, pick(m)]));
  return RATING_KEYS.map((k) => all.get(k) ?? null);
};

export interface ProfileInput {
  db: any;
  v2: V2Scores;
  /** Her season row (id, competition_id, season_id, minutes_played, teams, competitions, seasons) */
  mine: any;
  cfg: PositionalConfig;
  /** "Try for me only" weights: the last steps again, on the same metric scores */
  customWeights: boolean;
  coefOf: (competitionId: string) => number;
  compName: (competitionId: string) => string;
  comparePlayerId: string | null;
  recalculating: boolean;
}

export async function v2Profile(x: ProfileInput) {
  const { db, v2, mine, cfg, coefOf } = x;
  const run = v2.meta.run;
  const bucket = seasonBucket(mine.seasons?.name || mine.season_id);
  const [league, worldGroups, pool0, checks] = await Promise.all([
    leagueFile(run, mine.competition_id, mine.season_id),
    worldFile(run),
    poolFile(run, `${bucket}|${cfg.grupo}`),
    checksFile(run),
  ]);
  const me = league?.rows[mine.id];
  if (!league || !me) return null;
  const pool = pool0 || [];
  const group = league.groups[me.group];
  const world = worldGroups?.[me.worldGroup];
  const byKey = new Map([...me.metrics, ...me.others].map((m) => [m.key, m]));

  const reasonOf = (m: MetricOut): string | null => {
    if (!m.excluded) return null;
    if (m.excluded === "no_data") return m.key.endsWith("_pct") ? "no attempts recorded" : "no data";
    if (m.excluded === "zero_run") return "5 or more matches in a row at 0, treated as missing";
    const fail = checks?.checks.find((c) => !c.pass && c.metric === m.key && c.comp === mine.competition_id && c.season === mine.season_id && (c.pos === "GK") === (cfg.shortCode === "GK"));
    return `failed the ${mine.competitions?.name || "league"} data check${fail ? ` (${fail.result})` : ""}`;
  };

  // Everyone with a score in her league and position group, over the display minimum
  const samePosition = new Set(Object.values(league.groups).filter((g) => g.grupo === group.grupo || (group.widened && g.widened === group.widened)).map((g) => g.key));
  const peers = Object.values(league.rows).filter((r) => samePosition.has(r.group) && !r.few);
  if (!peers.includes(me)) peers.push(me);

  // Test weights: C, P5 and P95 again. Official weights: as stored
  const custom = x.customWeights
    ? { league: rescore(vectorOf(me, (m) => m.score), group.setters, cfg, group.own), world: rescore(vectorOf(me, (m) => m.worldScore), pool.map((p) => p.scores), cfg) }
    : null;
  const score = me.few ? null : custom ? custom.league.score : me.league;
  const worldScore = me.few ? null : custom ? custom.world.score : me.world;

  const poolByComp = new Map<string, PoolPlayer[]>();
  for (const p of pool) poolByComp.set(p.comp, [...(poolByComp.get(p.comp) || []), p]);

  // ── Similar players: percentile gaps on the common scale (never raw values of two providers) ──
  const idx = cfg.metrics.map((m) => RATING_KEYS.indexOf(m.key));
  const sorted = idx.map((i) => pool.map((p) => p.common[i]).filter((v): v is number => v != null).sort((a, b) => a - b));
  const vector = (common: (number | null)[]) =>
    idx.map((i, k) => (common[i] == null || !sorted[k].length ? null : exactPercentile(sorted[k], common[i]!, cfg.metrics[k].invert)));
  const mineVector = vector(vectorOf(me, (m) => m.common));
  const rest = pool.filter((p) => p.player !== me.player);
  const regular = rest.filter((p) => p.minutes >= MIN_SIMILAR_MINUTES);
  const nearest = (regular.length >= 6 ? regular : rest.filter((p) => p.minutes >= FALLBACK_SIMILAR_MINUTES))
    .map((p) => ({ p, s: similarity(mineVector, vector(p.common)) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 15);

  const names = await peopleOf(db, [...peers.map((r) => r.id), ...pool.map((p) => p.row)]);
  const minutes = me.minutes;
  const metricOf = (key: string): MetricOut => byKey.get(key) ?? { key, weight: 0, raw: null, adj: null, score: null, common: null, world: null, worldScore: null, rank: null, excluded: "no_data" };

  const stats = cfg.metrics.map((st, k) => {
    const m = metricOf(st.key);
    const s = group.metrics[st.key];
    const w = world?.metrics[st.key];
    const flip = (v: number | null) => (v == null ? null : st.invert ? 100 - v : v);
    const distribution = peers
      .map((r) => ({ r, m: [...r.metrics, ...r.others].find((y) => y.key === st.key) }))
      .filter((y) => y.m?.raw != null && y.m.adj != null && y.m.score != null)
      .map(({ r, m: y }) => {
        const who = names.get(r.id);
        return {
          playerId: r.player, name: who?.name || "Player", teamName: who?.teamName || "", badgeUrl: who?.badgeUrl || null,
          value: y!.raw!, adjustedValue: y!.adj!, minutes: r.minutes, low: r.low, percentile: y!.score!,
        };
      })
      .sort((a, b) => (st.invert ? a.adjustedValue - b.adjustedValue : b.adjustedValue - a.adjustedValue));
    const at = distribution.findIndex((d) => d.playerId === me.player);
    const worldVals = pool.map((p) => p.world[idx[k]]).filter((v): v is number => v != null).sort((a, b) => a - b);
    const otherLeagues = Array.from(poolByComp.entries())
      .map(([comp, list]) => ({ comp, list, vals: list.map((p) => p.common[idx[k]]).filter((v): v is number => v != null).sort((a, b) => a - b) }))
      .filter((l) => l.vals.length >= LEAGUE_MIN_PLAYERS)
      .map(({ comp, vals, list }) => ({
        compId: comp, name: x.compName(comp), coef: coefOf(comp), isOwn: comp === mine.competition_id, count: vals.length,
        p5: percentileLinear(vals, 5), p95: percentileLinear(vals, 95), values: vals,
        // The same players with the league coefficient, exactly as World reads them
        adjusted: list.map((p) => p.world[idx[k]]).filter((v): v is number => v != null).sort((a, b) => a - b),
      }))
      .sort((a, b) => (a.isOwn === b.isOwn ? b.coef - a.coef : a.isOwn ? -1 : 1))
      .slice(0, 14);
    return {
      ...st,
      value: m.raw, adjustedValue: m.adj, worldValue: m.world, commonValue: m.common, parts: m.parts ?? null, excluded: m.excluded ?? null, excludedReason: reasonOf(m),
      playerMinutes: minutes, belowPoolMin: me.low || me.few,
      leagueRank: at >= 0 ? at + 1 : null, leagueTotal: distribution.length,
      overallRank: null as number | null, worldRank: m.world == null ? null : 1 + worldVals.filter((v) => (st.invert ? v < m.world! : v > m.world!)).length,
      overallTotal: worldVals.length, worldTotal: worldVals.length,
      leagueP5: s?.P5 ?? null, leagueP95: s?.P95 ?? null,
      leagueAvg: s?.median ?? null, leagueMedian: s?.median ?? null,
      leagueAvgPercentile: s ? flip(onScale(s.median, { L: s.P5, H: s.P95 }))! : 50,
      leagueMedianPercentile: s ? flip(onScale(s.median, { L: s.P5, H: s.P95 }))! : 50,
      leaguePercentile: m.score, overallPercentile: m.worldScore, worldPercentile: m.worldScore,
      worldMedian: w?.median ?? null, worldMedianPercentile: w ? flip(onScale(w.median, { L: w.P5, H: w.P95 })) : null,
      distribution, otherLeagues,
    };
  });

  const age = (dob: string | null) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000)) : null);
  const similarPlayers = nearest.map(({ p, s }) => {
    const who = names.get(p.row);
    return {
      id: p.player, name: who?.name || "Player", photoUrl: who?.photoUrl || null, country: who?.country || null, teamName: who?.teamName || "", badgeUrl: who?.badgeUrl || null,
      age: age(who?.birthDate ?? null), position: getPositionBadge(who?.position).code, similarity: Math.round(s),
    };
  });

  const other = x.comparePlayerId ? pool.find((p) => p.player === x.comparePlayerId) : null;
  const otherRow = other && other.comp === mine.competition_id && other.season === mine.season_id ? league.rows[other.row] : null;
  const comparePlayer = other
    ? {
        id: other.player, name: names.get(other.row)?.name || "Player",
        // Same league: her League scores. Another league: what she would score in this one, on the common scale
        percentiles: otherRow ? idx.map((i) => vectorOf(otherRow, (m) => m.score)[i]) : idx.map((i, k) => {
          const own = (poolByComp.get(mine.competition_id) || []).map((p) => p.common[i]).filter((v): v is number => v != null).sort((a, b) => a - b);
          return other.common[i] == null || own.length < LEAGUE_MIN_PLAYERS ? null : minMaxScore(own, other.common[i]!, cfg.metrics[k].invert);
        }),
        worldPercentiles: idx.map((i) => other.scores[i]),
      }
    : null;
  const compareCandidates = rest
    .map((p) => ({ id: p.player, name: names.get(p.row)?.name || "Player", teamName: names.get(p.row)?.teamName || "" }))
    .sort((a, b) => a.name.localeCompare(b.name));

  // ── Breakdown (28a) ──
  const lines = cfg.metrics.map((m) => ({ m, v: metricOf(m.key), weight: m.weight ?? 1 }));
  const used = lines.reduce((a, l) => a + (l.v.score == null ? 0 : l.weight), 0);
  const totalWeight = lines.reduce((a, l) => a + l.weight, 0);
  const incomplete = custom ? totalWeight > 0 && 1 - used / totalWeight > 0.3 + 1e-9 : me.incomplete;
  const inScale = me.minutes >= group.refMin;
  const breakdown: ScoreBreakdown = {
    season: mine.seasons?.name ?? null, league: mine.competitions?.name ?? null, team: mine.teams?.name ?? null, provider: providerOf(mine.competition_id),
    coef: coefOf(mine.competition_id), position: cfg.shortCode, minutes,
    metrics: lines.map(({ m, v, weight }) => ({
      key: m.key, label: m.label, isPct: !!m.isPct, weight, raw: v.raw, adj: v.adj, score: v.score, world: v.world, worldScore: v.worldScore,
      effective: v.score == null ? null : effectiveWeight(weight, used), points: v.score == null ? null : (v.score * weight) / used,
      excluded: v.excluded ?? null, reason: reasonOf(v), parts: v.parts ?? null,
    })),
    bonus: custom ? custom.league.bonus : me.bonus,
    c: custom ? custom.league.c : me.c, score,
    rank: me.few ? null : custom ? custom.league.rank : me.rank, total: custom ? custom.league.strip.length + (inScale ? 0 : 1) : me.total,
    scale: custom ? custom.league.scale : group.scale, strip: custom ? custom.league.strip : group.strip, n: custom ? custom.league.n : group.n,
    refMin: group.refMin, sourceLabel: group.sourceLabel, widened: group.widened,
    world: {
      score: worldScore, c: custom ? custom.world.c : me.cw, rank: me.few ? null : custom ? custom.world.rank : me.worldRank,
      total: custom ? custom.world.n : me.worldTotal, n: custom ? custom.world.n : world?.n ?? 0, scale: custom ? custom.world.scale : world?.scale ?? null, season: bucket,
    },
    low: me.low, few: me.few, incomplete, displayMin: v2.meta.displayMin, weightsVersion: v2.meta.weightsVersion, customWeights: x.customWeights,
    recalculating: x.recalculating, at: v2.meta.at,
  };

  return {
    row: me,
    leagueRows: Object.values(league.rows),
    body: {
      ovrLeague: score, ovrWorld: worldScore, bonusLeague: breakdown.bonus, bonusWorld: custom ? custom.world.bonus : me.bonusWorld,
      lowSample: me.low, reliability: (minutes < 450 ? 1 : minutes < 900 ? 2 : 3) as 1 | 2 | 3,
      minMinutes: group.refMin, earlySeason: group.source !== "own", scaleSourceLabel: group.sourceLabel, poolWidened: !!group.widened, poolLabel: group.widened,
      playerMinutes: minutes, stats, similarPlayers, comparePlayer, compareCandidates, breakdown,
    },
  };
}
