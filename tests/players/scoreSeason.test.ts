import { test } from "node:test";
import assert from "node:assert/strict";
import { pickScoreSeason, shortSeason } from "../../src/lib/currentSeason.ts";

const NOW = Date.parse("2026-12-21");
const S = {
  now: { name: "2026/2027", start_date: "2026-08-01", end_date: "2027-06-30", is_active: true },
  last: { name: "2025/2026", start_date: "2025-08-01", end_date: "2026-06-30", is_active: false },
  old: { name: "2023/2024", start_date: "2023-08-01", end_date: "2024-06-30", is_active: false },
};
const row = (seasons: any, minutes_played: number, name = "Liga F") => ({ seasons, minutes_played, competitions: { name, country: "Spain" } });

test("350′ or more this season: this season's score", () => {
  const r = pickScoreSeason([row(S.now, 350), row(S.last, 2000)], NOW);
  assert.equal(r.row?.seasons.name, "2026/2027");
  assert.equal(r.lastSeason, false);
});
test("minutes of every competition of the season count", () => {
  const r = pickScoreSeason([row(S.now, 200), row(S.now, 160, "Copa de la Reina"), row(S.last, 2000)], NOW);
  assert.equal(r.lastSeason, false);
});
test("under 350′, or none: last season's score, marked", () => {
  for (const rows of [[row(S.now, 349), row(S.last, 2000)], [row(S.last, 2000)]]) {
    const r = pickScoreSeason(rows, NOW);
    assert.equal(r.row?.seasons.name, "2025/2026");
    assert.equal(r.lastSeason, true);
  }
});
test("few minutes and no last season: this season's, never marked as last season", () => {
  const r = pickScoreSeason([row(S.now, 90), row(S.old, 2000)], NOW);
  assert.equal(r.row?.seasons.name, "2026/2027");
  assert.equal(r.lastSeason, false);
});
test("nothing this season nor the last: no score", () => {
  assert.equal(pickScoreSeason([row(S.old, 2000)], NOW).row, null);
});
test("short season names", () => {
  assert.equal(shortSeason("2025/2026"), "25/26");
  assert.equal(shortSeason("2026"), "2026");
});
