import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { isAdminRequest } from "@/lib/scoutAuthServer";
import {
  DEFAULT_POSITION_PILLARS,
  PILLAR_POSITIONS,
  defaultAllTemplates,
  type PillarPosition,
} from "@/lib/ratingPillars";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const [tplRes, libRes, repRes] = await Promise.all([
    db.from("report_templates").select("*").order("version", { ascending: false }).limit(1),
    db.from("report_pillar_library").select("*").order("name"),
    db.from("scouting_reports").select("id, player_id"),
  ]);

  const latest = tplRes.data?.[0] || null;
  const configs = latest?.configs || defaultAllTemplates();
  const version = latest?.version || 1;

  // Build library per position (merge defaults + DB custom pillars)
  const library: Record<PillarPosition, { name: string; description: string }[]> = {} as any;
  for (const pos of PILLAR_POSITIONS) {
    const map = new Map<string, { name: string; description: string }>();
    for (const d of DEFAULT_POSITION_PILLARS[pos]) {
      map.set(d.name.toLowerCase(), { name: d.name, description: d.description });
    }
    for (const row of libRes.data || []) {
      if (row.position === pos) {
        map.set(row.name.toLowerCase(), { name: row.name, description: row.description || "" });
      }
    }
    library[pos] = Array.from(map.values());
  }

  const reports = repRes.data || [];
  const affectedPlayers = new Set(reports.map((r: any) => r.player_id).filter(Boolean)).size;

  return NextResponse.json({
    version,
    configs,
    library,
    affectedReportsCount: reports.length,
    affectedPlayersCount: affectedPlayers,
  });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const body = await req.json().catch(() => ({}));

  if (body.action === "addPillar") {
    const pos = body.position as PillarPosition;
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    if (!PILLAR_POSITIONS.includes(pos) || !name) {
      return NextResponse.json({ error: "Valid position and name are required" }, { status: 400 });
    }
    const { error } = await db.from("report_pillar_library").insert({
      position: pos,
      name,
      description,
      is_default: false,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "reset") {
    const { data: latest } = await db.from("report_templates").select("version").order("version", { ascending: false }).limit(1);
    const nextVer = (latest?.[0]?.version || 1) + 1;
    const configs = defaultAllTemplates();
    await db.from("report_templates").insert({ version: nextVer, configs, created_by: "Admin (reset)" });
    return NextResponse.json({ ok: true, version: nextVer, configs });
  }

  // Save new template version + optional mapping + review queue
  const configs = body.configs;
  if (!configs || typeof configs !== "object") {
    return NextResponse.json({ error: "configs is required" }, { status: 400 });
  }

  for (const pos of PILLAR_POSITIONS) {
    const c = configs[pos];
    if (!c) continue;
    const sum = [...(c.base || []), ...(c.position || [])].reduce((s, p) => s + Number(p.weight || 0), 0);
    if (sum !== 100) {
      return NextResponse.json({ error: `${pos} weights must sum to 100% (currently ${sum}%)` }, { status: 400 });
    }
  }

  const { data: latest } = await db.from("report_templates").select("version").order("version", { ascending: false }).limit(1);
  const prevVer = latest?.[0]?.version || 1;
  const nextVer = prevVer + 1;

  const { error: insErr } = await db.from("report_templates").insert({
    version: nextVer,
    configs,
    mapping: body.mapping || {},
    created_by: "Admin",
  });
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });

  // Queue reports to review if requested ('active' | 'all' | 'none')
  const scope = body.reviewScope || "active";
  if (scope !== "none") {
    const { data: reps } = await db.from("scouting_reports").select("id, player_id, author_name, created_at");
    const cutoff = Date.now() - 365 * 24 * 3600 * 1000;
    const targetReps = (reps || []).filter((r: any) =>
      scope === "all" ? true : new Date(r.created_at).getTime() >= cutoff
    );
    if (targetReps.length > 0) {
      await db.from("report_review_queue").insert(
        targetReps.map((r: any) => ({
          report_id: r.id,
          player_id: r.player_id,
          author_name: r.author_name || null,
          from_version: prevVer,
          to_version: nextVer,
          mapping: body.mapping || {},
          status: "pending",
        }))
      );
    }
  }

  return NextResponse.json({ ok: true, version: nextVer });
}
