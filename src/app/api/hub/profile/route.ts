import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";

export const dynamic = "force-dynamic";

/** Current scout's timezone (brief at 07:30, "today") and base city (assign popover). PUT { timezone?, baseCity? } */
export async function PUT(req: NextRequest) {
  const s = hubScope(req);
  if (!s.db || !s.scoutId) return NextResponse.json({ error: "Pick a scout in “Viewing as” first" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const patch: Record<string, string | null> = {};
  if (typeof b.timezone === "string") {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: b.timezone });
    } catch {
      return NextResponse.json({ error: "Unknown timezone" }, { status: 400 });
    }
    patch.timezone = b.timezone;
  }
  if (typeof b.baseCity === "string") patch.base_city = b.baseCity.trim().slice(0, 80) || null;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  const { error } = await s.db.from("scouts").update(patch).eq("id", s.scoutId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
