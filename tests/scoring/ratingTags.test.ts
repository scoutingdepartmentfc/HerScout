import { test } from "node:test";
import assert from "node:assert/strict";
import { aboveTeamGap, clinicalInPool, finishingPerShot, previousSeasonName, teamMeans, ABOVE_TEAM_GAP } from "../../src/lib/ratingTags.ts";

test("Above her team: score − team mean (≥ 450′ only), tag at +12", () => {
  const rows = [
    { playerId: "a", teamId: "t", score: 80, minutes: 900 },
    { playerId: "b", teamId: "t", score: 60, minutes: 900 },
    { playerId: "c", teamId: "t", score: 58, minutes: 900 },
    { playerId: "d", teamId: "t", score: 99, minutes: 200 }, // under 450′: out of the mean
  ];
  const m = teamMeans(rows).get("t")!;
  assert.equal(m.n, 3);
  assert.ok(Math.abs(m.mean - 66) < 1e-9);
  const gap = aboveTeamGap(80, 900, m)!;
  assert.ok(Math.abs(gap - 14) < 1e-9);
  assert.ok(gap >= ABOVE_TEAM_GAP);
  assert.equal(aboveTeamGap(80, 300, m), null); // she needs 450′ too
  assert.equal(aboveTeamGap(80, 900, { mean: 80, n: 1 }), null); // a team of one is no comparison
});

test("finishing per shot needs 10 shots", () => {
  // 1.0 goals/90, 0.6 xG/90, 4 shots/90 over 900′ = 40 shots → (1.0 − 0.6) / 4 = 0.1
  assert.ok(Math.abs(finishingPerShot({ of_goles_p90: [1, 0], of_xG_p90: 0.6, of_tiros_p90: 4 }, 900)! - 0.1) < 1e-9);
  assert.equal(finishingPerShot({ of_goles_p90: 1, of_xG_p90: 0.6, of_tiros_p90: 1 }, 450), null); // 5 shots
  assert.equal(finishingPerShot({ of_goles_p90: 1, of_tiros_p90: 4 }, 900), null); // no xG
});

test("Clinical in pool: positive and top 20 %", () => {
  const mk = (id: string, g: number) => ({ playerId: id, minutes: 900, metricas: { of_goles_p90: g, of_xG_p90: 0.5, of_tiros_p90: 3 } });
  const rows = [mk("a", 1.1), mk("b", 0.9), mk("c", 0.5), mk("d", 0.4), mk("e", 0.3), mk("f", 0.2), mk("g", 0.1), mk("h", 0.45), mk("i", 0.35), mk("j", 0.25)];
  assert.deepEqual([...clinicalInPool(rows)].sort(), ["a", "b"]); // top 2 of 10
  // nobody beats her xG → no one is clinical
  const cold = rows.map((r) => ({ ...r, metricas: { ...r.metricas, of_goles_p90: 0.2 } }));
  assert.equal(clinicalInPool(cold).size, 0);
  assert.equal(clinicalInPool(rows.slice(0, 4)).size, 0); // fewer than 5 finishers
});

test("previous season name", () => {
  assert.equal(previousSeasonName("2026/2027"), "2025/2026");
  assert.equal(previousSeasonName("2026"), "2025");
  assert.equal(previousSeasonName("2025/26"), "2024/25");
  assert.equal(previousSeasonName("2026 Morocco"), null);
});
