// Run: node --test tests/lab/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupOf, labelFor, profileCosine, sameJump, samePair, stepUp, type StepMove, type StepTarget } from "../../src/lib/stepUp.ts";

const mv = (o: Partial<StepMove>): StepMove => ({
  id: Math.random().toString(36),
  player_id: "p",
  season_to: 2024,
  from_league_tier: "L2",
  to_league_tier: "L1",
  from_club_tier: "T3",
  to_club_tier: "T1",
  position_group: "MID",
  status: "success",
  ...o,
});
const target: StepTarget = { group: "MID", age: 22, leagueTier: "L2", clubTier: "T3", profile: [] };

test("groupOf maps pipeline position groups", () => {
  assert.equal(groupOf("Porteros"), "GK");
  assert.equal(groupOf("Laterales"), "DEF");
  assert.equal(groupOf("Mediapuntas"), "MID");
  assert.equal(groupOf("Extremos"), "FWD");
  assert.equal(groupOf(""), null);
});

test("labels follow the 70 / 50 thresholds", () => {
  assert.equal(labelFor(70), "Likely");
  assert.equal(labelFor(69), "Possible");
  assert.equal(labelFor(50), "Possible");
  assert.equal(labelFor(49), "Unlikely");
});

test("profile cosine is centred at 5 and needs 3 metrics", () => {
  assert.equal(profileCosine([7, 3, 8], [7, 3, 8]), 1);
  assert.ok((profileCosine([7, 3, 8], [3, 7, 2]) as number) < 0);
  assert.equal(profileCosine([7, null], [7, 3]), null);
});

test("same jump compares tier deltas, same pair the exact tiers", () => {
  const d = { leagueTier: "L1", clubTier: "T1" };
  assert.ok(sameJump(mv({}), target, d));
  assert.ok(sameJump(mv({ from_league_tier: "L3", to_league_tier: "L2", from_club_tier: "T4", to_club_tier: "T2" }), target, d));
  assert.ok(!sameJump(mv({ to_club_tier: "T2" }), target, d));
  assert.ok(samePair(mv({}), target, d));
  assert.ok(!samePair(mv({ from_league_tier: "L3", to_league_tier: "L2", from_club_tier: "T4", to_club_tier: "T2" }), target, d));
});

test("chance shrinks pair → jump → global with k = 5", () => {
  const d = { leagueTier: "L1", clubTier: "T1" };
  const moves = [
    // 4 exact pairs, all success
    ...Array.from({ length: 4 }, () => mv({})),
    // 6 same jump other tiers: 3 success 3 fail
    ...Array.from({ length: 3 }, () => mv({ from_league_tier: "L3", to_league_tier: "L2", from_club_tier: "T4", to_club_tier: "T2" })),
    ...Array.from({ length: 3 }, () => mv({ from_league_tier: "L3", to_league_tier: "L2", from_club_tier: "T4", to_club_tier: "T2", status: "fail" })),
    // 10 other MID moves, all fail
    ...Array.from({ length: 10 }, () => mv({ from_club_tier: "T1", to_club_tier: "T1", from_league_tier: "L1", to_league_tier: "L1", status: "fail" })),
    // other position and unjudged moves never count
    mv({ position_group: "FWD" }),
    mv({ status: "in_progress" }),
  ];
  const r = stepUp(moves, target, d);
  const g = 7 / 20;
  const j = (7 + 5 * g) / (10 + 5);
  const p = (4 + 5 * j) / (4 + 5);
  assert.equal(r.chance, Math.round(p * 100));
  assert.equal(r.level, "pair");
  assert.equal(r.cases.length, 4);
  assert.equal(r.lowSample, true);
  assert.deepEqual(r.rates.global, [7, 20]);
});

test("age band and profile filter the comparable moves", () => {
  const d = { leagueTier: "L1", clubTier: "T1" };
  const t = { ...target, profile: [8, 3, 7] };
  const moves = [mv({ age: 30 }), mv({ age: 23, profile: [2, 8, 3] }), mv({ age: 21, profile: [8, 2, 7] })];
  const r = stepUp(moves, t, d);
  assert.equal(r.cases.length, 1);
});

test("no judged moves → no chance", () => {
  const r = stepUp([mv({ status: "in_progress" })], target, { leagueTier: "L1", clubTier: "T1" });
  assert.equal(r.chance, null);
});
