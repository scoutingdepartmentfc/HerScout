import { v2Scores, withV2 } from "@/lib/scoringV2/server";
import { knownPosition } from "@/lib/mainPosition";
import { loadPlayerValues, valueFieldsOf } from "@/lib/marketValueServer";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isRated, isCurrentSeason, seasonRatingRow } from "@/lib/currentSeason";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminSession";
import { getPositionGroup, normalizeClubKey } from "@/lib/clubTiers";
import { fetchSeasonStatsRows } from "@/lib/seasonStatsRows";
import { getContractStatus } from "@/lib/scorePalette";
import { coefFor } from "@/lib/positionalScoring";
import { computeRatingTrend } from "@/lib/ratingTrend";
import { isLowSample } from "@/lib/sampleSize";
import { fetchTeamMatches } from "@/lib/teamMatches";

const LEVEL_RE = /^L[1-5]$/;

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const clubId = params.id;
  const canEdit = await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);

  try {
    // 1. Club details
    let team: any = null;
    const tRes = await db
      .from("teams")
      .select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at, opta_rating, opta_global_rank, opta_rating_updated_at")
      .eq("id", clubId)
      .maybeSingle();
    if (tRes.error) {
      const fb = await db
        .from("teams")
        .select("id, name, short_name, country, badge_url, competition_id, league_name, tier, tier_updated_by, tier_updated_at")
        .eq("id", clubId)
        .maybeSingle();
      if (fb.error) throw fb.error;
      team = fb.data;
    } else {
      team = tRes.data;
    }
    if (!team) return NextResponse.json({ error: "Club not found" }, { status: 404 });

    // Competition info
    let comp: any = null;
    if (team.competition_id) {
      const cRes = await db.from("competitions").select("id, name, country, logo_url, tier, strength_coef").eq("id", team.competition_id).maybeSingle();
      if (!cRes.error) comp = cRes.data;
      else {
        const fb = await db.from("competitions").select("id, name, country, logo_url").eq("id", team.competition_id).maybeSingle();
        comp = fb.data;
      }
    } else if (team.league_name) {
      const cRes = await db.from("competitions").select("id, name, country, logo_url, tier, strength_coef").ilike("name", team.league_name).maybeSingle();
      if (!cRes.error) comp = cRes.data;
    }

    // 2. Squad players (match current_team_id, linked Opta/SD teams via sd_team_id, alias teams, or fm_team_name)
    const normClub = normalizeClubKey(team.name);
    const [{ data: linkedOptaRows }, { data: candidateTeams }] = await Promise.all([
      clubId.startsWith("sd-")
        ? db
            .from("teams")
            .select("id, name, competition_id, tier, tier_updated_by, tier_updated_at, opta_rating, opta_global_rank, opta_rating_updated_at")
            .eq("sd_team_id", clubId)
        : Promise.resolve({ data: [] }),
      normClub
        ? db.from("teams").select("id, name, competition_id, tier, tier_updated_by, tier_updated_at, opta_rating, opta_global_rank, opta_rating_updated_at").ilike("name", `%${normClub.split(" ")[0]}%`)
        : Promise.resolve({ data: [] }),
    ]);
    const linkedOptas = linkedOptaRows || [];
    const aliasMatches = (candidateTeams || []).filter(
      (t: any) =>
        t.name === team.name ||
        (t.id.startsWith("sd-") && normalizeClubKey(t.name) === normClub) ||
        (clubId.startsWith("sd-") && !t.id.startsWith("sd-") && normalizeClubKey(t.name) === normClub)
    );
    // The tier may be on the linked Opta club instead of the Soccerdonna one (same rule as the list, /api/clubs):
    // by sd_team_id, or by name within the same league when nothing is linked
    const tierSource = team.tier
      ? null
      : (linkedOptas.length
          ? linkedOptas
          : aliasMatches.filter((t: any) => clubId.startsWith("sd-") && !t.id.startsWith("sd-") && comp?.id && t.competition_id === comp.id)
        ).find((t: any) => t.tier) || null;
    if (tierSource) {
      team.tier = tierSource.tier;
      team.tier_updated_by = tierSource.tier_updated_by;
      team.tier_updated_at = tierSource.tier_updated_at;
    }

    // Tier history
    const histRes = await db
      .from("club_tier_history")
      .select("id, old_tier, new_tier, changed_by, changed_at")
      .in("team_id", tierSource ? [clubId, tierSource.id] : [clubId])
      .order("changed_at", { ascending: false })
      .limit(15);
    const tierHistory = histRes.error ? [] : histRes.data || [];

    const optaWithRating =
      linkedOptas.find((o: any) => o.opta_rating != null) ||
      aliasMatches.find((o: any) => !o.id.startsWith("sd-") && o.opta_rating != null) ||
      null;
    const allTeamIds = Array.from(
      new Set<string>([clubId, ...linkedOptas.map((t: any) => t.id), ...aliasMatches.map((t: any) => t.id)])
    );
    const isNationalTeam =
      comp?.country === "World" ||
      team.country === "World" ||
      /friendlies|world cup|africa cup|qualifiers/i.test(comp?.name || team.league_name || "");

    const { data: seasonTeamPlayers } = isNationalTeam
      ? await db.from("player_season_stats").select("player_id").eq("team_id", clubId)
      : { data: [] };
    const extraNationalIds = Array.from(new Set<string>((seasonTeamPlayers || []).map((r: any) => r.player_id).filter(Boolean)));

    const orParts = [`current_team_id.in.(${allTeamIds.join(",")})`];
    if (extraNationalIds.length > 0) {
      orParts.push(`id.in.(${extraNationalIds.join(",")})`);
    }
    if (team.name) {
      orParts.push(`fm_team_name.eq."${String(team.name).replace(/"/g, '\\"')}"`);
    }

    const { data: squadRaw } = await db
      .from("players")
      .select("id, name, match_name, country, birth_date, photo_url, fotmob_photo_url, primary_position, market_value, market_value_updated_at, manual_overrides, contract_expires")
      .or(orParts.join(","));

    const squadIds = (squadRaw || []).map((p: any) => p.id);

    const v2 = await v2Scores();
    // Season stats + recent form for squad
    const [seasonRows, matchScoresRes] = await Promise.all([
      squadIds.length
        ? fetchSeasonStatsRows(
            db,
            "id, player_id, competition_id, season_id, team_id, demarcacion, nota_global:ovr_league, ovr_world, matches_played, minutes_played, goals_p90, radar_data, seasons(name, start_date, is_active, end_date), competitions(name, country)",
            (q) => q.in("player_id", squadIds)
          ).then((rows: any[]) => withV2(rows, v2, "nota_global"))
        : [],
      squadIds.length
        ? db
            .from("player_match_scores")
            .select("player_id, score_general, match_date")
            .in("player_id", squadIds)
            .not("score_general", "is", null)
            .order("match_date", { ascending: false })
            .limit(squadIds.length * 15)
        : { data: [] },
    ]);

    const statsByPlayer = new Map<string, any[]>();
    for (const r of seasonRows || []) {
      const arr = statsByPlayer.get(r.player_id) || [];
      arr.push(r);
      statsByPlayer.set(r.player_id, arr);
    }

    // Last 5 ratings and the 3-month trend, as in Player Database (/api/players fetchTrends)
    const scoresByPlayer = new Map<string, Array<{ date: string; score: number }>>();
    for (const ms of matchScoresRes.data || []) {
      if (ms.score_general == null || !ms.match_date) continue;
      const arr = scoresByPlayer.get(ms.player_id) || [];
      arr.push({ date: ms.match_date, score: Number(ms.score_general) });
      scoresByPlayer.set(ms.player_id, arr);
    }
    const trendFrom = new Date();
    trendFrom.setMonth(trendFrom.getMonth() - 3);
    const trendFromDate = trendFrom.toISOString().split("T")[0];
    const formByPlayer = new Map<string, number[]>();
    const trendByPlayer = new Map<string, "up" | "neutral" | "down">();
    for (const [pid, matches] of Array.from(scoresByPlayer.entries())) {
      matches.sort((a, b) => a.date.localeCompare(b.date));
      const recent3m = matches.filter((m) => m.date >= trendFromDate);
      const trend = computeRatingTrend((recent3m.length > 0 ? recent3m : matches.slice(-8)).map((m) => m.score));
      if (trend) trendByPlayer.set(pid, trend);
      formByPlayer.set(pid, matches.slice(-5).map((m) => Number(m.score.toFixed(2))));
    }
    const leagueName = comp?.name || team.league_name || null;
    const leagueLevel = comp?.tier && LEVEL_RE.test(String(comp.tier).trim().toUpperCase()) ? String(comp.tier).trim().toUpperCase() : null;
    const leagueCoef = comp ? coefFor(comp) : null;

    // v3.9: rating = her domestic league row of the latest season (as the profile and Player Database)
    const scoreRowOf = (pid: string) =>
      seasonRatingRow(
        (statsByPlayer.get(pid) || [])
          .filter((r) => isRated(r, "nota_global"))
          .sort((a, b) => String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")))
      );
    const [teamMatches, values] = await Promise.all([fetchTeamMatches(db, squadIds.map(scoreRowOf)), loadPlayerValues()]);

    const squad = (squadRaw || []).map((p: any) => {
      const rows = (statsByPlayer.get(p.id) || []).sort((a, b) =>
        String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || ""))
      );
      let mp = 0;
      let min = 0;
      let gls = 0;
      // Same scope as Player Database: every competition of the current season (else her latest season)
      const currentRows = rows.filter((r) => isCurrentSeason(r.seasons));
      const latestSeasonName = rows[0]?.seasons?.name || null;
      const inScope = (r: any) => (currentRows.length ? currentRows.includes(r) : !latestSeasonName || r.seasons?.name === latestSeasonName);
      for (const r of rows) {
        if (inScope(r)) {
          mp += Number(r.matches_played) || 0;
          const m = Number(r.minutes_played) || 0;
          min += m;
          gls += Math.round(((Number(r.goals_p90) || 0) * m) / 90);
        }
      }
      // Saved with the ratings (lib/mainPosition), as in Player Database and the profile
      const bestPos = knownPosition(p.primary_position) || rows[0]?.demarcacion || "Midfielder";
      const posRow = rows.find((r) => (r.demarcacion || p.primary_position) === bestPos && r.radar_data?.perfil) || rows[0];
      const scoreRow = scoreRowOf(p.id);
      const ovr = scoreRow?.nota_global != null ? Math.round(Number(scoreRow.nota_global)) : null;
      const ovrWorld = scoreRow?.ovr_world != null && (scoreRow.v2 || Number(scoreRow.ovr_world) > 0) ? Math.round(Number(scoreRow.ovr_world)) : null;
      const age = p.birth_date
        ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
        : null;
      const contractInfo = getContractStatus(p.contract_expires);

      return {
        id: p.id,
        name: p.name,
        matchName: p.match_name || p.name,
        country: p.country || null,
        age,
        photoUrl: p.fotmob_photo_url || p.photo_url || null,
        position: bestPos,
        positionalProfile: posRow?.radar_data?.perfil || null,
        positionGroup: getPositionGroup(bestPos),
        ovr,
        ...valueFieldsOf(values, p),
        contractUntil: p.contract_expires || null,
        monthsLeft: contractInfo.monthsLeft,
        matchesPlayed: mp || null,
        minutesPlayed: min || null,
        goals: gls,
        // v3.9 §3: the fields of the Player Database row (PlayerListRow)
        birthDate: p.birth_date || null,
        perfil: posRow?.radar_data?.perfil || null,
        teamId: team.id,
        teamName: team.name,
        badgeUrl: team.badge_url || null,
        leagueName,
        leagueCountry: comp?.country || team.country || null,
        leagueLevel,
        leagueCoef,
        notaGlobal: ovr,
        notaWorld: ovrWorld,
        ovrWorld,
        lowSample: ovr != null && isLowSample(scoreRow?.minutes_played, teamMatches.of(scoreRow), scoreRow?.matches_played),
        recentSeason: latestSeasonName,
        recentMatches: mp || null,
        recentMinutes: min || null,
        recentGoals: gls,
        trend: trendByPlayer.get(p.id) ?? null,
        last5Ratings: formByPlayer.get(p.id) || [],
        form: formByPlayer.get(p.id) || [],
      };
    });

    // KPIs
    const ages = squad.map((s: any) => s.age).filter((x: any): x is number => x != null);
    const ovrs = squad.map((s: any) => s.ovr).filter((x: any): x is number => x != null);
    const wlds = squad.map((s: any) => s.ovrWorld).filter((x: any): x is number => x != null);
    const squadValue = squad.reduce((sum: number, s: any) => sum + (s.marketValue || 0), 0);
    const contractsExpiring12m = squad.filter((s: any) => s.monthsLeft != null && s.monthsLeft <= 12).length;

    // 3. Club matches (recent & upcoming)
    const { data: matchesRaw } = await db
      .from("matches")
      .select(
        `id, match_date, status, week, venue_name, home_score, away_score,
         competitions(name),
         home_team:teams!home_team_id(id, name, badge_url),
         away_team:teams!away_team_id(id, name, badge_url)`
      )
      .or(`home_team_id.in.(${allTeamIds.join(",")}),away_team_id.in.(${allTeamIds.join(",")})`)
      .order("match_date", { ascending: false })
      .limit(30);

    const stadium =
      (matchesRaw || []).find((m: any) => m.home_team?.id && allTeamIds.includes(m.home_team.id) && m.venue_name)?.venue_name ||
      null;

    // 4. Recommended players for this club's tier (7c)
    let recommended: any[] = [];
    if (team.tier) {
      const { data: reports } = await db
        .from("scouting_reports")
        .select("id, player_id, created_at, recommendation, sponda_data, author_name")
        .order("created_at", { ascending: false })
        .limit(500);

      // Keep latest report per player outside this club
      const latestByPlayer = new Map<string, any>();
      const squadSet = new Set<string>(squadIds);
      for (const r of reports || []) {
        if (!r.player_id || squadSet.has(r.player_id) || latestByPlayer.has(r.player_id)) continue;
        const sp = r.sponda_data || {};
        const fitNow = sp.tierNow === team.tier;
        const fitAlso = Array.isArray(sp.tierAlso) && sp.tierAlso.includes(team.tier);
        const fitPotential = sp.tierPotential === team.tier;
        if (!fitNow && !fitAlso && !fitPotential) continue;
        latestByPlayer.set(r.player_id, {
          ...r,
          fit: fitNow ? "Now" : fitAlso ? "Can also play" : "Potential",
        });
      }

      const recIds = Array.from(latestByPlayer.keys());
      if (recIds.length) {
        const [{ data: recPlayers }, recSeasonRows] = await Promise.all([
          db
            .from("players")
            .select(
              "id, name, match_name, country, birth_date, photo_url, fotmob_photo_url, primary_position, market_value, contract_expires, current_team_id, fm_team_name, teams:current_team_id(id, name, badge_url, competition_id, league_name)"
            )
            .in("id", recIds),
          fetchSeasonStatsRows(
            db,
            "id, player_id, competition_id, demarcacion, nota_global:ovr_league, ovr_world, minutes_played, radar_data, seasons(name, start_date, is_active, end_date), competitions(name, country)",
            (q) => (v2 ? q.in("player_id", recIds) : q.in("player_id", recIds).gt("ovr_league", 0))
          ).then((rows: any[]) => withV2(rows, v2, "nota_global")),
        ]);

        // Load competitions to map fromLeagueTier
        let allComps: any[] = [];
        const cRes = await db.from("competitions").select("id, name, tier");
        if (!cRes.error) allComps = cRes.data || [];
        const compTierById = new Map<string, string>(allComps.filter((c) => c.tier).map((c) => [c.id, c.tier]));
        const compTierByName = new Map<string, string>(
          allComps.filter((c) => c.tier && c.name).map((c) => [c.name.toLowerCase(), c.tier])
        );

        // v3.9: rating = her domestic league row of her latest rated season (as everywhere else)
        const recRowsByPlayer = new Map<string, any[]>();
        for (const r of recSeasonRows || []) recRowsByPlayer.set(r.player_id, [...(recRowsByPlayer.get(r.player_id) || []), r]);
        const recStatMap = new Map<string, { ovr: number | null; perfil: string | null }>();
        for (const [pid, rs] of Array.from(recRowsByPlayer.entries())) {
          const best = seasonRatingRow(rs.filter((r) => isRated(r, "nota_global"))) || rs[0];
          recStatMap.set(pid, {
            ovr: best?.nota_global != null ? Math.round(Number(best.nota_global)) : null,
            perfil: best?.radar_data?.perfil || null,
          });
        }

        recommended = (recPlayers || []).map((rp: any) => {
          const rep = latestByPlayer.get(rp.id);
          const sp = rep.sponda_data || {};
          const st = recStatMap.get(rp.id);
          const age = rp.birth_date
            ? Math.floor((Date.now() - new Date(rp.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
            : null;
          const cStatus = getContractStatus(rp.contract_expires);
          const fromLeagueTier =
            (rp.teams?.competition_id ? compTierById.get(rp.teams.competition_id) : null) ||
            (rp.teams?.league_name ? compTierByName.get(rp.teams.league_name.toLowerCase()) : null) ||
            null;
          const decisionRaw = sp.scoutDecision || (rep.recommendation === "sign_tier_a" ? "Sign" : rep.recommendation === "pass" ? "Decline" : "Follow");

          return {
            id: rp.id,
            name: rp.name,
            matchName: rp.match_name || rp.name,
            country: rp.country || null,
            age,
            photoUrl: rp.fotmob_photo_url || rp.photo_url || null,
            clubId: rp.teams?.id || null,
            clubName: rp.fm_team_name || rp.teams?.name || "Unattached",
            clubBadgeUrl: rp.teams?.badge_url || null,
            fromLeagueTier,
            toLeagueTier: comp?.tier || null,
            position: rp.primary_position || "Midfielder",
            positionalProfile: st?.perfil || sp.positionalProfiles?.[0] || null,
            positionGroup: getPositionGroup(rp.primary_position),
            ovr: st?.ovr ?? null,
            fit: rep.fit,
            marketValue: rp.market_value != null ? Number(rp.market_value) : null,
            contractUntil: rp.contract_expires || null,
            monthsLeft: cStatus.monthsLeft,
            lastReport: {
              id: rep.id,
              decision: decisionRaw.replace(/^To\s+/i, ""),
              date: rep.created_at,
              scoutName: sp.scoutName || rep.author_name || "Scout",
            },
          };
        });
      }
    }

    return NextResponse.json({
      club: {
        id: team.id,
        name: team.name,
        shortName: team.short_name || null,
        country: team.country || comp?.country || null,
        badgeUrl: team.badge_url || null,
        leagueId: comp?.id || team.competition_id || null,
        leagueName: comp?.name || team.league_name || null,
        leagueTier: comp?.tier || null,
        leaguePosition: null,
        stadium,
        tier: team.tier || null,
        tierUpdatedBy: team.tier_updated_by || null,
        tierUpdatedAt: team.tier_updated_at || null,
        optaRating:
          team.opta_rating != null
            ? Number(team.opta_rating)
            : optaWithRating?.opta_rating != null
              ? Number(optaWithRating.opta_rating)
              : null,
        optaGlobalRank:
          team.opta_global_rank != null
            ? Number(team.opta_global_rank)
            : optaWithRating?.opta_global_rank != null
              ? Number(optaWithRating.opta_global_rank)
              : null,
        optaRatingUpdatedAt: team.opta_rating_updated_at || optaWithRating?.opta_rating_updated_at || null,
      },
      tierHistory,
      kpis: {
        squadCount: squad.length,
        avgAge: ages.length ? Number((ages.reduce((a: number, b: number) => a + b, 0) / ages.length).toFixed(1)) : null,
        avgOvr: ovrs.length ? Math.round(ovrs.reduce((a: number, b: number) => a + b, 0) / ovrs.length) : null,
        avgWorld: wlds.length ? Math.round(wlds.reduce((a: number, b: number) => a + b, 0) / wlds.length) : null,
        squadValue,
        contractsExpiring12m,
      },
      squad,
      matches: (matchesRaw || []).map((m: any) => ({
        id: m.id,
        date: m.match_date,
        status: m.status,
        week: m.week,
        competition: m.competitions?.name || null,
        home: m.home_team,
        away: m.away_team,
        homeScore: m.home_score,
        awayScore: m.away_score,
      })),
      recommended,
      canEdit,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Failed to load club" }, { status: 500 });
  }
}
