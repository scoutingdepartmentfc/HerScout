import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BARGAIN, bargainRatio, roundValue, validateBargain, valueModel, type StoredValue, type ValuePlayer } from "../../src/lib/marketValue.ts";
import { fmtMoney, isStaleValue, shownValue, valueSourceText } from "../../src/lib/valueDisplay.ts";

const player = (id: string, over: Partial<ValuePlayer> = {}): ValuePlayer => ({
  id, line: "MID", value: null, comparable: false, teamId: null, world: 60, league: 70, age: 24, level: 2,
  clubRating: 70, clubTier: 4, share: 0.7, caps: 0, contractMonths: 12, ...over,
});
/** 12 cheap low-level players and 12 expensive top-level ones. */
const market = [
  ...Array.from({ length: 12 }, (_, i) => player(`low${i}`, { value: 20_000 + i * 1000, comparable: true, level: 4, world: 40 + i / 10, clubRating: 55 })),
  ...Array.from({ length: 12 }, (_, i) => player(`top${i}`, { value: 300_000 + i * 10_000, comparable: true, level: 1, world: 85 + i / 10, clubRating: 95 })),
];

test("the estimate comes from the most similar players and stays inside its range", () => {
  const list = [...market, player("a", { level: 4, world: 41, clubRating: 55 }), player("b", { level: 1, world: 86, clubRating: 95 })];
  const m = valueModel(list);
  const a = m.estimate(24)!;
  const b = m.estimate(25)!;
  assert.ok(a.value >= 20_000 && a.value <= 31_000, String(a.value));
  assert.ok(b.value >= 300_000 && b.value <= 410_000, String(b.value));
  for (const e of [a, b]) {
    assert.ok(e.low <= e.value && e.value <= e.high);
    assert.equal(e.comparables.length, 10);
  }
});
test("no estimate without position, age or league level", () => {
  const list = [...market, player("x", { line: null }), player("y", { age: null }), player("z", { level: null })];
  const m = valueModel(list);
  assert.deepEqual([24, 25, 26].map((i) => m.estimate(i)), [null, null, null]);
});
test("missing contract: same method, wider range", () => {
  const m = valueModel([...market, player("a", { level: 4 }), player("b", { level: 4, contractMonths: null })]);
  const width = (e: { low: number; high: number }) => Math.log(e.high / e.low);
  assert.ok(width(m.estimate(25)!) > width(m.estimate(24)!));
});
test("a player is never her own comparable, nor one of another line", () => {
  const m = valueModel([...market, player("gk", { line: "GK", value: 50_000, comparable: true })]);
  assert.ok(!m.estimate(0)!.comparables.includes(0));
  assert.ok(!m.estimate(0)!.comparables.includes(24));
});
test("performance value ignores the club and needs a score", () => {
  const m = valueModel([...market, player("a", { level: 4, clubRating: 50, clubTier: 7, world: 86 }), player("b", { world: null })]);
  assert.ok(m.performance(24)!.value > 200_000);
  assert.equal(m.performance(25), null);
});

const stored = (over: Partial<StoredValue> = {}): StoredValue => ({ est: 180_000, low: 130_000, high: 250_000, perf: 520_000, score: 80, minutes: 900, share: 60, leagueValues: 50, ...over });
test("Bargain: every condition counts", () => {
  const b = (v: StoredValue, market = 180_000, est = true) => bargainRatio(v, market, est, DEFAULT_BARGAIN);
  assert.equal(b(stored()), 2.89);
  assert.equal(b(stored({ perf: 269_000 })), null);
  assert.equal(b(stored({ perf: 270_000 })), 1.5);
  assert.equal(b(stored({ score: 71.9 })), null);
  assert.equal(b(stored({ minutes: 349 })), null);
  assert.equal(b(stored({ share: 39.9 })), null);
  assert.equal(b(stored({ score: null })), null); // not playing this season
});
test("Bargain: an estimate needs real values in her league, a Soccerdonna value does not", () => {
  assert.equal(bargainRatio(stored({ leagueValues: 0 }), 180_000, true, DEFAULT_BARGAIN), null);
  assert.equal(bargainRatio(stored({ leagueValues: 0 }), 180_000, false, DEFAULT_BARGAIN), 2.89);
});
test("thresholds are checked before saving", () => {
  assert.equal(validateBargain(DEFAULT_BARGAIN), null);
  assert.ok(validateBargain({ ...DEFAULT_BARGAIN, ratio: 0.5 }));
  assert.ok(validateBargain({ ...DEFAULT_BARGAIN, minScore: "72" }));
  assert.ok(validateBargain({}));
});
test("how values are written", () => {
  assert.equal(fmtMoney(180_000), "€180k");
  assert.equal(fmtMoney(1_600_000), "€1.60m");
  assert.equal(fmtMoney(null), "—");
  assert.equal(roundValue(181_900), 180_000);
  assert.deepEqual(shownValue({ marketValue: null, valueEst: 25_000 }), { value: 25_000, source: "EST" });
  assert.deepEqual(shownValue({ marketValue: 40_000, valueEst: 25_000 }), { value: 40_000, source: "SD" });
  assert.deepEqual(shownValue({}), { value: null, source: null });
});
test("a Soccerdonna value over a year old says its month", () => {
  const old = { marketValue: 40_000, valueDate: "2024-01-15" };
  assert.ok(isStaleValue(old, Date.parse("2026-12-17")));
  assert.ok(!isStaleValue({ marketValue: 40_000, valueDate: "2026-08-15" }, Date.parse("2026-12-17")));
  assert.equal(valueSourceText(old), "SD value from 01/2024");
});
