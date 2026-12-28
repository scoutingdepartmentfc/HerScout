// Run: node --test tests/hub/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { searchMatcher } from "../../src/lib/textNormalize.ts";

test("accents and look-alike letters do not matter, either way", () => {
  const ok = (q: string, name: string) => assert.equal(searchMatcher(q)(name), true, `${q} → ${name}`);
  for (const [q, n] of [
    ["yildiz", "Yıldız"], ["YILDIZ", "Yıldız"], ["İpek", "Ipek Kaya"], ["oneill", "Katie O'Neill"], ["o’neill", "Katie O'Neill"], ["o neill", "Katie O’Neill"],
    ["annalena", "Anna-Lena Stolze"], ["anna lena", "Anna-Lena Stolze"], ["muller", "Lena Müller"], ["mueller", "Lena Müller"], ["müller", "Lena Mueller"],
    ["jorgensen", "Sofie Jørgensen"], ["joergensen", "Sofie Jørgensen"], ["aasgaard", "Åsgård"], ["asgard", "Åsgård"], ["munoz", "Muñoz"],
    ["putellas alexia", "Alexia Putellas"], ["paños", "Sandra Panos"], ["wloch", "Włoch"], ["besiktas", "Beşiktaş JK"],
  ]) ok(q, n);
});

test("no false matches; an empty search matches all; words cannot come from different fields", () => {
  assert.equal(searchMatcher("masa")("Emma Sanders"), false);
  assert.equal(searchMatcher("ana ro")("Rosanna Vidal"), false);
  assert.equal(searchMatcher("  ")("X"), true);
  assert.equal(searchMatcher("pina")(null, undefined, "Clàudia Pina"), true);
  assert.equal(searchMatcher("pina")(null), false);
});
