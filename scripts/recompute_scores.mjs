#!/usr/bin/env node
/**
 * Sponda v3.9 §1 + RATING_SPEC — recompute League and World scores (player_season_stats.ovr_league, ovr_world, pct_league,
 * pct_world) with src/lib/positionalScoring.ts, the same code the profile uses. Runs after every import (GitHub
 * Action "cierre") and from Administration › Leagues (after a coefficient change).
 *
 * Node ≥ 22.6 (TypeScript type stripping), no npm dependencies: Supabase REST with fetch.
 * It first sets every player's position (players.primary_position, src/lib/mainPosition.ts): the one with most minutes,
 * or the one fixed by hand. Position and scores are saved together, so the list and the profile always agree.
 *
 *   node scripts/recompute_scores.mjs                 all seasons, writes
 *   node scripts/recompute_scores.mjs --dry "Irene Guerrero" "Bramblett"   no writes; stored vs new scores of those players + change per position
 * Env: SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY (.env.local is read if present).
 */
import { readFileSync, existsSync } from "node:fs";
import { computeScores, coefFor } from "../src/lib/positionalScoring.ts";
import { positionalConfigFor, withWeights } from "../src/lib/positionalStatsConfig.ts";
import { POSITION_GROUPS, mainPosition } from "../src/lib/mainPosition.ts";
import { RATING_POSITIONS, validateWeights } from "../src/lib/ratingCatalogue.ts";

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
const args = process.argv.slice(2);
const dry = args.includes("--dry");
// --movers=Liga A,wyscout-swe-damallsvenskan → with --dry, the 5 biggest risers and fallers (League, ≥ 450′, latest season) per league
const moversArg = args.find((a) => a.startsWith("--movers="));
const moversLeagues = moversArg ? moversArg.slice(9).split(",").map((x) => x.trim().toLowerCase()).filter(Boolean) : [];
const names = args.filter((a) => !a.startsWith("--")).map((n) => n.toLowerCase());
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function get(path, page = 1000) {
  if (/[?&]limit=/.test(path)) page = Infinity; // caller paginates
  const out = [];
  for (let from = 0; ; from += page) {
    let res;
    for (let attempt = 1; ; attempt++) {
      const range = Number.isFinite(page) ? { Range: `${from}-${from + page - 1}` } : {};
      res = await fetch(`${URL_}/rest/v1/${path}`, { headers: { ...H, ...range } });
      if (res.ok || attempt >= 3) break;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
    if (!res.ok) throw new Error(`${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    out.push(...data);
    if (data.length < page) break;
  }
  return out;
}

const t0 = Date.now();
let comps;
try {
  comps = await get("competitions?select=id,name,tier,strength_coef");
} catch {
  comps = await get("competitions?select=id,name,tier"); // migration not applied yet: coefficients from the level
}
const coefMap = new Map(comps.map((c) => [c.id, coefFor(c)]));
// RATING_SPEC: official weights (Administration › Rating weights): table rating_weights, or the Storage file
// app-cache/rating-weights/versions.json while the table does not exist; nothing → Sponda default
let weights = null;
const useWeights = (cur, from) => {
  weights = Object.fromEntries(RATING_POSITIONS.filter((p) => cur.weights[p] && !validateWeights(cur.weights[p])).map((p) => [p, cur.weights[p]]));
  console.log(`Pesos del rating: versión ${cur.version} (${from})`);
};
let cur = null;
try {
  [cur] = await get("rating_weights?select=version,weights&org_id=is.null&is_current=eq.true&limit=1");
  if (cur?.weights) useWeights(cur, "tabla");
} catch {
  cur = null;
}
if (!weights) {
  try {
    const res = await fetch(`${URL_}/storage/v1/object/app-cache/rating-weights/versions.json`, { headers: H });
    const file = res.ok ? await res.json() : null;
    const v = (file?.versions || []).find((x) => x.is_current);
    if (v?.weights) useWeights(v, "archivo");
  } catch {
    // no file: default
  }
}
if (!weights) console.log("Pesos del rating: Sponda default");
const configFor = (position, grupo) => withWeights(positionalConfigFor(position, grupo), weights);
const coefOf = (id) => coefMap.get(id) ?? coefFor(null);

/** Keyset pagination (id > last): offsets over the big radar_data column time out. */
async function getStats() {
  const out = [];
  let last = "";
  const cols = "id,player_id,competition_id,season_id,team_id,demarcacion,grupo_demarcacion,minutes_played,nota_global,ovr_league,ovr_world,metricas:radar_data->metricas";
  for (;;) {
    const page = await get(`player_season_stats?select=${cols}&order=id&limit=200${last ? `&id=gt.${last}` : ""}`, 200);
    const fetched = page.length;
    out.push(...page.filter((r) => r.metricas));
    if (fetched < 200) break;
    last = page[page.length - 1].id;
  }
  return out;
}

/** Minutes by position of every match (keyset pagination). */
async function getMatches() {
  const out = [];
  let last = "";
  for (;;) {
    const page = await get(`player_match_stats?select=id,player_id,competition_id,season_id,demarcacion,minutes_played&order=id&limit=1000${last ? `&id=gt.${last}` : ""}`, 1000);
    out.push(...page);
    if (page.length < 1000) break;
    last = page[page.length - 1].id;
  }
  return out;
}
const groupByPlayer = (list) => {
  const m = new Map();
  for (const r of list) (m.get(r.player_id) || m.set(r.player_id, []).get(r.player_id)).push(r);
  return m;
};

const [raw, seasons, players, matches] = await Promise.all([
  getStats(),
  get("seasons?select=id,name&order=id"),
  get("players?select=id,name,match_name,primary_position,grupo_demarcacion,manual:manual_overrides->>primary_position&order=id"),
  getMatches(),
]);
const seasonName = new Map(seasons.map((s) => [s.id, s.name]));
const playerById = new Map(players.map((p) => [p.id, p]));

// Position of every player with minutes
const matchesBy = groupByPlayer(matches);
const seasonsBy = groupByPlayer(raw);
const positionChanges = [];
for (const p of players) {
  if (!matchesBy.has(p.id) && !seasonsBy.has(p.id)) continue;
  const pos = mainPosition(matchesBy.get(p.id) || [], seasonsBy.get(p.id) || [], { manual: p.manual, current: p.primary_position });
  if (!pos || (pos === p.primary_position && p.grupo_demarcacion === POSITION_GROUPS[pos])) continue;
  if (!p.manual && POSITION_GROUPS[pos]) positionChanges.push({ id: p.id, from: p.primary_position, to: pos });
  p.primary_position = pos;
}
console.log(`Posición por minutos (${matches.length} partidos): ${positionChanges.length} jugadoras cambian`);
const rows = raw.map((r) => {
  const p = playerById.get(r.player_id);
  return { ...r, players: p, season_name: seasonName.get(r.season_id) ?? null, primary_position: p?.primary_position ?? null };
});
const fmt = (v) => (v == null ? "—" : Math.round(v));
const updates = computeScores(rows, configFor, coefOf);
console.log(`Calculadas ${updates.length} filas (${rows.length} con métricas) en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

if (names.length) {
  const byId = new Map(updates.map((u) => [u.id, u]));
  const compName = new Map(comps.map((c) => [c.id, c.name]));
  for (const r of rows) {
    const nm = `${r.players?.name || ""} ${r.players?.match_name || ""}`.toLowerCase();
    if (!names.some((n) => nm.includes(n))) continue;
    const u = byId.get(r.id);
    console.log(
      `${(r.players?.match_name || r.players?.name || "").padEnd(22)} ${String(r.season_name).padEnd(10)} ${String(compName.get(r.competition_id)).slice(0, 26).padEnd(26)} ` +
        `${String(Math.round(r.minutes_played || 0)).padStart(5)}′  ahora ${fmt(r.ovr_league)} · ${fmt(r.ovr_world)}  ` +
        `→ League ${fmt(u?.ovr_league)} · World ${fmt(u?.ovr_world)} (×${coefOf(r.competition_id).toFixed(2)})`
    );
  }
}
if (dry) {
  // Change against the stored scores, per position group (rows ≥ 450′)
  const byId = new Map(updates.map((u) => [u.id, u]));
  const g = new Map();
  for (const r of rows) {
    const u = byId.get(r.id);
    if (!u || r.ovr_league == null || u.ovr_league == null || (r.minutes_played || 0) < 450) continue;
    const d = u.ovr_league - r.ovr_league;
    const e = g.get(r.grupo_demarcacion) || { n: 0, abs: 0, sum: 0, big: 0 };
    e.n++; e.abs += Math.abs(d); e.sum += d; if (Math.abs(d) >= 10) e.big++;
    g.set(r.grupo_demarcacion, e);
  }
  console.log("\nCambio de la League frente a la guardada (filas ≥ 450′):");
  for (const [k, e] of g) console.log(`  ${String(k).padEnd(12)} ${String(e.n).padStart(5)} filas · media ${(e.sum / e.n).toFixed(1)} · media abs ${(e.abs / e.n).toFixed(1)} · ≥10 pts: ${e.big}`);
  // World change by position group and data provider (Wyscout ids are prefixed "wyscout-")
  const w = new Map();
  for (const r of rows) {
    const u = byId.get(r.id);
    if (!u || r.ovr_world == null || u.ovr_world == null || (r.minutes_played || 0) < 450) continue;
    const k = `${r.grupo_demarcacion} · ${/^wyscout[-_]/i.test(r.competition_id) ? "Wyscout" : "Opta"}`;
    const e = w.get(k) || { n: 0, sum: 0 };
    e.n++; e.sum += u.ovr_world - r.ovr_world;
    w.set(k, e);
  }
  console.log("\nCambio de la World frente a la guardada, por proveedor (filas ≥ 450′):");
  for (const [k, e] of [...w].sort()) console.log(`  ${k.padEnd(24)} ${String(e.n).padStart(5)} filas · media ${(e.sum / e.n >= 0 ? "+" : "")}${(e.sum / e.n).toFixed(1)}`);
}
if (dry && moversLeagues.length) {
  const byId = new Map(updates.map((u) => [u.id, u]));
  const compName = new Map(comps.map((c) => [c.id, c.name]));
  for (const lg of moversLeagues) {
    // by competition id or by name (a name can be both an Opta and a Wyscout league)
    const inLg = rows.filter((r) => String(r.competition_id).toLowerCase() === lg || String(compName.get(r.competition_id) || "").toLowerCase() === lg);
    if (!inLg.length) { console.log(`\n${lg}: sin filas`); continue; }
    const latest = [...new Set(inLg.map((r) => r.season_name))].sort().pop();
    const list = inLg
      .filter((r) => r.season_name === latest && (r.minutes_played || 0) >= 450 && r.ovr_league != null && byId.get(r.id)?.ovr_league != null)
      .map((r) => ({ r, u: byId.get(r.id), d: byId.get(r.id).ovr_league - r.ovr_league }))
      .sort((a, b) => b.d - a.d);
    const line = (x) =>
      `    ${(x.r.players?.match_name || x.r.players?.name || "").padEnd(24)} ${String(x.r.grupo_demarcacion).padEnd(12)} ${String(Math.round(x.r.minutes_played)).padStart(5)}′  ` +
      `League ${fmt(x.r.ovr_league)} → ${fmt(x.u.ovr_league)} (${x.d >= 0 ? "+" : ""}${Math.round(x.d)}) · World ${fmt(x.r.ovr_world)} → ${fmt(x.u.ovr_world)}`;
    console.log(`\n${compName.get(inLg[0].competition_id)} (${inLg[0].competition_id}) ${latest} · ${list.length} jugadoras ≥ 450′`);
    console.log("  Suben más:"); list.slice(0, 5).forEach((x) => console.log(line(x)));
    console.log("  Bajan más:"); list.slice(-5).reverse().forEach((x) => console.log(line(x)));
  }
}
if (dry) process.exit(0);

// Positions first, then the scores worked out with them. A position fixed by hand meanwhile is never overwritten.
for (const pos of Object.keys(POSITION_GROUPS)) {
  const ids = positionChanges.filter((c) => c.to === pos).map((c) => c.id);
  for (let i = 0; i < ids.length; i += 100) {
    const list = ids.slice(i, i + 100).map((id) => `"${id}"`).join(",");
    const res = await fetch(`${URL_}/rest/v1/players?id=in.(${encodeURIComponent(list)})&manual_overrides->>primary_position=is.null`, {
      method: "PATCH",
      headers: { ...H, Prefer: "return=minimal" },
      body: JSON.stringify({ primary_position: pos, grupo_demarcacion: POSITION_GROUPS[pos] }),
    });
    if (!res.ok) throw new Error(`players (${pos}): HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
}

/** Saves a batch; on a timeout or an overloaded database it retries in halves (a stop midway would leave old and new scores mixed). */
async function saveScores(batch, attempt = 1) {
  let error;
  try {
    const res = await fetch(`${URL_}/rest/v1/rpc/apply_season_scores`, { method: "POST", headers: H, body: JSON.stringify({ rows: batch }) });
    if (res.ok) return;
    error = `HTTP ${res.status} ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    error = String(e);
  }
  if (attempt >= 7) throw new Error(`apply_season_scores: ${error}`);
  await new Promise((r) => setTimeout(r, 1500 * attempt));
  const half = Math.ceil(batch.length / 2);
  await saveScores(batch.slice(0, half), attempt + 1);
  if (half < batch.length) await saveScores(batch.slice(half), attempt + 1);
}
let done = 0;
for (let i = 0; i < updates.length; i += 200) {
  const batch = updates.slice(i, i + 200);
  await saveScores(batch);
  done += batch.length;
}
console.log(`Guardadas ${done} filas en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// The web keeps the players list already built (src/lib/playersSnapshot.ts, folder players-v39): with new scores
// it is no longer valid. Same marker the app writes after a position change.
const inv = await fetch(`${URL_}/storage/v1/object/app-cache/players-v39/_invalidated.json`, {
  method: "POST",
  headers: { ...H, "x-upsert": "true", "cache-control": "0" },
  body: JSON.stringify({ at: Date.now() }),
}).catch((e) => ({ ok: false, status: String(e) }));
console.log(`Listado de la web invalidado: ${inv.ok ? "sí" : `no (${inv.status})`}`);
