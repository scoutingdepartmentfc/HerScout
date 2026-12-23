import test from "node:test";
import assert from "node:assert/strict";
import { weightedAverage, effectiveWeight } from "../../src/lib/scoringV2/missing.ts";

test("§3.1 a missing metric is left out and its weight shared among the rest", () => {
  // S. Jensen in the spec: aerial duels (10 %) excluded
  const scores = [100, 82, 41, 78, null, 0, 100, 46];
  const weights = [20, 20, 15, 10, 10, 10, 10, 5];
  const r = weightedAverage(scores.map((score, i) => ({ score, weight: weights[i] })));
  assert.ok(Math.abs(r.value! - 62.65 / 0.9) < 1e-9);
  assert.equal(r.usedWeight, 90);
  assert.equal(r.incomplete, false);
  assert.ok(Math.abs(effectiveWeight(20, 90) - 22.222) < 0.01);
});

test("§3.1 Incomplete data only over 30 % of the weight; exactly 30 % still counts", () => {
  const at = (missing: number) => weightedAverage([{ score: null, weight: missing }, { score: 50, weight: 40 }, { score: 50, weight: 20 }, { score: 50, weight: 40 - missing }]);
  assert.equal(at(30).incomplete, false);
  assert.equal(at(35).incomplete, true);
  assert.equal(at(35).value, 50);
});

test("a real 0 counts; fewer than 3 metrics give no score", () => {
  assert.equal(weightedAverage([{ score: 0, weight: 50 }, { score: 100, weight: 25 }, { score: 100, weight: 25 }]).value, 50);
  assert.equal(weightedAverage([{ score: 90, weight: 50 }, { score: 90, weight: 50 }]).value, null);
});
