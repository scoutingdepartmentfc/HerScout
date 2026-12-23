import test from "node:test";
import assert from "node:assert/strict";
import { CAMPOS, aggregateExtras, extrasKey, zeroRun, type MatchFacts } from "../../src/lib/scoringV2/extras.ts";
import { adjust, inputsOf, leagueMean, type V2Row } from "../../src/lib/scoringV2/inputs.ts";
import { applyCoef, spreadOf, toCommonScale } from "../../src/lib/scoringV2/deviation.ts";
import { clubIdsOf, pickHeaderRow, seasonBucket } from "../../src/lib/scoringV2/headerRow.ts";

const jug = (id: string, team: string, mins: number, o: { sub?: number; gk?: number; gc?: number; og?: number; n?: Partial<Record<(typeof CAMPOS)[number], number>> } = {}) => [
  id, team, mins, o.sub ?? 0, o.gk ?? 0, o.gc ?? 0, o.og ?? 0, ...CAMPOS.map((c) => o.n?.[c] ?? 0),
];
const match = (id: string, tiros: MatchFacts["tiros"], players: (string | number)[][]): MatchFacts => ({ id, comp: "c", season: "s", fecha: `2026-09-${id}`, ev: true, tiros, jug: players });
const shot = (min: number, gol: 0 | 1, p: number | null = 0.5) => ({ team: "B", min, gol, p });

test("§3.3 goals prevented: xGOT and goals from the same shots, own goals out, two keepers split by the minute of the change", () => {
  const e = aggregateExtras(
    [match("01", [shot(10, 1, 0.8), shot(70, 0, 0.3)], [jug("k1", "A", 60, { gk: 1, gc: 2, og: 1 }), jug("k2", "A", 30, { gk: 1, sub: 1 })])],
    () => "Porteros"
  );
  assert.deepEqual(e.get(extrasKey("k1", "c", "s"))!.gk, { minutes: 60, xgot: 0.8, goals: 1, matches: 1, skipped: 0 });
  assert.deepEqual(e.get(extrasKey("k2", "c", "s"))!.gk, { minutes: 30, xgot: 0.3, goals: 0, matches: 1, skipped: 0 });
});

test("§3.3 a match with goals whose shots are missing does not count on either side", () => {
  const e = aggregateExtras([match("01", [], [jug("k", "A", 90, { gk: 1, gc: 3 })]), match("02", [shot(5, 0, 0.4)], [jug("k", "A", 90, { gk: 1 })])], () => "Porteros");
  assert.deepEqual(e.get(extrasKey("k", "c", "s"))!.gk, { minutes: 90, xgot: 0.4, goals: 0, matches: 1, skipped: 1 });
});

test("§3.2 zero runs: 5 in a row, short appearances neither break nor extend them", () => {
  const z = (vs: number[], m = 90) => vs.map((v) => ({ minutes: m, v }));
  assert.equal(zeroRun(z([0, 0, 0, 0, 1, 0])).size, 0);
  assert.equal(zeroRun(z([0, 0, 0, 0, 0, 1])).size, 5);
  assert.equal(zeroRun([...z([0, 0, 0]), { minutes: 10, v: 0 }, ...z([0, 0])]).size, 5);
});

const row = (o: Partial<V2Row> & { metricas: V2Row["metricas"] }): V2Row => ({ id: "r", player_id: "p", competition_id: "opta", season_id: "s", season_name: "2026", minutes_played: 900, grupo_demarcacion: "Delanteros", ...o });

test("§3.4 aerial %: won ÷ attempts of the season, not the mean of the match percentages", () => {
  // S. Jensen: 6 of 13, stored as 24.3 %
  const i = inputsOf(row({ metricas: { rt_aerial_pct: [24.3, 0, 2, 8] }, aerials_p90: 0.6, aerials_pct: 46.15 }));
  assert.ok(Math.abs((i.rt_aerial_pct as any).value - 46.15) < 1e-9);
  assert.ok(Math.abs((i.rt_aerial_pct as any).att - 13) < 0.01);
});

test("a % without attempts is missing, not 0; goals prevented in Opta never falls back to xG", () => {
  const i = inputsOf(row({ metricas: { rt_conversion_pct: [0, 0, 0, 0], rt_goals_prevented_p90: [-0.74, 0] } }));
  assert.deepEqual(i.rt_conversion_pct, { missing: "no_data" });
  assert.deepEqual(i.rt_goals_prevented_p90, { missing: "no_data" });
});

test("§3.5 every metric is pulled to the league mean", () => {
  // Laia López: 40 % saves in 360′ (6 of 15), league mean 69 %
  assert.ok(Math.abs(adjust(row({ metricas: {} }), "rt_save_pct", { value: 40, made: 6, att: 15 }, 69) - 48.29) < 0.01);
  // Pass % had no adjustment: 270′ → half way
  assert.equal(adjust(row({ metricas: {}, minutes_played: 270 }), "rt_pass_pct", { value: 90 }, 70), 80);
  assert.equal(leagueMean([{ row: row({ metricas: {} }), input: { value: 50, made: 1, att: 2 } }, { row: row({ metricas: {} }), input: { value: 100, made: 8, att: 8 } }], "rt_save_pct"), 90);
});

test("§3.7 the same deviation gives the same value whatever the provider", () => {
  const ref = spreadOf([1, 2, 3])!;
  const wyscout = spreadOf([5, 10, 15])!;
  assert.ok(Math.abs(toCommonScale("rt_interceptions_p90", 15, wyscout, ref)! - 3) < 1e-9);
  assert.equal(toCommonScale("rt_interceptions_p90", -50, wyscout, ref), 0);
});

test("§2 coefficient: volume × coef; ratios only shrink above the world median", () => {
  assert.equal(applyCoef("rt_np_goals_p90", 0.5, 0.78, 0.2), 0.39);
  assert.equal(applyCoef("rt_pass_pct", 90, 0.5, 80), 85);
  assert.equal(applyCoef("rt_pass_pct", 60, 0.5, 80), 60);
  assert.equal(applyCoef("rt_pass_pct", 90, 1, 80), 90);
});

const now = Date.parse("2026-12-23");
const r = (team: string, comp: string, season: string, start: string, end: string, minutes: number, country = "Spain") => ({
  competition_id: comp, team_id: team, minutes_played: minutes, competitions: { name: comp, country },
  seasons: { name: season, start_date: start, end_date: end, is_active: true },
});

test("§3.6 header score: her current club's league first (Schröder), else the latest league with 180′", () => {
  const madrid = r("rm", "Liga F", "2026/2027", "2026-08-29", "2027-06-06", 519);
  const hacken = r("bkh", "Damallsvenskan", "2026", "2026-03-20", "2026-11-15", 627, "Sweden");
  assert.deepEqual(pickHeaderRow([hacken, madrid], "rm", 180, now), { row: madrid, from: "current", enough: true });
  const few = { ...madrid, minutes_played: 120 };
  assert.deepEqual(pickHeaderRow([hacken, few], "rm", 180, now), { row: hacken, from: "other", enough: true });
  assert.deepEqual(pickHeaderRow([few], "rm", 180, now), { row: few, from: "current", enough: false });
});

test("§3.2 a national-team or youth tournament is never her club league", () => {
  const u17 = r("prk", "FIFA U17 Women's World Cup", "2026 Morocco", "2026-10-17", "2026-11-07", 554, "World");
  assert.equal(pickHeaderRow([u17], "nae", 180, now), null);
});

test("World groups: seasons starting the same year together", () => {
  assert.equal(seasonBucket("2026"), "2026");
  assert.equal(seasonBucket("2026/2027"), "2026");
  assert.equal(seasonBucket("2025/2026"), "2025");
});

test("current club: linked ids and first team count, another club does not", () => {
  const ids = clubIdsOf([
    { id: "rm", name: "Real Madrid", sd_team_id: "sd-1" },
    { id: "sd-1", name: "Real Madrid CF" },
    { id: "rm2", name: "Real Madrid II", sd_team_id: "sd-2" },
    { id: "atm", name: "Atlético" },
  ]);
  const own = ids({ current_team_id: "rm2", fm_team_name: "Real Madrid" });
  assert.ok(own.has("rm") && own.has("sd-1") && !own.has("atm"));
  assert.ok(ids({ current_team_id: "sd-1" }).has("rm"));
  assert.equal(ids(undefined).size, 0);
  const cz = clubIdsOf([{ id: "sd-cz1", name: "Cruzeiro" }, { id: "sd-cz2", name: "Palmeiras" }, { id: "x", name: "Milan" }]);
  assert.deepEqual([...cz({ fm_team_name: "Cruzeiro Belo Horizonte" })], ["sd-cz1"]);
  assert.equal(cz({ fm_team_name: "Inter Milan" }).size, 0);
});
