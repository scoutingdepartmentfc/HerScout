import { orgFromHeader } from "@/lib/matchReportServer";

/**
 * Organisation of a request (x-user-org-id). null = the default SPONDA workspace, stored as
 * organization_id IS NULL (same convention as public.scouts).
 */
export const orgOf = (req: Request) => orgFromHeader(req.headers.get("x-user-org-id"));

/** Filter a query to one organisation. */
export const byOrg = (q: any, orgId: string | null, column = "organization_id") =>
  orgId ? q.eq(column, orgId) : q.is(column, null);

/** Scout acting in the request ("Viewing as"): x-scout-id, a UUID or null. */
export const scoutOf = (req: Request) => {
  const v = req.headers.get("x-scout-id");
  return v && /^[0-9a-f-]{36}$/i.test(v) ? v : null;
};
