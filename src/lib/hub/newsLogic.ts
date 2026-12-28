/**
 * The Hub › News (SPEC_HUB §6): feed parsing, polite scraping helpers, de-duplication keys, topic classification
 * and entity matching. Pure functions with no imports so `node --test` runs them directly.
 */

export interface RawItem {
  url: string;
  title: string;
  summary: string | null;
  imageUrl: string | null;
  publishedAt: string | null;
}

// ───────────────────────────── Text helpers ─────────────────────────────

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", ndash: "–", mdash: "—" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** CDATA out, tags out, entities decoded, whitespace collapsed. */
export function cleanText(s: string | null | undefined): string {
  if (!s) return "";
  let t = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  t = decodeEntities(t); // descriptions often carry escaped HTML
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  return decodeEntities(t).replace(/\s+/g, " ").trim();
}

/** Feed description / first sentences, never more than `max` chars (we never store the article). */
export function shortSummary(s: string | null | undefined, max = 300): string | null {
  const t = cleanText(s);
  if (!t) return null;
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > max * 0.5 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : max).trim()}…`;
}

export function normText(s: string | null | undefined): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/gi, "o")
    .replace(/æ/gi, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Canonical URL: https, lower-case host, no www, no tracking params, no fragment, no trailing slash. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.protocol = "https:";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    u.hash = "";
    for (const k of Array.from(u.searchParams.keys())) if (/^(utm_|fbclid|gclid|cmpid|ns_|at_|ito|xtor|mc_)/i.test(k)) u.searchParams.delete(k);
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) u.pathname = u.pathname.replace(/\/+$/, "");
    return u.toString();
  } catch {
    return raw.trim();
  }
}

/** Key for near-identical titles (same story on two feeds within 24 h). */
export function titleKey(title: string): string {
  return normText(title)
    .split(" ")
    .filter((w) => w.length > 2)
    .slice(0, 12)
    .join(" ")
    .slice(0, 200);
}

// ───────────────────────────── RSS / Atom ─────────────────────────────

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i"));
  return m ? m[1] : "";
};
const attr = (block: string, name: string, a: string) => {
  const m = block.match(new RegExp(`<${name}\\b[^>]*\\b${a}=["']([^"']+)["'][^>]*>`, "i"));
  return m ? decodeEntities(m[1]) : null;
};

function firstImage(html: string): string | null {
  const m = decodeEntities(html).match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
  return m ? m[1] : null;
}

/** Items of an RSS 2.0 or Atom document. */
export function parseFeed(xml: string): RawItem[] {
  const out: RawItem[] = [];
  const rss = xml.match(/<item\b[\s\S]*?<\/item>/gi);
  if (rss) {
    for (const b of rss) {
      const url = cleanText(tag(b, "link")) || cleanText(tag(b, "guid"));
      const title = cleanText(tag(b, "title"));
      if (!url || !title || !/^https?:/i.test(url)) continue;
      const desc = tag(b, "description") || tag(b, "content:encoded");
      const img =
        attr(b, "media:content", "url") || attr(b, "media:thumbnail", "url") || (/image/i.test(attr(b, "enclosure", "type") || "image") ? attr(b, "enclosure", "url") : null) || firstImage(desc || tag(b, "content:encoded"));
      const date = cleanText(tag(b, "pubDate")) || cleanText(tag(b, "dc:date"));
      out.push({ url, title, summary: shortSummary(desc), imageUrl: img, publishedAt: toIso(date) });
    }
    return out;
  }
  for (const b of xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || []) {
    const url = attr(b, "link", "href") || cleanText(tag(b, "id"));
    const title = cleanText(tag(b, "title"));
    if (!url || !title) continue;
    const desc = tag(b, "summary") || tag(b, "content") || tag(b, "media:description");
    const img = attr(b, "media:thumbnail", "url") || attr(b, "media:content", "url") || firstImage(desc);
    out.push({ url, title, summary: shortSummary(desc), imageUrl: img, publishedAt: toIso(cleanText(tag(b, "published")) || cleanText(tag(b, "updated"))) });
  }
  return out;
}

/** Language declared by a feed (<language>) or a page (<html lang>). */
export function declaredLanguage(doc: string): string | null {
  const m = doc.match(/<language>\s*([a-z]{2})/i) || doc.match(/<html[^>]+lang=["']([a-z]{2})/i);
  return m ? m[1].toLowerCase() : null;
}

export function isFeed(doc: string): boolean {
  return /<rss\b|<feed\b[^>]*xmlns|<rdf:RDF/i.test(doc.slice(0, 2000));
}

/** RSS/Atom <link rel="alternate"> of a page (first one), resolved against the page URL. */
export function discoverFeed(html: string, pageUrl: string): string | null {
  for (const m of Array.from(html.matchAll(/<link\b[^>]*>/gi))) {
    const l = m[0];
    if (!/rel=["']alternate["']/i.test(l) || !/application\/(rss|atom)\+xml/i.test(l)) continue;
    const href = l.match(/href=["']([^"']+)["']/i)?.[1];
    if (href) return absUrl(decodeEntities(href), pageUrl);
  }
  return null;
}

function toIso(s: string | null | undefined): string | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function absUrl(href: string, base: string): string | null {
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

// ───────────────────────────── Polite scraping (listing page only) ─────────────────────────────

/**
 * Article links of a news listing page: anchors on the same site whose text looks like a headline
 * (≥ 20 chars) and, when given, whose URL matches `pattern`. Image from inside the anchor block.
 * Only the listing page is read (one request per source and run); articles are never fetched.
 */
const MONTHS = ["jan|ene|janv", "feb|fev|fév", "mar|mär", "apr|abr|avr", "may|mai", "jun|juin", "jul|juil", "aug|ago|aoû|aou", "sep", "oct|okt", "nov", "dec|dic|dez|déc"].map((m) => new RegExp(`^(${m})`, "i"));

/** First date of a news card: <time datetime>, 17/12/2026 or "13 DIC 2026" (day only = 09:00 UTC). */
export function cardDate(html: string): string | null {
  const iso = html.match(/datetime=["'](20\d\d-\d\d-\d\d[^"']*)["']/i)?.[1];
  if (iso && !isNaN(new Date(iso).getTime())) return new Date(iso).toISOString();
  const text = cleanText(html);
  const n = text.match(/\b(\d{1,2})[./](\d{1,2})[./](20\d\d)\b/);
  if (n) return new Date(Date.UTC(Number(n[3]), Number(n[2]) - 1, Number(n[1]), 9)).toISOString();
  for (const w of Array.from(text.matchAll(/\b(\d{1,2})\.? (?:de )?([a-zà-ÿ]{3,12})\.?,? (?:de )?(20\d\d)\b/gi))) {
    const month = MONTHS.findIndex((re) => re.test(w[2]));
    if (month >= 0) return new Date(Date.UTC(Number(w[3]), month, Number(w[1]), 9)).toISOString();
  }
  return null;
}

export function scrapeListing(html: string, pageUrl: string, pattern?: string | null, max = 15): RawItem[] {
  const host = (() => {
    try {
      return new URL(pageUrl).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const re = pattern ? new RegExp(pattern, "i") : null;
  const by = new Map<string, RawItem>();
  for (const m of Array.from(html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi))) {
    const href = m[1].match(/href=["']([^"'#]+)["']/i)?.[1];
    if (!href) continue;
    const url = absUrl(decodeEntities(href), pageUrl);
    if (!url) continue;
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== host || u.pathname.split("/").filter(Boolean).length < 2) continue;
    if (re && !re.test(url)) continue;
    const titleAttr = m[1].match(/title=["']([^"']{20,})["']/i)?.[1];
    // Headline: a heading or "title" element inside the card, else the whole anchor text
    const heading =
      m[2].match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1] ||
      m[2].match(/<(?:span|div|p)[^>]*class=["'][^"']*(?:title|headline|heading)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|p)>/i)?.[1];
    const text = cleanText(heading || "") || cleanText(m[2]) || cleanText(titleAttr || "");
    // Date inside the link, else in the rest of its <article> (ligaf.es prints it next to the headline)
    const end = (m.index || 0) + m[0].length;
    const close = html.indexOf("</article>", end);
    const open = html.indexOf("<article", end);
    const date = cardDate(m[2]) || (close > 0 && (open < 0 || close < open) ? cardDate(html.slice(end, close)) : null);
    const img = firstImage(m[2]);
    const prev = by.get(url);
    if (prev) {
      if (!prev.imageUrl && img) prev.imageUrl = absUrl(img, pageUrl);
      if (text.length > prev.title.length && text.length <= 220) prev.title = text;
      continue;
    }
    if (text.length < 20 && !img) continue;
    by.set(url, { url, title: text.length <= 220 ? text : `${text.slice(0, 200)}…`, summary: null, imageUrl: img ? absUrl(img, pageUrl) : null, publishedAt: date });
  }
  return Array.from(by.values())
    .filter((i) => i.title.length >= 20)
    .slice(0, max);
}

/** robots.txt rules for our user agent (or *): is `path` allowed? Longest match wins (Allow beats Disallow on a tie). */
export function robotsAllows(robots: string, path: string, agent = "spondanewsbot"): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === "allow" || key === "disallow") && val) cur.rules.push({ allow: key === "allow", path: val });
      if (cur && key === "disallow" && !val) cur.rules.push({ allow: true, path: "/" });
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && agent.includes(a))) || groups.find((g) => g.agents.includes("*"));
  if (!mine) return true;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of mine.rules) {
    const rx = new RegExp(`^${r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`);
    if (rx.test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length };
  }
  return best ? best.allow : true;
}

// ───────────────────────────── Topics (§6, EN + ES, other languages as fallback) ─────────────────────────────

export type Topic = "transfers" | "contracts" | "injuries" | "national" | "other";

const TOPIC_WORDS: Record<Exclude<Topic, "other">, RegExp> = {
  contracts: /\b(through 20\d\d|until 20\d\d|hasta 20\d\d|contract|contracts|extend|extends|extended|extension|renew|renews|renewed|renewal|new deal|signs? (a )?new|renueva|renovacion|renovado|renovar|contrato|amplia|ampliado|prolonge|prolongation|verlangert|vertrag)\b/,
  transfers: /\b(transfer|transfers|sign|signs|signing|signed|joins|joined|loan|loaned|move|moves|completes|swoop|bid|fichaje|ficha|fichado|ficho|firma|cedida|cesion|traspaso|incorpora|refuerzo|recrue|recrute|transfert|signe|wechselt|wechsel|verpflichtet|leihe)\b/,
  injuries: /\b(injury|injuries|injured|ruled out|sidelined|acl|surgery|hamstring|knee|ankle|concussion|lesion|lesionada|lesionado|baja|rotura|operada|ligamento|blessure|blessee|forfait|verletzt|verletzung|kreuzbandriss|ausfall)\b/,
  national: /\b(national team|call up|call ups|called up|squad for|lionesses|matildas|uswnt|selection|seleccion|convocatoria|convocada|convoca|internacional|international|sélection|bleues|nationalmannschaft|landerspiel|world cup|euro 20\d\d|qualifier|qualifiers|clasificacion)\b/,
};
const TOPIC_ORDER: Exclude<Topic, "other">[] = ["injuries", "contracts", "transfers", "national"];

/** Topic by keywords on title (counts double) + summary. Translated items are classified on the English text. */
export function classifyTopic(title: string, summary?: string | null): Topic {
  const t = ` ${normText(title)} `;
  const sm = ` ${normText(summary)} `;
  let best: Topic = "other";
  let bestScore = 0;
  for (const k of TOPIC_ORDER) {
    const re = new RegExp(TOPIC_WORDS[k].source, "g");
    const score = (t.match(re)?.length || 0) * 3 + (sm.match(re)?.length || 0);
    if (score > bestScore) {
      best = k;
      bestScore = score;
    }
  }
  return best;
}

/** Women's football words (for mixed sources such as ESPN). */
export const WOMEN_RE = /\b(women|womens|woman|female|girls|ladies|she|her|nwsl|wsl|uwcl|lionesses|matildas|uswnt|liga f|femenino|femenina|femeni|jugadora|jugadoras|entrenadora|futfem|feminine|feminin|frauen|damallsvenskan|femminile|wwc)\b/;
export const isWomenText = (text: string) => WOMEN_RE.test(normText(text));

/** Sections that a women's feed also carries but that are mostly men's football (AS adds its general videos). */
const SHARED_SECTION_RE = /\bas\.com\/futbol\/videos\//;
/** A tag this sure is a player's full name, not just a surname or a nickname. */
const FULL_NAME = 0.9;

/**
 * The Hub only shows women's football. Items of a women's source pass; those of a mixed source or of a shared
 * section need a women's football word or the full name of one of our players.
 */
export function isWomensItem(it: { mixed: boolean; url: string; text: string; tags: Tag[] }): boolean {
  if (!it.mixed && !SHARED_SECTION_RE.test(it.url)) return true;
  return isWomenText(it.text) || it.tags.some((t) => t.type === "player" && t.confidence >= FULL_NAME);
}

// ───────────────────────────── Entity matching ─────────────────────────────

export interface AliasEntry {
  type: "player" | "club" | "league";
  id: string;
  alias: string;
  clubId?: string | null; // player's current club, league of a club
  /** The alias is the entity's own name (wins over clubs that only share it, e.g. "Real Madrid" vs "Real Madrid II") */
  exact?: boolean;
}
export interface Tag {
  type: "player" | "club" | "league";
  id: string;
  confidence: number;
}
export const TAG_THRESHOLD = 0.6;

const STOP_ALIASES = new Set(["real", "city", "united", "sporting", "athletic", "inter", "club", "women", "ladies", "union", "olympique", "racing", "national", "star", "stars", "pride", "spirit", "current", "courage", "wave", "angel"]);

/** Index of normalised aliases → entries (built once per run). */
export function buildAliasIndex(entries: AliasEntry[]): Map<string, AliasEntry[]> {
  const idx = new Map<string, AliasEntry[]>();
  for (const e of entries) {
    const k = normText(e.alias);
    if (k.length < 3 || STOP_ALIASES.has(k)) continue;
    const list = idx.get(k) || [];
    if (!list.some((x) => x.type === e.type && x.id === e.id)) list.push(e);
    idx.set(k, list);
  }
  return idx;
}

/**
 * Tags of a text: n-grams (1–5 words) looked up in the alias index. Multi-word names are confident;
 * single words (a surname, "Lyon") are weaker and only count for players when their club is also named.
 * A club tag implies its league. Ambiguous aliases split their confidence.
 */
export function matchEntities(text: string, idx: Map<string, AliasEntry[]>): Tag[] {
  const words = normText(text).split(" ").filter(Boolean);
  const found = new Map<string, Tag & { clubId?: string | null; single: boolean }>();
  const used = new Array(words.length).fill(false); // words already inside a longer match
  for (let n = 5; n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      if (used.slice(i, i + n).some(Boolean)) continue;
      const key = words.slice(i, i + n).join(" ");
      const all = idx.get(key);
      if (!all) continue;
      for (let k = i; k < i + n; k++) used[k] = true;
      const exactTypes = new Set(all.filter((h) => h.exact).map((h) => h.type));
      const hits = all.filter((h) => h.exact || !exactTypes.has(h.type));
      // "Y. Madrid" is also "… y Madrid" in Spanish: an initial and a surname say no more than the surname alone
      const full = words.slice(i, i + n).filter((w) => w.length > 1).length >= 2;
      for (const h of hits) {
        const base = n >= 2 && (full || h.type !== "player") ? 0.9 : h.type === "club" ? (key.length >= 5 ? 0.75 : 0.65) : h.type === "league" ? 0.8 : 0.45;
        const conf = Math.round((base / Math.max(1, hits.filter((x) => x.type === h.type).length)) * 100) / 100;
        const k = `${h.type}:${h.id}`;
        const prev = found.get(k);
        if (!prev || prev.confidence < conf) found.set(k, { type: h.type, id: h.id, confidence: conf, clubId: h.clubId, single: n === 1 || !full });
      }
    }
  }
  const clubs = new Set(Array.from(found.values()).filter((t) => t.type === "club" && t.confidence >= TAG_THRESHOLD).map((t) => t.id));
  for (const t of Array.from(found.values())) if (t.type === "player" && t.single && t.clubId && clubs.has(t.clubId)) t.confidence = 0.75;
  // A club tag implies its league
  for (const t of Array.from(found.values())) {
    if (t.type !== "club" || !t.clubId || t.confidence < TAG_THRESHOLD) continue;
    const k = `league:${t.clubId}`;
    if (!found.has(k)) found.set(k, { type: "league", id: t.clubId, confidence: t.confidence, single: false });
  }
  return Array.from(found.values()).map(({ type, id, confidence }) => ({ type, id, confidence }));
}

/** Leagues written in the text itself (matchEntities also returns the league implied by a club). */
export function namedLeagues(text: string, idx: Map<string, AliasEntry[]>): Set<string> {
  const words = normText(text).split(" ").filter(Boolean);
  const out = new Set<string>();
  for (let n = 5; n >= 1; n--)
    for (let i = 0; i + n <= words.length; i++) for (const h of idx.get(words.slice(i, i + n).join(" ")) || []) if (h.type === "league") out.add(h.id);
  return out;
}

/** Title without a trailing byline ("… | Sam Lewis") so authors are not tagged as players. */
export const stripByline = (title: string) => title.replace(/\s[|–—]\s[^|–—0-9:?!]{3,40}$/, "");

/** Two-letter language tag for the UI ("FR → EN"). */
export const langTag = (lang: string) => `${lang.toUpperCase()} → EN`;
