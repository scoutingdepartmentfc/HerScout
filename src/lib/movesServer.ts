/**
 * Automatic moves (SPEC v3.8 §6.13), server side. Detection runs in the pipeline (pipeline/movimientos.py);
 * here: read them for the Moves view / admin review, and re-tag untagged moves as soon as an admin sets a tier.
 */

/** PostgREST error for a table that does not exist yet (migration not applied). */
export const isMissingTable = (e: any) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|Could not find the table/i.test(e.message || ""));

const TIER_FIELDS = {
  club: { from: ["from_team_id", "from_club_tier", "season_from"], to: ["to_team_id", "to_club_tier", "season_to"] },
  league: {
    from: ["from_competition_id", "from_league_tier", "season_from"],
    to: ["to_competition_id", "to_league_tier", "season_to"],
  },
} as const;

/**
 * A tier was set on a club or league: store it for the seasons its moves still miss (past seasons keep the
 * tier they had; the latest season follows today's tier) and fill the untagged moves.
 */
export async function retagMoves(db: any, entity: "club" | "league", entityId: string, tier: string | null) {
  if (!tier) return { updated: 0 };
  const f = TIER_FIELDS[entity];
  const { data: rows, error } = await db
    .from("moves")
    .select("id, season_from, season_to, from_team_id, to_team_id, from_competition_id, to_competition_id, from_league_tier, to_league_tier, from_club_tier, to_club_tier")
    .or(`${f.from[0]}.eq.${entityId},${f.to[0]}.eq.${entityId}`)
    .limit(5000);
  if (error) return { updated: 0, error: isMissingTable(error) ? "pending migration" : error.message };
  if (!rows?.length) return { updated: 0 };

  const { data: latest } = await db.from("moves").select("season_to").order("season_to", { ascending: false }).limit(1);
  const current = latest?.[0]?.season_to ?? null;
  const { data: hist } = await db.from("tier_history").select("season, tier").eq("entity", entity).eq("entity_id", entityId);
  const bySeason = new Map<number, string | null>((hist || []).map((h: any) => [h.season, h.tier]));

  const seasons = new Set<number>();
  for (const r of rows) {
    if (r[f.from[0]] === entityId) seasons.add(r[f.from[2]]);
    if (r[f.to[0]] === entityId) seasons.add(r[f.to[2]]);
  }
  const snapshots = Array.from(seasons)
    .filter((s) => !bySeason.get(s) || s === current)
    .map((s) => ({ entity, entity_id: entityId, season: s, tier, set_by: "Administrator", set_at: new Date().toISOString() }));
  if (snapshots.length) {
    await db.from("tier_history").upsert(snapshots, { onConflict: "entity,entity_id,season" });
    for (const s of snapshots) bySeason.set(s.season, tier);
  }

  let updated = 0;
  for (const r of rows) {
    const patch: Record<string, any> = {};
    for (const side of [f.from, f.to]) {
      if (r[side[0]] !== entityId) continue;
      const t = bySeason.get(r[side[2]]) ?? null;
      if (t && r[side[1]] !== t && (!r[side[1]] || r[side[2]] === current)) patch[side[1]] = t;
    }
    if (!Object.keys(patch).length) continue;
    const merged = { ...r, ...patch };
    patch.untagged = !merged.from_league_tier || !merged.to_league_tier || !merged.from_club_tier || !merged.to_club_tier;
    patch.updated_at = new Date().toISOString();
    const { error: upErr } = await db.from("moves").update(patch).eq("id", r.id);
    if (!upErr) updated++;
  }
  return { updated };
}
