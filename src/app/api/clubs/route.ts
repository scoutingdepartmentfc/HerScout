import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminSession";
import { requireAdmin } from "@/lib/adminGuard";
import { fetchSeasonStatsRows } from "@/lib/seasonStatsRows";
import { normalizeClubKey } from "@/lib/clubTiers";

const LEAGUE_TIERS = ["L1", "L2", "L3", "L4", "L5"];
const CLUB_TIERS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7"];

async function fetchAll<T = any>(buildQuery: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const { data, error } = await buildQuery(from, from + step - 1);
    if (error) throw error;
    const rows = data || [];
    out.push(...rows);
    if (rows.length < step) break;
  }
  return out;
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const canEdit = await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);

  try {
    // 1. Competitions (handle missing tier column gracefully)
    let comps: any[] = [];
    const compRes = await db.from("competitions").select("id, name, country, logo_url, tier, tier_updated_by, tier_updated_at").order("name");
    if (compRes.error) {
      const fb = await db.from("competitions").select("id, name, country, logo_url").order("name");
      if (fb.error) throw fb.error;
      comps = (fb.data || []).map((c: any) => ({ ...c, tier: null }));
    } else {
      comps = compRes.data || [];
    }

    // 2. Teams (paginated past 1000-row Supabase cap; handle missing opta_rating columns gracefully)
    let teams: any[] = [];
    try {
      teams = await fetchAll((from, to) =>
        db
          .from("teams")
          .select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at, opta_rating, opta_global_rank")
          .order("name")
          .range(from, to)
      );
    } catch {
      teams = await fetchAll((from, to) =>
        db
          .from("teams")
          .select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at")
          .order("name")
          .range(from, to)
      );
    }

    // 3. Players (paginated across all 23k+ players) for squad count & squad value
    const players = await fetchAll((from, to) =>
      db
        .from("players")
        .select("id, current_team_id, fm_team_name, market_value")
        .range(from, to)
    );

    // 4. Latest OVR per player from season stats
    const seasonRows = await fetchSeasonStatsRows(
      db,
      "player_id, nota_global, minutes_played, seasons(start_date)",
      (q) => q.gt("nota_global", 0)
    );
    const ovrByPlayer = new Map<string, { sum: number; mins: number }>();
    for (const r of seasonRows || []) {
      const val = Number(r.nota_global);
      if (!Number.isFinite(val) || val <= 0) continue;
      const mins = Math.max(1, Number(r.minutes_played) || 0);
      const cur = ovrByPlayer.get(r.player_id) || { sum: 0, mins: 0 };
      cur.sum += val * mins;
      cur.mins += mins;
      ovrByPlayer.set(r.player_id, cur);
    }

    // Map team name -> id(s) for fm_team_name matching
    const teamByName = new Map<string, string>();
    for (const t of teams) {
      if (t.name) teamByName.set(t.name.toLowerCase(), t.id);
    }

    const squadAgg = new Map<string, { count: number; value: number; ovrSum: number; ovrCount: number }>();
    for (const p of players || []) {
      const tid = p.current_team_id || (p.fm_team_name ? teamByName.get(p.fm_team_name.toLowerCase()) : null);
      if (!tid) continue;
      const agg = squadAgg.get(tid) || { count: 0, value: 0, ovrSum: 0, ovrCount: 0 };
      agg.count += 1;
      agg.value += Number(p.market_value) || 0;
      const ovr = ovrByPlayer.get(p.id);
      if (ovr && ovr.mins > 0) {
        agg.ovrSum += ovr.sum / ovr.mins;
        agg.ovrCount += 1;
      }
      squadAgg.set(tid, agg);
    }

    // Map competitions by id and lowercase name
    const compById = new Map<string, any>(comps.map((c) => [c.id, c]));
    const compByName = new Map<string, any>(comps.map((c) => [(c.name || "").toLowerCase(), c]));
    const clubsPerLeague = new Map<string, number>();

    const rawClubs = teams.map((t) => {
      const comp = (t.competition_id ? compById.get(t.competition_id) : null) || (t.league_name ? compByName.get(t.league_name.toLowerCase()) : null);
      const leagueId = comp?.id || (t.league_name ? `name:${t.league_name}` : null);
      const agg = squadAgg.get(t.id);
      return {
        id: t.id,
        name: t.name,
        shortName: t.short_name || null,
        country: t.country || comp?.country || null,
        badgeUrl: t.badge_url || null,
        competitionId: comp?.id || t.competition_id || null,
        leagueId,
        leagueName: comp?.name || t.league_name || null,
        leagueTier: comp?.tier || null,
        tier: t.tier || null,
        tierUpdatedBy: t.tier_updated_by || null,
        tierUpdatedAt: t.tier_updated_at || null,
        optaRating: t.opta_rating != null ? Number(t.opta_rating) : null,
        optaGlobalRank: t.opta_global_rank != null ? Number(t.opta_global_rank) : null,
        squadCount: agg?.count || 0,
        avgOvr: agg && agg.ovrCount > 0 ? Math.round(agg.ovrSum / agg.ovrCount) : null,
        squadValue: agg?.value || 0,
      };
    });

    // Deduplicate & merge Soccerdonna (sd-*) rows into their matching Opta club
    const optaByExact = new Map<string, (typeof rawClubs)[number]>();
    const optaByNorm = new Map<string, (typeof rawClubs)[number]>();
    for (const c of rawClubs) {
      if (c.id.startsWith("sd-") || !c.name) continue;
      const exact = c.name.trim().toLowerCase();
      const norm = normalizeClubKey(c.name);
      if (!optaByExact.has(exact)) optaByExact.set(exact, c);
      if (norm && !optaByNorm.has(`${c.leagueId || ""}::${norm}`)) {
        optaByNorm.set(`${c.leagueId || ""}::${norm}`, c);
      }
      if (norm && !optaByNorm.has(norm)) {
        optaByNorm.set(norm, c);
      }
    }

    const seenClubKey = new Set<string>();
    const clubList: typeof rawClubs = [];
    for (const c of rawClubs) {
      const normName = (c.name || "").trim().toLowerCase();
      const normKey = normalizeClubKey(c.name);
      const isSd = c.id.startsWith("sd-");
      if (isSd) {
        const target =
          optaByExact.get(normName) ||
          (normKey ? optaByNorm.get(`${c.leagueId || ""}::${normKey}`) || optaByNorm.get(normKey) : undefined);
        if (target) {
          // Merge Soccerdonna squad counts/value/badge into the Opta club
          target.squadCount += c.squadCount;
          target.squadValue += c.squadValue;
          if (!target.badgeUrl && c.badgeUrl) target.badgeUrl = c.badgeUrl;
          continue;
        }
        if (c.squadCount === 0) continue;
      }
      const dedupKey = `${c.leagueId || ""}::${normName}`;
      if (seenClubKey.has(dedupKey)) continue;
      seenClubKey.add(dedupKey);
      clubList.push(c);
    }
    for (const c of clubList) {
      if (c.leagueId) clubsPerLeague.set(c.leagueId, (clubsPerLeague.get(c.leagueId) || 0) + 1);
    }

    const leagueList = comps
      .map((c) => ({
        id: c.id,
        name: c.name,
        country: c.country || null,
        logoUrl: c.logo_url || null,
        tier: c.tier || null,
        tierUpdatedBy: c.tier_updated_by || null,
        tierUpdatedAt: c.tier_updated_at || null,
        clubCount: clubsPerLeague.get(c.id) || 0,
        editable: true,
      }))
      .filter((l) => l.clubCount > 0 || l.tier != null);

    // Sort leagues by Tier (L1..L5, then unset), then Country alphabetically (international/none last), then Name
    const tierOrder = (t: string | null) => (t ? Number(t.replace(/\D/g, "")) || 9 : 99);
    const countryKey = (c: string | null) => (!c || c.toLowerCase() === "international" ? "zzzz" : c.toLowerCase());
    leagueList.sort(
      (a, b) =>
        tierOrder(a.tier) - tierOrder(b.tier) ||
        countryKey(a.country).localeCompare(countryKey(b.country)) ||
        a.name.localeCompare(b.name)
    );

    const leaguesWithoutTier = leagueList.filter((l) => !l.tier).length;
    const clubsWithoutTier = clubList.filter((c) => !c.tier).length;

    return NextResponse.json({
      leagues: leagueList,
      clubs: clubList,
      stats: {
        totalLeagues: leagueList.length,
        totalClubs: clubList.length,
        leaguesWithoutTier,
        clubsWithoutTier,
      },
      canEdit,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load clubs" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const kind = body.kind === "league" ? "league" : "club";
  const id = String(body.id || "");
  const tier = body.tier == null || body.tier === "" ? null : String(body.tier);

  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  if (kind === "league") {
    if (tier !== null && !LEAGUE_TIERS.includes(tier)) return NextResponse.json({ error: "Invalid league tier" }, { status: 400 });
    const { data: prev } = await db.from("competitions").select("tier").eq("id", id).maybeSingle();
    const { data, error } = await db
      .from("competitions")
      .update({ tier, tier_updated_by: "Administrator", tier_updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("id, name, tier, tier_updated_by, tier_updated_at")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if ((prev?.tier ?? null) !== tier) {
      await db
        .from("league_tier_history")
        .insert({ competition_id: id, old_tier: prev?.tier ?? null, new_tier: tier, changed_by: "Administrator" })
        .then(() => {}, () => {});
    }
    return NextResponse.json({ league: data });
  }

  if (tier !== null && !CLUB_TIERS.includes(tier)) return NextResponse.json({ error: "Invalid club tier" }, { status: 400 });
  const { data: prev } = await db.from("teams").select("tier").eq("id", id).maybeSingle();
  const { data, error } = await db
    .from("teams")
    .update({ tier, tier_updated_by: "Administrator", tier_updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id, name, tier, tier_updated_by, tier_updated_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if ((prev?.tier ?? null) !== tier) {
    await db
      .from("club_tier_history")
      .insert({ team_id: id, old_tier: prev?.tier ?? null, new_tier: tier, changed_by: "Administrator" })
      .then(() => {}, () => {});
  }
  return NextResponse.json({ club: data });
}
