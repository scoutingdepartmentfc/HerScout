import { test } from "node:test";
import assert from "node:assert/strict";
import { agencyKey, initials, matchesText, similarAgencies } from "../../src/lib/agencies/names.ts";

const all = [{ name: "Promoesport" }, { name: "Wasserman" }, { name: "Nordic Football Mgmt" }, { name: "Brazuca Sports" }];
const found = (n: string) => similarAgencies(n, all).map((a) => a.name);

test("agency key: no case, accents, company form or generic words", () => {
  assert.equal(agencyKey("Promoesport Management, S.L."), "promoesport");
  assert.equal(agencyKey("PROMOÉSPORT Agency"), "promoesport");
  assert.equal(agencyKey("Sports Management"), "sportsmanagement"); // nothing else left: kept
});

test("duplicates: warns about the same agency written another way, not about others", () => {
  assert.deepEqual(found("promoesport s.l."), ["Promoesport"]);
  assert.deepEqual(found("Promosport"), ["Promoesport"]);
  assert.deepEqual(found("Wasermann"), ["Wasserman"]);
  assert.deepEqual(found("Wassermann Agency"), ["Wasserman"]);
  assert.deepEqual(found("Nordic Football Management"), ["Nordic Football Mgmt"]);
  assert.deepEqual(found("Unique Sports Group"), []);
  assert.deepEqual(found("Laura Ruiz"), []);
});

test("initials and search", () => {
  assert.equal(initials("Nordic Football Mgmt"), "NF");
  assert.equal(initials("Wasserman"), "WA");
  assert.equal(matchesText("José Núñez", "nunez"), true);
});
