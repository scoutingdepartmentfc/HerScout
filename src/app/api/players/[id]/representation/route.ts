import { NextRequest } from "next/server";
import { byOrg } from "@/lib/orgScope";
import { InputError, actingScout, alertAgencyChange, body, ok, requireAgency, toAgency, toAgent, uuid, withScope, type AgencyScope } from "@/lib/agencies/server";
import type { RepHistoryRow } from "@/lib/agencies/types";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

async function read(s: AgencyScope, playerId: string) {
  const rows = ok<any[]>(
    await byOrg(
      s.db
        .from("representations")
        .select(
          "id, since, until, added_at, agencies ( id, name, country, website, phones, emails, notes, is_independent ), agents ( id, agency_id, name, phone, email, notes )"
        ),
      s.orgId
    )
      .eq("player_id", playerId)
      .order("since", { ascending: false })
      .order("added_at", { ascending: false })
  );
  const cur = rows.find((r) => !r.until);
  const history: RepHistoryRow[] = rows
    .filter((r) => r.until)
    .map((r) => ({ id: r.id, agency: r.agencies.name, agent: r.agents?.name || null, since: r.since, until: r.until }));
  return {
    current: cur ? { agency: toAgency(cur.agencies, [], 0), agent: cur.agents ? toAgent(cur.agents) : null, since: cur.since } : null,
    history,
  };
}

/** GET → { current: { agency, agent, since } | null, history } */
export const GET = (req: NextRequest, { params }: Ctx) => withScope(req, (s) => read(s, params.id));

/** PUT { agencyId | null, agentId | null }: a new agency closes the current row and opens another (history). */
export const PUT = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const b = await body(req);
    const agency = b.agencyId == null ? null : await requireAgency(s, b.agencyId);
    const agentId = agency && b.agentId != null ? uuid(b.agentId, "Agent") : null;
    const player = ok<any>(await s.db.from("players").select("id").eq("id", params.id).maybeSingle());
    if (!player) throw new InputError("Player not found", 404);
    const before = (await read(s, params.id)).current?.agency;
    const { error } = await s.db.rpc("set_representation", {
      p_org: s.orgId,
      p_player: params.id,
      p_agency: agency?.id ?? null,
      p_agent: agentId,
      p_by: await actingScout(s),
    });
    if (error?.code === "23514") throw new InputError("That agent does not belong to the agency");
    if (error) throw error;
    // The first agency of a player is not a change
    if (before && before.id !== agency?.id) {
      await alertAgencyChange(s, params.id, before.name, agency?.name ?? null).catch((e) => console.error("[AGENCIES] alert", e?.message || e));
    }
    return read(s, params.id);
  });
