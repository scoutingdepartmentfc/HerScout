import { NextRequest, NextResponse } from "next/server";
import { byOrg } from "@/lib/orgScope";
import { hubScope } from "@/lib/hub/server";

export const dynamic = "force-dynamic";

/** News › Languages: "Keep original" list of the workspace (OrgSettings.news_keep_languages). PUT { keep: ["en","es"] } */
export async function PUT(req: NextRequest) {
  const s = hubScope(req);
  const { keep } = await req.json().catch(() => ({}));
  if (!s.db || !Array.isArray(keep)) return NextResponse.json({ error: "keep required" }, { status: 400 });
  const langs = Array.from(new Set(keep.map((l: any) => String(l).toLowerCase().slice(0, 2)).filter((l: string) => /^[a-z]{2}$/.test(l))));
  if (!langs.includes("en")) langs.unshift("en"); // the app is in English: English is always kept
  const { data: existing } = await byOrg(s.db.from("org_settings").select("id"), s.orgId).maybeSingle();
  const { error } = existing
    ? await s.db.from("org_settings").update({ news_keep_languages: langs, updated_at: new Date().toISOString() }).eq("id", existing.id)
    : await s.db.from("org_settings").insert({ organization_id: s.orgId, news_keep_languages: langs });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ keep: langs });
}
