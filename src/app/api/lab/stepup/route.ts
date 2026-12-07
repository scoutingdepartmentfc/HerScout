import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isMissingTable } from "@/lib/movesServer";
import { bestRows, labBase, metricSelect } from "@/lib/labServer";
import { RADAR_TEMPLATES } from "@/lib/positionRadar";
import { PosGroup, StepDest, StepMove, StepTarget, groupOf, labelFor, stepUp, tierNum } from "@/lib/stepUp";

export const dynamic = "force-dynamic";

/**
 * Step-up (SPEC v3.8 §5d · 6): "Will [player] succeed at [destination]?"
 * GET ?players=id[,id…] & (club=<teamId> | league=<competitionId>[&tier=T2])
 *  - one player  → full answer: chance, label, cases (past moves), why-data and better fits
 *  - several (≤ 30, Replace's Step-up column) → { results: [{ playerId, chance, label, n, lowSample }] }
 */
const KEY_ALIAS: Record<string, string> = { goal_conversion_pct: "of_conversion_pct" };
const keysFor = (grupo: string) => {
  const t = Object.values(RADAR_TEMPLATES).find((x) => x.grupo === grupo);
  return t ? Array.from(new Set(t.stats.map((s) => KEY_ALIAS[s.key] || s.key))) : [];
};

let movesCache: { at: number; rows: any[] } | null = null;
const profileCache = new Map<string, { at: number; byMove: Map<string, (number | null)[]> }>();

async function loadMoves(db: any) {
  if (movesCache && Date.now() - movesCache.at < 30 * 60 * 1000) return movesCache.rows;
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("moves")
      .select("id, player_id, season_from, season_to, from_team_id, to_team_id, from_competition_id, to_competition_id, from_league_tier, to_league_tier, from_club_tier, to_club_tier, minutes_to, rating_from, rating_to, position_group, status")
      .in("status", ["success", "fail"])
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  const ids = Array.from(new Set(rows.map((r) => r.player_id)));
  const birth = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from("players").select("id, birth_date").in("id", ids.slice(i, i + 300));
    for (const p of data || []) if (p.birth_date) birth.set(p.id, new Date(p.birth_date).getFullYear());
  }
  for (const r of rows) r.age = birth.has(r.player_id) ? r.season_to - (birth.get(r.player_id) as number) : null;
  movesCache = { at: Date.now(), rows };
  return rows;
}

/** Note profile (0–10) of each mover at her origin club, for the target's position metrics. */
async function moverProfiles(db: any, base: Awaited<ReturnType<typeof labBase>>, moves: any[], keys: string[], group: string) {
  const ck = `${group}|${keys.join(",")}`;
  const hit = profileCache.get(ck);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.byMove;
  const byMove = new Map<string, (number | null)[]>();
  const years = new Set(moves.map((m) => m.season_from));
  const seasonIds = Array.from(base.seasonYear.entries()).filter(([, y]) => years.has(y)).map(([id]) => id);
  const ids = Array.from(new Set(moves.map((m) => m.player_id)));
  const select = ["player_id", "season_id", "team_id", "competition_id", "minutes_played", ...metricSelect(keys)].join(", ");
  const rowsBy = new Map<string, any[]>();
  for (let i = 0; i < ids.length && seasonIds.length; i += 150) {
    const { data } = await db
      .from("player_season_stats")
      .select(select)
      .in("player_id", ids.slice(i, i + 150))
      .in("season_id", seasonIds)
      .not("radar_data", "is", null)
      .limit(5000);
    for (const r of data || []) rowsBy.set(r.player_id, [...(rowsBy.get(r.player_id) || []), r]);
  }
  for (const m of moves) {
    const cands = (rowsBy.get(m.player_id) || []).filter((r) => base.seasonYear.get(r.season_id) === m.season_from);
    const row = cands.find((r) => r.team_id === m.from_team_id) || cands.sort((a, b) => (b.minutes_played || 0) - (a.minutes_played || 0))[0];
    if (!row) continue;
    byMove.set(m.id, keys.map((_, i) => (Array.isArray(row[`k${i}`]) ? Number(row[`k${i}`][1]) : null)));
  }
  profileCache.set(ck, { at: Date.now(), byMove });
  return byMove;
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const sp = req.nextUrl.searchParams;
  const playerIds = (sp.get("players") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);
  if (!playerIds.length) return NextResponse.json({ error: "players is required" }, { status: 400 });
  const base = await labBase(db);

  // ── destination ──
  const club = sp.get("club");
  const league = sp.get("league");
  let dest: StepDest & { competitionId: string | null; label: string };
  if (club) {
    const { data: t } = await db.from("teams").select("id, name, tier").eq("id", club).maybeSingle();
    if (!t) return NextResponse.json({ error: "Club not found" }, { status: 404 });
    // competition of the club = its domestic competition with the most minutes this season
    const { data: rows } = await db
      .from("player_season_stats")
      .select("competition_id, minutes_played")
      .eq("team_id", club)
      .in("season_id", base.seasonIds)
      .limit(2000);
    const count = new Map<string, number>();
    for (const r of rows || []) if (base.comps.has(r.competition_id)) count.set(r.competition_id, (count.get(r.competition_id) || 0) + (Number(r.minutes_played) || 0));
    const compId = Array.from(count.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    dest = { leagueTier: compId ? base.comps.get(compId)?.tier || null : null, clubTier: t.tier || null, competitionId: compId, label: t.name };
  } else if (league) {
    const c = base.comps.get(league);
    if (!c) return NextResponse.json({ error: "League not found" }, { status: 404 });
    const tier = sp.get("tier");
    dest = { leagueTier: c.tier, clubTier: tier && /^T[1-7]$/.test(tier) ? tier : null, competitionId: league, label: c.name };
  } else return NextResponse.json({ error: "Pick a club, or a league and a tier" }, { status: 400 });

  // ── moves ──
  let moves: any[];
  try {
    moves = await loadMoves(db);
  } catch (e: any) {
    return NextResponse.json({ pendingMigration: isMissingTable(e), error: isMissingTable(e) ? "Step-up needs the detected moves (v3.8 migration + pipeline run)." : e.message }, { status: isMissingTable(e) ? 200 : 500 });
  }

  // ── targets ──
  const groups = new Set<string>();
  const firstRows = await bestRows(db, base, "player_id, competition_id, team_id, minutes_played, grupo_demarcacion", { playerIds });
  for (const r of Array.from(firstRows.values())) groups.add(r.grupo_demarcacion);
  const { data: people } = await db.from("players").select("id, name, birth_date, grupo_demarcacion").in("id", playerIds);
  const personBy = new Map((people || []).map((p: any) => [p.id, p]));

  const results: any[] = [];
  for (const pid of playerIds) {
    const row = firstRows.get(pid);
    const person: any = personBy.get(pid);
    const grupo = row?.grupo_demarcacion || person?.grupo_demarcacion || "";
    const group = groupOf(grupo) as PosGroup | null;
    if (!group) {
      results.push({ playerId: pid, chance: null, label: null, n: 0, lowSample: true, reason: "No position for this player" });
      continue;
    }
    const keys = keysFor(grupo);
    // her own note profile, this season
    let profile: (number | null)[] = [];
    if (keys.length) {
      const own = await bestRows(db, base, ["player_id", "competition_id", "minutes_played", ...metricSelect(keys)].join(", "), { playerIds: [pid] });
      const r = own.get(pid);
      if (r) profile = keys.map((_, i) => (Array.isArray(r[`k${i}`]) ? Number(r[`k${i}`][1]) : null));
    }
    const groupMoves = moves.filter((m) => m.position_group === group);
    const profiles = playerIds.length === 1 && keys.length ? await moverProfiles(db, base, groupMoves, keys, grupo) : new Map();
    const sm: StepMove[] = groupMoves.map((m) => ({ ...m, profile: profiles.get(m.id) || null }));
    const target: StepTarget = {
      group,
      age: person?.birth_date ? new Date().getFullYear() - new Date(person.birth_date).getFullYear() : null,
      leagueTier: row ? base.comps.get(row.competition_id)?.tier || null : null,
      clubTier: row ? base.teamTier.get(row.team_id) || null : null,
      profile,
    };
    const r = stepUp(sm, target, dest);
    results.push({ playerId: pid, chance: r.chance, label: r.label, n: r.cases.length, success: r.success, lowSample: r.lowSample, level: r.level, rates: r.rates, target, _r: r, _sm: sm });
  }

  if (playerIds.length > 1) return NextResponse.json({ destination: dest, results: results.map(({ _r, _sm, target, ...x }) => x) });

  // ── single player: cases, why-data, better fits ──
  const one = results[0];
  if (!one._r) return NextResponse.json({ destination: dest, ...one });
  const r = one._r;
  const t: StepTarget = one.target;
  const sm: StepMove[] = one._sm;

  const caseIds = r.cases.slice(0, 150);
  const pids = Array.from(new Set(caseIds.map((m: any) => m.player_id)));
  const tids = Array.from(new Set(caseIds.flatMap((m: any) => [m.from_team_id, m.to_team_id]).filter(Boolean)));
  const [{ data: pn }, { data: tn }] = await Promise.all([
    pids.length ? db.from("players").select("id, name").in("id", pids) : { data: [] },
    tids.length ? db.from("teams").select("id, name").in("id", tids) : { data: [] },
  ]);
  const pName = new Map((pn || []).map((x: any) => [x.id, x.name]));
  const tName = new Map((tn || []).map((x: any) => [x.id, x.name]));
  const cases = caseIds.map((m: any) => ({
    id: m.id,
    playerId: m.player_id,
    player: pName.get(m.player_id) || "—",
    from: tName.get(m.from_team_id) || "—",
    to: tName.get(m.to_team_id) || "—",
    fromTier: [m.from_league_tier, m.from_club_tier].filter(Boolean).join(" · "),
    toTier: [m.to_league_tier, m.to_club_tier].filter(Boolean).join(" · "),
    season: m.season_to,
    minutes: m.minutes_to,
    rating: m.rating_to,
    age: m.age,
    status: m.status,
  }));

  // Same-jump moves of her position (no age / profile filter) for the "why" reasons
  const jumpAll = sm.filter((m) => m.status === "success" || m.status === "fail").filter((m) => {
    const dc = (tierNum(dest.clubTier) ?? NaN) - (tierNum(t.clubTier) ?? NaN);
    const mc = (tierNum(m.to_club_tier) ?? NaN) - (tierNum(m.from_club_tier) ?? NaN);
    const dl = (tierNum(dest.leagueTier) ?? NaN) - (tierNum(t.leagueTier) ?? NaN);
    const ml = (tierNum(m.to_league_tier) ?? NaN) - (tierNum(m.from_league_tier) ?? NaN);
    return (Number.isNaN(dc) || mc === dc) && (Number.isNaN(dl) || ml === dl) && !(Number.isNaN(dc) && Number.isNaN(dl));
  });
  const why = jumpAll.map((m: any) => [m.age, m.rating_from != null ? Number(m.rating_from) : null, m.status === "success" ? 1 : 0]);

  // Better fits: same-or-higher club level destinations with enough history
  const myClub = tierNum(t.clubTier);
  const dests = new Map<string, { competitionId: string; clubTier: string }>();
  for (const m of sm) {
    if (!m.to_competition_id || !m.to_club_tier || !base.comps.get(m.to_competition_id)?.tier) continue;
    if (myClub != null && (tierNum(m.to_club_tier) as number) > myClub) continue;
    dests.set(`${m.to_competition_id}|${m.to_club_tier}`, { competitionId: m.to_competition_id, clubTier: m.to_club_tier });
  }
  const fits = Array.from(dests.values())
    .filter((d) => !(d.competitionId === dest.competitionId && d.clubTier === dest.clubTier))
    .map((d) => {
      const c = base.comps.get(d.competitionId)!;
      const x = stepUp(sm, t, { leagueTier: c.tier, clubTier: d.clubTier });
      return { competitionId: d.competitionId, name: c.name, country: c.country, leagueTier: c.tier, clubTier: d.clubTier, chance: x.chance, n: x.rates.jump[1] };
    })
    .filter((f) => f.chance != null && f.n >= 3)
    .sort((a, b) => (b.chance as number) - (a.chance as number))
    .slice(0, 3);

  return NextResponse.json({
    destination: dest,
    playerId: one.playerId,
    chance: r.chance,
    label: labelFor(r.chance),
    n: r.cases.length,
    success: r.success,
    level: r.level,
    lowSample: r.lowSample,
    rates: r.rates,
    target: { ...t, profile: undefined },
    cases,
    why,
    betterFits: fits,
  });
}
