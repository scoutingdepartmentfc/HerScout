// Run: node --test tests/scoring/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addTeamShare,
  adjustForWorld,
  choosePools,
  coefFor,
  computeScores,
  exactPercentile,
  metricValue,
  ovrOf,
  type RecomputeRow,
} from "../../src/lib/positionalScoring.ts";

test("RATING_SPEC percentile: best 100, last 0, ties get the mid-rank", () => {
  const vals = [0.1, 0.2, 0.32, 0.32, 0.6, 1.49];
  assert.equal(exactPercentile(vals, 1.49), 100);
  assert.equal(exactPercentile(vals, 0.1), 0);
  assert.equal(exactPercentile(vals, 0.32), 50); // ranks 3 and 4 of 6 → 3.5 → 100·2.5/5
  assert.equal(exactPercentile(vals, 0.6), 80);
  // many players at 0: none of them comes out high
  assert.equal(exactPercentile([0, 0, 0, 0, 0, 0, 0, 0, 1, 2], 0), (100 * (10 - 6.5)) / 9); // ranks 3–10 → 6.5
});

test("percentile of inverted metrics and of a player outside the pool", () => {
  assert.equal(exactPercentile([1, 2, 3], 1, true), 100); // lower is better
  assert.equal(exactPercentile([1, 2, 3], 3, true), 0);
  assert.equal(exactPercentile([1, 2, 3], 4, false, true), 100); // she is not in the pool: n = 4
  assert.equal(exactPercentile([1, 2, 3], 0, false, true), 0);
});

test("§1B world adjustment: volume × coef, % towards the world median", () => {
  assert.equal(adjustForWorld(1, 0.78, false, null), 0.78);
  assert.equal(adjustForWorld(80, 0.5, true, 60), 70);
  assert.equal(coefFor({ tier: "L2" }), 0.88);
  assert.equal(coefFor({ tier: "L1", strength_coef: 0.95 }), 0.95);
  assert.equal(coefFor(null), 0.7);
});

test("OVR = mean of the percentiles, at least 3 metrics", () => {
  assert.equal(ovrOf([88, 76, 99, 62, 99, 79, 86, 92]), 85.1);
  assert.equal(ovrOf([90, null, 80]), null);
});

test("G+A /90 and share of team G+A", () => {
  assert.equal(metricValue({ of_goles_p90: [0.32, 0], of_asistencia_gol_p90: [0.08, 0] }, "of_ga_p90"), 0.4);
  const rows = [
    { id: "a", player_id: "a", competition_id: "c", season_id: "s", team_id: "t", minutes_played: 900, metricas: { of_goles_p90: [0.4, 0], of_asistencia_gol_p90: [0.1, 0] } },
    { id: "b", player_id: "b", competition_id: "c", season_id: "s", team_id: "t", minutes_played: 900, metricas: { of_goles_p90: [0.6, 0] } },
  ];
  addTeamShare(rows as any);
  // team goals = 4 + 6 = 10; a: 4 goals + 1 assist = 5 → 50 %
  assert.equal(Math.round((rows[0].metricas as any).of_participacion_gol_pct[0]), 50);
});

const mk = (i: number, comp: string, grupo: string, minutes: number, v: number): RecomputeRow => ({
  id: `${comp}-${grupo}-${i}`,
  player_id: `${comp}-${grupo}-${i}`,
  competition_id: comp,
  season_id: `s-${comp}`,
  season_name: "2026",
  team_id: `${comp}-t${i % 4}`,
  grupo_demarcacion: grupo,
  minutes_played: minutes,
  metricas: { m1: [v, 0], m2: [v * 2, 0], m3: [v * 3, 0] },
});

test("§1A.3 pools: widen to the position group under 20 players", () => {
  const rows = [
    ...Array.from({ length: 8 }, (_, i) => mk(i, "A", "Delanteros", 900, i)),
    ...Array.from({ length: 15 }, (_, i) => mk(i, "A", "Extremos", 900, i)),
  ];
  const p = choosePools(rows, "Delanteros", "A");
  assert.equal(p.widened, true);
  assert.equal(p.league.length, 23);
  assert.equal(p.minMinutes, 450);
});

test("same stats: same League score, lower World score in a weaker league", () => {
  const rows = [
    ...Array.from({ length: 25 }, (_, i) => mk(i, "L1", "Medios", 900, i / 10)),
    ...Array.from({ length: 25 }, (_, i) => mk(i, "L3", "Medios", 900, i / 10)),
  ];
  const cfg = { grupo: "Medios", metrics: [{ key: "m1" }, { key: "m2" }, { key: "m3" }] };
  const coef = (c: string) => (c === "L1" ? 1 : 0.78);
  const out = new Map(computeScores(rows, () => cfg, coef).map((u) => [u.id, u]));
  const top1 = out.get("L1-Medios-24")!;
  const top3 = out.get("L3-Medios-24")!;
  assert.equal(top1.ovr_league, 100);
  assert.equal(top3.ovr_league, 100);
  assert.ok(top3.ovr_world! < top1.ovr_world!, `${top3.ovr_world} < ${top1.ovr_world}`);
});

test("§1B league coefficient: level default L1–L5, an explicit strength_coef wins (clamped)", () => {
  assert.equal(coefFor({ tier: "L1" }), 1.0);
  assert.equal(coefFor({ tier: "L2" }), 0.88);
  assert.equal(coefFor({ tier: "L3" }), 0.78);
  assert.equal(coefFor({ tier: "l4 " }), 0.7);
  assert.equal(coefFor({ tier: "L5" }), 0.62);
  assert.equal(coefFor({ tier: "L2", strength_coef: "0.95" }), 0.95);
  assert.equal(coefFor({ strength_coef: 3 }), 1);
  assert.equal(coefFor({ strength_coef: 0 }), 0.1);
  assert.equal(coefFor(null), 0.7);
});

test("RATING_SPEC: every position scores 8 catalogue metrics whose weights add up to 100; bonus in CB, FB, CDM", async () => {
  const { POSITIONAL_CONFIGS } = await import("../../src/lib/positionalStatsConfig.ts");
  const { isRatingKey } = await import("../../src/lib/ratingCatalogue.ts");
  for (const [id, cfg] of Object.entries(POSITIONAL_CONFIGS)) {
    const keys = cfg.metrics.map((x) => x.key);
    assert.equal(keys.length, 8, id);
    assert.equal(new Set(keys).size, 8, `${id}: repeated metric`);
    assert.ok(keys.every(isRatingKey), id);
    assert.equal(cfg.metrics.reduce((a, m) => a + (m.weight ?? 0), 0), 100, id);
    assert.equal(!!cfg.bonus?.enabled, ["CB", "FB", "DMF"].includes(id), id);
    assert.ok(!keys.includes("of_ga_p90"), `${id}: G+A does not score`);
  }
});

test("World: providers that count a metric differently are put on the Opta scale", async () => {
  const { providerOf, providerFactors } = await import("../../src/lib/positionalScoring.ts");
  assert.equal(providerOf("wyscout-eng-wsl-2"), "wyscout");
  assert.equal(providerOf("5k620c7y6dlbmcm88dt3eb7t"), "opta");
  const rows = (n: number, p: "opta" | "wyscout", base: number) => Array.from({ length: n }, (_, i) => ({ v: base + i * 0.01, p }));
  // Wyscout ≈ ×3.5 tackles: scaled down to Opta
  const f = providerFactors([...rows(30, "opta", 1.2), ...rows(30, "wyscout", 4.2)]);
  assert.equal(f.opta, 1);
  assert.ok(Math.abs(f.wyscout - (1.345 / 4.345)) < 0.01);
  // Counted alike (pass %): untouched; too few players on one side: untouched
  assert.deepEqual(providerFactors([...rows(30, "opta", 80), ...rows(30, "wyscout", 76)]), { opta: 1, wyscout: 1 });
  assert.deepEqual(providerFactors([...rows(30, "opta", 1.2), ...rows(5, "wyscout", 4.2)]), { opta: 1, wyscout: 1 });
});

test("World: an Opta midfielder is not ranked against inflated Wyscout counts", () => {
  const def = [{ key: "def_intercepciones_p90" }, { key: "def_entradas_p90" }, { key: "of_pases_pct", isPct: true }];
  const mk = (id: string, comp: string, i: number, t: number, pass: number) =>
    ({ id, player_id: id, competition_id: comp, season_id: "s", grupo_demarcacion: "Medios", minutes_played: 900,
       metricas: { def_intercepciones_p90: [i, 0], def_entradas_p90: [t, 0], of_pases_pct: [pass, 0] } }) as RecomputeRow;
  const rows: RecomputeRow[] = [];
  for (let k = 0; k < 30; k++) rows.push(mk(`o${k}`, "optaLeague", 0.6 + k * 0.03, 0.8 + k * 0.03, 70 + k * 0.5));
  for (let k = 0; k < 30; k++) rows.push(mk(`w${k}`, "wyscout-x", 2.4 + k * 0.12, 3.0 + k * 0.12, 70 + k * 0.5));
  rows.push(mk("star", "optaLeague", 1.9, 1.8, 86)); // top of her (Opta) league on all three
  const out = computeScores(rows, () => ({ grupo: "Medios", metrics: def }), () => 1);
  const star = out.find((u) => u.id === "star")!;
  assert.ok(star.pct_league.def_intercepciones_p90 >= 95);
  // Without the provider scale she would sit below every Wyscout player (≈ 50); now she is at the top worldwide
  assert.ok(star.pct_world.def_intercepciones_p90 >= 90, String(star.pct_world.def_intercepciones_p90));
  assert.ok(star.ovr_world! >= 90, String(star.ovr_world));
});
