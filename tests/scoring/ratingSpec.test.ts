// Run: node --test tests/scoring/*.test.ts — RATING_SPEC.md (rating por posición)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addRatingMetrics,
  DEFAULT_WEIGHTS,
  ratingInputs,
  rebalance,
  validateWeights,
} from "../../src/lib/ratingCatalogue.ts";
import {
  adjustForSample,
  computeScores,
  goalBonus,
  reliabilityOf,
  weightedOvr,
  type RecomputeRow,
} from "../../src/lib/positionalScoring.ts";

const M = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [v, 0]]));

test("catalogue: NP xG, shot assists, accurate through balls by provider, % with successes and attempts", () => {
  // Wyscout: through passes stored as total → × accuracy; NP xG = xG − 0.76 × penalties per 90
  const wy = ratingInputs(
    M({ of_xG_p90: 0.5, abp_lanzador_penaltis_p90: 0.1, of_asistencias_p90: 1, of_asistencia_gol_p90: 0.2, of_pases_filtrados_p90: 2, of_pases_filtrados_pct: 50, of_goles_p90: 0.3, of_tiros_p90: 3 }),
    "wyscout",
    900
  );
  assert.ok(Math.abs(wy.rt_np_xg_p90[0] - 0.424) < 1e-9);
  assert.ok(Math.abs(wy.rt_shot_assists_p90[0] - 1.2) < 1e-9);
  assert.equal(wy.rt_through_p90[0], 1);
  // conversion: 3 goals of 30 shots in 900′
  assert.deepEqual(wy.rt_conversion_pct.map((x) => Math.round(x * 100) / 100), [10, 0, 3, 30]);
  // Opta: through balls already accurate; stored NP xG of 0 with xG > 0 (old pipeline bug) → formula
  const op = ratingInputs(M({ of_xG_p90: 0.5, of_xg_sin_penalti_p90: 0, of_pases_filtrados_p90: 2 }), "opta", 900);
  assert.equal(op.rt_through_p90[0], 2);
  assert.equal(op.rt_np_xg_p90[0], 0.5);
  // New data wins: possession-adjusted interceptions and forward passes
  const nw = ratingInputs(M({ def_intercepciones_p90: 1, def_intercepciones_padj_p90: 1.4, of_progresivos_p90: 3, of_pases_adelante_p90: 9 }), "opta", 900);
  assert.equal(nw.rt_interceptions_p90[0], 1.4);
  assert.equal(nw.rt_fwd_passes_p90[0], 9);
  // Goalkeeper: goals prevented positive = good (stored as goals − xG)
  assert.equal(ratingInputs(M({ def_goles_menos_xgc_p90: -0.2 }), "opta", 900, "Porteros").rt_goals_prevented_p90[0], 0.2);
});

test("share of team xG", () => {
  const rows = [
    { id: "a", player_id: "a", competition_id: "c", season_id: "s", team_id: "t", minutes_played: 900, metricas: M({ of_xG_p90: 0.4 }) },
    { id: "b", player_id: "b", competition_id: "c", season_id: "s", team_id: "t", minutes_played: 900, metricas: M({ of_xG_p90: 0.6 }) },
  ];
  addRatingMetrics(rows as any);
  assert.equal(Math.round((rows[0].metricas as any).rt_team_xg_share[0]), 40);
});

test("small sample: 4 shots and 2 goals is not 50 % (k = 6 toward the league mean)", () => {
  const row = { player_id: "p", competition_id: "c", minutes_played: 300, metricas: { rt_conversion_pct: [50, 0, 2, 4] } };
  const v = adjustForSample(row as any, { key: "rt_conversion_pct" }, 12)!;
  assert.ok(Math.abs(v - 27.2) < 1e-9, String(v)); // (2 + 6 × 0.12) / (4 + 6) = 27.2 %
  // per 90: 270′ of league mean weight — 1.0 /90 in 270′ with mean 0.4 → 0.7
  const p = { player_id: "p", competition_id: "c", minutes_played: 270, metricas: { rt_np_goals_p90: [1, 0] } };
  assert.ok(Math.abs(adjustForSample(p as any, { key: "rt_np_goals_p90" }, 0.4)! - 0.7) < 1e-9);
  // pass % has no sample adjustment
  const q = { player_id: "p", competition_id: "c", minutes_played: 90, metricas: { rt_pass_pct: [95, 0] } };
  assert.equal(adjustForSample(q as any, { key: "rt_pass_pct" }, 80), 95);
});

test("reliability dots and Low sample", () => {
  assert.deepEqual(reliabilityOf(200), { dots: 1, lowSample: true });
  assert.deepEqual(reliabilityOf(600), { dots: 2, lowSample: false });
  assert.deepEqual(reliabilityOf(1800), { dots: 3, lowSample: false });
});

test("weighted OVR, re-scaled when a metric is missing, goal bonus capped at 100", () => {
  // Spec example (ST): 20·90 + 20·85 + 15·80 + 10·70 + 5·60 + 10·50 + 10·75 + 10·95 = 79
  const st = [[90, 20], [85, 20], [80, 15], [70, 10], [60, 5], [50, 10], [75, 10], [95, 10]].map(([pct, weight]) => ({ pct, weight }));
  assert.equal(weightedOvr(st), 79);
  // xA missing (10 %): the other 90 % re-scaled
  const miss = st.map((x, i) => (i === 6 ? { ...x, pct: null } : x));
  assert.equal(weightedOvr(miss), Math.round(((7900 - 750) / 90) * 10) / 10);
  // less than 60 % of the weight → no score
  assert.equal(weightedOvr(st.map((x, i) => (i < 4 ? { ...x, pct: null } : x))), null);
  assert.equal(goalBonus(100, 80), 3);
  assert.equal(goalBonus(87.5, 90), 1.5);
  assert.equal(goalBonus(95, 70), 0); // NP xG not in the top 25 %
  assert.equal(weightedOvr([{ pct: 99, weight: 50 }, { pct: 99, weight: 30 }, { pct: 99, weight: 20 }], 3), 100);
});

test("zero production → percentile 0; every player scores, also under 450′", () => {
  const rows: RecomputeRow[] = [];
  for (let i = 0; i < 25; i++)
    rows.push({
      id: `p${i}`, player_id: `p${i}`, competition_id: "c", season_id: "s", season_name: "2026", team_id: `t${i % 5}`,
      grupo_demarcacion: "Delanteros", primary_position: "Delantero Centro", minutes_played: 900,
      metricas: M({ of_goles_sin_penalti_p90: i < 10 ? 0 : i / 40, of_goles_p90: i < 10 ? 0 : i / 40, of_xG_p90: 0.1 + i / 50, of_tiros_p90: 2, of_tiros_puerta_p90: 1, of_toques_area_rival_p90: 3 + i / 5, of_xA_p90: 0.05 + i / 100, def_aereos_ganados_p90: 1, def_aereos_ganados_pct: 40 }),
    });
  rows.push({ ...rows[24], id: "sub", player_id: "sub", minutes_played: 200 });
  const cfg = { grupo: "Delanteros", metrics: DEFAULT_WEIGHTS.CF.metrics.map((m) => ({ key: m.key, weight: m.weight, isPct: m.key.endsWith("_pct") })) };
  const out = new Map(computeScores(rows, () => cfg, () => 1).map((u) => [u.id, u]));
  assert.equal(out.get("p0")!.pct_league.rt_np_goals_p90, 0);
  assert.equal(out.get("p0")!.pct_league.rt_conversion_pct, 0);
  const sub = out.get("sub")!;
  assert.ok(sub.ovr_league != null, "a substitute gets a score");
  assert.ok(sub.ovr_league! < out.get("p24")!.ovr_league!, "same per-90 output in 200′ counts less than in 900′");
});

test("weights: validation and proportional auto-balance with locks", () => {
  assert.equal(validateWeights(DEFAULT_WEIGHTS.CF), null);
  for (const pw of Object.values(DEFAULT_WEIGHTS)) assert.equal(validateWeights(pw), null);
  const ms = DEFAULT_WEIGHTS.CF.metrics.map((m) => ({ ...m }));
  ms[1].locked = true; // NP xG 20 locked
  const out = rebalance(ms, "rt_np_goals_p90", 40);
  assert.equal(out.reduce((a, m) => a + m.weight, 0), 100);
  assert.equal(out.find((m) => m.key === "rt_np_goals_p90")!.weight, 40);
  assert.equal(out.find((m) => m.key === "rt_np_xg_p90")!.weight, 20);
  // the rest (60 → 40) keep their proportions: touches 15/60 of 40 = 10
  assert.equal(out.find((m) => m.key === "rt_box_touches_p90")!.weight, 10);
  assert.equal(validateWeights({ ...DEFAULT_WEIGHTS.CF, metrics: out }), null);
});

test("goals prevented: each provider measured from its own median in World", async () => {
  const { providerShifts } = await import("../../src/lib/positionalScoring.ts");
  const rows = [
    ...Array.from({ length: 25 }, (_, i) => ({ v: -0.2 + i * 0.01, p: "opta" as const })), // median -0.08
    ...Array.from({ length: 25 }, (_, i) => ({ v: 0.1 + i * 0.01, p: "wyscout" as const })), // median 0.22
  ];
  const s = providerShifts(rows);
  assert.ok(Math.abs(s.opta - 0.08) < 1e-9);
  assert.ok(Math.abs(s.wyscout + 0.22) < 1e-9);
  assert.deepEqual(providerShifts(rows.slice(0, 30)), { opta: 0, wyscout: 0 }); // too few Wyscout goalkeepers
});
