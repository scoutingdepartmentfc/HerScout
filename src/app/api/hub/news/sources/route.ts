import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { getPrefs, setPrefs } from "@/lib/hub/prefs";
import { addSource, ingestNews } from "@/lib/hub/newsServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * News › Sources panel.
 * POST { url, name? }        → + Add source (RSS / URL) for this workspace, fetched once right away
 * PUT  { sourceId, on }      → show / hide a source for this user (remembered in user_view_prefs)
 * PATCH { refresh: true }    → fetch now the sources not read in the last 15 min (polite limit stays)
 */
export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const body = await req.json().catch(() => ({}));
  if (!s.db || typeof body.url !== "string") return NextResponse.json({ error: "url required" }, { status: 400 });
  try {
    return NextResponse.json({ source: await addSource(s, body.url, body.name) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Could not add the source" }, { status: 400 });
  }
}

export async function PUT(req: NextRequest) {
  const s = hubScope(req);
  const { sourceId, on } = await req.json().catch(() => ({}));
  if (!s.db || typeof sourceId !== "string") return NextResponse.json({ error: "sourceId required" }, { status: 400 });
  const prefs = await getPrefs(s, "hub.news");
  const hidden = new Set<string>(Array.isArray(prefs.hiddenSources) ? prefs.hiddenSources : []);
  if (on) hidden.delete(sourceId);
  else hidden.add(sourceId);
  await setPrefs(s, "hub.news", { hiddenSources: Array.from(hidden) });
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  return NextResponse.json({ report: await ingestNews(s.db) });
}
