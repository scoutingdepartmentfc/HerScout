import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { markReportRead } from "@/lib/hub/tiles";

export const dynamic = "force-dynamic";

/** POST { reportId } → the report counts as read for this user (New reports tile, "N unread"). */
export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const { reportId } = await req.json().catch(() => ({}));
  if (!s.db || typeof reportId !== "string") return NextResponse.json({ error: "reportId required" }, { status: 400 });
  await markReportRead(s, reportId);
  return NextResponse.json({ ok: true });
}
