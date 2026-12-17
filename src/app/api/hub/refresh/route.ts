import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ingestNews } from "@/lib/hub/newsServer";
import { ingestVideos } from "@/lib/hub/videoServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Keeps News and Highlights fresh without the cron (pg_cron can't reach a local app, and may not be set up):
 * the open Hub calls this and reloads the tile when something was read. Sources fetched a few minutes ago are
 * skipped by the jobs themselves, so calling it often costs one query.
 */
const JOBS: Record<string, (db: any) => Promise<{ skipped?: string; added: number; error: string | null }[]>> = {
  news: (db) => ingestNews(db),
  videos: (db) => ingestVideos(db),
};
const inflight = new Map<string, Promise<{ ran: number; added: number; failed: number }>>();

export async function POST(req: NextRequest) {
  const what = new URL(req.url).searchParams.get("what") || "";
  const run = JOBS[what];
  if (!run) return NextResponse.json({ error: "Unknown feed" }, { status: 400 });
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  let job = inflight.get(what);
  if (!job) {
    job = run(db)
      .then((reports) => {
        const read = reports.filter((r) => !r.skipped);
        return { ran: read.length, added: read.reduce((n, r) => n + r.added, 0), failed: read.filter((r) => r.error).length };
      })
      .finally(() => inflight.delete(what));
    inflight.set(what, job);
  }
  try {
    return NextResponse.json(await job);
  } catch (e: any) {
    console.error(`Hub refresh ${what} failed:`, e?.message || e);
    return NextResponse.json({ error: e?.message || "Refresh failed" }, { status: 500 });
  }
}
