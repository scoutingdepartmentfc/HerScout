import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isDomesticRow } from "@/lib/internationalCompetitions";

export const dynamic = "force-dynamic";

const NATIONAL_LEVELS = new Set([
  "National team",
  "Youth national team",
  "National team qualifiers",
  "National team friendlies",
]);
const NON_CLUB_RE = /friendlies|world cup|nations league|africa cup|asian cup|gold cup|pan american|olympics|qualifiers|algarve|arnold clark|shebelieves|pinatar|tournoi|women's euro/i;

/** Lightweight catalog of domestic leagues and clubs (no player/squad aggregations) for report pickers. */
export async function GET() {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ leagues: [], clubs: [] });

  const [{ data: comps }, { data: sdLeagues }, { data: teams }] = await Promise.all([
    db.from("competitions").select("id, name, country, tier").order("name").limit(500),
    db.from("sd_leagues").select("code, name, country, level, opta_competition_id").eq("enabled", true),
    db
      .from("teams")
      .select("id, name, sd_name, country, league_name, tier, sd_league_code, competition_id")
      .order("name")
      .limit(3000),
  ]);

  const sdByCode = new Map<string, any>();
  const compTierById = new Map<string, string>();
  const compNameById = new Map<string, string>();
  const nationalCompIds = new Set<string>();

  for (const c of comps || []) {
    if (c.tier) compTierById.set(c.id, c.tier);
    if (c.name) compNameById.set(c.id, c.name);
    if (c.country === "World" || NON_CLUB_RE.test(c.name || "")) nationalCompIds.add(c.id);
  }
  for (const l of sdLeagues || []) {
    sdByCode.set(l.code, l);
    if (NATIONAL_LEVELS.has(l.level || "") && l.opta_competition_id) {
      nationalCompIds.add(l.opta_competition_id);
    }
  }

  const leagues = (comps || [])
    .filter(
      (c: any) =>
        !nationalCompIds.has(c.id) &&
        isDomesticRow({ competition_id: c.id, competitions: { country: c.country } } as any) &&
        !NON_CLUB_RE.test(c.name || "")
    )
    .map((c: any) => ({
      name: c.name,
      country: c.country || null,
      tier: c.tier || null,
    }));

  const seenClub = new Set<string>();
  const clubs: { id: string; name: string; leagueName: string | null; leagueTier: string | null; tier: string | null }[] = [];

  for (const t of teams || []) {
    const sdL = t.sd_league_code ? sdByCode.get(t.sd_league_code) : null;
    if (sdL && NATIONAL_LEVELS.has(sdL.level || "")) continue;
    if (t.competition_id && nationalCompIds.has(t.competition_id)) continue;
    if (t.country === "World") continue;
    const displayName = (t.sd_name || t.name || "").trim();
    if (!displayName || /\b(under[- ]?\d+|u-?\d{2})\b/i.test(displayName)) continue;
    const leagueName = sdL?.name || t.league_name || (t.competition_id ? compNameById.get(t.competition_id) : null) || null;
    if (leagueName && NON_CLUB_RE.test(leagueName)) continue;
    if (!leagueName && !t.tier) continue;

    const key = displayName.toLowerCase();
    if (seenClub.has(key)) continue;
    seenClub.add(key);

    const leagueTier =
      (sdL?.opta_competition_id ? compTierById.get(sdL.opta_competition_id) : null) ||
      (t.competition_id ? compTierById.get(t.competition_id) : null) ||
      null;

    clubs.push({
      id: t.id,
      name: displayName,
      leagueName,
      leagueTier,
      tier: t.tier || null,
    });
  }

  return NextResponse.json({ leagues, clubs });
}
