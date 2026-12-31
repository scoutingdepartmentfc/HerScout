import { NextRequest, NextResponse } from "next/server";
import {
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";
import { getContractStatus } from "@/lib/scorePalette";

export const runtime = "nodejs";

function lineOf(grupo?: string | null, pos?: string | null): "GK" | "DEF" | "MID" | "ATT" {
  const g = (grupo || "").toLowerCase();
  const p = (pos || "").toLowerCase();
  if (g.includes("porter") || p === "gk") return "GK";
  if (g.includes("central") || g.includes("lateral") || /^(cb|lb|rb|lwb|rwb|df)/.test(p)) return "DEF";
  if (g.includes("delan") || g.includes("extremo") || /^(st|cf|lw|rw|fw)/.test(p)) return "ATT";
  return "MID";
}

/**
 * Exposes club-specific signals (expiring contracts, thin positions, squad roles)
 * for Sponda picks without rendering a picks UI here (SPEC_MYCLUB.md §6).
 */
export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ active: false, contractsEnding: [], thinPositions: [], byRole: {} });
  }

  const { db, organizationId, clubId } = session;
  const { allTeamIds } = await resolveClubTeamIds(db, clubId);

  const [playersRes, metaRes] = await Promise.all([
    db
      .from("players")
      .select("id, name, match_name, primary_position, grupo_demarcacion, contract_expires")
      .in("current_team_id", allTeamIds),
    db.from("club_roster_meta").select("*").eq("organization_id", organizationId),
  ]);

  const metaByPlayer = new Map<string, any>((metaRes.data || []).map((m: any) => [m.player_id, m]));
  const contractsEnding: any[] = [];
  const lineCounts: Record<"GK" | "DEF" | "MID" | "ATT", number> = { GK: 0, DEF: 0, MID: 0, ATT: 0 };
  const byRole: Record<string, string[]> = { starter: [], rotation: [], prospect: [], on_loan: [] };

  for (const p of playersRes.data || []) {
    const m = metaByPlayer.get(p.id);
    const role = m?.squad_role || "starter";
    byRole[role] = [...(byRole[role] || []), p.id];
    if (role === "on_loan") continue;

    const line = lineOf(p.grupo_demarcacion, p.primary_position);
    lineCounts[line]++;

    const cs = getContractStatus(m?.contract_until_override || p.contract_expires);
    if (cs.monthsLeft != null && cs.monthsLeft <= 12) {
      contractsEnding.push({
        id: p.id,
        name: p.match_name || p.name,
        position: p.primary_position,
        monthsLeft: cs.monthsLeft,
      });
    }
  }

  const minExpected: Record<"GK" | "DEF" | "MID" | "ATT", number> = { GK: 2, DEF: 5, MID: 4, ATT: 4 };
  const thinPositions = (Object.keys(lineCounts) as ("GK" | "DEF" | "MID" | "ATT")[])
    .filter((ln) => lineCounts[ln] < minExpected[ln])
    .map((ln) => ({ line: ln, count: lineCounts[ln], recommendedMin: minExpected[ln] }));

  return NextResponse.json({
    active: true,
    clubId,
    contractsEnding,
    thinPositions,
    byRole,
  });
}
