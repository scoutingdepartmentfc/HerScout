import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { invalidatePlayersSnapshots } from "@/lib/playersSnapshot";

export const runtime = "nodejs";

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
 * Saves a position fixed by hand (players.manual_overrides.primary_position) and marks it as pending
 * (manual_overrides.position_pending = timestamp). The rating is not recalculated here: the next automatic data update
 * (pipeline.yml → python -m pipeline.demarcacion_manual --pendientes) re-rates every pending player in one go, each
 * league-season once, and clears the mark. The list and the profile show the new position right away.
 */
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

  const now = new Date().toISOString();
  const overrides = { ...(player.manual_overrides || {}), primary_position: position, position_pending: now };
  const { error: updPlayerErr } = await db
    .from("players")
    .update({
      primary_position: position,
      grupo_demarcacion: grupo,
      manual_overrides: overrides,
      manual_updated_at: now,
    })
    .eq("id", playerId);
  if (updPlayerErr) {
    return NextResponse.json({ error: updPlayerErr.message }, { status: 500 });
  }

  // Invalidate in-memory caches for /api/players and /api/players/[id]/radar
  const g = globalThis as { __herscoutPlayersCacheResetAt?: number; __herscoutRadarCacheResetAt?: number };
  g.__herscoutPlayersCacheResetAt = Date.now();
  g.__herscoutRadarCacheResetAt = Date.now();
  // ...and the stored list every instance reads (lib/playersSnapshot)
  await invalidatePlayersSnapshots();

  return NextResponse.json({ ok: true, position, grupoDemarcacion: grupo, pending: true });
}
