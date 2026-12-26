import { FILES } from "../../src/lib/scoringV2/store.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { computeV2, type EngineComp, type EngineInput } from "../../src/lib/scoringV2/engine.ts";
import { finalScore, onScale, referenceMinimum, scaleOf } from "../../src/lib/scoringV2/scale.ts";
import { GP_RANGE, runLeagueChecks, type LeagueValues } from "../../src/lib/scoringV2/checks.ts";
import { packIndex, unpackScore } from "../../src/lib/scoringV2/store.ts";
import { positionalConfigFor } from "../../src/lib/positionalStatsConfig.ts";
import type { V2Row } from "../../src/lib/scoringV2/inputs.ts";

test("final score: low end in proportion, P95 → 90, only the best → 100", () => {
  const s = scaleOf(Array.from({ length: 101 }, (_, i) => i))!;
  assert.deepEqual([2, 5, 50, 95, 97.5, 99.9, 100, 120].map((c) => finalScore(c, s)), [1, 3, 45, 90, 95, 99, 100, 100]);
  // Under 10: no cliff at P5, no jump at 10, and 0 only for an average of 0
  assert.deepEqual([0, 7.5, 14.9, 15, 16].map((c) => finalScore(c, s)), [0, 5, 10, 10, 11]);
  // The two real cases that came out as 0 and 0 (League and World)
  assert.equal(finalScore(15.05, { L: 20.85, H: 66.46, T: 71.65 }), 6);
  assert.equal(finalScore(21.25, { L: 21.03, H: 70.06, T: 96.1 }), 8);
  // The best of this season counts even when the scale is last season's
  assert.equal(finalScore(100, scaleOf(Array.from({ length: 101 }, (_, i) => i), [130])!), 91);
  // A run stored before the rule: P95 → 100
  assert.equal(finalScore(69.6, { L: 31, H: 77 }), 84);
});

test("§1 metric scale: P5 → 0, P95 → 100, clamped", () => {
  const s = scaleOf(Array.from({ length: 101 }, (_, i) => i))!;
  assert.deepEqual(s, { L: 5, H: 95, T: 100 });
  assert.equal(onScale(95, s), 100);
  assert.equal(onScale(99, s), 100);
  assert.equal(onScale(2, s), 0);
  assert.equal(onScale(50, s), 50);
  // The drawer of the spec: 100 × (69.6 − 31) ÷ (77 − 31)
  assert.equal(onScale(69.6, { L: 31, H: 77 }), 84);
});

test("§1 reference minimum: grows with the season up to 450′, never under the display minimum", () => {
  assert.equal(referenceMinimum(30, 180), 450);
  assert.equal(referenceMinimum(10, 180), 360);
  assert.equal(referenceMinimum(2, 180), 180);
});

const comps = new Map<string, EngineComp>([
  ["strong", { id: "strong", name: "Strong", tier: "L1", coef: 1, domestic: true }],
  ["wyscout-weak", { id: "wyscout-weak", name: "Weak", tier: "L3", coef: 0.78, domestic: true }],
  ["cup", { id: "cup", name: "World Cup", tier: null, coef: 1, domestic: false }],
]);
/** Winger number i of a league: better in everything the higher i is; `x` = how that provider counts. */
const winger = (comp: string, i: number, minutes = 900, x = 1): V2Row => ({
  id: `${comp}-${i}`, player_id: `${comp}-${i}`, competition_id: comp, season_id: `s-${comp}`, season_name: "2026", team_id: `${comp}-t${i}`, // one team each: the share of team xG is the same for all
  grupo_demarcacion: "Extremos", primary_position: "extremo", minutes_played: minutes,
  metricas: {
    of_goles_p90: [0.02 * i], of_xG_p90: [0.02 * i], of_xA_p90: [0.01 * i], of_asistencias_p90: [0.05 * i], of_regates_p90: [0.1 * i * x],
    of_toques_area_rival_p90: [0.2 * i], of_centros_buenos_p90: [0.05 * i * x], of_tiros_p90: [0.1 * i],
  },
});
const run = (rows: V2Row[], o: Partial<EngineInput> = {}) =>
  computeV2({ rows, configFor: positionalConfigFor, comps, teamMatches: () => 20, seasonStart: () => "2026-01-01", isCurrent: () => true, displayMin: 180, ...o });
const league = (comp: string, x = 1) => Array.from({ length: 30 }, (_, i) => winger(comp, i + 1, 900, x));

test("§1 League: the best end near 100, the weakest near 0, same order as the weighted average", () => {
  const out = Array.from(run(league("strong")).rows.values());
  assert.equal(Math.max(...out.map((r) => r.league!)), 100);
  assert.equal(Math.min(...out.map((r) => r.league!)), 0);
  const byC = [...out].sort((a, b) => a.c! - b.c!);
  byC.forEach((r, i) => i && assert.ok(r.league! >= byC[i - 1].league!));
  assert.equal(out.find((r) => r.id === "strong-30")!.rank, 1);
  assert.equal(out.find((r) => r.id === "strong-30")!.total, 30);
});

test("§1 low sample is scored and ranked but never moves the scale; under 180′ there is no score", () => {
  const base = run(league("strong"));
  const more = run([...league("strong"), winger("strong", 60, 300), winger("strong", 61, 100)]);
  const g = (o: typeof base) => Array.from(o.groups.values())[0];
  assert.equal(g(more).n, 30);
  // (her goals do count in her team's xG, so only the sizes are compared, not the third decimal)
  assert.ok(Math.abs(g(more).scale!.H - g(base).scale!.H) < 2);
  const low = more.rows.get("strong-60")!;
  assert.equal(low.low, true);
  assert.equal(low.league, 100);
  assert.equal(low.total, 31);
  const few = more.rows.get("strong-61")!;
  assert.deepEqual([few.few, few.league, few.world, few.rank], [true, null, null, null]);
});

test("§2 World: no ceiling for a weak league, no gift for how a provider counts", () => {
  const out = run([...league("strong"), ...league("wyscout-weak", 4)]).rows;
  const top = out.get("wyscout-weak-30")!;
  const same = out.get("strong-30")!;
  assert.equal(top.league, 100);
  assert.ok(top.world! > 0.78 * 90, String(top.world)); // over 0.78 × the level of the best 5 % (90): the coefficient is no ceiling
  assert.ok(out.get("wyscout-weak-20")!.world! < out.get("strong-20")!.world!);
  assert.equal(same.world, 100);
  // ×4 dribbles of the provider: same deviation, so only the coefficient tells them apart
  const drib = (id: string) => out.get(id)!.metrics.find((m) => m.key === "rt_dribbles_p90")!.world!;
  assert.ok(Math.abs(drib("wyscout-weak-20") / drib("strong-20") - 0.78) < 1e-6);
});

test("§2 national-team tournaments get their own score but do not set the World scale", () => {
  const a = run(league("strong"));
  const b = run([...league("strong"), ...league("cup").map((r) => ({ ...r, season_id: "cup26" }))]);
  assert.equal(Array.from(a.worldGroups.values())[0].n, Array.from(b.worldGroups.values())[0].n);
  assert.ok(b.rows.get("cup-30")!.league != null);
});

test("early season: last season's scale", () => {
  const now = league("strong").slice(0, 12).map((r) => ({ ...r, id: `n-${r.id}`, season_id: "new", season_name: "2027" }));
  const out = run([...league("strong"), ...now], { teamMatches: (_c, s) => (s === "new" ? 3 : 20), seasonStart: (s) => (s === "new" ? "2027-01-01" : "2026-01-01") });
  assert.equal(out.groups.get("strong|new|W")!.source, "last");
});

const gk = (vals: (number | null)[], key = "rt_goals_prevented_p90"): LeagueValues => ({
  comp: "l", season: "s", provider: "opta", scope: "GK", current: true, values: new Map([[key, vals]]),
});

test("§3.2 goals prevented: excluded outside the margin, back when it passes", () => {
  const bad = runLeagueChecks([gk([-0.7, -0.8, -0.6, -0.9])]);
  assert.equal(bad.results[0].pass, false);
  assert.equal(bad.excluded.get("l|s|GK")!.get("rt_goals_prevented_p90"), "check");
  const good = runLeagueChecks([gk([-0.3, 0.3, GP_RANGE[1], -0.1])]);
  assert.equal(good.results[0].pass, true);
  assert.equal(good.excluded.size, 0);
});

test("§3.7 a metric empty for a whole league is not available", () => {
  const r = runLeagueChecks([gk([null, null, null, null], "rt_save_pct")]);
  assert.equal(r.excluded.get("l|s|GK")!.get("rt_save_pct"), "not_available");
});

test("a failed check takes the metric out and shares its weight", () => {
  const rows = league("strong").map((r) => ({ ...r, metricas: { ...r.metricas, of_centros_buenos_p90: [0] } }));
  const others = ["a", "b", "c"].flatMap((id) => league(`strong-${id}`));
  const out = run([...rows, ...others]);
  const m = out.rows.get("strong-30")!.metrics.find((x) => x.key === "rt_crosses_p90")!;
  assert.deepEqual([m.excluded, m.score], ["not_available", null]);
  assert.equal(out.rows.get("strong-30")!.incomplete, false);
  assert.equal(out.rows.get("strong-30")!.league, 100);
});

test("the index keeps every score as computed", () => {
  const o = run([...league("strong"), winger("strong", 5, 100)].map((r, i) => ({ ...r, id: `x${i}` })));
  const f = packIndex({ v: 2, run: "r", at: "", weightsVersion: 3, displayMin: 180, rows: o.rows, header: {} });
  for (const r of Array.from(o.rows.values())) {
    const s = unpackScore(JSON.parse(JSON.stringify(f)).rows[r.id])!;
    assert.deepEqual([s.league, s.world, s.rank, s.few, s.low, s.incomplete], [r.league, r.world, r.rank, r.few, r.low, r.incomplete]);
  }
});

test("file names only use characters Supabase Storage accepts", () => {
  const names = [FILES.pool("r", "2026|Mediapuntas"), FILES.league("r", "wyscout-esp", "2025/2026 é"), FILES.league("r", "a", "b")];
  for (const n of names) assert.match(n, /^[\w./-]+$/);
  assert.notEqual(FILES.league("r", "a", "b"), FILES.league("r", "a", "c"));
});
