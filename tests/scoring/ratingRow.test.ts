// Run: node --test tests/scoring/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { isDomesticRow, ratingRow } from "../../src/lib/internationalCompetitions.ts";

const row = (id: string, name: string, country: string, minutes: number) => ({ id, competition_id: id, minutes_played: minutes, competitions: { name, country } });

test("rating row: her domestic league, not the Champions League or national-team games", () => {
  const ligaF = row("ligaf", "Primera División Femenina", "Spain", 748);
  const ucl = row("55hcphd1ccc6eai1ms77460on", "UEFA Women's Champions League", "Europe", 900);
  const friendlies = row("dvtl8sf1262pd2aqgu641qa7u", "Friendlies Women", "World", 200);
  assert.equal(ratingRow([ucl, friendlies, ligaF])?.id, "ligaf");
  assert.equal(isDomesticRow(ucl), false);
  assert.equal(isDomesticRow(friendlies), false);
});

test("rating row: two leagues → most minutes; a cup only without a league; nothing domestic → most minutes", () => {
  const a = row("a", "Liga MX Femenil", "Mexico", 400);
  const b = row("b", "NWSL", "USA", 900);
  const cup = row("c", "Copa de la Reina", "Spain", 1200);
  assert.equal(ratingRow([a, b, cup])?.id, "b");
  assert.equal(ratingRow([cup, row("u", "UEFA Women's Europa Cup", "Europe", 1500)])?.id, "c");
  assert.equal(ratingRow([row("w", "FIFA Women's World Cup", "World", 300), row("f", "Friendlies Women", "World", 500)])?.id, "f");
  assert.equal(ratingRow([]), null);
  // Leagues whose name has "Super League" are leagues, not cups
  assert.equal(ratingRow([row("wsl", "Women's Super League", "England", 500), row("fa", "FA Cup", "England", 600)])?.id, "wsl");
});
