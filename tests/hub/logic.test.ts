// Run: node --test tests/hub/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  briefDate,
  briefText,
  clubCode,
  computeStandings,
  DEFAULT_LAYOUT,
  DEFAULT_WEIGHTS,
  formDeltas,
  inContractWindow,
  interleave,
  localDayRange,
  mergeLayout,
  moveTile,
  rankBrief,
  rankMatches,
  teamOfTheWeek,
  topMovers,
  watchScore,
  type BriefItem,
  type FormRow,
  dateRange,
  footballWeek,
  totwRound,
  type TotwCandidate,
} from "../../src/lib/hub/logic.ts";

test("standings: 3/1/0, then goal difference, then goals for; unplayed ignored", () => {
  const t = computeStandings([
    { homeId: "A", awayId: "B", homeScore: 2, awayScore: 0 },
    { homeId: "B", awayId: "C", homeScore: 1, awayScore: 1 },
    { homeId: "C", awayId: "A", homeScore: 3, awayScore: 1 },
    { homeId: "A", awayId: "C", homeScore: null, awayScore: null },
  ]);
  assert.deepEqual(t.map((r) => r.teamId), ["C", "A", "B"]);
  assert.equal(t[0].pts, 4);
  assert.equal(t[1].played, 2);
});

test("must-watch score: priority targets weigh 3, others 1, league and top-6 bonus", () => {
  const a = watchScore({ priority: 2, others: 1, leagueTier: "L1", bothTop6: true }, DEFAULT_WEIGHTS);
  const b = watchScore({ priority: 0, others: 5, leagueTier: "L2", bothTop6: false }, DEFAULT_WEIGHTS);
  assert.equal(a, 2 * 3 + 1 + 3 + 1);
  assert.equal(b, 5 + 2);
  const ranked = rankMatches([
    { score: 5, date: "2026-12-09T18:00:00Z" },
    { score: 9, date: "2026-12-09T20:00:00Z" },
    { score: 5, date: "2026-12-09T16:00:00Z" },
  ]);
  assert.deepEqual(ranked.map((r) => r.date.slice(11, 13)), ["20", "16", "18"]);
});

const fr = (playerId: string, md: number, rating: number, minutes = 90): FormRow => ({
  playerId,
  competitionId: "liga",
  matchday: String(md),
  date: `2026-11-${String(md).padStart(2, "0")}`,
  rating,
  minutes,
});

test("form ticker: last 3 matchdays − the 3 before, ≥ 45' in at least 2", () => {
  const rows = [
    ...[1, 2, 3].map((md) => fr("up", md, 6)),
    ...[4, 5, 6].map((md) => fr("up", md, 8)),
    ...[1, 2, 3].map((md) => fr("down", md, 8)),
    ...[4, 5, 6].map((md) => fr("down", md, 6.5)),
    // only one game ≥ 45' in the last 3 → out
    ...[1, 2, 3].map((md) => fr("sub", md, 7)),
    fr("sub", 4, 9),
    fr("sub", 5, 9, 20),
    fr("sub", 6, 9, 30),
  ];
  const d = formDeltas(rows);
  const by = new Map(d.map((x) => [x.playerId, x]));
  assert.equal(by.get("up")!.delta, 2);
  assert.equal(by.get("down")!.delta, -1.5);
  assert.equal(by.has("sub"), false);
  const { risers, fallers } = topMovers(d, 10);
  assert.deepEqual(risers.map((x) => x.playerId), ["up"]);
  assert.deepEqual(fallers.map((x) => x.playerId), ["down"]);
  assert.deepEqual(interleave([1, 3], [2, 4, 6]), [1, 2, 3, 4, 6]);
});

test("team of the week: 4-3-3, each player once, sides respected", () => {
  const c = (playerId: string, group: string, position: string, rating: number): TotwCandidate => ({ playerId, name: playerId, group, position, rating, minutes: 90 });
  const xi = teamOfTheWeek([
    c("gk", "Porteros", "Portero", 7),
    c("st", "Delanteros", "Delantero Centro", 9),
    c("lw", "Extremos", "Extremo Izquierdo", 8),
    c("rw", "Extremos", "Extremo Derecho", 8.5),
    c("lb", "Laterales", "Lateral Izquierdo", 7.5),
    c("rb", "Laterales", "Lateral Derecho", 7.4),
    c("cb1", "Centrales", "Central", 7.3),
    c("cb2", "Centrales", "Central", 7.2),
    c("dm", "Medios", "Medio Defensivo", 7.1),
    c("cm1", "Medios", "Medio Centro", 7.0),
    c("cm2", "Medios", "Medio Centro", 6.9),
    { ...c("st", "Delanteros", "Delantero Centro", 6), minutes: 90 }, // worse game of the same player
  ]);
  const role = new Map(xi.map((s) => [s.role, s.playerId]));
  assert.equal(xi.length, 11);
  assert.equal(new Set(xi.map((s) => s.playerId)).size, 11);
  assert.equal(role.get("LW"), "lw");
  assert.equal(role.get("RW"), "rw");
  assert.equal(role.get("LB"), "lb");
  assert.equal(role.get("CDM"), "dm");
  assert.equal(xi.find((s) => s.playerId === "st")!.rating, 9);
});

test("contracts window and club codes", () => {
  const now = new Date("2026-12-09T12:00:00Z");
  assert.equal(inContractWindow("2027-06-30", 12, now), true);
  assert.equal(inContractWindow("2028-06-30", 12, now), false);
  assert.equal(inContractWindow("2026-06-30", 12, now), false); // already expired
  assert.equal(clubCode("Juventus"), "JUV");
  assert.equal(clubCode("West Ham United"), clubCode("West Ham United")); // stable
});

test("layout: merge keeps known tiles, appends new ones; move renumbers", () => {
  const merged = mergeLayout([{ key: "moves", size: "L", order: 0, hidden: true }, { key: "bogus", size: "S", order: 1 }]);
  assert.equal(merged[0].key, "moves");
  assert.equal(merged[0].size, "L");
  assert.equal(merged.length, DEFAULT_LAYOUT.length);
  const moved = moveTile(DEFAULT_LAYOUT, "moves", "mustwatch");
  assert.equal(moved[0].key, "moves");
  assert.deepEqual(moved.map((t) => t.order), moved.map((_, i) => i));
});

test("timezones: local day range and brief date at 07:30", () => {
  const r = localDayRange("Europe/Madrid", new Date("2026-12-09T12:00:00Z"));
  assert.equal(r.start, "2026-12-08T23:00:00.000Z");
  assert.deepEqual(briefDate("Europe/Madrid", new Date("2026-12-09T06:29:00Z")), { date: "2026-12-08", due: false });
  assert.deepEqual(briefDate("Europe/Madrid", new Date("2026-12-09T06:30:00Z")), { date: "2026-12-09", due: true });
});

test("morning brief: spec order, one item per player, max 4", () => {
  const P = (id: string) => ({ playerId: id, name: id.toUpperCase() });
  const items: BriefItem[] = [
    { kind: "today", at: "z", parts: ["2 of your priority targets play today"] },
    { kind: "contract", at: "c", playerId: "c", parts: [P("c"), "’s contract ends in 11 months"] },
    { kind: "rating", at: "b", playerId: "a", rating: 8.1, parts: [P("a"), " rated 8.1"] },
    { kind: "rating", at: "b", playerId: "b", rating: 8.7, parts: [P("b"), " rated 8.7"] },
    { kind: "injury", at: "a", playerId: "a", parts: [P("a"), " injured"] },
    { kind: "status", at: "a", playerId: "d", parts: ["Fonsi moved ", P("d"), " to Priority"] },
  ];
  const r = rankBrief(items);
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((i) => i.kind), ["injury", "rating", "status", "contract"]);
  assert.equal(briefText(r), "A injured / B rated 8.7 / Fonsi moved D to Priority / C’s contract ends in 11 months");
});

test("totwRound: a postponed game doesn't bring back an old matchday; a round just started waits", () => {
  const md = (week: number | null, dates: string[]) => dates.map((d, i) => ({ id: `${week}-${i}`, week, date: `${d}T18:00:00+00:00` }));
  const liga = [...md(10, ["2026-11-07", "2026-11-07", "2026-11-08", "2026-12-16"]), ...md(14, ["2026-12-12", "2026-12-12", "2026-12-13", "2026-12-13"])];
  const r = totwRound(liga, true);
  assert.equal(r?.matchday, "14");
  assert.deepEqual([r?.from, r?.to], ["2026-12-12", "2026-12-13"]);
  assert.equal(totwRound([...liga, ...md(15, ["2026-12-18"])], true)?.matchday, "14");
  assert.equal(totwRound([...liga, ...md(15, ["2026-12-18", "2026-12-19"])], true)?.matchday, "15");
  // Several leagues: Tuesday to Monday, whatever the matchday
  const w = totwRound([...md(14, ["2026-12-12", "2026-12-13", "2026-12-13"]), ...md(12, ["2026-12-14"]), ...md(6, ["2026-12-16"])], false);
  assert.deepEqual([w?.matchday, w?.from, w?.to, w?.ids.length], [null, "2026-12-08", "2026-12-14", 4]);
  assert.equal(totwRound([], false), null);
});

test("footballWeek and dateRange", () => {
  assert.equal(footballWeek("2026-12-14T19:00:00Z"), "2026-12-08");
  assert.equal(footballWeek("2026-12-15T19:00:00Z"), "2026-12-15");
  assert.equal(dateRange("2026-12-08", "2026-12-14"), "8–14 Dec");
  assert.equal(dateRange("2026-11-29", "2026-12-05"), "29 Nov–5 Dec");
  assert.equal(dateRange("2026-12-12", "2026-12-12"), "12 Dec");
});
