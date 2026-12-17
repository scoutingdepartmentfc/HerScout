/**
 * The Hub › Highlights (SPEC_HUB §7): YouTube feed parsing, video kind, match matching and de-duplication.
 * Pure functions with no imports so `node --test` runs them directly.
 */

export interface FeedVideo {
  youtubeId: string;
  title: string;
  publishedAt: string;
  thumbnailUrl: string | null;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
const dec = (s: string) => s.replace(/&(#?\w+);/g, (m, n) => ENT[n] ?? (n.startsWith("#") ? String.fromCodePoint(Number(n.slice(1))) : m));

/** Entries of https://www.youtube.com/feeds/videos.xml?channel_id=UC… (last 15 uploads). */
export function parseYoutubeFeed(xml: string): FeedVideo[] {
  const out: FeedVideo[] = [];
  for (const b of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const id = b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title = b.match(/<title>([^<]*)<\/title>/)?.[1];
    const pub = b.match(/<published>([^<]+)<\/published>/)?.[1];
    if (!id || !title || !pub) continue;
    const thumb = b.match(/<media:thumbnail url="([^"]+)"/)?.[1] || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    out.push({ youtubeId: id, title: dec(title).trim(), publishedAt: new Date(pub).toISOString(), thumbnailUrl: thumb });
  }
  return out;
}

/** UC… id from a channel URL, or the @handle to resolve. */
export function parseChannelUrl(input: string): { channelId?: string; handle?: string } | null {
  const s = input.trim();
  const uc = s.match(/(UC[0-9A-Za-z_-]{22})/);
  if (uc) return { channelId: uc[1] };
  const h = s.match(/(?:youtube\.com\/)?@([\w.\-%]+)/i);
  if (h) return { handle: decodeURIComponent(h[1]) };
  return null;
}

/** Canonical channel id of a channel page (avoids the other channels a page links to). */
export function channelIdFromPage(html: string): { channelId: string; name: string | null } | null {
  const id = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[0-9A-Za-z_-]{22})"/)?.[1] || html.match(/"externalId":"(UC[0-9A-Za-z_-]{22})"/)?.[1];
  if (!id) return null;
  const name = html.match(/<meta property="og:title" content="([^"]*)"/)?.[1];
  return { channelId: id, name: name ? dec(name) : null };
}

// ───────────────────────────── Kind (§7: highlights keywords in many languages) ─────────────────────────────

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const HIGHLIGHTS = /\b(highlights?|resumen|resumo|melhores momentos|resume|le resume|sintesi|gli highlights|hojdpunkter|hoydepunkter|hojdepunkter|zusammenfassung|samenvatting|samenvatting|skroty|skrot|goles|all goals|extended highlights)\b/;
const PRESS = /\b(press conference|pre-match press|post-match press|rueda de prensa|conference de presse|pressekonferenz|conferenza stampa|presskonferens)\b/;
const INTERVIEW = /\b(interview|entrevista|reaction|reacts|post-match|postmatch|flash|intervista|interview d|declaraciones|speaks|mixed zone|zona mixta)\b/;
const LIVE = /(^|\W)(live|en direct|en directo|en vivo|re-live|relive|replay|en replay|full match|partido completo|match complet|partita integrale|livestream|stream)(\W|$)/;

export const isLiveTitle = (title: string) => LIVE.test(norm(title));

export type VideoKind = "highlights" | "interview" | "press" | "other";

export function videoKind(title: string): VideoKind {
  const t = norm(title);
  if (LIVE.test(t) && !HIGHLIGHTS.test(t)) return "other";
  if (PRESS.test(t)) return "press";
  if (HIGHLIGHTS.test(t)) return "highlights";
  if (INTERVIEW.test(t)) return "interview";
  return "other";
}

/** "Real Madrid 8 - 0 Madrid CFF" / "(8-0)" → [8, 0] (in title order). Ignores seasons ("2026-27") and dates. */
export function scoreFromTitle(title: string): [number, number] | null {
  const m = title.match(/(?:^|[\s(])(\d{1,2})\s*[-–:]\s*(\d{1,2})(?=[\s)|,]|$)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

// ───────────────────────────── Video → match ─────────────────────────────

export interface MatchRow {
  id: string;
  competition_id: string;
  home_team_id: string;
  away_team_id: string;
  match_date: string;
}

/**
 * The match a video is about: both clubs named in the title (any order) and played within 3 days
 * before the upload (or up to 6 h after it, for "kick-off" times stored late). Closest in time wins.
 */
export function matchForVideo(clubIds: Set<string>, publishedAt: string, matches: MatchRow[], leagueIds?: Set<string>): MatchRow | null {
  if (clubIds.size < 2) return null;
  const pub = new Date(publishedAt).getTime();
  let best: MatchRow | null = null;
  let bestGap = Infinity;
  for (const m of matches) {
    if (leagueIds && !leagueIds.has(m.competition_id)) continue;
    if (!clubIds.has(m.home_team_id) || !clubIds.has(m.away_team_id)) continue;
    const t = new Date(m.match_date).getTime();
    const gap = pub - t;
    if (gap < -6 * 3600e3 || gap > 3 * 864e5) continue;
    if (Math.abs(gap) < bestGap) {
      best = m;
      bestGap = Math.abs(gap);
    }
  }
  return best;
}

/**
 * Match of a summary that names its competition but only one club ("BIZARRE GOAL helps PSG book knockout
 * spot | UEFA Women's Champions League Highlights"): the only match of the named clubs in that competition
 * within the 36 h before the upload. Null when there is none or more than one.
 */
export function matchForNamedLeague(clubIds: Set<string>, publishedAt: string, matches: MatchRow[], leagueIds: Set<string>): MatchRow | null {
  const pub = new Date(publishedAt).getTime();
  const hits = matches.filter((m) => {
    const gap = pub - new Date(m.match_date).getTime();
    return leagueIds.has(m.competition_id) && gap >= 0 && gap <= 36 * 3600e3 && (clubIds.has(m.home_team_id) || clubIds.has(m.away_team_id));
  });
  return hits.length === 1 ? hits[0] : null;
}

/** Countries of a watch page's "availableCountries"; null when the page doesn't say (then don't judge). */
export function watchCountries(html: string): string[] | null {
  const m = html.match(/"availableCountries":\[([^\]]*)\]/);
  return m ? m[1].replace(/["\s]/g, "").split(",").filter(Boolean) : null;
}

/** Feed of a channel (UC…) or of a playlist (PL…), for broadcasters that keep one list per competition. */
export const feedUrl = (id: string) => `https://www.youtube.com/feeds/videos.xml?${id.startsWith("PL") ? "playlist_id" : "channel_id"}=${id}`;

export interface DedupVideo {
  id: string;
  matchId: string | null;
  priority: number;
  publishedAt: string;
  kind: VideoKind;
}

/**
 * Same match on several channels → keep only the highlights from the highest-priority channel
 * (lowest number; on a tie the earliest upload). Returns the ids to hide.
 */
export function duplicateIds(videos: DedupVideo[]): Set<string> {
  const best = new Map<string, DedupVideo>();
  for (const v of videos) {
    if (!v.matchId || v.kind !== "highlights") continue;
    const b = best.get(v.matchId);
    if (!b || v.priority < b.priority || (v.priority === b.priority && v.publishedAt < b.publishedAt)) best.set(v.matchId, v);
  }
  const hide = new Set<string>();
  for (const v of videos) if (v.matchId && v.kind === "highlights" && best.get(v.matchId)!.id !== v.id) hide.add(v.id);
  return hide;
}

/** ISO 8601 duration (PT1H2M3S) → seconds. */
export function isoDuration(s: string | null | undefined): number | null {
  const m = (s || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  return Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
}

export function fmtDuration(sec: number | null | undefined): string | null {
  if (sec == null) return null;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
