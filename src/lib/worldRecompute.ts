import { defaultCoefForTier, leagueCoefficient, median } from "@/lib/worldScoring";
import { dispatchPipeline } from "@/lib/githubDispatch";

/**
 * League and World scores (player_season_stats.ovr_league, ovr_world, pct_league, pct_world) are recomputed by
 * scripts/recompute_scores.mjs (src/lib/positionalScoring.ts, ~80 s for every season: too long for a web request).
 * It runs at the end of every import; after a coefficient change Administration starts it through the pipeline.
 */
export async function recomputeWorldScores() {
  await dispatchPipeline({ pasos: "puntuar" });
  return { started: true };
}

/**
 * Calibrate suggested league coefficients from player moves (§1B):
 * season average match rating (league-relative) before vs after changing league, players with ≥ 300′ on each side.
 */
export async function suggestLeagueCoefficients(db: any) {
  const { data: comps } = await db.from("competitions").select("id, tier, strength_coef");
  const compMap = new Map<string, any>();
  for (const c of (comps || []) as any[]) compMap.set(c.id, c);

  const { data: moves } = await db
    .from("moves")
    .select("from_competition_id, to_competition_id, rating_from, rating_to, minutes_from, minutes_to")
    .not("from_competition_id", "is", null)
    .not("to_competition_id", "is", null)
    .limit(5000);

  const ratiosByComp = new Map<string, number[]>();
  for (const m of (moves || []) as any[]) {
    if (m.from_competition_id === m.to_competition_id) continue;
    if ((Number(m.minutes_from) || 0) < 300 || (Number(m.minutes_to) || 0) < 300) continue;
    const b = Number(m.rating_from);
    const a = Number(m.rating_to);
    if (!Number.isFinite(b) || !Number.isFinite(a) || b <= 0 || a <= 0) continue;
    const toCoef = leagueCoefficient(compMap.get(m.to_competition_id));
    // If a player moves from A -> B and her score drops (a < b), A is weaker than B: coef(A) ~ coef(B) * (a / b)
    const impliedFrom = Math.max(0.35, Math.min(1.0, toCoef * (a / b)));
    const arr = ratiosByComp.get(m.from_competition_id);
    if (arr) arr.push(impliedFrom);
    else ratiosByComp.set(m.from_competition_id, [impliedFrom]);
  }

  let suggestedCount = 0;
  for (const [cid, vals] of Array.from(ratiosByComp.entries())) {
    if (vals.length < 3) continue;
    const med = median(vals);
    if (med == null) continue;
    const c = compMap.get(cid);
    const base = c ? leagueCoefficient(c) : defaultCoefForTier(null);
    // Shrink toward current tier coefficient based on sample size
    const weight = Math.min(0.7, vals.length / (vals.length + 8));
    const suggested = Math.round((base * (1 - weight) + med * weight) * 100) / 100;
    await db
      .from("competitions")
      .update({ strength_coef_suggested: suggested })
      .eq("id", cid);
    suggestedCount++;
  }
  return { suggestedCount };
}
