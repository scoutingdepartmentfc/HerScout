#!/usr/bin/env node
/**
 * Scoring v2 (SPEC_SCORING_V2) — League and World of every row with src/lib/scoringV2, the data checks and the row
 * each player's score comes from. Runs after scripts/recompute_scores.mjs (which sets the positions and keeps the old
 * scores in player_season_stats, hidden, to compare).
 *
 * Stored in app-cache/scoring-v2/runs/<run>/ and published by changing current.json at the end: readers see the old
 * run or the new one, never a mix. No database column changes, so switching back is only the switch.
 *
 *   node scripts/recompute_scores_v2.mjs                       reads the database, writes to Storage
 *   node scripts/recompute_scores_v2.mjs --out <folder>        writes the files there instead (nothing goes to Storage)
 *   … --cache <folder>                                         keeps what it reads there and reuses it next time
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { coefFor, median } from "../src/lib/positionalScoring.ts";
import { positionalConfigFor, withWeights } from "../src/lib/positionalStatsConfig.ts";
import { RATING_METRICS, RATING_POSITIONS, validateWeights } from "../src/lib/ratingCatalogue.ts";
import { isDomesticRow } from "../src/lib/internationalCompetitions.ts";
import { isCurrentSeason } from "../src/lib/currentSeason.ts";
import { aggregateExtras, extrasKey } from "../src/lib/scoringV2/extras.ts";
import { computeV2 } from "../src/lib/scoringV2/engine.ts";
import { clubIdsOf, pickHeaderRow, DEFAULT_DISPLAY_MIN } from "../src/lib/scoringV2/headerRow.ts";
import { FILES, packIndex } from "../src/lib/scoringV2/store.ts";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const outDir = arg("--out");
const cacheDir = arg("--cache");
const URL_ = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!URL_ || !KEY) {
  console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;

// ── Reading ──
async function request(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { ...H, ...(init.headers || {}) } }).catch((e) => ({ ok: false, status: String(e), text: async () => "" }));
    if (res.ok || res.status === 404 || res.status === 400 || attempt >= 5) return res;
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}
/** Keyset pagination: offsets over radar_data time out. `parts`: uuid ids read in that many stretches at once. */
async function table(name, select, page = 1000, filter = "", parts = 1) {
  const file = cacheDir && join(cacheDir, `${name}.json`);
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const cut = (i) => `${((256 / parts) * i).toString(16).padStart(2, "0")}000000-0000-0000-0000-000000000000`;
  const stretch = async (from, to) => {
    const rows = [];
    for (let last = from; ; ) {
      const range = `${last ? `&id=${rows.length ? "gt" : "gte"}.${last}` : ""}${to ? `&id=lt.${to}` : ""}`;
      const res = await request(`${URL_}/rest/v1/${name}?select=${select}&order=id&limit=${page}${filter}${range}`);
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      const data = await res.json();
      rows.push(...data);
      if (data.length < page) return rows;
      last = data[data.length - 1].id;
    }
  };
  const out = (await Promise.all(Array.from({ length: parts }, (_, i) => stretch(i ? cut(i) : "", i < parts - 1 ? cut(i + 1) : "")))).flat();
  if (file) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(file, JSON.stringify(out));
  }
  return out;
}
/** null = the file does not exist; any other failure stops the run (better the old scores than half the data). */
async function storageFile(path) {
  const local = cacheDir && join(cacheDir, path);
  if (local && existsSync(local)) return readFileSync(local);
  const res = await request(`${URL_}/storage/v1/object/app-cache/${path}`);
  if (res.ok) return Buffer.from(await res.arrayBuffer());
  const text = await res.text();
  if (res.status === 404 || /not.?found/i.test(text)) return null;
  throw new Error(`${path}: HTTP ${res.status} ${text.slice(0, 200)}`);
}
const json = (buf) => (buf ? JSON.parse(buf.toString("utf8")) : null);

const [comps, seasons, teams, players, raw, fixtures, weightRows, settings, matchFile, previous] = await Promise.all([
  table("competitions", "*"),
  table("seasons", "*"),
  table("teams", "id,name,sd_team_id"),
  table("players", "id,name,match_name,primary_position,grupo_demarcacion,current_team_id,fm_team_name"),
  table("player_season_stats", "id,player_id,competition_id,season_id,team_id,grupo_demarcacion,minutes_played,matches_played,aerials_p90,aerials_pct,metricas:radar_data->metricas", 200, "", 4),
  table("matches", "id,competition_id,season_id,home_team_id,away_team_id", 1000, "&has_stats=eq.true"),
  table("rating_weights", "id,version,weights,is_current", 1000, "&org_id=is.null&is_current=eq.true").catch(() => []),
  storageFile(FILES.settings).then(json),
  storageFile(FILES.matches),
  storageFile(FILES.current).then(json),
]);
const displayMin = settings?.displayMin ?? DEFAULT_DISPLAY_MIN;
let official = weightRows.find((w) => w.is_current) ?? null;
if (!official) official = (json(await storageFile("rating-weights/versions.json"))?.versions || []).find((v) => v.is_current) ?? null;
const weights = official && Object.fromEntries(RATING_POSITIONS.filter((p) => official.weights[p] && !validateWeights(official.weights[p])).map((p) => [p, official.weights[p]]));
if (!matchFile) console.warn("Sin partidos.jsonl.gz (pipeline/extras_v2.py): goals prevented de Opta queda sin dato");
console.log(`Leídos ${raw.length} filas, ${comps.length} competiciones · pesos v${official?.version ?? 0} · mínimo ${displayMin}′ · ${secs()}`);

// ── Computing ──
const compById = new Map(comps.map((c) => [c.id, c]));
const seasonById = new Map(seasons.map((s) => [s.id, s]));
const playerById = new Map(players.map((p) => [p.id, p]));
const matches = matchFile ? gunzipSync(matchFile).toString("utf8").split("\n").map((l) => JSON.parse(l)) : [];
const extras = aggregateExtras(matches, (id) => playerById.get(id)?.grupo_demarcacion);
const rows = raw.filter((r) => r.metricas).map((r) => ({
  ...r,
  season_name: seasonById.get(r.season_id)?.name ?? null,
  primary_position: playerById.get(r.player_id)?.primary_position ?? null,
  extras: extras.get(extrasKey(r.player_id, r.competition_id, r.season_id)) ?? null,
}));

const played = new Map();
const bump = (k, team, n) => {
  if (!team) return;
  const m = played.get(k) ?? new Map();
  m.set(team, n(m.get(team) || 0));
  played.set(k, m);
};
for (const m of fixtures) for (const t of [m.home_team_id, m.away_team_id]) bump(`${m.competition_id}|${m.season_id}`, t, (x) => x + 1);
const withFixtures = new Set(played.keys());
for (const r of rows) {
  const k = `${r.competition_id}|${r.season_id}`;
  if (!withFixtures.has(k)) bump(k, r.team_id, (x) => Math.max(x, Number(r.matches_played) || 0)); // Wyscout: no match list
}
const domestic = (id) => isDomesticRow({ competition_id: id, competitions: compById.get(id) });
const result = computeV2({
  rows,
  configFor: (position, grupo) => withWeights(positionalConfigFor(position, grupo), weights),
  comps: new Map(comps.map((c) => [c.id, { id: c.id, name: c.name, tier: c.tier ?? null, coef: coefFor(c), domestic: domestic(c.id) }])),
  teamMatches: (c, s) => median(Array.from(played.get(`${c}|${s}`)?.values() ?? [])) ?? 0,
  seasonStart: (s) => seasonById.get(s)?.start_date || "",
  isCurrent: (s) => isCurrentSeason(seasonById.get(s)),
  displayMin,
});
console.log(`Calculadas ${result.rows.size} filas · ${secs()}`);

// ── The row each player's score comes from ──
const rowsByPlayer = new Map();
for (const r of rows) {
  const full = { ...r, competitions: compById.get(r.competition_id), seasons: seasonById.get(r.season_id) };
  rowsByPlayer.has(r.player_id) ? rowsByPlayer.get(r.player_id).push(full) : rowsByPlayer.set(r.player_id, [full]);
}
const clubIds = clubIdsOf(teams);
const header = {};
let onlyNational = 0;
let notClub = 0;
for (const [id, list] of rowsByPlayer) {
  const pick = pickHeaderRow(list, clubIds(playerById.get(id)), displayMin);
  if (!pick) {
    onlyNational++;
    continue;
  }
  if (!domestic(pick.row.competition_id)) notClub++;
  header[id] = [pick.row.id, pick.from === "current" ? 1 : 0];
}

// ── The rest of the data checks ──
const zero = new Map();
for (const r of rows)
  for (const [key, z] of Object.entries(r.extras?.zeroRuns || {})) {
    const k = `${r.competition_id}|${r.season_id}|${key}`;
    const e = zero.get(k) ?? { players: 0, matches: 0 };
    e.players++;
    e.matches += z.matches;
    zero.set(k, e);
  }
for (const [k, e] of zero) {
  const [comp, season, key] = k.split("|");
  result.checks.push({
    kind: "zero_runs", metric: key, label: RATING_METRICS[key].label, pos: "All", comp, season, pass: false, current: isCurrentSeason(seasonById.get(season)),
    result: `${e.players} ${e.players === 1 ? "player" : "players"} at 0 in ${e.matches} matches`, rule: "No zero runs ≥ 5 games", action: "Zeros treated as missing",
  });
}
result.checks.push({
  kind: "player_league", metric: null, label: "League of player", pos: "—", comp: null, season: null, pass: notClub === 0, current: true,
  result: notClub ? `${notClub} players scored on a national-team or youth tournament` : `0 players scored on a tournament (${onlyNational} have nothing else: no score)`,
  rule: "Club competitions only", action: notClub ? "Use club league" : "OK",
});
const scored = Array.from(result.rows.values()).filter((r) => r.league != null);
const noWorld = scored.filter((r) => r.world == null).length;
result.checks.push({
  kind: "world_rule", metric: null, label: "World vs League", pos: "All", comp: null, season: null, pass: noWorld === 0, current: true,
  result: `World with the same rule in ${scored.length - noWorld} of ${scored.length} scores`, rule: "Same rule everywhere", action: noWorld ? "Recalculate" : "OK",
});
for (const c of result.checks) {
  c.compName = c.comp ? compById.get(c.comp)?.name ?? c.comp : null;
  c.seasonName = c.season ? seasonById.get(c.season)?.name ?? null : null;
}
const failing = result.checks.filter((c) => c.current && !c.pass);

// ── Writing ──
const at = new Date().toISOString();
const run = at.replace(/[-:.]/g, "").slice(0, 15);
const meta = { v: 2, run, at, weightsVersion: Number(official?.version) || 0, displayMin };
const put = async (path, body, type) => {
  if (outDir) {
    mkdirSync(dirname(join(outDir, path)), { recursive: true });
    return writeFileSync(join(outDir, path), body);
  }
  const res = await request(`${URL_}/storage/v1/object/app-cache/${path}`, { method: "POST", headers: { "Content-Type": type, "x-upsert": "true", "cache-control": "0" }, body });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
};
const gz = (path, value) => put(path, gzipSync(Buffer.from(JSON.stringify(value))), "application/gzip");
const short = (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v);
const slim = (v) => JSON.parse(JSON.stringify(v, short));

const files = new Map();
const rowById = new Map(rows.map((r) => [r.id, r]));
for (const r of result.rows.values()) {
  const s = rowById.get(r.id);
  const f = FILES.league(run, s.competition_id, s.season_id);
  if (!files.has(f)) files.set(f, { rows: {}, groups: {} });
  files.get(f).rows[r.id] = r;
  files.get(f).groups[r.group] = result.groups.get(r.group);
}
const jobs = [
  [FILES.index(run), packIndex({ ...meta, rows: result.rows, header })],
  [FILES.world(run), slim(Object.fromEntries(result.worldGroups))],
  [FILES.checks(run), { ...meta, checks: result.checks }],
  ...Array.from(result.pools, ([k, v]) => [FILES.pool(run, k), slim(v)]),
  ...Array.from(files, ([f, v]) => [f, slim(v)]),
];
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < jobs.length) await gz(...jobs[next++]);
}));

// Failed checks that did not fail in the last run: a new alert for the admins (Administration shows it)
const idOf = (c) => [c.kind, c.metric, c.comp, c.season, c.pos].join("|");
const before = new Set(previous?.failing || []);
const news = failing.filter((c) => !before.has(idOf(c)));
await put(FILES.current, Buffer.from(JSON.stringify({ ...meta, failing: failing.map(idOf), failed: failing.length, newFailures: news.length, previousRun: previous?.run ?? null })), "application/json");
console.log(`Guardados ${jobs.length} archivos (${run}) · comprobaciones ${result.checks.length}, fallan ahora ${failing.length} (${news.length} nuevas) · ${secs()}`);
if (process.env.GITHUB_ACTIONS && news.length)
  console.log(`::warning title=Data checks::${news.length} nuevas: ${news.slice(0, 8).map((c) => `${c.label} ${c.compName ?? ""} (${c.result})`).join("; ")}`);

// Older runs: only the one before this is kept
if (!outDir && previous?.previousRun) {
  const list = async (prefix) => {
    const res = await request(`${URL_}/storage/v1/object/list/app-cache`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix, limit: 1000 }) });
    return res.ok ? res.json() : [];
  };
  const base = `scoring-v2/runs/${previous.previousRun}`;
  const old = (await Promise.all([base, `${base}/leagues`, `${base}/pools`].map(async (d) => (await list(d)).filter((x) => x.id).map((x) => `${d}/${x.name}`)))).flat();
  if (old.length) await request(`${URL_}/storage/v1/object/app-cache`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: old }) });
}
