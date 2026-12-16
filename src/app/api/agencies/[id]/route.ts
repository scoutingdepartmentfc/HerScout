import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { InputError, agencyFields, body, ok, requireAgency, toAgency, toAgent, withScope } from "@/lib/agencies/server";
import type { Portfolio } from "@/lib/agencies/types";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

/** GET → { agency, portfolios, reps: [{ playerId, agentId }] } */
export const GET = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const [agents, files, reps] = await Promise.all([
      s.db.from("agents").select("id, agency_id, name, phone, email, notes").eq("agency_id", a.id).order("name").then(ok),
      s.db.from("portfolios").select("id, title, season_label, pages, size_bytes, uploaded_at").eq("agency_id", a.id).order("uploaded_at", { ascending: false }).then(ok),
      s.db.from("representations").select("player_id, agent_id").eq("agency_id", a.id).is("until", null).limit(1000).then(ok),
    ]);
    const portfolios: Portfolio[] = (files as any[]).map((f) => ({
      id: f.id,
      title: f.title,
      seasonLabel: f.season_label,
      pages: f.pages,
      sizeBytes: f.size_bytes,
      uploadedAt: f.uploaded_at,
    }));
    return {
      agency: toAgency(a, (agents as any[]).map(toAgent), portfolios.length),
      portfolios,
      reps: (reps as any[]).map((r) => ({ playerId: r.player_id, agentId: r.agent_id })),
    };
  });

export const PATCH = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    ok(await s.db.from("agencies").update({ ...agencyFields(await body(req)), updated_at: new Date().toISOString() }).eq("id", a.id));
    return { ok: true };
  });

/** Admins only, and only an agency without players (current or past) or PDFs: otherwise, merge it. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const { error } = await s.db.from("agencies").delete().eq("id", a.id);
    if (error?.code === "23503") throw new InputError("This agency has players or PDFs, now or in its history. Merge it into another agency instead.", 409);
    if (error) throw error;
    return { ok: true };
  });
}
