import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { getSessionIdentity } from "@/lib/scoutAuthServer";
import { normalizeClubKey } from "@/lib/clubTiers";

export type ClubUserRole = "coach" | "analyst" | "scout" | "sporting_director" | "admin";

export const CLUB_ROLE_LABELS: Record<ClubUserRole, string> = {
  coach: "Coach",
  analyst: "Analyst",
  scout: "Scout",
  sporting_director: "Sporting director",
  admin: "Admin",
};

export const DEFAULT_FINANCE_ROLES: ClubUserRole[] = ["sporting_director", "admin"];

export function sanitizeClubRole(raw: unknown, fallbackScoutRole?: string | null): ClubUserRole {
  if (
    raw === "coach" ||
    raw === "analyst" ||
    raw === "scout" ||
    raw === "sporting_director" ||
    raw === "admin"
  ) {
    return raw;
  }
  if (fallbackScoutRole === "admin") return "admin";
  if (fallbackScoutRole === "viewer") return "analyst";
  return "scout";
}

export interface MyClubSession {
  db: any;
  isPlatformAdmin: boolean;
  scoutId: string | null;
  userName: string;
  userEmail: string | null;
  organizationId: string | null;
  organizationName: string | null;
  clubId: string | null;
  clubRole: ClubUserRole;
  financeRoles: ClubUserRole[];
  hasFinanceAccess: boolean;
}

/**
 * Resolves the caller's organization, linked Sponda club, club role, and finance permission.
 * Club data is strictly scoped to organizationId.
 */
export async function resolveMyClubSession(req: NextRequest): Promise<MyClubSession | null> {
  const db = supabaseAdmin as any;
  if (!db) return null;

  const { isPlatformAdmin, scoutSession } = await getSessionIdentity(req);
  if (!isPlatformAdmin && !scoutSession) return null;

  const requestedOrgId = new URL(req.url).searchParams.get("orgId") || req.headers.get("x-org-id") || null;

  let orgId: string | null = null;
  let clubRole: ClubUserRole = isPlatformAdmin ? "admin" : "scout";
  let scoutId: string | null = null;
  let userName = isPlatformAdmin ? "Administrator" : "Scout";
  let userEmail: string | null = process.env.ADMIN_EMAIL || null;

  if (scoutSession) {
    const { data: scout } = await db
      .from("scouts")
      .select("id, name, email, role, club_role, status, organization_id")
      .eq("id", scoutSession.scoutId)
      .maybeSingle();

    if (!scout || scout.status === "disabled") return null;
    scoutId = scout.id;
    userName = scout.name || userName;
    userEmail = scout.email || userEmail;
    clubRole = sanitizeClubRole(scout.club_role, scout.role);

    if (scout.role === "admin" && requestedOrgId) {
      orgId = requestedOrgId;
    } else {
      orgId = scout.organization_id || null;
    }
  } else if (isPlatformAdmin) {
    orgId = requestedOrgId;
  }

  // Fallback for platform admin: pick the first organization that has a club linked
  let orgRow: any = null;
  if (orgId) {
    const { data } = await db
      .from("organizations")
      .select("id, name, short_name, club_id, finance_roles")
      .eq("id", orgId)
      .maybeSingle();
    orgRow = data || null;
  } else if (isPlatformAdmin) {
    const { data } = await db
      .from("organizations")
      .select("id, name, short_name, club_id, finance_roles")
      .not("club_id", "is", null)
      .order("name")
      .limit(1);
    orgRow = data?.[0] || null;
    if (!orgRow) {
      const { data: anyOrg } = await db
        .from("organizations")
        .select("id, name, short_name, club_id, finance_roles")
        .order("name")
        .limit(1);
      orgRow = anyOrg?.[0] || null;
    }
    orgId = orgRow?.id || null;
  }

  const financeRoles: ClubUserRole[] = Array.isArray(orgRow?.finance_roles)
    ? orgRow.finance_roles.map((r: unknown) => sanitizeClubRole(r))
    : DEFAULT_FINANCE_ROLES;

  const hasFinanceAccess =
    isPlatformAdmin || clubRole === "admin" || financeRoles.includes(clubRole);

  return {
    db,
    isPlatformAdmin,
    scoutId,
    userName,
    userEmail,
    organizationId: orgRow?.id || orgId,
    organizationName: orgRow?.name || null,
    clubId: orgRow?.club_id || null,
    clubRole,
    financeRoles,
    hasFinanceAccess,
  };
}

export function unauthorizedResponse() {
  return NextResponse.json({ error: "Authentication required" }, { status: 401 });
}

export function forbiddenFinanceResponse() {
  return NextResponse.json({ error: "Finance access is restricted for your role" }, { status: 403 });
}

/**
 * Resolves all team IDs belonging to the same club (sd- team + linked Opta/alias teams)
 * so fixtures, lineups, and squad queries work seamlessly across Opta and Soccerdonna IDs.
 */
export async function resolveClubTeamIds(db: any, clubId: string): Promise<{ team: any; allTeamIds: string[] }> {
  const { data: team } = await db
    .from("teams")
    .select("id, name, short_name, country, badge_url, competition_id, league_name, tier, sd_team_id")
    .eq("id", clubId)
    .maybeSingle();

  if (!team) return { team: null, allTeamIds: [clubId] };

  const normClub = normalizeClubKey(team.name);
  const [{ data: linkedOptas }, { data: bySdId }, { data: candidateTeams }] = await Promise.all([
    clubId.startsWith("sd-")
      ? db.from("teams").select("id, name, competition_id, tier").eq("sd_team_id", clubId)
      : Promise.resolve({ data: [] }),
    team.sd_team_id
      ? db.from("teams").select("id, name, competition_id, tier").or(`id.eq.${team.sd_team_id},sd_team_id.eq.${team.sd_team_id}`)
      : Promise.resolve({ data: [] }),
    normClub
      ? db.from("teams").select("id, name, competition_id, tier").ilike("name", `%${normClub.split(" ")[0]}%`)
      : Promise.resolve({ data: [] }),
  ]);

  const aliasMatches = (candidateTeams || []).filter(
    (t: any) => t.name === team.name || (normClub && normalizeClubKey(t.name) === normClub)
  );

  const ids = Array.from(
    new Set<string>([
      clubId,
      ...(linkedOptas || []).map((t: any) => t.id),
      ...(bySdId || []).map((t: any) => t.id),
      ...aliasMatches.map((t: any) => t.id),
    ])
  );

  if (!team.tier) {
    const tierSource = [...(linkedOptas || []), ...(bySdId || []), ...aliasMatches].find((t: any) => t.tier);
    if (tierSource) team.tier = tierSource.tier;
  }

  return { team, allTeamIds: ids };
}
