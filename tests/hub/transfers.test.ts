// Run: node --test tests/hub/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { hubMoves, sdTeamId, type MoveClub, type TransferRow } from "../../src/lib/hub/transfers.ts";

const badge = (id: number) => `https://www.soccerdonna.de/static/bilder_sd/wappen/${id}.png`;
const row = (id: number, player: string, date: string, from: number, to: number, extra: Partial<TransferRow> = {}): TransferRow => ({
  tm_transfer_id: id, player_id: player, date, club_from: `C${from}`, club_to: `C${to}`,
  club_from_badge_url: badge(from), club_to_badge_url: badge(to), loan: false, ...extra,
});
const clubs = new Map<string, MoveClub>([
  ["sd-1", { name: "Top", tier: "T1", leagueId: "A" }],
  ["sd-3", { name: "Mid", tier: "T3", leagueId: "B" }],
  ["sd-4", { name: "Low", tier: "T4", leagueId: "B" }],
]);

test("club id from the crest url", () => {
  assert.equal(sdTeamId(badge(932)), "sd-932");
  assert.equal(sdTeamId(null), null);
});

test("released and retired players are not moves; one move per player, the latest", () => {
  const r = hubMoves(
    [
      row(1, "p1", "2027-01-01", 1, 442, { club_to: "Without Club" }),
      row(2, "p2", "2027-01-01", 1, 440, { club_to: "Retired" }),
      row(3, "p3", "2026-12-01", 3, 1),
      row(4, "p3", "2026-12-20", 1, 4),
    ],
    clubs,
    null
  );
  assert.deepEqual(r.map((m) => m.id), ["4"]);
});

test("biggest step up first, clubs without tier last, league filter on either side", () => {
  const rows = [row(1, "a", "2026-12-28", 9, 1), row(2, "b", "2026-12-01", 4, 3), row(3, "c", "2026-12-01", 3, 1), row(4, "d", "2026-12-28", 8, 9)];
  assert.deepEqual(hubMoves(rows, clubs, null).map((m) => m.id), ["3", "2", "1", "4"]);
  assert.deepEqual(hubMoves(rows, clubs, new Set(["A"])).map((m) => m.id), ["3", "1"]);
  assert.equal(hubMoves(rows, clubs, null)[2].fromTier, null);
});

test("a return from a loan is not a step up: it goes last and is marked", () => {
  const rows = [row(1, "a", "2026-12-31", 4, 1, { loan: true }), row(2, "b", "2026-12-10", 3, 4), row(3, "c", "2026-12-10", 3, 1, { loan: true })];
  const r = hubMoves(rows, clubs, null, [row(9, "a", "2026-07-01", 1, 4, { loan: true })]);
  assert.deepEqual(r.map((m) => [m.id, m.loanEnd]), [["3", false], ["2", false], ["1", true]]);
});
