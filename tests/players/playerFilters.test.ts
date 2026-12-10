// Run: node --test tests/players/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_CONTRACT,
  contractFromParam,
  contractLabel,
  contractToParam,
  levelsLabel,
  matchesContract,
  matchesLevel,
  matchesNationality,
} from "../../src/lib/playerFilters.ts";

const NOW = Date.parse("2026-12-10T12:00:00");
const inDays = (d: number) => new Date(NOW + d * 86_400_000).toISOString().slice(0, 10);

test("contract buckets", () => {
  const f = (bucket: any) => ({ ...EMPTY_CONTRACT, bucket });
  assert.equal(matchesContract(inDays(-3), f("expired"), NOW), true);
  assert.equal(matchesContract(inDays(100), f("expired"), NOW), false);
  assert.equal(matchesContract(inDays(100), f("6"), NOW), true);
  assert.equal(matchesContract(inDays(300), f("6"), NOW), false);
  assert.equal(matchesContract(inDays(300), f("12"), NOW), true);
  assert.equal(matchesContract(inDays(-3), f("12"), NOW), false); // expired is its own bucket
  assert.equal(matchesContract(inDays(600), f("24"), NOW), true);
  assert.equal(matchesContract(inDays(900), f("gt24"), NOW), true);
  assert.equal(matchesContract(inDays(900), f("24"), NOW), false);
});

test("contract: before a date, no data, no filter", () => {
  const before = { ...EMPTY_CONTRACT, before: "2027-06-30" };
  assert.equal(matchesContract("2027-06-30", before, NOW), true);
  assert.equal(matchesContract("2027-07-01", before, NOW), false);
  assert.equal(matchesContract(null, before, NOW), false);
  assert.equal(matchesContract(null, { ...before, includeNoData: true }, NOW), true);
  assert.equal(matchesContract(null, EMPTY_CONTRACT, NOW), true);
});

test("contract URL round trip and label", () => {
  for (const f of [
    { bucket: "12" as const, before: "", includeNoData: false },
    { bucket: null, before: "2027-06-30", includeNoData: true },
  ]) {
    assert.deepEqual(contractFromParam(contractToParam(f)), f);
  }
  assert.equal(contractToParam(EMPTY_CONTRACT), "");
  assert.deepEqual(contractFromParam("nonsense"), EMPTY_CONTRACT);
  assert.equal(contractLabel({ bucket: "12", before: "", includeNoData: false }), "≤ 12 m");
});

test("level and nationality", () => {
  assert.equal(matchesLevel("L2", ["L1", "L2"]), true);
  assert.equal(matchesLevel(null, ["L1"]), false);
  assert.equal(matchesLevel(null, []), true);
  assert.equal(matchesNationality("Spain", ["spain"]), true);
  assert.equal(levelsLabel(["L2", "L1"]), "L1–L2");
  assert.equal(levelsLabel(["L1", "L3"]), "L1, L3");
  assert.equal(levelsLabel([]), "All");
});
