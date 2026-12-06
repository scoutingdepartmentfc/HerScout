import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, createAdminToken } from "@/lib/adminSession";

/**
 * POST /api/players/warm — lo llama el pipeline diario al terminar (GitHub Actions) para dejar el listado de
 * jugadoras recalculado y guardado (lib/playersSnapshot): así la primera visita del día no espera ~15 s.
 * Protegido con la cabecera x-warm-secret = PLAYERS_WARM_SECRET (no usa la sesión de login).
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const secret = process.env.PLAYERS_WARM_SECRET || "";
  if (secret.length < 16 || req.headers.get("x-warm-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const url = new URL(`/api/players?season=all&format=compact&limit=1&rebuild=1&v=warm${started}`, req.nextUrl.origin);
  const res = await fetch(url, { headers: { cookie: `${ADMIN_COOKIE}=${await createAdminToken()}` }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  return NextResponse.json(
    { ok: res.ok, status: res.status, total: body?.total ?? null, ms: Date.now() - started },
    { status: res.ok ? 200 : 502 }
  );
}
