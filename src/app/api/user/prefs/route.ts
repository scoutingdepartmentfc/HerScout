import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { getPrefs, setPrefs } from "@/lib/hub/prefs";

export const dynamic = "force-dynamic";

/** App-wide user preferences (v3.9 §1C score_mode, §4 lab_roles…) in user_view_prefs, view_key 'app'. */
const VIEW_KEY = "app";
const ALLOWED = new Set(["score_mode", "lab_roles", "ask_history", "compare_template", "builder_display", "metric_order"]);

export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("key") || "score_mode";
  if (!ALLOWED.has(key)) return NextResponse.json({ error: "Unknown preference" }, { status: 400 });
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ value: null });
  const prefs = await getPrefs(s, VIEW_KEY);
  return NextResponse.json({ value: prefs?.[key] ?? null });
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const key = String(body.key || "score_mode");
  if (!ALLOWED.has(key)) return NextResponse.json({ error: "Unknown preference" }, { status: 400 });
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ ok: false }, { status: 500 });
  try {
    await setPrefs(s, VIEW_KEY, { [key]: body.value ?? null });
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Failed" }, { status: 500 });
  }
}
