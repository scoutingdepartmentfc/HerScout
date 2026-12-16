import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/adminGuard";
import { InputError, actingScout, body, label, ok, requireAgency, uuid, withScope, type AgencyScope } from "@/lib/agencies/server";
import { PORTFOLIO_MAX_BYTES } from "@/lib/agencies/pdf";
import { PORTFOLIO_BUCKET } from "@/lib/agencies/types";

export const dynamic = "force-dynamic";
type Ctx = { params: { id: string } };

const folderOf = (s: AgencyScope, agencyId: string) => `${s.orgId || "default"}/${agencyId}`;
const bucket = (s: AgencyScope) => s.db.storage.from(PORTFOLIO_BUCKET);

/** GET ?portfolioId= → { url } to read the PDF, valid for 10 minutes. */
export const GET = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const f = ok<any>(
      await s.db.from("portfolios").select("file_path").eq("id", uuid(req.nextUrl.searchParams.get("portfolioId"), "PDF")).eq("agency_id", a.id).maybeSingle()
    );
    if (!f) throw new InputError("PDF not found", 404);
    return { url: ok<any>(await bucket(s).createSignedUrl(f.file_path, 600)).signedUrl };
  });

/**
 * The file goes straight from the browser to the private bucket (Vercel does not take bodies this big):
 * POST { action: "sign", size } → { path, url }, then PUT to `url`, then
 * POST { action: "save", path, title, seasonLabel, pages } → { id }
 */
export const POST = (req: NextRequest, { params }: Ctx) =>
  withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const b = await body(req);
    if (b.action === "sign") {
      if (!(Number(b.size) > 0) || Number(b.size) > PORTFOLIO_MAX_BYTES) throw new InputError("The PDF can be up to 25 MB");
      const path = `${folderOf(s, a.id)}/${randomUUID()}.pdf`;
      return { path, url: ok<any>(await bucket(s).createSignedUploadUrl(path)).signedUrl };
    }
    const path = String(b.path || "");
    const prefix = `${folderOf(s, a.id)}/`;
    if (!path.startsWith(prefix) || !/^[0-9a-f-]{36}\.pdf$/.test(path.slice(prefix.length))) throw new InputError("File not valid");
    const title = label(b.title, 200);
    if (!title) throw new InputError("Title is required");
    // What was really uploaded, not what the browser says: it has to start like a PDF
    const signed = ok<any>(await bucket(s).createSignedUrl(path, 60)).signedUrl;
    const head = await fetch(signed, { headers: { Range: "bytes=0-1023" }, cache: "no-store" });
    const start = head.ok ? Buffer.from(await head.arrayBuffer()).subarray(0, 1024).toString("latin1") : "";
    if (!start.includes("%PDF-")) {
      await bucket(s).remove([path]);
      throw new InputError("The file is not a PDF");
    }
    const size = Number(head.headers.get("content-range")?.split("/")[1]) || null;
    const pages = Number.isInteger(b.pages) && b.pages > 0 && b.pages < 10_000 ? b.pages : null;
    const row = await s.db
      .from("portfolios")
      .insert({ agency_id: a.id, file_path: path, title, season_label: label(b.seasonLabel, 40), pages, size_bytes: size, uploaded_by: await actingScout(s) })
      .select("id")
      .single();
    if (row.error) {
      await bucket(s).remove([path]);
      throw row.error;
    }
    return { id: row.data.id };
  });

/** DELETE ?portfolioId= (admins) */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return withScope(req, async (s) => {
    const a = await requireAgency(s, params.id);
    const rows = ok<any[]>(
      await s.db.from("portfolios").delete().eq("id", uuid(req.nextUrl.searchParams.get("portfolioId"), "PDF")).eq("agency_id", a.id).select("file_path")
    );
    if (rows.length) ok(await bucket(s).remove(rows.map((r) => r.file_path)));
    return { ok: true };
  });
}
