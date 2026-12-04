import { spawn } from "node:child_process";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { competitionWeighted, isCurrentSeason } from "@/lib/currentSeason";
import { dispatchPipeline } from "@/lib/githubDispatch";

export const runtime = "nodejs";
export const maxDuration = 300;

const POSITION_GROUPS: Record<string, string> = {
  Portero: "Porteros",
  "Lateral Derecho": "Laterales",
  "Lateral Izquierdo": "Laterales",
  "Central Derecho": "Centrales",
  "Central Izquierdo": "Centrales",
  Mediocentro: "Medios",
  "Mediocentro Defensivo": "Medios",
  Mediapunta: "Mediapuntas",
  "Extremo Derecho": "Extremos",
  "Extremo Izquierdo": "Extremos",
  Delantero: "Delanteros",
};

/**
 * Recalculates the player's league-seasons with the real rating engine (pipeline/demarcacion_manual.py): the rating
 * is relative to the players of the same position in her league, so it cannot be derived from the stored category
 * notes. Wyscout leagues take a few seconds; Opta ones re-score the whole season from the match cache (~30-60 s each).
 */
function recalcularConMotor(playerId: string): Promise<{ ok: boolean; error?: string; noPython?: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("python3", ["-u", "-m", "pipeline.demarcacion_manual", playerId], {
      cwd: process.cwd(),
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });
    let stderr = "";
    child.stderr.on("data", (c: Buffer) => {
      stderr = (stderr + c.toString("utf-8")).slice(-1500);
    });
    child.on("error", (err: NodeJS.ErrnoException) =>
      resolve({ ok: false, error: err.message, noPython: err.code === "ENOENT" })
    );
    child.on("close", (code) =>
      resolve(code === 0 ? { ok: true } : { ok: false, error: stderr.trim().split("\n").pop() || `exit ${code}` })
    );
  });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const position = String(body?.position || "").trim();
  const grupo = POSITION_GROUPS[position];
  if (!grupo) {
    return NextResponse.json({ error: "Invalid position" }, { status: 400 });
  }

  const playerId = params.id;
  const { data: player, error: pErr } = await db
    .from("players")
    .select("id, manual_overrides")
    .eq("id", playerId)
    .single();
  if (pErr || !player) {
    return NextResponse.json({ error: pErr?.message || "Player not found" }, { status: 404 });
  }

  const overrides = { ...(player.manual_overrides || {}), primary_position: position };
  const { error: updPlayerErr } = await db
    .from("players")
    .update({
      primary_position: position,
      grupo_demarcacion: grupo,
      manual_overrides: overrides,
      manual_updated_at: new Date().toISOString(),
    })
    .eq("id", playerId);
  if (updPlayerErr) {
    return NextResponse.json({ error: updPlayerErr.message }, { status: 500 });
  }

  // The engine re-scores her leagues with the new position (template, comparison pool, profiles) and keeps it on
  // every later pipeline run (manual_overrides.primary_position wins over matches and Wyscout files)
  // Vercel has no Python: there the recalculation runs on GitHub Actions (.github/workflows/demarcacion.yml, ~2-3 min)
  const motor = process.env.VERCEL ? { ok: false, noPython: true } : await recalcularConMotor(playerId);
  if (!motor.ok && motor.noPython) {
    try {
      await dispatchPipeline({ player_id: playerId }, "demarcacion.yml");
    } catch (e: any) {
      return NextResponse.json(
        { error: `Position saved, but the rating recalculation could not be started: ${e?.message || e}` },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true, position, grupoDemarcacion: grupo, notaGlobal: null, pending: true });
  }
  if (!motor.ok) {
    return NextResponse.json(
      { error: `Position saved, but the rating could not be recalculated: ${motor.error}` },
      { status: 500 }
    );
  }

  const { data: statsRows } = await db
    .from("player_season_stats")
    .select("competition_id, nota_global, minutes_played, seasons(is_active, end_date)")
    .eq("player_id", playerId);
  const updatedRows: any[] = statsRows || [];

  // Compute new overall notaGlobal for immediate UI update
  const currentRated = updatedRows.filter((r) => isCurrentSeason(r.seasons) && Number(r.nota_global) > 0);
  const ratedPool = currentRated.length ? currentRated : updatedRows.filter((r) => Number(r.nota_global) > 0);
  const newNotaGlobal = competitionWeighted(ratedPool, "nota_global");

  // Invalidate in-memory caches for /api/players and /api/players/[id]/radar
  const g = globalThis as { __herscoutPlayersCacheResetAt?: number; __herscoutRadarCacheResetAt?: number };
  const now = Date.now();
  g.__herscoutPlayersCacheResetAt = now;
  g.__herscoutRadarCacheResetAt = now;

  return NextResponse.json({
    ok: true,
    position,
    grupoDemarcacion: grupo,
    notaGlobal: newNotaGlobal,
  });
}
