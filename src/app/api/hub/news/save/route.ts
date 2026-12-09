import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";

export const dynamic = "force-dynamic";

/** ☆ Save / unsave a news item for the current user. POST { id, saved } */
export async function POST(req: NextRequest) {
  const s = hubScope(req);
  const { id, saved } = await req.json().catch(() => ({}));
  if (!s.db || typeof id !== "string") return NextResponse.json({ error: "id required" }, { status: 400 });
  const { error } = saved
    ? await s.db.from("news_saves").upsert({ user_key: s.userKey, news_item_id: id })
    : await s.db.from("news_saves").delete().eq("user_key", s.userKey).eq("news_item_id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
