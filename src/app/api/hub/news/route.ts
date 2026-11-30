import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export interface HubNewsItem {
  id: string;
  kind: "press" | "transfer" | "injury";
  source: string;
  title: string;
  summary?: string;
  url?: string;
  playerId?: string;
  date: string;
}

const RSS_FEEDS: { source: string; url: string }[] = [
  { source: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/football/womens/rss.xml" },
  { source: "The Guardian", url: "https://www.theguardian.com/football/womensfootball/rss" },
  { source: "The Equalizer", url: "https://equalizersoccer.com/feed/" },
];

const CACHE_TTL_MS = 15 * 60 * 1000;
let cachedNews: { at: number; items: HubNewsItem[] } | null = null;

function decodeXml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeXml(m[1]) : "";
}

async function fetchRssFeed(feed: { source: string; url: string }): Promise<HubNewsItem[]> {
  try {
    const res = await fetch(feed.url, {
      headers: { "User-Agent": "HerScout/1.0" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const out: HubNewsItem[] = [];
    for (const raw of items.slice(0, 6)) {
      const title = extractTag(raw, "title");
      const link = extractTag(raw, "link");
      const desc = extractTag(raw, "description");
      const pubDate = extractTag(raw, "pubDate");
      if (!title || !link) continue;
      const dt = pubDate ? new Date(pubDate) : new Date();
      out.push({
        id: `rss-${feed.source}-${link}`,
        kind: "press",
        source: feed.source,
        title,
        summary: desc ? desc.slice(0, 140) + (desc.length > 140 ? "…" : "") : undefined,
        url: link,
        date: isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function GET() {
  const now = Date.now();
  if (cachedNews && now - cachedNews.at < CACHE_TTL_MS) {
    return NextResponse.json({ news: cachedNews.items });
  }

  const db = supabaseAdmin as any;

  const [rssResults, transfersRes, injuriesRes] = await Promise.all([
    Promise.all(RSS_FEEDS.map(fetchRssFeed)),
    db
      ? db
          .from("player_transfers")
          .select("tm_transfer_id, player_id, date, club_from, club_to, fee_text, loan, players ( name, match_name )")
          .not("date", "is", null)
          .order("date", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] }),
    db
      ? db
          .from("player_injuries")
          .select("player_id, from_date, days, injury, players ( name, match_name )")
          .not("from_date", "is", null)
          .order("from_date", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] }),
  ]);

  const items: HubNewsItem[] = [];

  for (const list of rssResults) items.push(...list);

  for (const t of transfersRes?.data || []) {
    const pName = t.players?.match_name || t.players?.name;
    if (!pName) continue;
    items.push({
      id: `tr-${t.tm_transfer_id || `${t.player_id}-${t.date}`}`,
      kind: "transfer",
      source: t.loan ? "Loan Move" : "Transfer",
      title: `${pName}: ${t.club_from || "Club"} → ${t.club_to || "Club"}`,
      summary: t.fee_text ? `Fee: ${t.fee_text}` : undefined,
      playerId: t.player_id,
      date: new Date(t.date).toISOString(),
    });
  }

  for (const inj of injuriesRes?.data || []) {
    const pName = inj.players?.match_name || inj.players?.name;
    if (!pName) continue;
    items.push({
      id: `inj-${inj.player_id}-${inj.from_date}-${inj.injury}`,
      kind: "injury",
      source: "Medical",
      title: `${pName}: ${inj.injury}`,
      summary: inj.days ? `Estimated / recorded out: ${inj.days} days` : undefined,
      playerId: inj.player_id,
      date: new Date(inj.from_date).toISOString(),
    });
  }

  items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  cachedNews = { at: now, items: items.slice(0, 24) };
  return NextResponse.json({ news: cachedNews.items });
}
