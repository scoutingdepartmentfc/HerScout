import { test } from "node:test";
import assert from "node:assert/strict";
import { leagueLevelResolver } from "../../src/lib/leagueLevels.ts";

const comps = [
  { id: "wsl", name: "Women's Super League", tier: "L1" },
  { id: "buli", name: "Frauen Bundesliga", tier: "L1" },
  { id: "wy-wsl2", name: "Women’s Super League 2", tier: "L2" },
  { id: "wy-fin", name: "Kansallinen Liiga", tier: "L4" },
  { id: "esp3", name: "Segunda Federación Femenina", tier: "L4" },
  { id: "irl", name: "Women's Premier Division", tier: null },
];
const sd = [
  { code: "ENG1", name: "Women’s Super League", level: "Tier 1", opta_competition_id: "wsl" },
  { code: "ENG2", name: "Women’s Super League 2", level: "Tier 2", opta_competition_id: "wsl" },
  { code: "BL1", name: "Bundesliga", level: "Tier 1", opta_competition_id: "buli" },
  { code: "BL2", name: "2. Bundesliga", level: "Tier 2", opta_competition_id: "buli" },
  { code: "ES31", name: "Segunda Federación Grupo I", level: "Tier 3", opta_competition_id: "esp3" },
  { code: "ES32", name: "Segunda Federación Grupo II", level: "Tier 3", opta_competition_id: "esp3" },
  { code: "NYKK", name: "Kansallinen Ykkönen", level: "Tier 2", opta_competition_id: "x" },
  { code: "IRL1", name: "Women’s Premier Division", level: "Tier 1", opta_competition_id: "irl" },
];
const level = leagueLevelResolver(comps, sd);

test("a second division never takes the level of the first one it is linked to", () => {
  assert.equal(level("ENG1", "Women’s Super League"), "L1");
  assert.equal(level("ENG2", "Women’s Super League 2"), "L2");
  assert.equal(level("BL1", "Bundesliga"), "L1");
  assert.equal(level("BL2", "2. Bundesliga"), "L3");
});
test("groups of the same division share its level", () => {
  assert.equal(level("ES31", "Segunda Federación Grupo I"), "L4");
  assert.equal(level("ES32", "Segunda Federación Grupo II"), "L4");
});
test("the league name decides when the code belongs to another league", () => {
  assert.equal(level("NYKK", "Kansallinen Liiga"), "L4");
  assert.equal(level("NYKK", "Kansallinen Ykkönen"), "L5");
});
test("a level set in Administration wins over the fallback", () => {
  assert.equal(level("IRL1", "Women’s Premier Division"), "L4");
  const set = leagueLevelResolver(comps.map((c) => (c.id === "irl" ? { ...c, tier: "L5" } : c)), sd);
  assert.equal(set("IRL1", "Women’s Premier Division"), "L5");
});
test("unknown league: no level", () => assert.equal(level(null, "Regionalliga Süd"), null));
