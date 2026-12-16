import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { byOrg, orgOf, scoutOf } from "@/lib/orgScope";
import { toE164 } from "./phone";
import type { Agency, Agent, Rep } from "./types";

/**
 * Agencies (SPEC_AGENCIES_VALUE §1), server side. Contact data is personal: every read and write is limited to the
 * organisation of the request and nothing is cached.
 */
export class InputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export interface AgencyScope {
  db: any;
  orgId: string | null;
  scoutId: string | null;
}

/** Runs a handler with the request's scope; input errors go back with their message, the rest are logged. */
export async function withScope(req: Request, fn: (s: AgencyScope) => Promise<unknown>): Promise<NextResponse> {
  const headers = { "Cache-Control": "no-store" };
  if (!supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500, headers });
  try {
    return NextResponse.json(await fn({ db: supabaseAdmin, orgId: orgOf(req), scoutId: scoutOf(req) }), { headers });
  } catch (e: any) {
    if (e instanceof InputError) return NextResponse.json({ error: e.message }, { status: e.status, headers });
    console.error("[AGENCIES]", e?.message || e);
    return NextResponse.json({ error: "Could not complete the request. Try again." }, { status: 500, headers });
  }
}

export const ok = <T>(r: { data: T; error: any }): T => {
  if (r.error) throw r.error;
  return r.data;
};

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export function uuid(v: unknown, what: string): string {
  if (!isUuid(v)) throw new InputError(`${what} not found`, 404);
  return v;
}

/** The scout acting, or null when the stored one no longer exists. */
export async function actingScout(s: AgencyScope): Promise<string | null> {
  if (!s.scoutId) return null;
  const { data } = await s.db.from("scouts").select("id").eq("id", s.scoutId).maybeSingle();
  return data?.id ?? null;
}

// ───────────────────────────── Input ─────────────────────────────

const text = (v: unknown, max: number): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length > max) throw new InputError(`Too long (max ${max} characters)`);
  return t || null;
};
const name = (v: unknown) => {
  const n = text(v, 150);
  if (!n) throw new InputError("Name is required");
  return n;
};
function phone(v: unknown): string | null {
  if (!text(v, 40)) return null;
  const e = toE164(v as string);
  if (!e) throw new InputError("Phone number not valid: include the country prefix");
  return e;
}
function email(v: unknown): string | null {
  const e = text(v, 200);
  if (e && !/^[^\s@<>"',;:]+@[^\s@<>"',;:]+\.[^\s@<>"',;:]+$/.test(e)) throw new InputError("Email not valid");
  return e;
}
/** Only http(s) links: "promoesport.com" → "https://promoesport.com". */
function website(v: unknown): string | null {
  const w = text(v, 300);
  if (!w) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(w) && !/^[^/]+:\d/.test(w) ? w : `https://${w}`);
    if ((u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".")) return u.href.replace(/\/$/, "");
  } catch {
    // falls through
  }
  throw new InputError("Website not valid");
}
const list = (v: unknown, one: (x: unknown) => string | null) =>
  Array.from(new Set((Array.isArray(v) ? v.slice(0, 10) : []).map(one).filter((x): x is string => !!x)));

/** Columns to write from a request body; only the fields present (PATCH). */
export function agencyFields(b: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("name" in b) out.name = name(b.name);
  if ("country" in b) out.country = text(b.country, 100);
  if ("website" in b) out.website = website(b.website);
  if ("phones" in b) out.phones = list(b.phones, phone);
  if ("emails" in b) out.emails = list(b.emails, email);
  if ("notes" in b) out.notes = text(b.notes, 4000);
  if ("isIndependent" in b) out.is_independent = b.isIndependent === true;
  return out;
}
export function agentFields(b: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("name" in b) out.name = name(b.name);
  if ("phone" in b) out.phone = phone(b.phone);
  if ("email" in b) out.email = email(b.email);
  if ("notes" in b) out.notes = text(b.notes, 4000);
  return out;
}
export const label = text;

// ───────────────────────────── Reads ─────────────────────────────

const AGENT_COLS = "id, agency_id, name, phone, email, notes";
const AGENCY_COLS = "id, name, country, website, phones, emails, notes, is_independent";

export const toAgent = (r: any): Agent => ({ id: r.id, agencyId: r.agency_id, name: r.name, phone: r.phone, email: r.email, notes: r.notes });
export const toAgency = (r: any, agents: Agent[], portfolios: number): Agency => ({
  id: r.id,
  name: r.name,
  country: r.country,
  website: r.website,
  phones: r.phones || [],
  emails: r.emails || [],
  notes: r.notes,
  isIndependent: r.is_independent,
  agents,
  portfolios,
});

const PAGE = 1000;
/** Every row of a table in the organisation (Supabase returns 1,000 at most per request). */
async function allRows(s: AgencyScope, table: string, cols: string, refine: (q: any) => any = (q) => q): Promise<any[]> {
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const rows = ok<any[]>(await refine(byOrg(s.db.from(table).select(cols), s.orgId)).order("id").range(from, from + PAGE - 1)) || [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export async function loadAgencies(s: AgencyScope): Promise<{ agencies: Agency[]; reps: Rep[] }> {
  const [agencies, agents, reps, files] = await Promise.all([
    allRows(s, "agencies", AGENCY_COLS),
    allRows(s, "agents", AGENT_COLS),
    allRows(s, "representations", "id, player_id, agency_id, agent_id", (q) => q.is("until", null)),
    allRows(s, "portfolios", "id, agency_id"),
  ]);
  const byAgency = new Map<string, Agent[]>();
  for (const a of agents) byAgency.set(a.agency_id, [...(byAgency.get(a.agency_id) || []), toAgent(a)]);
  const pdfs = new Map<string, number>();
  for (const f of files) pdfs.set(f.agency_id, (pdfs.get(f.agency_id) || 0) + 1);
  return {
    agencies: agencies
      .map((a) => toAgency(a, (byAgency.get(a.id) || []).sort((x, y) => x.name.localeCompare(y.name)), pdfs.get(a.id) || 0))
      .sort((x, y) => x.name.localeCompare(y.name)),
    reps: reps.map((r) => ({ playerId: r.player_id, agencyId: r.agency_id, agentId: r.agent_id })),
  };
}

/** The agency, only if it belongs to the organisation of the request. */
export async function requireAgency(s: AgencyScope, id: unknown): Promise<any> {
  const row = ok<any>(await byOrg(s.db.from("agencies").select(AGENCY_COLS), s.orgId).eq("id", uuid(id, "Agency")).maybeSingle());
  if (!row) throw new InputError("Agency not found", 404);
  return row;
}

export async function body(req: Request): Promise<any> {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new InputError("Invalid request");
  return b;
}

// ───────────────────────────── Watchlist alert ─────────────────────────────

/** "Agency change: X → Y" for every watchlist of the organisation that has the player. */
export async function alertAgencyChange(s: AgencyScope, playerId: string, from: string, to: string | null) {
  const lists = ok<any[]>(await byOrg(s.db.from("watchlists").select("id"), s.orgId)) || [];
  if (!lists.length) return;
  const items =
    ok<any[]>(await s.db.from("watchlist_players").select("id").eq("player_id", playerId).in("watchlist_id", lists.map((l) => l.id))) || [];
  if (!items.length) return;
  const at = new Date().toISOString();
  const payload = { key: `agency:${at}`, kind: "agency", text: `Agency change: ${from} → ${to || "no agency"}`, at };
  ok(await s.db.from("watchlist_events").insert(items.map((i) => ({ item_id: i.id, type: "alert", payload, created_at: at }))));
}
