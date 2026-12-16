import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminGuard";
import { InputError, body, ok, requireAgency, withScope } from "@/lib/agencies/server";

export const dynamic = "force-dynamic";

/** POST { dropId }: agents, representations and PDFs of `dropId` move to this agency, and `dropId` is deleted. Admins only. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return withScope(req, async (s) => {
    const keep = await requireAgency(s, params.id);
    const drop = await requireAgency(s, (await body(req)).dropId);
    if (keep.id === drop.id) throw new InputError("Choose two different agencies");
    ok(await s.db.rpc("merge_agencies", { p_org: s.orgId, p_keep: keep.id, p_drop: drop.id }));
    return { ok: true };
  });
}
