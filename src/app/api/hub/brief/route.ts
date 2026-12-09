import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { dismissBrief, getBrief } from "@/lib/hub/brief";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** GET → the brief to show now (07:30 local, generated lazily) · POST { date } → ✕ hide until the next one. */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db) return NextResponse.json({ brief: null });
  try {
    return NextResponse.json({ brief: await getBrief(s) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Brief failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const { date } = await req.json().catch(() => ({}));
  if (!s.db || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "date required" }, { status: 400 });
  await dismissBrief(s, date);
  return NextResponse.json({ ok: true });
}
