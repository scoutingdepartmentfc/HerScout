import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/adminGuard";

function parseCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => ({}));
  const csvText = String(body.csv || "");
  if (!csvText.trim()) return NextResponse.json({ error: "csv is required" }, { status: 400 });

  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return NextResponse.json({ error: "CSV has no data rows" }, { status: 400 });
  const sep = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";

  const teams: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: tErr } = await db.from("teams").select("id, name").range(from, from + 999);
    if (tErr) return NextResponse.json({ error: tErr.message }, { status: 500 });
    teams.push(...(data || []));
    if (!data || data.length < 1000) break;
  }

  const byId = new Map<string, string>((teams || []).map((t: any) => [t.id, t.id]));
  const byName = new Map<string, string>(
    (teams || []).filter((t: any) => t.name).map((t: any) => [String(t.name).trim().toLowerCase(), t.id])
  );

  const nowIso = new Date().toISOString();
  let parsed = 0;
  let updated = 0;

  const updates: { id: string; rating: number; globalRank: number | null }[] = [];
  const seenTargetIds = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], sep);
    if (cols.length < 3) continue;
    const [optaIdRaw, teamRaw, ratingRaw, rkRaw] = cols;
    const optaId = (optaIdRaw || "").trim();
    const teamName = (teamRaw || "").trim();
    const rating = Number(String(ratingRaw || "").replace(",", "."));
    const globalRank = rkRaw ? parseInt(rkRaw, 10) : null;
    if (!Number.isFinite(rating)) continue;
    parsed++;

    const targetId = optaId ? byId.get(optaId) : undefined;
    if (!targetId || seenTargetIds.has(targetId)) continue;
    seenTargetIds.add(targetId);
    updates.push({ id: targetId, rating, globalRank: Number.isFinite(globalRank) ? globalRank : null });
  }

  // Execute updates in parallel batches of 25
  for (let i = 0; i < updates.length; i += 25) {
    const batch = updates.slice(i, i + 25);
    const results = await Promise.all(
      batch.map((u) =>
        db
          .from("teams")
          .update({
            opta_rating: u.rating,
            opta_global_rank: u.globalRank,
            opta_rating_updated_at: nowIso,
          })
          .eq("id", u.id)
      )
    );
    for (const r of results) {
      if (r.error) return NextResponse.json({ error: `Database error: ${r.error.message}` }, { status: 500 });
      updated++;
    }
  }

  return NextResponse.json({ ok: true, parsed, updated });
}
