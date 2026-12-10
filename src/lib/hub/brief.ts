import { byOrg } from "@/lib/orgScope";
import { HubScope, scoutProfile, watchTargets, playersById } from "@/lib/hub/server";
import { activityTile } from "@/lib/hub/tiles";
import { mustWatchTile } from "@/lib/hub/mustwatch";
import { cachedHubTile, HUB_TILE_TTL } from "@/lib/hub/tileCache";
import { BRIEF_HOUR, BriefItem, briefDate, briefText, localDayRange, localParts, monthYear, rankBrief, surname } from "@/lib/hub/logic";

/**
 * Morning brief (SPEC_HUB §3): per user, generated at 07:30 local time from what happened since the
 * previous one. Phase 1 = templates (no AI). Stored in morning_briefs; ✕ hides it until the next one.
 */

const P = (playerId: string, name: string) => ({ playerId, name: surname(name) || name });

/** UTC instant of 07:30 on a local date. */
function briefInstant(tz: string, date: string): Date {
  const start = new Date(localDayRange(tz, new Date(`${date}T12:00:00Z`)).start);
  return new Date(start.getTime() + BRIEF_HOUR * 60000);
}

export async function briefItems(s: HubScope, since: string): Promise<BriefItem[]> {
  const actKey = ["activity", s.orgId, s.userKey, s.leagues?.join(",") || "", s.watchlists?.join(",") || "", "1", ""].join("|");
  const mwKey = ["mustwatch", s.orgId, s.userKey, s.leagues?.join(",") || "", s.watchlists?.join(",") || "", s.full ? "1" : "0", ""].join("|");

  const [profile, { events }, targets, mw] = await Promise.all([
    scoutProfile(s),
    cachedHubTile(actKey, HUB_TILE_TTL.activity, false, () => activityTile({ ...s, full: true })),
    watchTargets(s),
    cachedHubTile(mwKey, HUB_TILE_TTL.mustwatch, false, () => mustWatchTile(s)).catch(() => null),
  ]);
  const items: BriefItem[] = [];

  // 1 · Watchlist events (ratings ≥ 8, injuries, moves, colleagues' status changes) + 2 · contract windows
  for (const e of events as any[]) {
    if (String(e.at) < since) continue;
    const who = P(e.playerId, e.name);
    if (e.icon === "rating" && (e.rating ?? 0) >= 8) items.push({ kind: "rating", at: e.at, playerId: e.playerId, rating: e.rating, parts: [who, ` ${e.text}`] });
    else if (e.icon === "injury") items.push({ kind: "injury", at: e.at, playerId: e.playerId, parts: [who, ` ${e.text.replace(" · ", " (")}${e.text.includes(" · ") ? ")" : ""}`] });
    else if (e.icon === "move") items.push({ kind: "move", at: e.at, playerId: e.playerId, parts: [who, ` ${e.text}`] });
    else if (e.icon === "status" && e.scout && e.scout !== profile.name) items.push({ kind: "status", at: e.at, playerId: e.playerId, parts: [`${e.scout} moved `, who, ` ${e.text.replace(/^moved /, "")}`] });
    // The watchlist alert fires once, when the contract enters the window ("Contract ends in 11 months")
    else if (e.icon === "contract")
      items.push({ kind: "contract", at: e.at, playerId: e.playerId, parts: [who, /expired/i.test(e.text) ? "’s contract has expired" : `’s ${e.text.replace(/^contract ends/i, "contract ends")}`] });
  }

  // 1 · Renewals detected since the last brief
  const ids = Array.from(new Set(targets.map((t) => t.playerId)));
  if (ids.length) {
    const { data: changes } = await s.db.from("contract_changes").select("player_id, old_date, new_date, detected_at").in("player_id", ids.slice(0, 1000)).gte("detected_at", since);
    const renewed = ((changes || []) as any[]).filter((c) => c.new_date && (!c.old_date || c.new_date > c.old_date));
    const players = await playersById(s.db, renewed.map((c) => c.player_id), "id, name, match_name");
    for (const c of renewed) {
      const p = players.get(c.player_id);
      if (p) items.push({ kind: "renewal", at: c.detected_at, playerId: c.player_id, parts: [P(c.player_id, p.match_name || p.name), ` renewed until ${monthYear(c.new_date)}`] });
    }
  }

  // 3 · Today (from Must-watch)
  if (mw && mw.priorityPlaying > 0) {
    const n = mw.priorityPlaying;
    const u = mw.priorityUnassigned;
    items.push({ kind: "today", at: new Date().toISOString(), parts: [`${n} of your priority targets ${n === 1 ? "plays" : "play"} today${u ? `, ${u} still unassigned` : ""}`] });
  }
  return rankBrief(items, 4);
}

export interface BriefView {
  date: string;
  time: string;
  items: BriefItem[];
  text: string;
  dismissed: boolean;
}

/** Brief to show now (generated lazily when the job hasn't run). With global filters it is computed live. */
export async function getBrief(s: HubScope): Promise<BriefView | null> {
  const { timezone } = await scoutProfile(s);
  const { date } = briefDate(timezone);
  const at = briefInstant(timezone, date);
  const since = new Date(at.getTime() - 864e5).toISOString();
  const { data: row, error } = await byOrg(s.db.from("morning_briefs").select("id, items, text, dismissed_at, created_at"), s.orgId).eq("user_key", s.userKey).eq("date", date).maybeSingle();
  if (error) return null; // migration not applied
  if (row?.dismissed_at) return { date, time: "07:30", items: [], text: "", dismissed: true };
  if (s.leagues || s.watchlists) {
    const items = await briefItems(s, since);
    return { date, time: "07:30", items, text: briefText(items), dismissed: false };
  }
  if (row) return { date, time: "07:30", items: row.items || [], text: row.text || "", dismissed: false };
  return { date, time: "07:30", ...(await generateBrief(s, date, since)), dismissed: false };
}

async function generateBrief(s: HubScope, date: string, since: string) {
  const items = await briefItems({ ...s, leagues: null, watchlists: null }, since);
  const text = briefText(items);
  const { error } = await s.db.from("morning_briefs").insert({ organization_id: s.orgId, user_key: s.userKey, date, items, text });
  if (error && !/duplicate/i.test(error.message)) console.error("morning brief insert failed:", error.message);
  return { items, text };
}

export async function dismissBrief(s: HubScope, date: string) {
  const { data: row } = await byOrg(s.db.from("morning_briefs").select("id"), s.orgId).eq("user_key", s.userKey).eq("date", date).maybeSingle();
  if (row) await s.db.from("morning_briefs").update({ dismissed_at: new Date().toISOString() }).eq("id", row.id);
  else await s.db.from("morning_briefs").insert({ organization_id: s.orgId, user_key: s.userKey, date, items: [], text: "", dismissed_at: new Date().toISOString() });
}

/** Job (every 15 min): today's brief for every scout whose local time has passed 07:30. */
export async function briefJob(db: any) {
  const { data: scouts, error } = await db.from("scouts").select("id, organization_id, timezone");
  if (error) throw error;
  let made = 0;
  for (const sc of (scouts || []) as any[]) {
    const tz = sc.timezone || "Europe/Madrid";
    const { date, minutes } = localParts(tz);
    if (minutes < BRIEF_HOUR) continue;
    const s: HubScope = { db, orgId: sc.organization_id || null, scoutId: sc.id, userKey: sc.id, leagues: null, watchlists: null, full: false };
    const { data: row } = await byOrg(db.from("morning_briefs").select("id"), s.orgId).eq("user_key", s.userKey).eq("date", date).maybeSingle();
    if (row) continue;
    const at = briefInstant(tz, date);
    await generateBrief(s, date, new Date(at.getTime() - 864e5).toISOString());
    made++;
  }
  return { scouts: scouts?.length || 0, generated: made };
}
