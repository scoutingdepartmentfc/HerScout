import { byOrg } from "@/lib/orgScope";
import { HubScope, myLeagues, scopedLeagues, teamsById, teamLabel } from "@/lib/hub/server";
import { getPrefs, setPrefs } from "@/lib/hub/prefs";
import { leagueCode } from "@/lib/hub/logic";
import { aliasIndex } from "@/lib/hub/newsServer";
import { matchEntities, namedLeagues } from "@/lib/hub/newsLogic";
import { channelIdFromPage, isLiveTitle, duplicateIds, feedUrl, FeedVideo, fmtDuration, isoDuration, matchForNamedLeague, matchForVideo, watchCountries, MatchRow, parseChannelUrl, parseYoutubeFeed, scoreFromTitle, videoKind } from "@/lib/hub/videoLogic";

/**
 * The Hub › Highlights (SPEC_HUB §7). Free YouTube RSS feeds per channel (no quota); the Data API
 * (YOUTUBE_API_KEY) only for durations and resolving @handles when the channel page can't be read.
 * Channel order and on/off are per user (user_view_prefs 'hub.video'), so the "one video per match"
 * rule is applied when reading, with each user's order.
 */

const DAY = 864e5;
const MIN_GAP_MS = 25 * 60 * 1000;
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

async function get(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return await r.text();
}

async function durations(ids: string[]): Promise<Map<string, number>> {
  const key = process.env.YOUTUBE_API_KEY;
  const out = new Map<string, number>();
  if (!key) return out;
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${ids.slice(i, i + 50).join(",")}&key=${key}`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const j = await r.json();
      for (const v of j.items || []) {
        const d = isoDuration(v.contentDetails?.duration);
        if (d != null) out.set(v.id, d);
      }
    } catch {}
  }
  return out;
}

/** Country the Hub is watched from: videos blocked there are not shown. */
const COUNTRY = (process.env.HUB_VIDEO_COUNTRY || "ES").toUpperCase();

/**
 * Can the video be played inside the Hub? False when its owner forbids embedding (oEmbed answers 401/403) or
 * blocks our country (Sky Germany: DE, AT, CH…). Any other failure counts as playable.
 */
async function playable(youtubeId: string): Promise<boolean> {
  const url = `https://www.youtube.com/watch?v=${youtubeId}`;
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (r.status === 401 || r.status === 403) return false;
    const countries = watchCountries(await get(url));
    return !countries || countries.includes(COUNTRY);
  } catch {
    return true;
  }
}

// ───────────────────────────── Ingestion job ─────────────────────────────

export interface VideoReport {
  channel: string;
  fetched: number;
  added: number;
  error: string | null;
  skipped?: string;
}

export async function ingestVideos(db: any, opts: { force?: boolean; youtubeIds?: string[] } = {}): Promise<VideoReport[]> {
  // Every channel is read (a user may turn on one that is off by default); the reads apply each user's switches
  let q = db.from("video_channels").select("*");
  if (opts.youtubeIds?.length) q = q.in("youtube_channel_id", opts.youtubeIds);
  const { data: rows, error } = await q;
  if (error) throw error;
  const byYt = new Map<string, any[]>();
  for (const r of (rows || []) as any[]) byYt.set(r.youtube_channel_id, [...(byYt.get(r.youtube_channel_id) || []), r]);
  const reports: VideoReport[] = [];
  for (const [yt, list] of Array.from(byYt.entries())) {
    const last = Math.max(...list.map((r) => (r.last_fetched_at ? new Date(r.last_fetched_at).getTime() : 0)));
    if (opts.force || Date.now() - last >= MIN_GAP_MS) continue;
    reports.push({ channel: list[0].name, fetched: 0, added: 0, error: null, skipped: "fetched < 25 min ago" });
    byYt.delete(yt);
  }
  if (!byYt.size) return reports; // nothing due: don't build the alias index

  const leagueIds = Array.from(new Set(((rows || []) as any[]).map((r) => r.league_id)));
  const { data: ms } = leagueIds.length
    ? await db
        .from("matches")
        .select("id, competition_id, home_team_id, away_team_id, match_date")
        .in("competition_id", leagueIds)
        .gte("match_date", new Date(Date.now() - 45 * DAY).toISOString())
        .lte("match_date", new Date(Date.now() + DAY).toISOString())
        .limit(5000)
    : { data: [] };
  const matches = (ms || []) as MatchRow[];
  const { idx } = await aliasIndex(db);

  const queue = Array.from(byYt.entries());
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) reports.push(await ingestChannel(db, e[0], e[1], matches, idx));
  };
  await Promise.all([worker(), worker(), worker()]);
  await db.from("video_items").delete().lt("published_at", new Date(Date.now() - 60 * DAY).toISOString());
  return reports;
}

async function ingestChannel(db: any, yt: string, rows: any[], matches: MatchRow[], idx: any): Promise<VideoReport> {
  const name = rows[0].name;
  const rep: VideoReport = { channel: name, fetched: 0, added: 0, error: null };
  let feed: FeedVideo[] = [];
  try {
    feed = parseYoutubeFeed(await get(feedUrl(yt)));
  } catch (e: any) {
    rep.error = e.message || "feed failed";
  }
  await db.from("video_channels").update({ last_fetched_at: new Date().toISOString(), last_error: rep.error }).in("id", rows.map((r) => r.id));
  rep.fetched = feed.length;
  if (!feed.length) return rep;

  const { data: known } = await db.from("video_items").select("youtube_id").in("youtube_id", feed.map((f) => f.youtubeId));
  const seen = new Set(((known || []) as any[]).map((k) => k.youtube_id));
  // Playlists keep old videos: skip the ones the 60-day retention would delete again
  const oldest = new Date(Date.now() - 59 * DAY).toISOString();
  const fresh = feed.filter((f) => !seen.has(f.youtubeId) && f.publishedAt >= oldest);
  if (!fresh.length) return rep;

  const leagues = new Set(rows.map((r) => r.league_id));
  const plain = rows.find((r) => !r.mixed) || null;
  const isNew = new Set(fresh.map((f) => f.youtubeId));
  const out: any[] = [];
  const unlabelled: any[] = []; // promoted to "highlights" only if the feed has no labelled summary of that match
  const labelled = new Set<string>();
  for (const f of feed) {
    let kind = videoKind(f.title);
    const clubs = new Set(matchEntities(f.title, idx).filter((t) => t.type === "club" && t.confidence >= 0.3).map((t) => t.id));
    const named = new Set(Array.from(namedLeagues(f.title, idx)).filter((id) => leagues.has(id)));
    const m = matchForVideo(clubs, f.publishedAt, matches, leagues) || (kind === "highlights" && named.size ? matchForNamedLeague(clubs, f.publishedAt, matches, named) : null);
    // Mixed broadcasters: only videos of a match of their leagues; others are ignored
    // A match video that is not live, an interview or a press conference is the match summary
    // ("Lazio-Juventus 1-5 | Tripletta di Sarriegi…"), whatever the language
    if (m && kind === "highlights") labelled.add(m.id);
    const promote = !!m && kind === "other" && !isLiveTitle(f.title);
    // A broadcaster also uploads goal clips during the match: not before it can have ended
    const ended = !plain && !!m && new Date(f.publishedAt).getTime() - new Date(m.match_date).getTime() >= 105 * 60e3;
    if (promote && plain) kind = "highlights";
    if (!isNew.has(f.youtubeId)) continue;
    const row = m ? rows.find((r) => r.league_id === m.competition_id) || rows[0] : plain;
    if (!row) continue;
    const item = {
      youtube_id: f.youtubeId,
      channel_id: row.id,
      title: f.title.slice(0, 500),
      published_at: f.publishedAt,
      thumbnail_url: f.thumbnailUrl,
      kind,
      league_id: m?.competition_id || row.league_id,
      home_club_id: m?.home_team_id || null,
      away_club_id: m?.away_team_id || null,
      match_id: m?.id || null,
      hidden_as_duplicate: false,
    };
    out.push(item);
    if (promote && !plain && ended) unlabelled.push(item);
  }
  if (!out.length) return rep;
  for (const o of unlabelled) if (!labelled.has(o.match_id)) o.kind = "highlights";
  // hidden_as_duplicate = not shown: here, videos that can't be played in the Hub
  const toCheck = out.filter((o) => o.kind === "highlights");
  for (let i = 0; i < toCheck.length; i += 5)
    await Promise.all(toCheck.slice(i, i + 5).map(async (o) => (o.hidden_as_duplicate = !(await playable(o.youtube_id)))));
  const dur = await durations(out.map((o) => o.youtube_id));
  for (const o of out) o.duration_s = dur.get(o.youtube_id) ?? null;
  const { data: ins, error } = await db.from("video_items").upsert(out, { onConflict: "youtube_id", ignoreDuplicates: true }).select("id");
  if (error) rep.error = error.message;
  rep.added = ins?.length || 0;
  return rep;
}

// ───────────────────────────── Channels (per-user order and switches) ─────────────────────────────

interface VideoPrefs {
  channelOrder?: Record<string, string[]>; // league id → channel row ids, preferred first
  channelOn?: Record<string, boolean>;
  league?: string[] | null;
  teams?: { id: string; name: string }[];
  kinds?: string[];
  tileLeague?: string | null;
}

async function channelsFor(s: HubScope, prefs: VideoPrefs) {
  const { data, error } = await s.db
    .from("video_channels")
    .select("id, organization_id, league_id, youtube_channel_id, name, url, priority, enabled, mixed, last_fetched_at, last_error")
    .or(s.orgId ? `organization_id.is.null,organization_id.eq.${s.orgId}` : "organization_id.is.null");
  if (error) return [];
  const rows = (data || []) as any[];
  return rows.map((r) => {
    const order = prefs.channelOrder?.[r.league_id];
    const pos = order ? order.indexOf(r.id) : -1;
    return { ...r, rank: pos >= 0 ? pos + 1 : 100 + r.priority, on: prefs.channelOn?.[r.id] ?? r.enabled };
  });
}

async function leagueNames(s: HubScope, ids: string[]) {
  const mine = new Map((await myLeagues(s.db, s.orgId)).map((l) => [l.id, l]));
  const missing = ids.filter((id) => !mine.has(id));
  const { data } = missing.length ? await s.db.from("competitions").select("id, name").in("id", missing) : { data: [] };
  const out = new Map<string, { name: string; code: string }>();
  for (const id of ids) {
    const m = mine.get(id);
    if (m) out.set(id, { name: m.name, code: m.code });
  }
  for (const c of (data || []) as any[]) out.set(c.id, { name: c.name, code: /women.s champions league/i.test(c.name) ? "UWCL" : leagueCode(c.name) });
  return out;
}

export interface VideoQuery {
  league: string[] | null;
  teams: string[];
  kinds: string[];
  q: string;
  limit: number;
}

export async function videosFeed(s: HubScope, vq: VideoQuery) {
  const prefs = (await getPrefs(s, "hub.video")) as VideoPrefs;
  const channels = await channelsFor(s, prefs);
  const on = channels.filter((c) => c.on);
  const chBy = new Map(channels.map((c) => [c.id, c]));
  const names = await leagueNames(s, Array.from(new Set(channels.map((c) => c.league_id))));
  const empty = { items: [], channels: [], leagues: [], newToday: 0 };
  if (!channels.length) return empty;

  let q = s.db
    .from("video_items")
    .select("id, youtube_id, channel_id, title, published_at, duration_s, thumbnail_url, kind, league_id, home_club_id, away_club_id, match_id")
    .in("channel_id", on.length ? on.map((c) => c.id) : ["00000000-0000-0000-0000-000000000000"])
    .eq("hidden_as_duplicate", false)
    .gte("published_at", new Date(Date.now() - 30 * DAY).toISOString())
    .order("published_at", { ascending: false })
    .limit(400);
  if (vq.kinds.length) q = q.in("kind", vq.kinds);
  const { data } = await q;
  let items = (data || []) as any[];

  // One video per match: the user's first channel for that league
  const hide = duplicateIds(items.map((v) => ({ id: v.id, matchId: v.match_id, priority: chBy.get(v.channel_id)?.rank ?? 999, publishedAt: v.published_at, kind: v.kind })));
  items = items.filter((v) => !hide.has(v.id));
  // A league picked in the tile or the view wins over the global filter
  if (s.leagues && !vq.league?.length) {
    const set = new Set((await scopedLeagues(s)).map((l) => l.id));
    // A cup match counts for the leagues of its clubs (Bayern–Barcelona in the UWCL: Frauen-Bundesliga and Liga F)
    const clubs = await teamsById(s.db, items.filter((v) => !set.has(v.league_id)).flatMap((v) => [v.home_club_id, v.away_club_id]));
    items = items.filter((v) => set.has(v.league_id) || [v.home_club_id, v.away_club_id].some((id) => set.has(clubs.get(id)?.competition_id)));
  }
  if (vq.league?.length) {
    const set = new Set(vq.league);
    items = items.filter((v) => set.has(v.league_id));
  }
  if (vq.teams.length) {
    const set = new Set(vq.teams);
    items = items.filter((v) => set.has(v.home_club_id) || set.has(v.away_club_id));
  }
  if (vq.q.trim()) {
    const n = vq.q.trim().toLowerCase();
    items = items.filter((v) => v.title.toLowerCase().includes(n));
  }
  const leagueCounts = new Map<string, number>();
  for (const v of items) leagueCounts.set(v.league_id, (leagueCounts.get(v.league_id) || 0) + 1);
  const page = items.slice(0, vq.limit);

  const matchIds = page.map((v) => v.match_id).filter(Boolean);
  const { data: ms } = matchIds.length ? await s.db.from("matches").select("id, week, home_score, away_score, status").in("id", matchIds) : { data: [] };
  const mBy = new Map(((ms || []) as any[]).map((m) => [m.id, m]));
  const teams = await teamsById(s.db, page.flatMap((v) => [v.home_club_id, v.away_club_id]));
  const since = new Date(Date.now() - DAY).toISOString();

  const grouped = new Map<string, any[]>();
  for (const c of channels) grouped.set(c.league_id, [...(grouped.get(c.league_id) || []), c]);

  return {
    items: page.map((v) => {
      const m = v.match_id ? mBy.get(v.match_id) : null;
      const home = v.home_club_id ? teamLabel(teams.get(v.home_club_id)) : null;
      const away = v.away_club_id ? teamLabel(teams.get(v.away_club_id)) : null;
      // Final score from our data once played; otherwise the one in the title (data can lag behind the upload)
      const sc = m && m.status === "Played" && m.home_score != null && m.away_score != null ? [m.home_score, m.away_score] : scoreFromTitle(v.title);
      return {
        id: v.id,
        youtubeId: v.youtube_id,
        title: v.title,
        label: home && away ? (sc ? `${home} ${sc[0]}–${sc[1]} ${away}` : `${home} – ${away}`) : null,
        league: { id: v.league_id, code: names.get(v.league_id)?.code || "" },
        matchday: m?.week ? `MD${m.week}` : null,
        publishedAt: v.published_at,
        duration: fmtDuration(v.duration_s),
        thumbnailUrl: v.thumbnail_url || `https://i.ytimg.com/vi/${v.youtube_id}/hqdefault.jpg`,
        kind: v.kind,
        channel: chBy.get(v.channel_id)?.name || "",
      };
    }),
    newToday: items.filter((v) => v.published_at >= since).length,
    leagues: Array.from(leagueCounts.entries()).map(([id, count]) => ({ id, count, code: names.get(id)?.code || "", name: names.get(id)?.name || "" })),
    channels: Array.from(grouped.entries())
      .map(([leagueId, list]) => ({
        league: { id: leagueId, code: names.get(leagueId)?.code || "", name: names.get(leagueId)?.name || "" },
        channels: list
          .sort((a, b) => a.rank - b.rank)
          .map((c) => ({ id: c.id, name: c.name, url: c.url, on: c.on, mixed: c.mixed, own: !!c.organization_id, lastError: c.last_error })),
      }))
      .sort((a, b) => a.league.code.localeCompare(b.league.code)),
  };
}

/** ↑↓: move a channel within its league for this user. */
export async function moveChannel(s: HubScope, channelId: string, dir: -1 | 1) {
  const prefs = (await getPrefs(s, "hub.video")) as VideoPrefs;
  const channels = await channelsFor(s, prefs);
  const me = channels.find((c) => c.id === channelId);
  if (!me) throw new Error("Channel not found");
  const list = channels.filter((c) => c.league_id === me.league_id).sort((a, b) => a.rank - b.rank);
  const i = list.findIndex((c) => c.id === channelId);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await setPrefs(s, "hub.video", { channelOrder: { ...(prefs.channelOrder || {}), [me.league_id]: list.map((c) => c.id) } });
}

export async function switchChannel(s: HubScope, channelId: string, on: boolean) {
  const prefs = (await getPrefs(s, "hub.video")) as VideoPrefs;
  await setPrefs(s, "hub.video", { channelOn: { ...(prefs.channelOn || {}), [channelId]: on } });
}

/** + Add channel (YouTube URL) for a league: the channel id comes from the URL, the channel page, or the Data API. */
export async function addChannel(s: HubScope, url: string, leagueId: string) {
  const parsed = parseChannelUrl(url);
  if (!parsed) throw new Error("Paste a YouTube channel URL (youtube.com/@name or /channel/UC…)");
  let channelId = parsed.channelId || null;
  let name: string | null = null;
  const page = channelId ? `https://www.youtube.com/channel/${channelId}` : `https://www.youtube.com/@${encodeURIComponent(parsed.handle!)}`;
  try {
    const r = channelIdFromPage(await get(page));
    if (r) {
      channelId = channelId || r.channelId;
      name = r.name;
    }
  } catch {}
  if (!channelId && process.env.YOUTUBE_API_KEY) {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=snippet&forHandle=${encodeURIComponent(parsed.handle!)}&key=${process.env.YOUTUBE_API_KEY}`).then((x) => x.json()).catch(() => null);
    channelId = r?.items?.[0]?.id || null;
    name = r?.items?.[0]?.snippet?.title || null;
  }
  if (!channelId) throw new Error("Channel not found");
  const feed = parseYoutubeFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`).catch(() => ""));
  if (!feed.length) throw new Error("That channel has no public videos");
  const { data: comp } = await s.db.from("competitions").select("id").eq("id", leagueId).maybeSingle();
  if (!comp) throw new Error("Pick a league");
  const { data: same } = await byOrg(s.db.from("video_channels").select("priority").eq("league_id", leagueId), s.orgId);
  const { data: shared } = await s.db.from("video_channels").select("priority").eq("league_id", leagueId).is("organization_id", null);
  const priority = Math.max(0, ...[...((same || []) as any[]), ...((shared || []) as any[])].map((r) => r.priority)) + 1;
  const { data, error } = await s.db
    .from("video_channels")
    .insert({ organization_id: s.orgId, league_id: leagueId, youtube_channel_id: channelId, name: (name || parsed.handle || channelId).slice(0, 120), url: page, priority, enabled: true, mixed: true })
    .select("id")
    .single();
  if (error) throw new Error(/duplicate/i.test(error.message) ? "That channel is already in this league" : error.message);
  await ingestVideos(s.db, { force: true, youtubeIds: [channelId] }).catch(() => {});
  return data;
}
