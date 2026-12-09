import { NextRequest, NextResponse } from "next/server";
import { hubScope } from "@/lib/hub/server";
import { searchClubs } from "@/lib/hub/newsServer";

export const dynamic = "force-dynamic";

/** Team chips › + Add team: clubs of my leagues by name. GET ?q= */
export async function GET(req: NextRequest) {
  const s = hubScope(req);
  const q = new URL(req.url).searchParams.get("q") || "";
  if (!s.db) return NextResponse.json({ clubs: [] });
  return NextResponse.json({ clubs: await searchClubs(s, q.slice(0, 60)) });
}
