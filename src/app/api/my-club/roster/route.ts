import { NextRequest, NextResponse } from "next/server";
import {
  forbiddenFinanceResponse,
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";
import { fetchSeasonStatsRows } from "@/lib/seasonStatsRows";
import { isRated, seasonRatingRow } from "@/lib/currentSeason";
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

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ error: "No club linked" }, { status: 400 });
  }

  const { db, organizationId, clubId, hasFinanceAccess } = session;
  const searchPlayers = new URL(req.url).searchParams.get("searchPlayers")?.trim() || "";

  if (searchPlayers) {
    const { data: found } = await db
      .from("players")
      .select("id, name, match_name, primary_position, grupo_demarcacion, photo_url, country, fm_team_name")
      .or(`name.ilike.%${searchPlayers}%,match_name.ilike.%${searchPlayers}%`)
      .order("name")
      .limit(20);
    return NextResponse.json({ players: found || [] });
  }

  const { allTeamIds } = await resolveClubTeamIds(db, clubId);

  // 1. Load private roster meta for this organization
  let metaRows: any[] = [];
  const metaRes = await db
    .from("club_roster_meta")
    .select("*")
    .eq("organization_id", organizationId);
  if (!metaRes.error) metaRows = metaRes.data || [];
  const metaByPlayer = new Map<string, any>(metaRows.map((m: any) => [m.player_id, m]));
  const extraIds = metaRows.map((m: any) => m.player_id).filter(Boolean);

  // 2. Load squad players (club current_team_id + manual/loaned overrides)
  const orParts = [`current_team_id.in.(${allTeamIds.join(",")})`];
  if (extraIds.length > 0) orParts.push(`id.in.(${extraIds.join(",")})`);

  const { data: rawPlayers, error: pErr } = await db
    .from("players")
    .select(
      "id, name, match_name, country, birth_date, photo_url, fotmob_photo_url, primary_position, grupo_demarcacion, contract_expires, market_value, current_team_id"
    )
    .or(orParts.join(","))
    .order("name");
  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });

  const players = rawPlayers || [];
  const playerIds = players.map((p: any) => p.id);

  // 3. Load season stats, injuries, and agent representations in parallel
  const [seasonRows, injuriesRes, repsRes] = await Promise.all([
    playerIds.length
      ? fetchSeasonStatsRows(
          db,
          "id, player_id, team_id, competition_id, demarcacion, nota_global:ovr_league, matches_played, minutes_played, goals, assists, seasons(name, start_date, is_active, end_date), competitions(name, country)",
          (q) => q.in("player_id", playerIds)
        )
      : Promise.resolve([]),
    playerIds.length
      ? db
          .from("player_injuries")
          .select("player_id, from_date, until_date, injury")
          .in("player_id", playerIds)
          .order("from_date", { ascending: false })
      : Promise.resolve({ data: [] }),
    playerIds.length
      ? db
          .from("representations")
          .select("player_id, agent_id, is_primary, agents(id, name, email, phone, agency_id)")
          .in("player_id", playerIds)
      : Promise.resolve({ data: [] }),
  ]);

  const statsByPlayer = new Map<string, any[]>();
  for (const r of seasonRows || []) {
    statsByPlayer.set(r.player_id, [...(statsByPlayer.get(r.player_id) || []), r]);
  }

  const injuryByPlayer = new Map<string, any>();
  for (const inj of injuriesRes.data || []) {
    if (!injuryByPlayer.has(inj.player_id) && !inj.until_date) {
      injuryByPlayer.set(inj.player_id, inj);
    }
  }

  const agentByPlayer = new Map<string, { id: string; name: string }>();
  for (const rep of repsRes.data || []) {
    const ag = rep.agents;
    if (!ag?.id) continue;
    if (!agentByPlayer.has(rep.player_id) || rep.is_primary) {
      agentByPlayer.set(rep.player_id, { id: ag.id, name: ag.name });
    }
  }

  const now = Date.now();
  const roster = players.map((p: any) => {
    const meta = metaByPlayer.get(p.id);
    const pRows = statsByPlayer.get(p.id) || [];
    const rated = seasonRatingRow(pRows.filter((r) => isRated(r, "nota_global"))) || pRows[0] || null;
    const score = rated?.nota_global != null ? Math.round(Number(rated.nota_global)) : null;
    const minutes = rated?.minutes_played != null ? Number(rated.minutes_played) : 0;
    const goals = rated?.goals != null ? Number(rated.goals) : 0;
    const assists = rated?.assists != null ? Number(rated.assists) : 0;
    const matchesPlayed = rated?.matches_played != null ? Number(rated.matches_played) : 0;
    const age = p.birth_date
      ? Math.floor((now - new Date(p.birth_date).getTime()) / (365.25 * 24 * 3600 * 1000))
      : null;

    const contractRaw = meta?.contract_until_override || p.contract_expires || null;
    const cStatus = getContractStatus(contractRaw);
    const contractExpiring = cStatus.monthsLeft != null && cStatus.monthsLeft <= 12;

    const openInj = injuryByPlayer.get(p.id);
    const status: "available" | "injured" | "suspended" =
      meta?.availability_status || (openInj ? "injured" : "available");
    const statusNote = meta?.availability_note || openInj?.injury || null;

    const squadRole: "starter" | "rotation" | "prospect" | "on_loan" =
      meta?.squad_role || (minutes >= 600 ? "starter" : minutes >= 180 ? "rotation" : "prospect");

    const agent = agentByPlayer.get(p.id) || null;
    const line = lineOf(p.grupo_demarcacion, p.primary_position);

    return {
      id: p.id,
      name: p.match_name || p.name,
      fullName: p.name,
      photoUrl: p.fotmob_photo_url || p.photo_url || null,
      country: p.country || null,
      position: p.primary_position || p.grupo_demarcacion || "—",
      line,
      age,
      squadRole,
      score,
      minutes,
      goals,
      assists,
      matchesPlayed,
      contractExpires: contractRaw,
      contractYear: contractRaw ? String(contractRaw).slice(0, 4) : null,
      contractExpiring,
      status,
      statusNote,
      expectedReturn: meta?.expected_return || null,
      agentId: agent?.id || null,
      agentName: agent?.name || null,
      isManual: Boolean(meta?.is_manual),
      ...(hasFinanceAccess
        ? { annualWage: meta?.annual_wage != null ? Number(meta.annual_wage) : null }
        : {}),
    };
  });

  // Active squad excludes on_loan from main KPIs unless counted separately
  const mainSquad = roster.filter((r: any) => r.squadRole !== "on_loan");
  const ages = mainSquad.map((r: any) => r.age).filter((x: any): x is number => x != null);
  const scores = mainSquad.map((r: any) => r.score).filter((x: any): x is number => x != null);
  const nationalities = new Set(mainSquad.map((r: any) => r.country).filter(Boolean));
  const contractsEnding = mainSquad.filter((r: any) => r.contractExpiring).length;

  const lineAvg = (ln: "GK" | "DEF" | "MID" | "ATT") => {
    const vals = mainSquad.filter((r: any) => r.line === ln && r.score != null).map((r: any) => r.score as number);
    return vals.length ? Math.round(vals.reduce((a: number, b: number) => a + b, 0) / vals.length) : null;
  };

  const summary = {
    playersCount: mainSquad.length,
    avgAge: ages.length ? Number((ages.reduce((a: number, b: number) => a + b, 0) / ages.length).toFixed(1)) : null,
    avgScore: scores.length ? Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length) : null,
    under23: mainSquad.filter((r: any) => r.age != null && r.age <= 23).length,
    nationalities: nationalities.size,
    contractsEnding,
    topScorers: [...mainSquad]
      .filter((r: any) => r.goals > 0)
      .sort((a: any, b: any) => b.goals - a.goals || b.assists - a.assists)
      .slice(0, 3)
      .map((r: any) => ({ id: r.id, name: r.name, photoUrl: r.photoUrl, value: r.goals })),
    mostMinutes: [...mainSquad]
      .filter((r: any) => r.minutes > 0)
      .sort((a: any, b: any) => b.minutes - a.minutes)
      .slice(0, 3)
      .map((r: any) => ({ id: r.id, name: r.name, photoUrl: r.photoUrl, value: r.minutes })),
    scoreByLine: {
      GK: lineAvg("GK"),
      DEF: lineAvg("DEF"),
      MID: lineAvg("MID"),
      ATT: lineAvg("ATT"),
    },
  };

  return NextResponse.json({
    roster,
    summary,
    hasFinanceAccess,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.organizationId) {
    return NextResponse.json({ error: "No organization" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const { db, organizationId, hasFinanceAccess, userName } = session;

  if (body.action === "importWages") {
    if (!hasFinanceAccess) return forbiddenFinanceResponse();
    const rows: { playerId: string; annualWage: number }[] = Array.isArray(body.rows) ? body.rows : [];
    for (const r of rows) {
      if (!r.playerId || !Number.isFinite(r.annualWage)) continue;
      await db.from("club_roster_meta").upsert(
        {
          organization_id: organizationId,
          player_id: r.playerId,
          annual_wage: Math.max(0, r.annualWage),
          updated_by: userName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,player_id" }
      );
    }
    return NextResponse.json({ ok: true, count: rows.length });
  }

  if (body.action === "removeManual" && body.playerId) {
    await db
      .from("club_roster_meta")
      .delete()
      .eq("organization_id", organizationId)
      .eq("player_id", body.playerId)
      .eq("is_manual", true);
    return NextResponse.json({ ok: true });
  }

  const playerId = typeof body.playerId === "string" ? body.playerId : "";
  if (!playerId) return NextResponse.json({ error: "playerId is required" }, { status: 400 });

  if (body.annualWage !== undefined && !hasFinanceAccess) {
    return forbiddenFinanceResponse();
  }

  const patch: Record<string, any> = {
    organization_id: organizationId,
    player_id: playerId,
    updated_by: userName,
    updated_at: new Date().toISOString(),
  };

  if (["starter", "rotation", "prospect", "on_loan"].includes(body.squadRole)) {
    patch.squad_role = body.squadRole;
  }
  if (["available", "injured", "suspended"].includes(body.status)) {
    patch.availability_status = body.status;
  }
  if (body.statusNote !== undefined) patch.availability_note = body.statusNote || null;
  if (body.expectedReturn !== undefined) patch.expected_return = body.expectedReturn || null;
  if (body.isManual === true) patch.is_manual = true;
  if (body.annualWage !== undefined && hasFinanceAccess) {
    patch.annual_wage = body.annualWage === null || body.annualWage === "" ? null : Number(body.annualWage);
  }

  const { error } = await db
    .from("club_roster_meta")
    .upsert(patch, { onConflict: "organization_id,player_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
