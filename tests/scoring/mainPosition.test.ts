// Run: node --test tests/scoring/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { knownPosition, mainPosition } from "../../src/lib/mainPosition.ts";

const r = (demarcacion: string | null, minutes_played: number, season_id = "s1", competition_id = "c1") => ({ demarcacion, minutes_played, season_id, competition_id });

test("most minutes over all her matches, not her latest season nor the season rows", () => {
  const matches = [r("Mediapunta", 967, "s1"), r("Mediocentro", 574, "s2"), r("Mediocentro Defensivo", 442, "s2")];
  const seasons = [r("Mediapunta", 967, "s1"), r("Mediocentro", 1085, "s2")];
  assert.equal(mainPosition(matches, seasons, { current: "Mediocentro" }), "Mediapunta");
});

test("season rows count only for competitions without match data", () => {
  assert.equal(mainPosition([r("Delantero", 300)], [r("Delantero", 300), r("Extremo Derecho", 900, "w", "wyscout-x")]), "Extremo Derecho");
  assert.equal(mainPosition([], [r("Portero", 90)]), "Portero");
});

test("fixed by hand wins; ties keep the current one; nothing played keeps the current one", () => {
  assert.equal(mainPosition([r("Delantero", 900)], [], { manual: "Mediapunta" }), "Mediapunta");
  assert.equal(mainPosition([r("Delantero", 90), r("Mediapunta", 90)], [], { current: "Mediapunta" }), "Mediapunta");
  assert.equal(mainPosition([r("Desconocida", 90), r(null, 90)], [], { current: "Mediocentro" }), "Mediocentro");
  assert.equal(mainPosition([], [], { current: "Desconocida" }), null);
  assert.equal(knownPosition("Desconocida"), null);
});
