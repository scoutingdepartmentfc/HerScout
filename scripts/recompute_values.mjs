#!/usr/bin/env node
/**
 * SPEC_AGENCIES_VALUE §2 — estimated market value and performance value of every player (src/lib/marketValue.ts).
 * Runs after the scores in every import (GitHub Action "cierre") and saves one private file in Supabase Storage,
 * app-cache/player-values/latest.json.gz, which the web reads (src/lib/marketValueServer.ts). It never writes in
 * players: an estimate can never be taken for a Soccerdonna value.
 *
 *   node scripts/recompute_values.mjs               computes and saves
 *   node scripts/recompute_values.mjs --dry         computes, saves nothing, prints a summary
 *   node scripts/recompute_values.mjs --backtest    hides 20 % of the known values, 10 times, and prints the error
 * Env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY (.env.local is read if present).
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { LINE_OF_GROUP, DEFAULT_BARGAIN, bargainRatio, roundValue, valueModel } from "../src/lib/marketValue.ts";
import { leagueLevelResolver } from "../src/lib/leagueLevels.ts";
import { isCurrentSeason, isRated, seasonRatingRow } from "../src/lib/currentSeason.ts";
import { TeamMatches } from "../src/lib/teamMatches.ts";
import { FILES, unpackScore } from "../src/lib/scoringV2/store.ts";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const URL_ = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!URL_ || !KEY) {
  console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const dry = process.argv.includes("--dry");
const backtest = process.argv.includes("--backtest");
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const t0 = Date.now();

async function request(path, range) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${URL_}/rest/v1/${path}`, { headers: { ...H, ...(range ? { Range: range } : {}) } }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    if (res.ok) return res.json();
    if (attempt >= 6) throw new Error(`${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
}
/** Every row, by key (tables with an id). */
async function byId(table, select, filter = "") {
  const out = [];
  for (let last = null; ; ) {
    const page = await request(`${table}?select=${select}${filter}&order=id&limit=1000${last ? `&id=gt.${encodeURIComponent(last)}` : ""}`);
    out.push(...page);
    if (page.length < 1000) return out;
    last = page[page.length - 1].id;
  }
}
async function byRange(table, select, order) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const page = await request(`${table}?select=${select}&order=${order}`, `${from}-${from + 999}`);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

// One table after another: all at once can overload the database
const players = await byId("players", "id,name,match_name,birth_date,primary_position,grupo_demarcacion,current_team_id,market_value,market_value_updated_at,contract_expires,sd_league_code,current_league_name,manual_value:manual_overrides->>marketValue", "&or=(sd_id.not.is.null,cz_id.not.is.null)");
const stats = await byId("player_season_stats", "id,player_id,season_id,competition_id,team_id,matches_played,minutes_played,ovr_league,ovr_world");
const teams = await byId("teams", "id,tier,opta_rating,sd_team_id");
const comps = await byId("competitions", "id,name,country,tier");
const seasons = await byId("seasons", "id,name,start_date,end_date,is_active");
const sdLeagues = await byRange("sd_leagues", "code,name,level,opta_competition_id", "code");
const caps = await byRange("player_national_teams", "player_id,team_name,caps", "player_id,sd_team_id");
const matches = await byId("matches", "id,competition_id,season_id,home_team_id,away_team_id", "&has_stats=eq.true");
console.log(`Leídas ${players.length} jugadoras y ${stats.length} temporadas en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// Scoring v2 switched on (app-cache/scoring-v2): the same stored scores the web shows. Not readable → stop, never mix
async function stored(path, optional = false) {
  // Preview against a local run (scripts/recompute_scores_v2.mjs --out): only with --dry
  if (dry && process.env.SCORING_V2_DIR) return path === FILES.settings ? Buffer.from('{"on":true}') : readFileSync(join(process.env.SCORING_V2_DIR, path));
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${URL_}/storage/v1/object/app-cache/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }).catch(() => null);
    if (res?.ok) return Buffer.from(await res.arrayBuffer());
    if (optional && res && (res.status === 404 || res.status === 400)) return null;
    if (attempt >= 4) throw new Error(`${path}: HTTP ${res?.status ?? "?"}`);
    await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
}
const settings = await stored(FILES.settings, true);
if (settings && JSON.parse(settings.toString("utf8")).on === true) {
  const { run } = JSON.parse((await stored(FILES.current)).toString("utf8"));
  const index = JSON.parse(gunzipSync(await stored(FILES.index(run))).toString("utf8"));
  for (const r of stats) {
    const s = unpackScore(index.rows[r.id]);
    const h = index.header[r.player_id];
    r.ovr_league = s?.league ?? null;
    r.ovr_world = s?.world ?? null;
    r.v2 = { header: h?.[0] === r.id, current: h?.[0] === r.id && h[1] === 1 };
  }
  console.log(`Notas v2 (${run})`);
}

const compById = new Map(comps.map((c) => [c.id, c]));
const seasonById = new Map(seasons.map((s) => [s.id, s]));
const teamById = new Map(teams.map((t) => [t.id, t]));
// A Soccerdonna team gets the rating and tier of the Opta team linked to it
const optaOfSd = new Map(teams.filter((t) => t.sd_team_id && (t.opta_rating || t.tier)).map((t) => [t.sd_team_id, t]));
const levelOf = leagueLevelResolver(comps, sdLeagues);
const teamMatches = new TeamMatches(matches, stats);
const rowsBy = new Map();
for (const r of stats) {
  r.seasons = seasonById.get(r.season_id) ?? null;
  r.competitions = compById.get(r.competition_id) ?? null;
  (rowsBy.get(r.player_id) || rowsBy.set(r.player_id, []).get(r.player_id)).push(r);
}
const capsBy = new Map();
for (const n of caps) if (!/U-?\d\d/i.test(n.team_name || "")) capsBy.set(n.player_id, (capsBy.get(n.player_id) || 0) + (Number(n.caps) || 0));

const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const now = Date.now();
const YEAR = 365.25 * 864e5;
const leagueKey = (p) => `${p.sd_league_code || ""}|${(p.current_league_name || "").toLowerCase()}`;
const realValues = new Map();

const rowOf = new Map();
const input = players.map((p) => {
  const row = seasonRatingRow((rowsBy.get(p.id) || []).filter((r) => isRated(r)));
  rowOf.set(p.id, row);
  const games = teamMatches.of(row);
  const t = teamById.get(p.current_team_id);
  const club = t && (t.opta_rating || t.tier) ? t : optaOfSd.get(p.current_team_id) || t;
  const value = num(p.market_value) || null;
  if (value) realValues.set(leagueKey(p), (realValues.get(leagueKey(p)) || 0) + 1);
  const level = levelOf(p.sd_league_code, p.current_league_name) ?? (!p.current_league_name ? row?.competitions?.tier : null) ?? null;
  const birth = p.birth_date ? Date.parse(p.birth_date) : NaN;
  const ends = p.contract_expires ? Date.parse(p.contract_expires) : NaN;
  return {
    id: p.id,
    line: p.primary_position && p.primary_position !== "Desconocida" ? LINE_OF_GROUP[p.grupo_demarcacion] ?? null : null,
    value,
    // Last two seasons; Soccerdonna gives no date for some current values
    comparable: !!value && (!p.market_value_updated_at || now - Date.parse(p.market_value_updated_at) < 2 * YEAR),
    teamId: p.current_team_id,
    world: num(row?.ovr_world),
    league: num(row?.ovr_league),
    age: isNaN(birth) ? null : (now - birth) / YEAR,
    level: level ? Number(level[1]) : null,
    clubRating: num(club?.opta_rating),
    clubTier: club?.tier ? Number(club.tier[1]) : null,
    share: row && games ? Math.min(1, (Number(row.minutes_played) || 0) / (90 * games)) : null,
    caps: capsBy.get(p.id) || 0,
    contractMonths: isNaN(ends) ? null : Math.max(0, Math.min(36, (ends - now) / (30.44 * 864e5))),
  };
});

if (backtest) {
  // Same splits every time (mulberry32), so two versions of the model can be compared
  let s = 2026;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pool = valueModel(input).pool;
  const errors = new Map();
  const add = (k, e) => (errors.get(k) || errors.set(k, []).get(k)).push(e);
  for (let run = 0; run < 10; run++) {
    const order = pool.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const cut = Math.floor(order.length / 5);
    const model = valueModel(input, order.slice(cut));
    for (const i of order.slice(0, cut)) {
      const e = model.estimate(i);
      if (!e) continue;
      const r = { i, err: Math.abs(roundValue(e.value) / input[i].value - 1), inRange: input[i].value >= roundValue(e.low) && input[i].value <= roundValue(e.high) };
      for (const k of ["Total", `L${input[i].level}`, input[i].value >= 200_000 ? "≥ €200k" : "< €200k"]) add(k, r);
    }
  }
  console.log("\nBacktest: 20 % de los valores de Soccerdonna ocultos, 10 repartos");
  for (const [k, list] of [...errors].sort()) {
    const sorted = list.map((x) => x.err).sort((a, b) => a - b);
    console.log(`  ${k.padEnd(8)} error mediano ${(sorted[sorted.length >> 1] * 100).toFixed(1).padStart(5)} %  ·  ${new Set(list.map((x) => x.i)).size} jugadoras  ·  dentro del rango ${Math.round((100 * list.filter((x) => x.inRange).length) / list.length)} %`);
  }
  process.exit(0);
}

const model = valueModel(input);
const poolIndex = new Map(model.pool.map((i, k) => [i, k]));
const pool = model.pool.map((i) => [players[i].id, players[i].match_name || players[i].name, input[i].value]);
const out = {};
for (let i = 0; i < players.length; i++) {
  const p = players[i];
  const row = rowOf.get(p.id);
  const est = input[i].value || num(p.manual_value) ? null : model.estimate(i);
  const perf = model.performance(i);
  if (!est && !perf) continue;
  const current = row && isCurrentSeason(row.seasons, now);
  out[p.id] = [
    est ? roundValue(est.value) : null, est ? roundValue(est.low) : null, est ? roundValue(est.high) : null,
    perf ? roundValue(perf.value) : null,
    current ? input[i].league : null, current ? Number(row.minutes_played) || 0 : null, current && input[i].share != null ? Math.round(input[i].share * 1000) / 10 : null,
    p.current_league_name ? realValues.get(leagueKey(p)) || 0 : 0,
    est ? est.comparables.map((j) => poolIndex.get(j)) : null,
    perf ? perf.comparables.map((j) => poolIndex.get(j)) : null,
  ];
}

const sd = input.filter((p) => p.value).length;
const rows = Object.entries(out);
const estimated = rows.filter(([, r]) => r[0]).length;
console.log(`Con valor de Soccerdonna ${sd} · estimadas ${estimated} · sin datos para estimar ${players.length - sd - estimated} · con valor por rendimiento ${rows.filter(([, r]) => r[3]).length}`);
const indexOf = new Map(players.map((p, i) => [p.id, i]));
const bargains = rows
  .map(([id, r]) => {
    const i = indexOf.get(id);
    const market = num(players[i].manual_value) ?? input[i].value ?? r[0];
    const v = { est: r[0], low: r[1], high: r[2], perf: r[3], score: r[4], minutes: r[5], share: r[6], leagueValues: r[7] };
    return { p: players[i], r, market, sd: !!input[i].value, ratio: bargainRatio(v, market, !input[i].value, DEFAULT_BARGAIN), free: bargainRatio(v, market, !input[i].value, { ...DEFAULT_BARGAIN, minLeagueValues: 0 }) };
  })
  .filter((b) => b.free)
  .sort((a, b) => b.free - a.free);
console.log(`Bargain con los umbrales de partida: ${bargains.filter((b) => b.ratio).length} (${bargains.length} sin exigir valores reales en su liga)`);
if (dry) {
  const show = (title, list) => {
    console.log(`\n${title}`);
    for (const b of list) console.log(`  ${(b.p.match_name || b.p.name).padEnd(24)} ${(b.p.current_league_name || "").slice(0, 28).padEnd(28)} valor ${String(b.market).padStart(8)} ${b.sd ? "SD " : "EST"} rendimiento ${String(b.r[3]).padStart(8)} ×${b.free.toFixed(1)}  nota ${Math.round(b.r[4])} · ${b.r[5]}′ · ${Math.round(b.r[6])} %`);
  };
  show("Las 15 más claras", bargains.filter((b) => b.ratio).slice(0, 15));
  show("Liga F", bargains.filter((b) => b.ratio && b.p.sd_league_code === "ESP1").slice(0, 10));
  show("Brasileirão A1 (no se muestran en la web: sin valores reales)", bargains.filter((b) => b.p.sd_league_code === "BRA1").slice(0, 10));
  const by = {};
  for (const b of bargains.filter((x) => x.ratio)) by[b.p.current_league_name] = (by[b.p.current_league_name] || 0) + 1;
  console.log("\nPor liga:", Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · "));
  process.exit(0);
}

// A half-read database must not replace good values
if (sd < 1000 || estimated < 1000) throw new Error("Muy pocos valores: no se guarda");
const body = gzipSync(Buffer.from(JSON.stringify({ v: 1, computedAt: new Date().toISOString(), pool, players: out })));
const save = (path, data, type) =>
  fetch(`${URL_}/storage/v1/object/app-cache/${path}`, { method: "POST", headers: { ...H, "Content-Type": type, "x-upsert": "true", "cache-control": "0" }, body: data });
const res = await save("player-values/latest.json.gz", body, "application/gzip");
if (!res.ok) throw new Error(`player-values: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
console.log(`Guardado (${Math.round(body.length / 1024)} KB) en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
// The saved players list carries the values: same marker as scripts/recompute_scores.mjs
const inv = await save("players-v39/_invalidated.json", JSON.stringify({ at: Date.now() }), "application/json").catch((e) => ({ ok: false, status: String(e) }));
console.log(`Listado de la web invalidado: ${inv.ok ? "sí" : `no (${inv.status})`}`);
