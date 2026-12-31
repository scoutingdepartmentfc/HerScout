import { NextRequest, NextResponse } from "next/server";
import { resolveMyClubSession } from "@/lib/myClubServer";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export interface SpondaPick {
  key: string;
  name: string;
  why: string;
  question: Record<string, any>;
}

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ enabled: true, picks: [] });

  const session = await resolveMyClubSession(req);
  const orgId = session?.organizationId || null;

  // Check Settings -> sponda_picks_enabled
  const { data: prefRow } = await db
    .from("user_view_prefs")
    .select("value")
    .eq("key", "sponda_picks_enabled")
    .limit(1)
    .maybeSingle();
  if (prefRow?.value?.enabled === false) {
    return NextResponse.json({ enabled: false, picks: [] });
  }

  // Dismissed picks
  const dismissed = new Set<string>();
  if (orgId) {
    const { data: fb } = await db
      .from("sponda_picks_feedback")
      .select("pick_key")
      .eq("organization_id", orgId)
      .eq("action", "dismissed");
    for (const r of fb || []) dismissed.add(r.pick_key);
  }

  const candidates: SpondaPick[] = [];

  // Club picks ONLY when My Club exists for the organization
  if (session?.clubId && orgId) {
    const { data: metaRows } = await db
      .from("club_roster_meta")
      .select("player_id, squad_role")
      .eq("organization_id", orgId);
    const { data: clubPlayers } = await db
      .from("players")
      .select("id, contract_expires")
      .eq("current_team_id", session.clubId);

    const expiring = (clubPlayers || []).filter((p: any) => {
      if (!p.contract_expires) return false;
      const diffM = (new Date(p.contract_expires).getTime() - Date.now()) / (30.44 * 24 * 3600 * 1000);
      return diffM >= 0 && diffM <= 12;
    }).length;

    if (expiring > 0) {
      candidates.push({
        key: "club_expiring_replacements",
        name: "Expiring replacements",
        why: `Your club has ${expiring} contract(s) ending within 12 months`,
        question: { metric: "@ovr", topPct: 15, minMinutes: 450 },
      });
    }
    if ((metaRows || []).length >= 0) {
      candidates.push({
        key: "club_free_window_targets",
        name: "Free next window",
        why: "Matches your club's upcoming window needs",
        question: { freeNextWindow: true, metric: "@ovr", minMinutes: 450 },
      });
    }
  }

  candidates.push(
    {
      key: "pick_u21_cb_aerials",
      name: "U21 CBs · Aerials",
      why: "Young centre-backs dominating aerial duels in top leagues",
      question: { positions: ["Centrales"], ageMax: 21, levels: ["L1", "L2"], metric: "def_aereos_ganados_pct", topPct: 15, minMinutes: 450 },
    },
    {
      key: "pick_gplusa_wingers",
      name: "Productive wingers",
      why: "Wingers leading Goal contributions /90 this season",
      question: { positions: ["Extremos"], metric: "rt_goal_contrib_p90", topPct: 15, minMinutes: 450 },
    },
    {
      key: "pick_progressive_ams",
      name: "Progressive AMs",
      why: "Attacking mids breaking lines with progressive passes",
      question: { positions: ["Mediapuntas"], metric: "rt_prog_passes_p90", topPct: 15, minMinutes: 450 },
    }
  );

  const picks = candidates.filter((c) => !dismissed.has(c.key)).slice(0, 3);
  return NextResponse.json({ enabled: true, picks });
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 500 });
  const session = await resolveMyClubSession(req);
  const body = await req.json().catch(() => ({}));
  if (!body.pickKey || !["saved", "dismissed"].includes(body.action)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  await db.from("sponda_picks_feedback").insert({
    organization_id: session?.organizationId || null,
    scout_id: session?.scoutId || null,
    pick_key: body.pickKey,
    action: body.action,
    reason: body.reason || null,
  });
  return NextResponse.json({ ok: true });
}
