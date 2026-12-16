import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { InputError, actingScout, agentFields, body, ok, requireAgency, toAgent, uuid, withScope } from "@/lib/agencies/server";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };
const COLS = "id, agency_id, name, phone, email, notes";

/** POST { name, phone, email } → { agent } */
export const POST = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const b = await body(req);
    const row = ok<any>(
      await s.db.from("agents").insert({ ...agentFields({ ...b, name: b.name }), agency_id: a.id, created_by: await actingScout(s) }).select(COLS).single()
    );
    return { agent: toAgent(row) };
  });

/** PATCH { agentId, name?, phone?, email?, notes? } */
export const PATCH = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const b = await body(req);
    const rows = ok<any[]>(
      await s.db
        .from("agents")
        .update({ ...agentFields(b), updated_at: new Date().toISOString() })
        .eq("id", uuid(b.agentId, "Agent"))
        .eq("agency_id", a.id)
        .select("id")
    );
    if (!rows.length) throw new InputError("Agent not found", 404);
    return { ok: true };
  });

/** DELETE ?agentId= (admins): her players stay with the agency, without an agent. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    ok(await s.db.from("agents").delete().eq("id", uuid(req.nextUrl.searchParams.get("agentId"), "Agent")).eq("agency_id", a.id));
    return { ok: true };
  });
}
