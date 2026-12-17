import { byOrg } from "@/lib/orgScope";
import { HubScope, myLeagues, orgSettings, playersById, scopedLeagues, teamLabel, todayRange, watchTargets } from "@/lib/hub/server";
import { getPrefs } from "@/lib/hub/prefs";
import {
  AliasEntry,
  buildAliasIndex,
  canonicalUrl,
  classifyTopic,
  declaredLanguage,
  discoverFeed,
  isFeed,
  isWomenText,
  langTag,
  matchEntities,
  normText,
  parseFeed,
  RawItem,
  robotsAllows,
  scrapeListing,
  shortSummary,
  stripByline,
  TAG_THRESHOLD,
  titleKey,
} from "@/lib/hub/newsLogic";

/**
 * The Hub › News (SPEC_HUB §6): ingestion job (RSS + polite scraping), translation, tagging, and the
 * filtered reads of the tile and the expanded view. Never stores the article: title, ≤ 300-char summary, link.
 */

export const NEWS_UA = "Mozilla/5.0 (compatible; SpondaNewsBot/1.0)";
const MIN_GAP_MS = 14 * 60 * 1000; // ≤ 1 request / 15 min per source
const DAY = 864e5;

// ───────────────────────────── Fetch politely ─────────────────────────────

const robotsCache = new Map<string, { at: number; txt: string }>();

async function allowedByRobots(url: string): Promise<boolean> {
  const u = new URL(url);
  const hit = robotsCache.get(u.host);
  let txt = hit && Date.now() - hit.at < DAY ? hit.txt : null;
  if (txt === null) {
    try {
      const r = await fetch(`${u.protocol}//${u.host}/robots.txt`, { headers: { "User-Agent": NEWS_UA }, signal: AbortSignal.timeout(8000), cache: "no-store" });
      txt = r.ok ? await r.text() : "";
    } catch {
      txt = "";
    }
    robotsCache.set(u.host, { at: Date.now(), txt });
  }
  return robotsAllows(txt, u.pathname + u.search);
}

export async function politeGet(url: string): Promise<string> {
  if (!(await allowedByRobots(url))) throw new Error("Blocked by robots.txt");
  const r = await fetch(url, { headers: { "User-Agent": NEWS_UA, Accept: "application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return await r.text();
}

// ───────────────────────────── Translation (DeepL) ─────────────────────────────

/** DeepL API (Free keys end in ":fx"). Returns null when no key is set or the quota is used up. */
export async function translateToEnglish(texts: string[], sourceLang?: string): Promise<string[] | null> {
  const key = process.env.DEEPL_API_KEY;
  if (!key || !texts.length) return null;
  const host = key.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
  try {
    const r = await fetch(`${host}/v2/translate`, {
      method: "POST",
      headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: texts, target_lang: "EN-GB", ...(sourceLang ? { source_lang: sourceLang.toUpperCase() } : {}) }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return null; // 456 = quota exceeded → the item stays untranslated and is retried later
    const j = await r.json();
    return (j.translations || []).map((t: any) => t.text as string);
  } catch {
    return null;
  }
}

/** Translate title + summary of stored items that still lack the English version (≤ 25 per call). */
export async function translatePending(db: any, items: any[]): Promise<Map<string, { title: string; summary: string | null }>> {
  const out = new Map<string, { title: string; summary: string | null }>();
  const byLang = new Map<string, any[]>();
  for (const it of items.slice(0, 25)) byLang.set(it.lang, [...(byLang.get(it.lang) || []), it]);
  for (const [lang, list] of Array.from(byLang.entries())) {
    const texts = list.flatMap((it) => [it.title, it.summary || ""]);
    const tr = await translateToEnglish(texts, lang);
    if (!tr) continue;
    for (let i = 0; i < list.length; i++) {
      const title = tr[i * 2];
      const summary = list[i].summary ? shortSummary(tr[i * 2 + 1], 380) : null;
      out.set(list[i].id, { title, summary });
      await db.from("news_items").update({ title_en: title, summary_en: summary, topic: classifyTopic(title, summary) }).eq("id", list[i].id);
    }
  }
  return out;
}

// ───────────────────────────── Alias index (players, clubs, leagues) ─────────────────────────────

const LEAGUE_ALIASES: Record<string, string[]> = {
  "LIGA F": ["Liga F", "Liga F Moeve", "Primera División Femenina"],
  WSL: ["WSL", "Women's Super League", "Barclays WSL", "Barclays Women's Super League"],
  "WSL 2": ["WSL 2", "Women's Super League 2", "Barclays WSL 2"],
  D1A: ["Arkema Première Ligue", "Première Ligue", "D1 Arkema"],
  NWSL: ["NWSL", "National Women's Soccer League"],
  FBL: ["Frauen-Bundesliga", "Google Pixel Frauen-Bundesliga"],
  "SERIE A": ["Serie A Femminile", "Serie A Women", "Serie A eBay"],
  DAM: ["Damallsvenskan", "OBOS Damallsvenskan"],
  UWCL: ["Women's Champions League", "UWCL", "Champions League femenina", "Ligue des champions féminine"],
};

let aliasCache: { at: number; idx: Map<string, AliasEntry[]>; clubLeague: Map<string, string> } | null = null;

async function pageAll(q: () => any, max = 40000): Promise<any[]> {
  const out: any[] = [];
  for (let off = 0; off < max; off += 1000) {
    const { data, error } = await q().range(off, off + 999);
    if (error || !data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

export async function aliasIndex(db: any) {
  if (aliasCache && Date.now() - aliasCache.at < 6 * 3600e3) return aliasCache;
  const leagues = await myLeagues(db, null);
  const leagueIds = leagues.map((l) => l.id);
  const teams = leagueIds.length ? await pageAll(() => db.from("teams").select("id, name, competition_id").in("competition_id", leagueIds).order("id")) : [];
  const teamIds = teams.map((t) => t.id);
  const clubLeague = new Map<string, string>(teams.map((t) => [t.id, t.competition_id]));
  const clubName = new Map<string, string>(teams.map((t) => [t.id, normText(t.name)]));
  const entries: AliasEntry[] = [];
  for (const l of leagues) {
    for (const a of [l.name, ...(LEAGUE_ALIASES[l.code.replace(/ [A-Z]{3}$/, "")] || [])]) entries.push({ type: "league", id: l.id, alias: a });
  }
  for (let i = 0; i < teamIds.length; i += 150) {
    const chunk = teamIds.slice(i, i + 150);
    const aliases = await pageAll(() => db.from("club_aliases").select("club_id, alias").in("club_id", chunk).order("club_id"));
    for (const a of aliases) entries.push({ type: "club", id: a.club_id, alias: a.alias, clubId: clubLeague.get(a.club_id) || null, exact: normText(a.alias) === clubName.get(a.club_id) });
    const players = await pageAll(() => db.from("players").select("id, current_team_id").in("current_team_id", chunk).order("id"));
    const team = new Map(players.map((p) => [p.id, p.current_team_id]));
    const ids = players.map((p) => p.id);
    for (let j = 0; j < ids.length; j += 300) {
      const pa = await pageAll(() => db.from("player_aliases").select("player_id, alias").in("player_id", ids.slice(j, j + 300)).order("player_id"));
      for (const a of pa) entries.push({ type: "player", id: a.player_id, alias: a.alias, clubId: team.get(a.player_id) || null });
    }
  }
  aliasCache = { at: Date.now(), idx: buildAliasIndex(entries), clubLeague };
  return aliasCache;
}

// ───────────────────────────── Ingestion job ─────────────────────────────

export interface IngestReport {
  source: string;
  fetched: number;
  added: number;
  error: string | null;
  skipped?: string;
}

/** Scraped sources: regex an article URL must match on the listing page (by host). */
const SCRAPE_PATTERNS: Record<string, string> = {
  "wslfootball.com": "wslfootball\\.com/news/(?!fantasy|index|leagues|highlights|press_release)[a-z0-9]",
  "ligaf.es": "/noticia/",
  "soccerdonna.de": "/news/anzeigen_\\d+\\.html",
};
const patternFor = (url: string) => {
  try {
    return SCRAPE_PATTERNS[new URL(url).hostname.replace(/^www\./, "")] || null;
  } catch {
    return null;
  }
};

async function itemsOf(src: any): Promise<{ items: RawItem[]; lang: string | null }> {
  const doc = await politeGet(src.url);
  if (src.kind === "rss" || isFeed(doc)) return { items: parseFeed(doc), lang: declaredLanguage(doc) };
  return { items: scrapeListing(doc, src.url, patternFor(src.url)), lang: declaredLanguage(doc) };
}

export async function ingestNews(db: any, opts: { force?: boolean; sourceIds?: string[] } = {}): Promise<IngestReport[]> {
  let q = db.from("news_sources").select("*").eq("enabled", true).order("sort_order");
  if (opts.sourceIds?.length) q = q.in("id", opts.sourceIds);
  const { data: sources, error } = await q;
  if (error) throw error;
  const recent = (src: any) => !opts.force && !!src.last_fetched_at && Date.now() - new Date(src.last_fetched_at).getTime() < MIN_GAP_MS;
  const reports: IngestReport[] = ((sources || []) as any[]).filter(recent).map((src) => ({ source: src.name, fetched: 0, added: 0, error: null, skipped: "fetched < 15 min ago" }));
  const queue = ((sources || []) as any[]).filter((src) => !recent(src));
  if (!queue.length) return reports; // nothing due: don't build the alias index
  const { idx, clubLeague } = await aliasIndex(db);
  const worker = async () => {
    for (let src = queue.shift(); src; src = queue.shift()) reports.push(await ingestSource(db, src, idx, clubLeague));
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  // Retention: 60 days; non-women items from mixed sources only 7 days
  await db.from("news_items").delete().lt("published_at", new Date(Date.now() - 60 * DAY).toISOString());
  await db.from("news_items").delete().eq("women_only", false).lt("published_at", new Date(Date.now() - 7 * DAY).toISOString());
  return reports;
}

async function ingestSource(db: any, src: any, idx: Map<string, AliasEntry[]>, clubLeague: Map<string, string>): Promise<IngestReport> {
  const rep: IngestReport = { source: src.name, fetched: 0, added: 0, error: null };
  let raw: RawItem[] = [];
  try {
    const r = await itemsOf(src);
    raw = r.items.slice(0, 40);
  } catch (e: any) {
    rep.error = e.message || "fetch failed";
  }
  await db.from("news_sources").update({ last_fetched_at: new Date().toISOString(), last_error: rep.error }).eq("id", src.id);
  rep.fetched = raw.length;
  if (!raw.length) return rep;

  // New ones only (by URL / canonical URL / same title within 24 h)
  const canon = raw.map((r) => ({ ...r, canonical: canonicalUrl(r.url), key: titleKey(r.title) }));
  const { data: known } = await db.from("news_items").select("url, canonical_url").in("canonical_url", canon.map((c) => c.canonical));
  const { data: knownUrl } = await db.from("news_items").select("url").in("url", canon.map((c) => c.url));
  const seen = new Set([...((known || []) as any[]).flatMap((k) => [k.url, k.canonical_url]), ...((knownUrl || []) as any[]).map((k) => k.url)]);
  const fresh = canon.filter((c) => !seen.has(c.url) && !seen.has(c.canonical));
  if (!fresh.length) return rep;
  const { data: sameTitle } = await db
    .from("news_items")
    .select("title_key")
    .in("title_key", fresh.map((f) => f.key))
    .gte("published_at", new Date(Date.now() - DAY).toISOString());
  const keys = new Set(((sameTitle || []) as any[]).map((r) => r.title_key));
  const batchKeys = new Set<string>();
  const toAdd = fresh.filter((f) => {
    if (keys.has(f.key) || batchKeys.has(f.key)) return false;
    batchKeys.add(f.key);
    return true;
  });

  const lang = (src.language || "en").toLowerCase();
  const translate = !["en", "es"].includes(lang);
  const tr = translate ? await translateToEnglish(toAdd.flatMap((f) => [f.title, f.summary || ""]), lang) : null;
  const rows: any[] = [];
  const tagRows: { url: string; tags: { type: string; id: string; confidence: number }[] }[] = [];
  toAdd.forEach((f, i) => {
    const titleEn = tr ? tr[i * 2] : null;
    const summaryEn = tr && f.summary ? shortSummary(tr[i * 2 + 1], 380) : null;
    const text = `${stripByline(f.title)}. ${f.summary || ""} ${titleEn || ""} ${summaryEn || ""}`;
    const tags = matchEntities(text, idx).filter((t) => t.confidence >= 0.4);
    // club → league (matchEntities puts the club's league id in `id` of the implied league tag)
    const fixed = tags.map((t) => (t.type === "league" && clubLeague.has(t.id) ? { ...t, id: clubLeague.get(t.id)! } : t));
    const women = !src.mixed || isWomenText(text) || fixed.some((t) => t.type === "player" && t.confidence >= TAG_THRESHOLD);
    rows.push({
      source_id: src.id,
      url: f.url,
      canonical_url: f.canonical,
      title: f.title.slice(0, 500),
      summary: f.summary ? f.summary.slice(0, 320) : null,
      title_en: titleEn,
      summary_en: summaryEn,
      lang,
      image_url: f.imageUrl,
      published_at: f.publishedAt && new Date(f.publishedAt).getTime() <= Date.now() + 3600e3 ? f.publishedAt : new Date().toISOString(),
      topic: classifyTopic(titleEn || f.title, summaryEn || f.summary),
      women_only: women,
      title_key: f.key,
    });
    tagRows.push({ url: f.url, tags: dedupeTags(fixed) });
  });
  const { data: inserted, error } = await db.from("news_items").upsert(rows, { onConflict: "url", ignoreDuplicates: true }).select("id, url");
  if (error) {
    rep.error = error.message;
    return rep;
  }
  const idBy = new Map(((inserted || []) as any[]).map((r) => [r.url, r.id]));
  const tags = tagRows.flatMap((t) => (idBy.has(t.url) ? t.tags.map((x) => ({ news_item_id: idBy.get(t.url), entity_type: x.type, entity_id: x.id, confidence: x.confidence })) : []));
  if (tags.length) await db.from("news_tags").upsert(tags, { onConflict: "news_item_id,entity_type,entity_id", ignoreDuplicates: true });
  rep.added = inserted?.length || 0;
  return rep;
}

function dedupeTags(tags: { type: string; id: string; confidence: number }[]) {
  const m = new Map<string, { type: string; id: string; confidence: number }>();
  for (const t of tags) {
    const k = `${t.type}:${t.id}`;
    if (!m.has(k) || m.get(k)!.confidence < t.confidence) m.set(k, t);
  }
  return Array.from(m.values());
}

// ───────────────────────────── Reads (tile + expanded view) ─────────────────────────────

export interface NewsQuery {
  period: "today" | "3d" | "7d" | "30d";
  league: string[] | null; // league chips (null = All my leagues)
  teams: string[];
  topic: "all" | "watchlists" | "transfers" | "contracts" | "injuries" | "national";
  q: string;
  limit: number;
  watchOnly: boolean;
  womenOnly: boolean;
  savedOnly: boolean;
}

export async function newsFeed(s: HubScope, nq: NewsQuery) {
  const [prefs, settings, range, targets] = await Promise.all([getPrefs(s, "hub.news"), orgSettings(s), todayRange(s), watchTargets(s)]);
  const hidden = new Set<string>(Array.isArray(prefs.hiddenSources) ? prefs.hiddenSources : []);
  const keep = new Set(settings.keepLanguages.map((l) => l.toLowerCase()));
  const { data: srcRows, error: srcErr } = await s.db
    .from("news_sources")
    .select("id, organization_id, name, kind, url, language, enabled, sort_order, last_fetched_at, last_error")
    .or(s.orgId ? `organization_id.is.null,organization_id.eq.${s.orgId}` : "organization_id.is.null")
    .order("sort_order");
  if (srcErr) return { items: [], sources: [], counts: {}, leagues: [], keepLanguages: Array.from(keep), newToday: 0, pendingMigration: true };
  const sources = (srcRows || []) as any[];
  const visible = sources.filter((x) => x.enabled && !hidden.has(x.id));
  const srcBy = new Map(sources.map((x) => [x.id, x]));
  const since =
    nq.period === "today" ? range.start : new Date(Date.now() - (nq.period === "3d" ? 3 : nq.period === "7d" ? 7 : 30) * DAY).toISOString();

  let q = s.db
    .from("news_items")
    .select("id, source_id, url, title, summary, title_en, summary_en, lang, image_url, published_at, topic, women_only")
    .in("source_id", visible.map((x) => x.id).length ? visible.map((x) => x.id) : ["00000000-0000-0000-0000-000000000000"])
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(400);
  if (nq.womenOnly) q = q.eq("women_only", true);
  const { data: rows } = await q;
  let items = (rows || []) as any[];

  const ids = items.map((i) => i.id);
  const tags: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await s.db.from("news_tags").select("news_item_id, entity_type, entity_id, confidence").in("news_item_id", ids.slice(i, i + 200)).gte("confidence", TAG_THRESHOLD);
    tags.push(...(data || []));
  }
  const tagsBy = new Map<string, any[]>();
  for (const t of tags) tagsBy.set(t.news_item_id, [...(tagsBy.get(t.news_item_id) || []), t]);
  const watched = new Set(targets.map((t) => t.playerId));
  const scopedIds = new Set((await scopedLeagues(s)).map((l) => l.id));
  const myIds = new Set((await myLeagues(s.db, s.orgId)).map((l) => l.id));
  const has = (it: any, type: string, set: Set<string>) => (tagsBy.get(it.id) || []).some((t) => t.entity_type === type && set.has(t.entity_id));

  // Global league filter of the Hub, then the view's own League / Team chips
  if (s.leagues) items = items.filter((it) => has(it, "league", scopedIds));
  if (nq.league?.length) {
    const set = new Set(nq.league);
    items = items.filter((it) => has(it, "league", set));
  }
  if (nq.teams.length) {
    const set = new Set(nq.teams);
    items = items.filter((it) => has(it, "club", set));
  }
  if (s.watchlists || nq.watchOnly) items = items.filter((it) => has(it, "player", watched));
  if (nq.q.trim()) {
    const needle = nq.q.trim().toLowerCase();
    items = items.filter((it) => `${it.title} ${it.title_en || ""} ${it.summary || ""}`.toLowerCase().includes(needle));
  }
  let saved = new Set<string>();
  {
    const { data } = await s.db.from("news_saves").select("news_item_id").eq("user_key", s.userKey).in("news_item_id", items.map((i) => i.id).slice(0, 400));
    saved = new Set(((data || []) as any[]).map((r) => r.news_item_id));
  }
  if (nq.savedOnly) items = items.filter((it) => saved.has(it.id));

  // Counts before the topic filter
  const counts = {
    all: items.length,
    watchlists: items.filter((it) => has(it, "player", watched)).length,
    transfers: items.filter((it) => it.topic === "transfers").length,
    contracts: items.filter((it) => it.topic === "contracts").length,
    injuries: items.filter((it) => it.topic === "injuries").length,
    national: items.filter((it) => it.topic === "national").length,
  };
  const leagueCounts = new Map<string, number>();
  for (const it of items) for (const t of tagsBy.get(it.id) || []) if (t.entity_type === "league" && myIds.has(t.entity_id)) leagueCounts.set(t.entity_id, (leagueCounts.get(t.entity_id) || 0) + 1);
  if (nq.topic === "watchlists") items = items.filter((it) => has(it, "player", watched));
  else if (nq.topic !== "all") items = items.filter((it) => it.topic === nq.topic);

  // Top stories first for the tile: my watchlist players, then my leagues, then recency
  const scoreOf = (it: any) => {
    const hrs = (Date.now() - new Date(it.published_at).getTime()) / 3600e3;
    return (has(it, "player", watched) ? 12 : 0) + (has(it, "league", myIds) ? 4 : 0) + (it.image_url ? 1 : 0) - hrs / 6;
  };
  const ranked = nq.limit <= 10 ? [...items].sort((a, b) => scoreOf(b) - scoreOf(a)) : items;
  const page = ranked.slice(0, nq.limit);

  // Languages: kept ones as published; the rest in English (translate now what the job could not)
  const needs = page.filter((it) => !keep.has(it.lang) && !it.title_en);
  const late = needs.length ? await translatePending(s.db, needs) : new Map();
  const playerIds = Array.from(new Set(page.flatMap((it) => (tagsBy.get(it.id) || []).filter((t) => t.entity_type === "player").map((t) => t.entity_id))));
  const players = await playersById(s.db, playerIds, "id, name, match_name, photo_url");
  const newToday = (rows || []).filter((r: any) => r.published_at >= range.start).length;

  return {
    items: page.map((it) => {
      const tr = late.get(it.id) || (it.title_en ? { title: it.title_en, summary: it.summary_en } : null);
      const translated = !keep.has(it.lang) && !!tr;
      const src = srcBy.get(it.source_id);
      return {
        id: it.id,
        url: it.url,
        source: { id: src?.id, name: src?.name || "" },
        lang: it.lang,
        langTag: !keep.has(it.lang) ? (translated ? langTag(it.lang) : it.lang.toUpperCase()) : null,
        title: translated ? tr!.title : it.title,
        summary: translated ? tr!.summary : it.summary,
        original: translated ? { title: it.title, summary: it.summary } : null,
        imageUrl: it.image_url,
        publishedAt: it.published_at,
        topic: it.topic,
        saved: saved.has(it.id),
        players: (tagsBy.get(it.id) || [])
          .filter((t) => t.entity_type === "player")
          .sort((a, b) => Number(watched.has(b.entity_id)) - Number(watched.has(a.entity_id)) || b.confidence - a.confidence)
          .slice(0, 3)
          .map((t) => {
            const p = players.get(t.entity_id);
            return { id: t.entity_id, name: p?.match_name || p?.name || "", photoUrl: p?.photo_url || null, watched: watched.has(t.entity_id) };
          })
          .filter((p) => p.name),
      };
    }),
    counts,
    leagues: Array.from(leagueCounts.entries()).map(([id, n]) => ({ id, count: n })),
    sources: sources.map((x) => ({
      id: x.id,
      name: x.name,
      language: x.language,
      kind: x.kind,
      on: x.enabled && !hidden.has(x.id),
      enabled: x.enabled,
      own: !!x.organization_id,
      lastFetchedAt: x.last_fetched_at,
      lastError: x.last_error,
    })),
    keepLanguages: Array.from(keep),
    newToday,
  };
}

/** Club names for the Team chips (+ Add team search). */
export async function searchClubs(s: HubScope, q: string) {
  const leagues = await myLeagues(s.db, s.orgId);
  if (!q.trim() || !leagues.length) return [];
  const { data } = await s.db
    .from("teams")
    .select("id, name, sd_name, badge_url, competition_id")
    .in("competition_id", leagues.map((l) => l.id))
    .or(`name.ilike.%${q.replace(/[%,()]/g, "")}%,sd_name.ilike.%${q.replace(/[%,()]/g, "")}%`)
    .limit(12);
  return ((data || []) as any[]).map((t) => ({ id: t.id, name: teamLabel(t), badgeUrl: t.badge_url }));
}

/** + Add source (RSS / URL): a feed URL, or a page that links one, becomes RSS; any other page is scraped. */
export async function addSource(s: HubScope, url: string, name?: string) {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    throw new Error("Not a valid URL");
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http(s) URLs");
  const doc = await politeGet(u.toString());
  let kind: "rss" | "scrape" = "scrape";
  let finalUrl = u.toString();
  let lang = declaredLanguage(doc);
  if (isFeed(doc)) kind = "rss";
  else {
    const feed = discoverFeed(doc, finalUrl);
    if (feed) {
      try {
        const fdoc = await politeGet(feed);
        if (isFeed(fdoc) && parseFeed(fdoc).length) {
          kind = "rss";
          finalUrl = feed;
          lang = declaredLanguage(fdoc) || lang;
        }
      } catch {}
    }
    if (kind === "scrape" && !scrapeListing(doc, finalUrl).length) throw new Error("No news found on that page");
  }
  const title = name?.trim() || doc.match(/<title>([^<]{2,80})/i)?.[1]?.replace(/\s*[|–-].*$/, "").trim() || u.hostname.replace(/^www\./, "");
  const { data: existing } = await byOrg(s.db.from("news_sources").select("id").eq("url", finalUrl), s.orgId).maybeSingle();
  if (existing) return existing;
  const { data, error } = await s.db
    .from("news_sources")
    .insert({ organization_id: s.orgId, name: title.slice(0, 120), kind, url: finalUrl, language: (lang || "en").slice(0, 5), enabled: true, sort_order: 100 })
    .select("id")
    .single();
  if (error) throw error;
  await ingestNews(s.db, { force: true, sourceIds: [data.id] }).catch(() => {});
  return data;
}
