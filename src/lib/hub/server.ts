import { supabaseAdmin } from "@/lib/supabase";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { getSdLeagues } from "@/lib/sdNames";
import { isMissingTable } from "@/lib/movesServer";
import { leagueCode, localDayRange, weightsFrom, MustWatchWeights } from "@/lib/hub/logic";

/**
 * The Hub (SPEC_HUB): request scope and shared reads (my leagues, visible watchlist targets, standings…).
 * Identity = the "Viewing as" scout (x-scout-id); user_key 'anon' when nobody is selected.
 */
export interface HubScope {
  db: any;
  orgId: string | null;
  scoutId: string | null;
  userKey: string;
  /** Global filters (§1): null = All */
  leagues: string[] | null;
  watchlists: string[] | null;
  full: boolean;
}

export function hubScope(req: Request): HubScope {
  const url = new URL(req.url);
  const list = (k: string) => {
    const v = (url.searchParams.get(k) || "").split(",").map((s) => s.trim()).filter(Boolean);
    return v.length ? v : null;
  };
  const scoutId = scoutOf(req);
  return {
    db: supabaseAdmin as any,
    orgId: orgOf(req),
    scoutId,
    userKey: scoutId || "anon",
    leagues: list("lg"),
    watchlists: list("wl"),
    full: url.searchParams.get("full") === "1",
  };
}

export { isMissingTable };

// ───────────────────────────── Leagues ─────────────────────────────

export interface HubLeague {
  id: string; // Opta competition id
  name: string;
  code: string;
  country: string | null;
  tier: string | null; // L1–L5
}

let leaguesCache: { at: number; key: string; rows: HubLeague[] } | null = null;

/**
 * "My leagues": the domestic leagues enabled in /admin (sd_leagues with an Opta id); for a club workspace,
 * only the ones it has contracted (organization_leagues), when it has any.
 */
export async function myLeagues(db: any, orgId: string | null): Promise<HubLeague[]> {
  const key = orgId || "default";
  if (leaguesCache && leaguesCache.key === key && Date.now() - leaguesCache.at < 5 * 60 * 1000) return leaguesCache.rows;
  const [sd, enabledRes, orgRes] = await Promise.all([
    getSdLeagues(),
    db.from("sd_leagues").select("opta_competition_id, enabled, level").eq("enabled", true).not("opta_competition_id", "is", null),
    orgId ? db.from("organization_leagues").select("competition_id").eq("organization_id", orgId) : Promise.resolve({ data: [] }),
  ]);
  // Leagues only: no national teams, youth tournaments, qualifiers or friendlies (club cups such as UWCL stay)
  const isLeague = (level: string) => !/\bnational|youth|qualif|friendl/i.test(level || "");
  let ids = Array.from(new Set(((enabledRes.data || []) as any[]).filter((l) => isLeague(l.level)).map((l) => l.opta_competition_id))) as string[];
  const contracted = ((orgRes.data || []) as any[]).map((r) => r.competition_id);
  if (contracted.length) ids = ids.filter((id) => contracted.includes(id));
  const { data: comps } = ids.length ? await db.from("competitions").select("id, name, country, tier").in("id", ids) : { data: [] };
  const rows: HubLeague[] = ((comps || []) as any[]).map((c) => {
    const s = sd.get(c.id);
    const name = s?.name || c.name;
    return { id: c.id, name, code: leagueCode(name), country: s?.country || c.country || null, tier: c.tier || null };
  });
  rows.sort((a, b) => (a.tier || "L9").localeCompare(b.tier || "L9") || a.name.localeCompare(b.name));
  // Same code in two countries (WSL England / Switzerland): add the country
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.code, (seen.get(r.code) || 0) + 1);
  for (const r of rows) if ((seen.get(r.code) || 0) > 1 && r.country) r.code = `${r.code} ${r.country.slice(0, 3).toUpperCase()}`;
  leaguesCache = { at: Date.now(), key, rows };
  return rows;
}

/** League ids after the global filter. */
export async function scopedLeagues(s: HubScope): Promise<HubLeague[]> {
  const all = await myLeagues(s.db, s.orgId);
  return s.leagues ? all.filter((l) => s.leagues!.includes(l.id)) : all;
}

// ───────────────────────────── Watchlists & targets ─────────────────────────────

export interface WatchTarget {
  itemId: string;
  playerId: string;
  watchlistId: string;
  status: string | null;
  priority: boolean;
}

/** Lists the scout can see (same rule as the bell), after the global "watchlists" filter. */
export async function visibleWatchlists(s: HubScope): Promise<{ id: string; name: string }[]> {
  const { data: lists, error } = await byOrg(s.db.from("watchlists").select("id, name, visibility, owner_scout_id, sort_order"), s.orgId).order("sort_order");
  if (error) return [];
  const { data: members } = s.scoutId ? await s.db.from("watchlist_members").select("watchlist_id").eq("scout_id", s.scoutId) : { data: [] };
  const mem = new Set(((members || []) as any[]).map((m) => m.watchlist_id));
  return ((lists || []) as any[])
    .filter((l) => !s.scoutId || !l.owner_scout_id || l.owner_scout_id === s.scoutId || l.visibility === "shared" || mem.has(l.id))
    .map((l) => ({ id: l.id, name: l.name }));
}

/** Players in my (filtered) watchlists, without discarded ones. Priority = status named "Priority". */
export async function watchTargets(s: HubScope): Promise<WatchTarget[]> {
  let lists = await visibleWatchlists(s);
  if (s.watchlists) lists = lists.filter((l) => s.watchlists!.includes(l.id));
  if (!lists.length) return [];
  const [itemsRes, statusRes] = await Promise.all([
    s.db.from("watchlist_players").select("id, player_id, watchlist_id, status_id").in("watchlist_id", lists.map((l) => l.id)).limit(5000),
    byOrg(s.db.from("watchlist_statuses").select("id, name, is_discarded"), s.orgId),
  ]);
  const st = new Map(((statusRes.data || []) as any[]).map((x) => [x.id, x]));
  return ((itemsRes.data || []) as any[])
    .filter((i) => !st.get(i.status_id)?.is_discarded)
    .map((i) => {
      const status = st.get(i.status_id)?.name || null;
      return { itemId: i.id, playerId: i.player_id, watchlistId: i.watchlist_id, status, priority: /^priority$/i.test(status || "") };
    });
}

// ───────────────────────────── Org settings & scouts ─────────────────────────────

export async function orgSettings(s: HubScope): Promise<{ weights: MustWatchWeights; keepLanguages: string[] }> {
  const { data, error } = await byOrg(s.db.from("org_settings").select("mustwatch_weights, news_keep_languages"), s.orgId).maybeSingle();
  if (error || !data) {
    const { data: def } = await s.db.from("org_settings").select("mustwatch_weights, news_keep_languages").is("organization_id", null).maybeSingle();
    return { weights: weightsFrom(def?.mustwatch_weights), keepLanguages: def?.news_keep_languages || ["en", "es"] };
  }
  return { weights: weightsFrom(data.mustwatch_weights), keepLanguages: data.news_keep_languages || ["en", "es"] };
}

export async function scoutProfile(s: HubScope): Promise<{ name: string | null; timezone: string; baseCity: string | null }> {
  if (!s.scoutId) return { name: null, timezone: "Europe/Madrid", baseCity: null };
  const { data, error } = await s.db.from("scouts").select("name, timezone, base_city").eq("id", s.scoutId).maybeSingle();
  if (error) {
    const { data: d2 } = await s.db.from("scouts").select("name").eq("id", s.scoutId).maybeSingle();
    return { name: d2?.name || null, timezone: "Europe/Madrid", baseCity: null };
  }
  return { name: data?.name || null, timezone: data?.timezone || "Europe/Madrid", baseCity: data?.base_city || null };
}

/** Today's UTC range in the user's timezone. */
export async function todayRange(s: HubScope) {
  const p = await scoutProfile(s);
  return { ...localDayRange(p.timezone), timezone: p.timezone };
}

// ───────────────────────────── Shared lookups ─────────────────────────────

/** Season of each league that is current (active, else the latest by start date). */
export async function currentSeasons(db: any, leagueIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!leagueIds.length) return out;
  const { data } = await db.from("seasons").select("id, competition_id, start_date, is_active").in("competition_id", leagueIds);
  const by = new Map<string, any[]>();
  for (const r of (data || []) as any[]) by.set(r.competition_id, [...(by.get(r.competition_id) || []), r]);
  for (const [comp, rows] of Array.from(by.entries())) {
    rows.sort((a, b) => Number(b.is_active) - Number(a.is_active) || String(b.start_date || "").localeCompare(String(a.start_date || "")));
    out.set(comp, rows[0].id);
  }
  return out;
}

/** Played matches of the current season of each league (for standings / top 6). Cached 10 min. */
const resultsCache = new Map<string, { at: number; rows: any[] }>();
export async function seasonResults(db: any, leagueId: string): Promise<any[]> {
  const hit = resultsCache.get(leagueId);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.rows;
  const seasons = await currentSeasons(db, [leagueId]);
  const seasonId = seasons.get(leagueId);
  if (!seasonId) return [];
  const { data } = await db
    .from("matches")
    .select("id, home_team_id, away_team_id, home_score, away_score, week, match_date")
    .eq("competition_id", leagueId)
    .eq("season_id", seasonId)
    .eq("status", "Played")
    .limit(1000);
  const rows = (data || []) as any[];
  resultsCache.set(leagueId, { at: Date.now(), rows });
  return rows;
}

export async function teamsById(db: any, ids: string[]): Promise<Map<string, any>> {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, any>();
  for (let i = 0; i < uniq.length; i += 300) {
    const { data, error } = await db.from("teams").select("id, name, sd_name, badge_url, tier, competition_id").in("id", uniq.slice(i, i + 300));
    if (error) {
      const { data: d2 } = await db.from("teams").select("id, name, badge_url, competition_id").in("id", uniq.slice(i, i + 300));
      for (const t of (d2 || []) as any[]) out.set(t.id, t);
    } else for (const t of (data || []) as any[]) out.set(t.id, t);
  }
  return out;
}

export const teamLabel = (t: any) => t?.sd_name || t?.name || "—";

export async function playersById(db: any, ids: string[], cols = "id, name, match_name, photo_url, current_team_id, contract_expires, primary_position, tm_position_main"): Promise<Map<string, any>> {
  const uniq = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, any>();
  for (let i = 0; i < uniq.length; i += 300) {
    const { data } = await db.from("players").select(cols).in("id", uniq.slice(i, i + 300));
    for (const p of (data || []) as any[]) out.set(p.id, p);
  }
  return out;
}

/** Scout names of the organisation, by id. */
export async function scoutsOf(s: HubScope): Promise<any[]> {
  const { data, error } = await byOrg(s.db.from("scouts").select("id, name, active, base_city"), s.orgId).eq("active", true).order("name");
  if (error) {
    const { data: d2 } = await byOrg(s.db.from("scouts").select("id, name, active"), s.orgId).eq("active", true).order("name");
    return d2 || [];
  }
  return data || [];
}
