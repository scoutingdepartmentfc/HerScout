import { NextRequest } from "next/server";
import { InputError, actingScout, agencyFields, body, loadAgencies, ok, withScope } from "@/lib/agencies/server";
import { similarAgencies } from "@/lib/agencies/names";

export const dynamic = "force-dynamic";

/** GET → { agencies, reps } of the organisation. */
export const GET = (req: NextRequest) => withScope(req, loadAgencies);

/**
 * POST { name, country, website, phones[], emails[], isIndependent, force } → { id, agentId }
 * or { similar: [{ id, name }] } without creating anything when the name looks like one that exists.
 * Independent agent: the agency and one agent with the same name and contact.
 */
export const POST = (req: NextRequest) =>
  withScope(req, async (s) => {
    const b = await body(req);
    const fields = agencyFields({ ...b, name: b.name });
    if (b.force !== true) {
      const { agencies } = await loadAgencies(s);
      const similar = similarAgencies(String(fields.name), agencies);
      if (similar.length) return { similar: similar.map((a) => ({ id: a.id, name: a.name })) };
    }
    const by = await actingScout(s);
    const row = ok<any>(await s.db.from("agencies").insert({ ...fields, organization_id: s.orgId, created_by: by }).select("id").single());
    if (!fields.is_independent) return { id: row.id, agentId: null };
    const agent = await s.db
      .from("agents")
      .insert({ agency_id: row.id, name: fields.name, phone: (fields.phones as string[])?.[0] || null, email: (fields.emails as string[])?.[0] || null, created_by: by })
      .select("id")
      .single();
    if (agent.error) {
      await s.db.from("agencies").delete().eq("id", row.id); // both or none
      throw new InputError("Could not create the agent. Try again.", 500);
    }
    return { id: row.id, agentId: agent.data.id };
  });
