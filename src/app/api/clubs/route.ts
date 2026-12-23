import { v2Scores, withV2 } from "@/lib/scoringV2/server";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { retagMoves } from "@/lib/movesServer";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminSession";
import { requireAdmin } from "@/lib/adminGuard";
import { fetchSeasonStatsRows } from "@/lib/seasonStatsRows";
import { isRated, seasonRatingRow } from "@/lib/currentSeason";
import { normalizeClubKey } from "@/lib/clubTiers";
import { cdnCacheHeaders } from "@/lib/cdnCache";

const LEAGUE_TIERS = ["L1", "L2", "L3", "L4", "L5"];
const CLUB_TIERS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7"];

/**
 * Toda la tabla, por páginas de 1000 (tope de la API de Supabase) pedidas a la vez tras contar las filas.
 * Ordenadas por id: sin orden, OFFSET puede repetir o saltarse filas entre páginas.
 */
async function fetchAllParallel(table: string, select: (q: any) => any): Promise<any[]> {
  const db = supabaseAdmin as any;
  const step = 1000;
  const { count, error } = await db.from(table).select("id", { count: "exact", head: true });
  if (error) throw error;
  const offs: number[] = [];
  for (let from = 0; from < (count || 0); from += step) offs.push(from);
  const pages = await Promise.all(
    offs.map(async (from) => {
      const { data, error: e } = await select(db.from(table)).order("id").range(from, from + step - 1);
      if (e) throw e;
      return data || [];
    })
  );
  return pages.flat();
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const canEdit = await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);

  try {
    // Todas las lecturas van en paralelo (antes iban una tras otra: ~30 viajes a Supabase en serie)
    const loadComps = async () => {
      // 1. Competitions (handle missing tier column gracefully)
      const compRes = await db.from("competitions").select("id, name, country, logo_url, tier, tier_updated_by, tier_updated_at").order("name");
      if (!compRes.error) return compRes.data || [];
      const fb = await db.from("competitions").select("id, name, country, logo_url").order("name");
      if (fb.error) throw fb.error;
      return (fb.data || []).map((c: any) => ({ ...c, tier: null }));
    };
    // 1b. Soccerdonna / Ceroacero leagues catalog (source of truth for domestic league club lists)
    const loadSdLeagues = async () => {
      const r = await db
        .from("sd_leagues")
        .select("code, name, country, logo_url, url, level, opta_competition_id, enabled")
        .eq("enabled", true);
      return r.error ? [] : r.data || [];
    };
    // 2. Teams (paginated past 1000-row Supabase cap; handle missing opta_rating/sd columns gracefully)
    const loadTeams = async () => {
      try {
        return await fetchAllParallel("teams", (q) =>
          q.select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at, opta_rating, opta_global_rank, sd_league_code, sd_team_id")
        );
      } catch {
        return await fetchAllParallel("teams", (q) =>
          q.select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at")
        );
      }
    };
    const v2 = await v2Scores();
    const [comps, sdLeagues, teams, players, seasonRows]: any[][] = await Promise.all([
      loadComps(),
      loadSdLeagues(),
      loadTeams(),
      // 3. Players (all 23k+) for squad count & squad value
      fetchAllParallel("players", (q) => q.select("id, current_team_id, fm_team_name, market_value")),
      // 4. Latest OVR per player (and team_id for national team rosters) from season stats
      fetchSeasonStatsRows(
        db,
        "id, player_id, team_id, competition_id, nota_global:ovr_league, minutes_played, seasons(name, start_date, is_active, end_date), competitions(name, country)",
        (q) => (v2 ? q : q.gt("ovr_league", 0))
      ).then((rows: any[]) => withV2(rows, v2, "nota_global")),
    ]);
    // Same order as the old `.order("name")` query
    teams.sort((a: any, b: any) => String(a.name ?? "").localeCompare(String(b.name ?? "")));

    const ovrByPlayer = new Map<string, { sum: number; mins: number }>();
    const ratedByPlayer = new Map<string, any[]>();
    const seasonPlayersByTeam = new Map<string, Set<string>>();
    for (const r of seasonRows || []) {
      if (r.team_id && r.player_id) {
        let s = seasonPlayersByTeam.get(r.team_id);
        if (!s) {
          s = new Set<string>();
          seasonPlayersByTeam.set(r.team_id, s);
        }
        s.add(r.player_id);
      }
      const val = Number(r.nota_global);
      if (!isRated(r, "nota_global") || !Number.isFinite(val)) continue;
      const arr = ratedByPlayer.get(r.player_id);
      if (arr) arr.push(r);
      else ratedByPlayer.set(r.player_id, [r]);
    }
    // v3.9: each player's rating = her domestic league row of her latest rated season (as in Player Database)
    for (const [pid, rs] of Array.from(ratedByPlayer.entries())) {
      const best = seasonRatingRow(rs) || rs[0];
      if (best.nota_global == null) continue; // v2: not enough minutes for a score
      ovrByPlayer.set(pid, { sum: Number(best.nota_global), mins: 1 });
    }

    // Map team name -> id(s) for fm_team_name matching
    const teamByName = new Map<string, string>();
    for (const t of teams) {
      if (t.name) teamByName.set(t.name.toLowerCase(), t.id);
    }

    const playerValueById = new Map<string, number>();
    const squadPlayersByTeam = new Map<string, Set<string>>();
    const squadAgg = new Map<string, { count: number; value: number; ovrSum: number; ovrCount: number }>();
    for (const p of players || []) {
      playerValueById.set(p.id, Number(p.market_value) || 0);
      const tid = p.current_team_id || (p.fm_team_name ? teamByName.get(p.fm_team_name.toLowerCase()) : null);
      if (!tid) continue;
      let s = squadPlayersByTeam.get(tid);
      if (!s) {
        s = new Set<string>();
        squadPlayersByTeam.set(tid, s);
      }
      s.add(p.id);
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

    const NON_DOMESTIC_LEVELS = new Set([
      "International club cup",
      "National team",
      "Youth national team",
      "National team qualifiers",
      "National team friendlies",
    ]);

    // Group Soccerdonna / Ceroacero clubs by sd_league_code, and Opta clubs by sd_team_id / competition_id
    const sdTeamsByCode = new Map<string, any[]>();
    const optaBySdId = new Map<string, any[]>();
    const optaByComp = new Map<string, any[]>();
    const optaByCompNorm = new Map<string, any>();

    for (const t of teams) {
      if (t.id.startsWith("sd-")) {
        if (t.sd_league_code) {
          const list = sdTeamsByCode.get(t.sd_league_code) || [];
          list.push(t);
          sdTeamsByCode.set(t.sd_league_code, list);
        }
        continue;
      }
      if (t.sd_team_id) {
        const list = optaBySdId.get(t.sd_team_id) || [];
        list.push(t);
        optaBySdId.set(t.sd_team_id, list);
      }
      const compId = t.competition_id || (t.league_name ? compByName.get(t.league_name.toLowerCase())?.id : null);
      if (compId) {
        const list = optaByComp.get(compId) || [];
        list.push(t);
        optaByComp.set(compId, list);
        const norm = normalizeClubKey(t.name);
        if (norm && !optaByCompNorm.has(`${compId}::${norm}`)) {
          optaByCompNorm.set(`${compId}::${norm}`, t);
        }
      }
    }

    const normLeagueName = (s?: string | null) =>
      (s || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[’']/g, "'")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

    // Match each competition to its domestic Soccerdonna/Ceroacero league (when available)
    // and suppress duplicate wyscout-* competitions that mirror an already-matched Opta+SD league.
    const domesticSdLeagues = sdLeagues.filter(
      (l) => !NON_DOMESTIC_LEVELS.has(l.level || "") && (sdTeamsByCode.get(l.code)?.length || 0) > 0
    );
    const sdLeagueByCompId = new Map<string, any>();
    const claimedSdCodes = new Set<string>();
    const claimedOptaCompIds = new Set<string>();

    const optaComps = comps.filter((c) => !String(c.id).startsWith("wyscout-"));
    const wyscoutComps = comps.filter((c) => String(c.id).startsWith("wyscout-"));

    // Pass 1: Exact normalized name + country match against Opta competitions
    for (const comp of optaComps) {
      const cName = normLeagueName(comp.name);
      const cCountry = (comp.country || "").toLowerCase();
      const match = domesticSdLeagues.find(
        (l) =>
          !claimedSdCodes.has(l.code) &&
          normLeagueName(l.name) === cName &&
          (!cCountry || !l.country || l.country.toLowerCase() === cCountry)
      );
      if (match) {
        sdLeagueByCompId.set(comp.id, match);
        claimedSdCodes.add(match.code);
        claimedOptaCompIds.add(comp.id);
      }
    }

    // Pass 2: Match remaining domestic sd_leagues to Opta competitions by opta_competition_id (preferring Tier 1)
    const remainingForOpta = [...domesticSdLeagues]
      .filter((l) => !claimedSdCodes.has(l.code) && l.opta_competition_id)
      .sort((a, b) => (a.level === "Tier 1" ? 0 : 1) - (b.level === "Tier 1" ? 0 : 1) || a.code.localeCompare(b.code));
    for (const l of remainingForOpta) {
      const comp = compById.get(l.opta_competition_id);
      if (comp && !String(comp.id).startsWith("wyscout-") && !sdLeagueByCompId.has(comp.id)) {
        sdLeagueByCompId.set(comp.id, l);
        claimedSdCodes.add(l.code);
        claimedOptaCompIds.add(comp.id);
      }
    }

    // Pass 3: Match remaining domestic sd_leagues (e.g. Tier 2 like ENG2, SWP2, NOR2, or BRA1/ISL1) to wyscout-* comps by name+country
    for (const comp of wyscoutComps) {
      const cName = normLeagueName(comp.name);
      const cCountry = (comp.country || "").toLowerCase();
      const match = domesticSdLeagues.find(
        (l) =>
          !claimedSdCodes.has(l.code) &&
          normLeagueName(l.name) === cName &&
          (!cCountry || !l.country || l.country.toLowerCase() === cCountry)
      );
      if (match) {
        sdLeagueByCompId.set(comp.id, match);
        claimedSdCodes.add(match.code);
      }
    }

    // Groups of one division (Segunda Federación I, II, III): Opta has a single competition for all of them, so each
    // of the other groups is listed as its own league, with the level (tier) of the shared competition
    const extraGroupsByCompId = new Map<string, any[]>();
    for (const l of [...domesticSdLeagues].sort((a, b) => a.code.localeCompare(b.code))) {
      if (claimedSdCodes.has(l.code) || !l.opta_competition_id) continue;
      const main = sdLeagueByCompId.get(l.opta_competition_id);
      if (!main || main.level !== l.level || main.country !== l.country) continue;
      extraGroupsByCompId.set(l.opta_competition_id, [...(extraGroupsByCompId.get(l.opta_competition_id) || []), l]);
      claimedSdCodes.add(l.code);
    }
    /** Leagues listed for a competition: the competition itself and the other groups of the division. */
    const listedLeagues = (compId: string): { id: string; sd: any }[] => [
      { id: compId, sd: sdLeagueByCompId.get(compId) },
      ...(extraGroupsByCompId.get(compId) || []).map((l) => ({ id: `${compId}:${l.code}`, sd: l })),
    ];

    // Identify duplicate wyscout-* competitions whose Soccerdonna league (by name or opta_competition_id) is already claimed
    const duplicateCompIds = new Set<string>();
    for (const comp of comps) {
      if (!String(comp.id).startsWith("wyscout-") || sdLeagueByCompId.has(comp.id)) continue;
      const cName = normLeagueName(comp.name);
      const cCountry = (comp.country || "").toLowerCase();
      const mirrorsClaimedSd = domesticSdLeagues.some(
        (l) =>
          claimedSdCodes.has(l.code) &&
          normLeagueName(l.name) === cName &&
          (!cCountry || !l.country || l.country.toLowerCase() === cCountry)
      );
      const mirrorsOptaComp = comps.some(
        (other) =>
          !String(other.id).startsWith("wyscout-") &&
          normLeagueName(other.name) === cName &&
          (!cCountry || !other.country || other.country.toLowerCase() === cCountry)
      );
      if (mirrorsClaimedSd || mirrorsOptaComp) {
        duplicateCompIds.add(comp.id);
      }
    }

    type ClubEntry = {
      id: string;
      name: string;
      shortName: string | null;
      country: string | null;
      badgeUrl: string | null;
      competitionId: string | null;
      leagueId: string | null;
      leagueName: string | null;
      leagueTier: string | null;
      tier: string | null;
      tierUpdatedBy: string | null;
      tierUpdatedAt: string | null;
      optaRating: number | null;
      optaGlobalRank: number | null;
      squadCount: number;
      avgOvr: number | null;
      squadValue: number;
      isNational?: boolean;
    };

    const clubList: ClubEntry[] = [];
    const seenClubKey = new Set<string>();

    for (const comp of comps) {
      if (duplicateCompIds.has(comp.id)) continue;
      if (sdLeagueByCompId.has(comp.id)) {
        const sdTeams = listedLeagues(comp.id).flatMap(({ id, sd }) =>
          (sdTeamsByCode.get(sd.code) || []).map((t: any) => ({ t, leagueId: id, sdLeague: sd }))
        );
        for (const { t, leagueId, sdLeague } of sdTeams) {
          const normName = (t.name || "").trim().toLowerCase();
          const dedupKey = `${leagueId}::${normName}`;
          if (seenClubKey.has(dedupKey)) continue;
          seenClubKey.add(dedupKey);

          const normKey = normalizeClubKey(t.name);
          const linkedOptas = [...(optaBySdId.get(t.id) || [])];
          if (linkedOptas.length === 0 && normKey) {
            const fb = optaByCompNorm.get(`${comp.id}::${normKey}`);
            if (fb) linkedOptas.push(fb);
          }

          let count = 0;
          let value = 0;
          let ovrSum = 0;
          let ovrCount = 0;
          for (const src of [t, ...linkedOptas]) {
            const agg = squadAgg.get(src.id);
            if (agg) {
              count += agg.count;
              value += agg.value;
              ovrSum += agg.ovrSum;
              ovrCount += agg.ovrCount;
            }
          }

          const optaWithRating = linkedOptas.find((o) => o.opta_rating != null) || linkedOptas[0];
          const optaWithTier = linkedOptas.find((o) => o.tier != null);

          clubList.push({
            id: t.id,
            name: t.name,
            shortName: t.short_name || optaWithRating?.short_name || null,
            country: t.country || sdLeague.country || comp.country || null,
            badgeUrl: t.badge_url || optaWithRating?.badge_url || null,
            competitionId: comp.id,
            leagueId,
            leagueName: sdLeague.name || comp.name,
            leagueTier: comp.tier || null,
            tier: t.tier || optaWithTier?.tier || null,
            tierUpdatedBy: t.tier_updated_by || optaWithTier?.tier_updated_by || null,
            tierUpdatedAt: t.tier_updated_at || optaWithTier?.tier_updated_at || null,
            optaRating:
              t.opta_rating != null
                ? Number(t.opta_rating)
                : optaWithRating?.opta_rating != null
                  ? Number(optaWithRating.opta_rating)
                  : null,
            optaGlobalRank:
              t.opta_global_rank != null
                ? Number(t.opta_global_rank)
                : optaWithRating?.opta_global_rank != null
                  ? Number(optaWithRating.opta_global_rank)
                  : null,
            squadCount: count,
            avgOvr: ovrCount > 0 ? Math.round(ovrSum / ovrCount) : null,
            squadValue: value,
          });
        }
        continue;
      }

      // Leagues not on Soccerdonna (international cups, friendlies, NCAA, etc.): use Opta / Wyscout teams
      const NATIONAL_LEVELS = new Set(["National team", "Youth national team", "National team qualifiers", "National team friendlies"]);
      const isNationalComp =
        sdLeagues.some((l) => l.opta_competition_id === comp.id && NATIONAL_LEVELS.has(l.level || "")) ||
        comp.country === "World" ||
        /friendlies|world cup|africa cup|qualifiers/i.test(comp.name || "");

      const compTeams = optaByComp.get(comp.id) || [];
      for (const t of compTeams) {
        const normName = (t.name || "").trim().toLowerCase();
        const dedupKey = `${comp.id}::${normName}`;
        if (seenClubKey.has(dedupKey)) continue;
        seenClubKey.add(dedupKey);

        let agg = squadAgg.get(t.id);
        if (isNationalComp) {
          const allPids = new Set<string>(Array.from(squadPlayersByTeam.get(t.id) || []));
          for (const pid of Array.from(seasonPlayersByTeam.get(t.id) || [])) allPids.add(pid);
          if (allPids.size > (agg?.count || 0)) {
            let value = 0;
            let ovrSum = 0;
            let ovrCount = 0;
            for (const pid of Array.from(allPids)) {
              value += playerValueById.get(pid) || 0;
              const ovr = ovrByPlayer.get(pid);
              if (ovr && ovr.mins > 0) {
                ovrSum += ovr.sum / ovr.mins;
                ovrCount += 1;
              }
            }
            agg = { count: allPids.size, value, ovrSum, ovrCount };
          }
        }
        clubList.push({
          id: t.id,
          name: t.name,
          shortName: t.short_name || null,
          country: t.country || comp.country || null,
          badgeUrl: t.badge_url || null,
          competitionId: comp.id,
          leagueId: comp.id,
          leagueName: comp.name,
          leagueTier: comp.tier || null,
          tier: t.tier || null,
          tierUpdatedBy: t.tier_updated_by || null,
          tierUpdatedAt: t.tier_updated_at || null,
          optaRating: t.opta_rating != null ? Number(t.opta_rating) : null,
          optaGlobalRank: t.opta_global_rank != null ? Number(t.opta_global_rank) : null,
          squadCount: agg?.count || 0,
          avgOvr: agg && agg.ovrCount > 0 ? Math.round(agg.ovrSum / agg.ovrCount) : null,
          squadValue: agg?.value || 0,
          isNational: isNationalComp,
        });
      }
    }

    for (const c of clubList) {
      if (c.leagueId) clubsPerLeague.set(c.leagueId, (clubsPerLeague.get(c.leagueId) || 0) + 1);
    }

    const leagueList = comps
      .filter((c) => !duplicateCompIds.has(c.id))
      .flatMap((c) =>
        listedLeagues(c.id).map(({ id, sd: sdL }) => ({
          id,
          competitionId: c.id, // the tier belongs to the competition: the groups of a division share it
          name: sdL?.name || c.name,
          country: sdL?.country || c.country || null,
          logoUrl: sdL?.logo_url || c.logo_url || null,
          tier: c.tier || null,
          tierUpdatedBy: c.tier_updated_by || null,
          tierUpdatedAt: c.tier_updated_at || null,
          clubCount: clubsPerLeague.get(id) || 0,
          editable: true,
        }))
      )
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
    }, {
      // CDN de Vercel; las ediciones de tier cambian la URL (?v=, ver lib/clubsCache) y no ven esta copia
      headers: cdnCacheHeaders(),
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
      await retagMoves(db, "league", id, tier).catch(() => null);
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
    await retagMoves(db, "club", id, tier).catch(() => null);
  }
  return NextResponse.json({ club: data });
}
