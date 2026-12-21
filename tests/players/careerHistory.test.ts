import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCareer, buildCareerClubs, careerTotals, optaLines, type SdCareerRow } from "../../src/lib/careerHistory.ts";

const sd = (season: string, club: string, comp: string, type: SdCareerRow["type"], apps: number, goals: number, minutes: number): SdCareerRow => ({
  season, club, comp, type, apps, goals, minutes, sd_club_id: 1, assists: 0, yellows: 0, sub_in: 0, sub_out: 2,
});
const HISTORY = [
  sd("2025/2026", "Club Atlético de Madrid", "Primera División Femenina", "league", 25, 6, 1401),
  sd("2025/2026", "Club Atlético de Madrid", "Copa de la Reina", "cup", 5, 2, 317),
  sd("2024/2025", "Real Socieadad", "Primera División Femenina", "league", 28, 10, 2034),
  sd("2019/2020", "Athletic Bilbao", "Primera División Femenina", "league", 3, 0, 47),
  sd("2019/2020", "Athletic Bilbao II", "Segunda División Grupo Norte", "league", 1, 2, 90),
];
const opta = optaLines(
  [
    { seasons: { name: "2025/2026" }, competitions: { name: "Liga F", country: "Spain", tier: "L1" }, teams: { name: "Atlético de Madrid" }, team_id: "atm", matches_played: 25, minutes_played: 1401, goals: 6, assists: 4, starts: 17, avgMatchRating: 6.64 },
    { seasons: { name: "2025/2026" }, competitions: { name: "UEFA Women's Champions League", country: "Europe" }, teams: { name: "Atlético de Madrid" }, team_id: "atm", matches_played: 7, minutes_played: 444, goals: 2, assists: 0, avgMatchRating: 6.9 },
    { seasons: { name: "2025/2026" }, competitions: { name: "Friendlies Women", country: "World" }, teams: { name: "Spain" }, team_id: "esp", matches_played: 3, minutes_played: 90 },
  ],
  {}
);

test("one row per season and club, without duplicates between sources, newest first", () => {
  const r = buildCareer(opta, HISTORY, "league");
  assert.deepEqual(r.map((x) => `${x.seasonName} ${x.teamName}`), [
    "25/26 Atlético de Madrid", "24/25 Real Sociedad", "19/20 Athletic Bilbao", "19/20 Athletic Bilbao II",
  ]);
  assert.equal(r[0].apps, 25);
  assert.equal(r[0].rating, 6.64);
  assert.equal(r[0].subIn, 8);
  assert.equal(r[0].subOut, 2); // from Soccerdonna
  assert.equal(r[1].rating, null);
  assert.deepEqual(r[0].otherComps.sort(), ["+Cup 5", "+UWCL 7"]);
});
test("All comps adds cups and Europe", () => {
  const r = buildCareer(opta, HISTORY, "all");
  assert.equal(r[0].apps, 37);
  assert.equal(careerTotals(r).apps, 37 + 28 + 3 + 1);
});
test("summary merges the B team and marks the current club", () => {
  const c = buildCareerClubs(buildCareer(opta, HISTORY, "league"), "Atlético de Madrid");
  assert.deepEqual(c.map((x) => [x.teamName, x.span, x.apps, x.inclB, x.isCurrent]), [
    ["Athletic Bilbao", "19/20", 4, true, false],
    ["Real Sociedad", "24/25", 28, false, false],
    ["Atlético de Madrid", "25/26 – now", 25, false, true],
  ]);
});
test("works without the Soccerdonna history", () => {
  assert.equal(buildCareer(opta, null, "league").length, 1);
});
