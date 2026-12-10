// Run: node --test tests/builder/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CARD_DISPLAY,
  DEFAULT_LIST_DISPLAY,
  listH,
  listRowH,
  mergeDisplay,
  modeScore,
  to100,
} from "../../src/components/builder/builderDisplay.ts";

test("§7 display per view: each view keeps its own toggles", () => {
  const saved = { starters: { showPhoto: true }, lists: { showPhoto: false, showCrest: true } };
  const d = mergeDisplay(saved);
  assert.equal(d.starters.showPhoto, true);
  assert.equal(d.lists.showPhoto, false);
  // Turning photos off in Top 10 never changes Nº1
  const next = { ...d, lists: { ...d.lists, showPhoto: false } };
  assert.equal(next.starters.showPhoto, true);
  // A new option (showFlag) missing from an old saved value takes its view's default
  assert.equal(d.starters.showFlag, DEFAULT_CARD_DISPLAY.showFlag);
  assert.equal(d.lists.showFlag, DEFAULT_LIST_DISPLAY.showFlag);
});

test("§7 display: bad or empty saved values fall back to the defaults", () => {
  for (const bad of [null, undefined, "x", 3, { starters: "x", lists: null }]) {
    const d = mergeDisplay(bad);
    assert.deepEqual(d.starters, DEFAULT_CARD_DISPLAY);
    assert.deepEqual(d.lists, DEFAULT_LIST_DISPLAY);
  }
});

test("§7 Top 10 default: crest, no photo, no details, no flag", () => {
  assert.equal(DEFAULT_LIST_DISPLAY.showCrest, true);
  assert.equal(DEFAULT_LIST_DISPLAY.showPhoto, false);
  assert.equal(DEFAULT_LIST_DISPLAY.showClub || DEFAULT_LIST_DISPLAY.showAge, false);
  assert.equal(DEFAULT_LIST_DISPLAY.showFlag, false);
});

test("§7 Top 10 rows: 36 px, 44 px with Details", () => {
  assert.equal(listRowH(DEFAULT_LIST_DISPLAY), 36);
  assert.equal(listRowH({ ...DEFAULT_LIST_DISPLAY, showClub: true }), 44);
  assert.equal(listRowH({ ...DEFAULT_LIST_DISPLAY, showAge: true }), 44);
  assert.equal(listH(DEFAULT_LIST_DISPLAY), 5 * 36 + 36);
});

test("§7 scores follow League | World | Both, compact in Both", () => {
  const p = { notaGlobal: 95.2, notaWorld: 79.4 };
  assert.deepEqual(modeScore(p, "league"), { text: "95", v: 95 });
  assert.deepEqual(modeScore(p, "world"), { text: "79", v: 79 });
  assert.deepEqual(modeScore(p, "both"), { text: "95 / 79", v: 95 });
  // No World score: Both shows only League, World shows a dash
  assert.equal(modeScore({ notaGlobal: 80 }, "both").text, "80");
  assert.deepEqual(modeScore({ notaGlobal: 80 }, "world"), { text: "—", v: null });
  // 0–10 scale is read as 0–100
  assert.equal(to100(8.4), 84);
  assert.equal(to100(null), null);
  assert.equal(to100(Number.NaN), null);
});
