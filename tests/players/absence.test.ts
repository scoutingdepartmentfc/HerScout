import { test } from "node:test";
import assert from "node:assert/strict";
import { absenceStatus } from "../../src/lib/absence.ts";

const base = { currentMinutes: 0, currentSeason: "26/27", now: Date.parse("2026-12-21") };
test("no minutes and no injury data: grey text, never injured", () => {
  const s = absenceStatus(base);
  assert.equal(s?.label, "No minutes in 26/27");
  assert.equal(s?.injured, false);
});
test("open injury and not played since: injured", () => {
  assert.equal(absenceStatus({ ...base, injuries: [{ from_date: "2026-08-10" }], lastPlayed: "2026-05-30" })?.injured, true);
});
test("she played after an injury never closed in the data: not injured", () => {
  assert.equal(absenceStatus({ ...base, currentMinutes: 500, injuries: [{ from_date: "2026-08-10" }], lastPlayed: "2026-12-01" }), null);
});
test("closed injury: not injured; one with a future return: injured", () => {
  assert.equal(absenceStatus({ ...base, currentMinutes: 90, injuries: [{ from_date: "2026-08-10", until_date: "2026-10-01" }] }), null);
  assert.equal(absenceStatus({ ...base, injuries: [{ from_date: "2026-08-10", until_date: "2027-02-01" }] })?.until, "2027-02-01");
});
test("the scout's reason wins, and only Injured is red", () => {
  const s = absenceStatus({ ...base, absence: { reason: "Maternity" }, injuries: [{ from_date: "2026-08-10" }] });
  assert.deepEqual([s?.label, s?.injured, s?.byScout], ["Maternity", false, true]);
});
