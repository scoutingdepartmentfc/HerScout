import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * Rating rise per player for Insights → Emerging (SPEC v3.8 §5d): average match rating (1–10) of the last
 * 3 months minus the 3 months before, with at least 3 rated matches in each half.
 * GET → { rows: [[playerId, rise, recentAvg, matches]] }
 */
const MIN_MATCHES = 3;
let cache: { at: number; body: any } | null = null;

export async function GET() {
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return NextResponse.json(cache.body);
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ rows: [] });
  const now = Date.now();
  const from = new Date(now - 182 * 864e5).toISOString().slice(0, 10);
  const mid = new Date(now - 91 * 864e5).toISOString().slice(0, 10);

  const acc = new Map<string, { a: number[]; b: number[] }>();
  for (let off = 0; off < 60000; off += 1000) {
    const { data, error } = await db
      .from("player_match_scores")
      .select("player_id, score_general, match_date")
      .gte("match_date", from)
      .order("match_date", { ascending: false })
      .order("id")
      .range(off, off + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    for (const r of data || []) {
      const v = Number(r.score_general);
      if (!Number.isFinite(v) || !r.match_date) continue;
      const e = acc.get(r.player_id) || { a: [], b: [] };
      (String(r.match_date).slice(0, 10) >= mid ? e.a : e.b).push(v);
      acc.set(r.player_id, e);
    }
    if (!data || data.length < 1000) break;
  }
  const avg = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const rows: any[] = [];
  for (const [id, e] of Array.from(acc.entries())) {
    if (e.a.length < MIN_MATCHES || e.b.length < MIN_MATCHES) continue;
    const ra = avg(e.a);
    rows.push([id, Math.round((ra - avg(e.b)) * 100) / 100, Math.round(ra * 100) / 100, e.a.length + e.b.length]);
  }
  const body = { rows };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
}
