/**
 * Similar players tagged by scouts (SPEC_REPORTS §1.3). The report keeps its own list in sponda_data.similarPlayers;
 * this copies it to similar_tags, so the link can be read from both players.
 * Never blocks saving the report: errors are only logged.
 */
export async function syncSimilarTags(db: any, report: any): Promise<void> {
  if (!report?.id || !report.player_id) return;
  const list = Array.isArray(report.sponda_data?.similarPlayers) ? report.sponda_data.similarPlayers : [];
  const byId = new Map<string, any>();
  for (const s of list) {
    const id = s?.playerId || s?.id;
    if (id && id !== report.player_id && !byId.has(id)) byId.set(id, s);
  }
  const rows = Array.from(byId.entries())
    .slice(0, 5)
    .map(([id, s]) => ({
      organization_id: report.organization_id || null,
      player_id: report.player_id,
      similar_player_id: id,
      reason: String(s.reason || "").trim().slice(0, 500),
      scout_id: report.scout_id || null,
      scout_name: report.scout_name || "Scout",
      report_id: report.id,
      created_at: report.created_at,
    }));

  const { error: delErr } = await db.from("similar_tags").delete().eq("report_id", report.id);
  if (delErr) {
    console.warn("similar_tags not updated:", delErr.message);
    return;
  }
  if (!rows.length) return;
  const { error } = await db.from("similar_tags").insert(rows);
  if (error) console.warn("similar_tags not saved:", error.message);
}
