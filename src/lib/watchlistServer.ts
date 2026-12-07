/**
 * Watchlists (SPEC v3.7 §5e), server side. "User" = the scout of "Viewing as" (x-scout-id) until per-user login.
 * A list is visible when it belongs to the organisation and is either owned by the scout, shared, or the scout is a
 * member. With no scout selected every list of the organisation is visible (single-admin setup).
 */
import { byOrg } from "@/lib/orgScope";
import { loadStatuses } from "@/lib/watchlistStatuses";

export interface ListAccess {
  list: any;
  canEdit: boolean;
}

export async function listAccess(db: any, listId: string, orgId: string | null, scoutId: string | null): Promise<ListAccess | null> {
  const { data: list } = await byOrg(db.from("watchlists").select("*").eq("id", listId), orgId).maybeSingle();
  if (!list) return null;
  if (!scoutId || !list.owner_scout_id || list.owner_scout_id === scoutId) return { list, canEdit: true };
  const { data: member } = await db.from("watchlist_members").select("role").eq("watchlist_id", listId).eq("scout_id", scoutId).maybeSingle();
  if (member) return { list, canEdit: member.role === "edit" };
  if (list.visibility === "shared") return { list, canEdit: false };
  return null;
}

export async function touchList(db: any, listId: string) {
  await db.from("watchlists").update({ updated_at: new Date().toISOString() }).eq("id", listId);
}

export async function defaultStatusId(db: any, orgId: string | null): Promise<string | null> {
  const statuses = await loadStatuses(db, orgId);
  return (statuses.find((s) => s.is_default) || statuses[0])?.id ?? null;
}

// ── Alerts ───────────────────────────────────────────────────────────────────────────────────
export type AlertKind = "match_rating" | "contract" | "injury" | "new_report";
export const DEFAULT_RULES: { type: AlertKind; threshold: number | null; active: boolean }[] = [
  { type: "match_rating", threshold: 8, active: true },
  { type: "contract", threshold: 12, active: true },
  { type: "injury", threshold: null, active: true },
  { type: "new_report", threshold: null, active: true },
];

export async function rulesFor(db: any, listId: string) {
  const { data } = await db.from("alert_rules").select("id, type, threshold, active").eq("watchlist_id", listId);
  const byType = new Map((data || []).map((r: any) => [r.type, r]));
  return DEFAULT_RULES.map((d) => ({ ...d, ...(byType.get(d.type) || {}) })) as {
    id?: string;
    type: AlertKind;
    threshold: number | null;
    active: boolean;
  }[];
}

const monthsUntil = (d: string) => (new Date(d).getTime() - Date.now()) / (30.4375 * 24 * 3600 * 1000);

/**
 * Creates the alert events a list's players deserve (idempotent: one per source event, key in payload.key).
 * Runs when a list is opened, so alerts are fresh without a background job.
 */
export async function refreshAlerts(db: any, listId: string, items: any[]) {
  if (!items.length) return;
  const rules = (await rulesFor(db, listId)).filter((r) => r.active);
  if (!rules.length) return;
  const itemIds = items.map((i) => i.id);
  const playerIds = Array.from(new Set(items.map((i) => i.player_id)));
  const since = items.reduce((m, i) => (i.added_at < m ? i.added_at : m), items[0].added_at);
  const itemsByPlayer = new Map<string, any[]>();
  for (const i of items) itemsByPlayer.set(i.player_id, [...(itemsByPlayer.get(i.player_id) || []), i]);

  const { data: existing } = await db.from("watchlist_events").select("item_id, payload").eq("type", "alert").in("item_id", itemIds);
  const seen = new Set((existing || []).map((e: any) => `${e.item_id}|${e.payload?.key}`));
  const out: any[] = [];
  const push = (playerId: string, key: string, kind: AlertKind, text: string, at: string | null) => {
    for (const it of itemsByPlayer.get(playerId) || []) {
      if (at && at < it.added_at) continue; // only what happened after she was added
      if (seen.has(`${it.id}|${key}`)) continue;
      seen.add(`${it.id}|${key}`);
      out.push({ item_id: it.id, type: "alert", payload: { key, kind, text, at }, created_at: at || new Date().toISOString() });
    }
  };
  const rule = (t: AlertKind) => rules.find((r) => r.type === t);

  const tasks: Promise<void>[] = [];
  if (rule("match_rating")) {
    const thr = Number(rule("match_rating")!.threshold ?? 8);
    tasks.push(
      db.from("player_match_scores").select("player_id, match_id, score_general, match_date").in("player_id", playerIds)
        .gte("score_general", thr).gte("match_date", since).limit(500)
        .then(({ data }: any) => {
          for (const r of data || [])
            push(r.player_id, `rating:${r.match_id}`, "match_rating", `Rated ${Number(r.score_general).toFixed(1)} in a match`, r.match_date);
        })
    );
  }
  if (rule("contract")) {
    const months = Number(rule("contract")!.threshold ?? 12);
    tasks.push(
      db.from("players").select("id, contract_expires").in("id", playerIds).not("contract_expires", "is", null)
        .then(({ data }: any) => {
          for (const p of data || []) {
            const m = monthsUntil(p.contract_expires);
            if (m <= months)
              push(p.id, `contract:${p.contract_expires}`, "contract", m < 0 ? "Contract expired" : `Contract ends in ${Math.max(0, Math.round(m))} months`, null);
          }
        })
    );
  }
  if (rule("injury")) {
    tasks.push(
      db.from("player_injuries").select("player_id, from_date, injury").in("player_id", playerIds).gte("from_date", since.slice(0, 10))
        .then(({ data }: any) => {
          for (const r of data || []) push(r.player_id, `injury:${r.from_date}:${r.injury}`, "injury", `Injury: ${r.injury}`, r.from_date);
        })
    );
  }
  if (rule("new_report")) {
    tasks.push(
      db.from("scouting_reports").select("id, player_id, created_at, recommendation").in("player_id", playerIds).gte("created_at", since)
        .then(({ data }: any) => {
          for (const r of data || []) push(r.player_id, `report:${r.id}`, "new_report", "New scouting report", r.created_at);
        })
    );
  }
  await Promise.all(tasks.map((t) => t.catch(() => {})));
  for (let i = 0; i < out.length; i += 200) await db.from("watchlist_events").insert(out.slice(i, i + 200)).then(() => {}, () => {});
}
