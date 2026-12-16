import { test } from "node:test";
import assert from "node:assert/strict";
import { fewMinutesLast, hasFewMinutes, isLowSample } from "../../src/lib/sampleSize.ts";
import { TeamMatches } from "../../src/lib/teamMatches.ts";

test("low sample: under 10′ per match of her team", () => {
  assert.equal(isLowSample(309, 12, 5), false);
  assert.equal(isLowSample(119, 12, 5), true);
  assert.equal(isLowSample(120, 12, 5), false);
  assert.equal(isLowSample(0, 0, 0), true);
  assert.equal(isLowSample(45, 0, 5), true); // team unknown → her own matches
});

test("order: under 450′ or 3 matches go last, with or without the tag", () => {
  assert.equal(hasFewMinutes(309, 5), true);
  assert.equal(hasFewMinutes(450, 2), true);
  assert.equal(hasFewMinutes(450, 5), false);
  assert.ok(fewMinutesLast({ fewMinutes: true }, { fewMinutes: false }) > 0);
});

test("matches of a team: from matches, else from its players", () => {
  const row = (competition_id: string, team_id: string, matches_played: number) => ({ competition_id, season_id: "s", team_id, matches_played });
  const tm = new TeamMatches(
    [
      { competition_id: "opta", season_id: "s", home_team_id: "a", away_team_id: "b" },
      { competition_id: "opta", season_id: "s", home_team_id: "c", away_team_id: "a" },
    ],
    [row("opta", "a", 1), row("wyscout-1", "w", 7), row("wyscout-1", "w", 20)]
  );
  assert.equal(tm.of(row("opta", "a", 1)), 2);
  assert.equal(tm.of(row("wyscout-1", "w", 7)), 20);
  assert.equal(tm.of(row("opta", "zzz", 1)), 0);
});
