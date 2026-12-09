import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ingestNews } from "@/lib/hub/newsServer";
import { ingestVideos } from "@/lib/hub/videoServer";
import { briefJob } from "@/lib/hub/brief";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Background jobs of The Hub, called by pg_cron → pg_net (migration 20261209120000_hub.sql §13) with the
 * x-cron-secret header (HUB_CRON_SECRET). Public path in the middleware: the secret is the only check.
 *   news   every 15 min · videos every 30 min · brief every 15 min (07:30 local per user)
 */
const JOBS: Record<string, (db: any) => Promise<unknown>> = {
  news: (db) => ingestNews(db),
  videos: (db) => ingestVideos(db),
  brief: (db) => briefJob(db),
};

export async function POST(req: NextRequest, { params }: { params: { job: string } }) {
  const secret = process.env.HUB_CRON_SECRET;
  if (!secret || secret.length < 16 || req.headers.get("x-cron-secret") !== secret) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const run = JOBS[params.job];
  if (!run) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const started = Date.now();
  try {
    const result = await run(db);
    return NextResponse.json({ ok: true, ms: Date.now() - started, result });
  } catch (e: any) {
    console.error(`Hub job ${params.job} failed:`, e?.message || e);
    return NextResponse.json({ ok: false, error: e?.message || "Job failed" }, { status: 500 });
  }
}
