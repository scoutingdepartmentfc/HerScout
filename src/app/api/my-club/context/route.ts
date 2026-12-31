import { NextRequest, NextResponse } from "next/server";
import {
  CLUB_ROLE_LABELS,
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();

  const base = {
    organizationId: session.organizationId,
    organizationName: session.organizationName,
    role: session.clubRole,
    roleLabel: CLUB_ROLE_LABELS[session.clubRole] || session.clubRole,
    hasFinanceAccess: session.hasFinanceAccess,
    isPlatformAdmin: session.isPlatformAdmin,
  };

  if (!session.clubId) {
    return NextResponse.json({ ...base, hasClub: false, club: null });
  }

  const { db } = session;
  const { team, allTeamIds } = await resolveClubTeamIds(db, session.clubId);
  if (!team) {
    return NextResponse.json({ ...base, hasClub: false, club: null });
  }

  // Competition, active season, and standing (position & points from played league matches)
  let comp: any = null;
  if (team.competition_id) {
    const { data } = await db
      .from("competitions")
      .select("id, name, country, logo_url, tier")
      .eq("id", team.competition_id)
      .maybeSingle();
    comp = data || null;
  } else if (team.league_name) {
    const { data } = await db
      .from("competitions")
      .select("id, name, country, logo_url, tier")
      .ilike("name", team.league_name)
      .maybeSingle();
    comp = data || null;
  }

  let seasonName = "26/27";
  let position: number | null = null;
  let points: number | null = null;

  if (comp?.id) {
    const { data: seasons } = await db
      .from("seasons")
      .select("id, name, is_active, start_date")
      .eq("competition_id", comp.id)
      .order("start_date", { ascending: false })
      .limit(3);
    const activeSeason = (seasons || []).find((s: any) => s.is_active) || seasons?.[0] || null;
    if (activeSeason?.name) seasonName = activeSeason.name;

    if (activeSeason?.id) {
      const { data: leagueMatches } = await db
        .from("matches")
        .select("home_team_id, away_team_id, home_score, away_score, status")
        .eq("competition_id", comp.id)
        .eq("season_id", activeSeason.id)
        .eq("status", "Played");

      if (leagueMatches && leagueMatches.length > 0) {
        const table = new Map<string, { pts: number; gd: number; gf: number }>();
        const add = (tid: string, pts: number, gf: number, ga: number) => {
          const cur = table.get(tid) || { pts: 0, gd: 0, gf: 0 };
          cur.pts += pts;
          cur.gd += gf - ga;
          cur.gf += gf;
          table.set(tid, cur);
        };
        for (const m of leagueMatches) {
          const hs = Number(m.home_score ?? 0);
          const as = Number(m.away_score ?? 0);
          if (hs > as) {
            add(m.home_team_id, 3, hs, as);
            add(m.away_team_id, 0, as, hs);
          } else if (as > hs) {
            add(m.home_team_id, 0, hs, as);
            add(m.away_team_id, 3, as, hs);
          } else {
            add(m.home_team_id, 1, hs, as);
            add(m.away_team_id, 1, as, hs);
          }
        }
        const sorted = Array.from(table.entries()).sort(
          (a, b) => b[1].pts - a[1].pts || b[1].gd - a[1].gd || b[1].gf - a[1].gf
        );
        const idx = sorted.findIndex(([tid]) => allTeamIds.includes(tid));
        if (idx >= 0) {
          position = idx + 1;
          points = sorted[idx][1].pts;
        }
      }
    }
  }

  return NextResponse.json({
    ...base,
    hasClub: true,
    club: {
      id: team.id,
      allTeamIds,
      name: team.name,
      shortName: team.short_name || team.name,
      badgeUrl: team.badge_url || null,
      leagueName: comp?.name || team.league_name || null,
      leagueLevel: comp?.tier || team.tier || null,
      competitionId: comp?.id || team.competition_id || null,
      country: comp?.country || team.country || null,
      position,
      points,
      seasonName,
    },
  });
}
