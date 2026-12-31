import { NextRequest, NextResponse } from "next/server";
import {
  forbiddenFinanceResponse,
  resolveClubTeamIds,
  resolveMyClubSession,
  unauthorizedResponse,
} from "@/lib/myClubServer";
import { getContractStatus } from "@/lib/scorePalette";

export const runtime = "nodejs";

const DEFAULT_COST_LINES = [
  { slug: "staff_wages", name: "Staff wages", sort_order: 1 },
  { slug: "travel_hotels", name: "Travel & hotels", sort_order: 2 },
  { slug: "medical_physio", name: "Medical & physio", sort_order: 3 },
  { slug: "scouting", name: "Scouting", sort_order: 4 },
  { slug: "agent_fees", name: "Agent fees", sort_order: 5 },
  { slug: "bonuses", name: "Bonuses", sort_order: 6 },
  { slug: "equipment_other", name: "Equipment & other", sort_order: 7 },
];

export async function GET(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.hasFinanceAccess) return forbiddenFinanceResponse();
  if (!session.organizationId || !session.clubId) {
    return NextResponse.json({ error: "No club linked" }, { status: 400 });
  }

  const { db, organizationId, clubId } = session;
  const seasonLabel = "26/27";

  // Ensure default budget & cost lines exist
  let { data: budget } = await db
    .from("club_budgets")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("season_label", seasonLabel)
    .maybeSingle();

  if (!budget) {
    const ins = await db
      .from("club_budgets")
      .insert({
        organization_id: organizationId,
        season_label: seasonLabel,
        total_budget: 0,
        player_wages_budget: 0,
        transfers_budget: 0,
      })
      .select()
      .single();
    budget = ins.data;
  }

  let { data: lines } = await db
    .from("club_budget_lines")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("season_label", seasonLabel)
    .order("sort_order");

  if (!lines || lines.length === 0) {
    const insLines = await db
      .from("club_budget_lines")
      .insert(
        DEFAULT_COST_LINES.map((l) => ({
          organization_id: organizationId,
          season_label: seasonLabel,
          name: l.name,
          slug: l.slug,
          budget_amount: 0,
          sort_order: l.sort_order,
          is_system: true,
        }))
      )
      .select();
    lines = insLines.data || [];
  }

  const { allTeamIds } = await resolveClubTeamIds(db, clubId);

  const [entriesRes, tripsRes, metaRes, playersRes, scenariosRes, wlRes] = await Promise.all([
    db.from("club_budget_entries").select("*").eq("organization_id", organizationId).order("entry_date", { ascending: false }),
    db.from("club_trips").select("id, title, cost").eq("organization_id", organizationId),
    db.from("club_roster_meta").select("*").eq("organization_id", organizationId),
    db.from("players").select("id, name, match_name, contract_expires, market_value").in("current_team_id", allTeamIds),
    db.from("club_financial_scenarios").select("*").eq("organization_id", organizationId).eq("season_label", seasonLabel).order("created_at"),
    db.from("watchlists").select("id").eq("organization_id", organizationId),
  ]);

  const entries = entriesRes.data || [];
  const tripsCost = (tripsRes.data || []).reduce((s: number, t: any) => s + Number(t.cost || 0), 0);
  const metaList = metaRes.data || [];
  const metaByPlayer = new Map<string, any>(metaList.map((m: any) => [m.player_id, m]));

  // Squad wages & contracts ending
  let playerWagesUsed = 0;
  let contractsEndingCount = 0;
  let contractsEndingWages = 0;
  const rosterForSim: { id: string; name: string; annualWage: number }[] = [];

  for (const p of playersRes.data || []) {
    const m = metaByPlayer.get(p.id);
    if (m?.squad_role === "on_loan") continue;
    const wage = Number(m?.annual_wage || 0);
    playerWagesUsed += wage;
    rosterForSim.push({ id: p.id, name: p.match_name || p.name, annualWage: wage });

    const cs = getContractStatus(m?.contract_until_override || p.contract_expires);
    if (cs.monthsLeft != null && cs.monthsLeft <= 12) {
      contractsEndingCount++;
      contractsEndingWages += wage;
    }
  }

  const transfersUsed = entries
    .filter((e: any) => e.category === "transfer")
    .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  const usedByLine = new Map<string, number>();
  for (const e of entries) {
    if (e.category === "line" && e.line_id) {
      usedByLine.set(e.line_id, (usedByLine.get(e.line_id) || 0) + Number(e.amount || 0));
    }
  }

  const enrichedLines = (lines || []).map((l: any) => {
    const manualUsed = usedByLine.get(l.id) || 0;
    const fromTrips = l.slug === "travel_hotels" ? tripsCost : 0;
    return {
      ...l,
      budget_amount: Number(l.budget_amount || 0),
      used_amount: manualUsed + fromTrips,
      from_trips: fromTrips,
    };
  });

  const otherUsedTotal = enrichedLines.reduce((s: number, l: any) => s + l.used_amount, 0);
  const totalBudget = Number(budget?.total_budget || 0);
  const totalUsed = playerWagesUsed + transfersUsed + otherUsedTotal;

  // Watchlist candidates for Sign move
  const wlIds = (wlRes.data || []).map((w: any) => w.id);
  let watchlistCandidates: any[] = [];
  if (wlIds.length) {
    const { data: wlp } = await db
      .from("watchlist_players")
      .select("player_id, players:player_id(id, name, match_name, market_value)")
      .in("watchlist_id", wlIds)
      .limit(40);
    const seen = new Set<string>();
    for (const row of wlp || []) {
      const pl = row.players;
      if (!pl?.id || seen.has(pl.id)) continue;
      seen.add(pl.id);
      watchlistCandidates.push({
        id: pl.id,
        name: pl.match_name || pl.name,
        marketValue: pl.market_value ? Number(pl.market_value) : 0,
      });
    }
  }

  let scenarios = scenariosRes.data || [];
  if (scenarios.length === 0) {
    const insSc = await db
      .from("club_financial_scenarios")
      .insert({
        organization_id: organizationId,
        season_label: seasonLabel,
        name: "Scenario A",
        moves: [],
      })
      .select()
      .single();
    if (insSc.data) scenarios = [insSc.data];
  }

  return NextResponse.json({
    budget: {
      totalBudget,
      playerWagesBudget: Number(budget?.player_wages_budget || 0),
      transfersBudget: Number(budget?.transfers_budget || 0),
      playerWagesUsed,
      transfersUsed,
      otherUsedTotal,
      totalUsed,
      totalLeft: totalBudget - totalUsed,
      contractsEndingCount,
      contractsEndingWages,
    },
    lines: enrichedLines,
    entries,
    scenarios,
    rosterForSim,
    watchlistCandidates,
  });
}

export async function POST(req: NextRequest) {
  const session = await resolveMyClubSession(req);
  if (!session) return unauthorizedResponse();
  if (!session.hasFinanceAccess) return forbiddenFinanceResponse();
  if (!session.organizationId) return NextResponse.json({ error: "No organization" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const { db, organizationId, userName } = session;
  const seasonLabel = "26/27";

  if (body.action === "updateBudget") {
    const patch: Record<string, any> = {
      organization_id: organizationId,
      season_label: seasonLabel,
      updated_by: userName,
      updated_at: new Date().toISOString(),
    };
    if (body.totalBudget !== undefined) patch.total_budget = Number(body.totalBudget || 0);
    if (body.playerWagesBudget !== undefined) patch.player_wages_budget = Number(body.playerWagesBudget || 0);
    if (body.transfersBudget !== undefined) patch.transfers_budget = Number(body.transfersBudget || 0);
    await db.from("club_budgets").upsert(patch, { onConflict: "organization_id,season_label" });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "addLine") {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 });
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    await db.from("club_budget_lines").insert({
      organization_id: organizationId,
      season_label: seasonLabel,
      name,
      slug,
      budget_amount: Number(body.budgetAmount || 0),
      sort_order: 50,
      is_system: false,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "updateLine" && body.id) {
    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.name !== undefined) patch.name = String(body.name);
    if (body.budgetAmount !== undefined) patch.budget_amount = Number(body.budgetAmount || 0);
    await db.from("club_budget_lines").update(patch).eq("id", body.id).eq("organization_id", organizationId);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "deleteLine" && body.id) {
    await db.from("club_budget_lines").delete().eq("id", body.id).eq("organization_id", organizationId);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "addEntry") {
    await db.from("club_budget_entries").insert({
      organization_id: organizationId,
      line_id: body.lineId || null,
      category: body.category === "transfer" ? "transfer" : "line",
      amount: Number(body.amount || 0),
      entry_date: body.entryDate || new Date().toISOString().slice(0, 10),
      note: body.note || null,
      created_by: userName,
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "saveScenario") {
    if (body.id) {
      await db
        .from("club_financial_scenarios")
        .update({
          name: body.name || "Scenario",
          moves: Array.isArray(body.moves) ? body.moves : [],
          updated_at: new Date().toISOString(),
        })
        .eq("id", body.id)
        .eq("organization_id", organizationId);
      return NextResponse.json({ ok: true });
    }
    const { data } = await db
      .from("club_financial_scenarios")
      .insert({
        organization_id: organizationId,
        season_label: seasonLabel,
        name: body.name || "New Scenario",
        moves: Array.isArray(body.moves) ? body.moves : [],
        created_by: userName,
      })
      .select()
      .single();
    return NextResponse.json({ scenario: data });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
