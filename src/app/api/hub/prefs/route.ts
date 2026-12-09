import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { getPrefs, setPrefs } from "@/lib/hub/prefs";

export const dynamic = "force-dynamic";

const VIEWS = new Set(["hub", "hub.news", "hub.video"]);

/** GET ?view=hub → stored prefs · PUT { view, patch } → merged prefs (layout, filters remembered per user). */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  const view = new URL(req.url).searchParams.get("view") || "hub";
  if (!s.db || !VIEWS.has(view)) return NextResponse.json({ prefs: {} });
  return NextResponse.json({ prefs: await getPrefs(s, view) });
}

export async function PUT(req: NextRequest) {
  const s = hubScope(req);
  const body = await req.json().catch(() => ({}));
  if (!s.db || !VIEWS.has(body.view) || !body.patch || typeof body.patch !== "object")
    return NextResponse.json({ error: "view and patch required" }, { status: 400 });
  try {
    return NextResponse.json({ prefs: await setPrefs(s, body.view, body.patch) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
