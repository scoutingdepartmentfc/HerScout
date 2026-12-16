import { test } from "node:test";
import assert from "node:assert/strict";
import { daysSince, freshnessGroup, freshnessHue } from "../../src/lib/leagueFreshness.ts";

test("días de calendario, nunca negativos", () => {
  const now = Date.parse("2026-12-16T08:00:00Z");
  assert.equal(daysSince("2026-12-15T23:30:00Z", now), 1);
  assert.equal(daysSince("2026-12-13T00:00:00Z", now), 3);
  assert.equal(daysSince("2026-12-20T00:00:00Z", now), 0);
});

test("verde → amarillo → rojo, sin volver atrás", () => {
  assert.equal(freshnessHue(0), 145);
  assert.equal(freshnessHue(21), 48);
  assert.equal(freshnessHue(300), 0);
  for (let d = 1; d < 90; d++) assert.ok(freshnessHue(d) <= freshnessHue(d - 1), `día ${d}`);
});

test("grupos del resumen", () => {
  assert.deepEqual([3, 10, 11, 40, 41].map(freshnessGroup), ["green", "green", "yellow", "yellow", "red"]);
});
