import { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import {
  ADMIN_COOKIE,
  isValidAdminToken,
  parseScoutToken,
  SCOUT_COOKIE,
  ScoutRole,
  ScoutSessionPayload,
} from "@/lib/adminSession";

export const SCOUT_MODULES = [
  { key: "hub", label: "The Hub", path: "/hub" },
  { key: "players", label: "Player Database", path: "/players" },
  { key: "clubs", label: "Clubs", path: "/clubs" },
  { key: "lab", label: "The Lab", path: "/lab" },
  { key: "builder", label: "11 Builder", path: "/builder" },
  { key: "reports", label: "Reports & Analysis", path: "/reports" },
  { key: "matches", label: "Matches", path: "/matches" },
  { key: "watchlist", label: "Watchlist", path: "/watchlist" },
  { key: "settings", label: "Settings", path: "/settings" },
] as const;

export type ScoutPermissions = Record<string, boolean>;

export const DEFAULT_SCOUT_PERMISSIONS: ScoutPermissions = Object.fromEntries(
  SCOUT_MODULES.map((m) => [m.key, true])
);

export function normalizePermissions(raw: unknown): ScoutPermissions {
  const out: ScoutPermissions = { ...DEFAULT_SCOUT_PERMISSIONS };
  if (raw && typeof raw === "object") {
    for (const m of SCOUT_MODULES) {
      if (typeof (raw as any)[m.key] === "boolean") out[m.key] = (raw as any)[m.key];
    }
  }
  return out;
}

export async function getSessionIdentity(req: NextRequest): Promise<{
  isPlatformAdmin: boolean;
  scoutSession: ScoutSessionPayload | null;
}> {
  const isPlatformAdmin = await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);
  const scoutSession = await parseScoutToken(req.cookies.get(SCOUT_COOKIE)?.value);
  return { isPlatformAdmin, scoutSession };
}

export async function isAdminRequest(req: NextRequest): Promise<boolean> {
  const { isPlatformAdmin, scoutSession } = await getSessionIdentity(req);
  if (isPlatformAdmin) return true;
  if (!scoutSession || scoutSession.role !== "admin") return false;
  const db = supabaseAdmin as any;
  if (!db) return false;
  const { data } = await db
    .from("scouts")
    .select("role, status")
    .eq("id", scoutSession.scoutId)
    .maybeSingle();
  return data?.role === "admin" && data?.status === "active";
}

export async function recordScoutLogin(
  scoutId: string,
  email: string,
  event: "login" | "invite_accepted" | "magic_link",
  req: NextRequest
) {
  const db = supabaseAdmin as any;
  if (!db) return;
  try {
    const { data: row } = await db.from("scouts").select("login_count, status").eq("id", scoutId).maybeSingle();
    const nextCount = (Number(row?.login_count) || 0) + 1;
    await db
      .from("scouts")
      .update({
        login_count: nextCount,
        last_login_at: new Date().toISOString(),
        status: row?.status === "invited" ? "active" : row?.status || "active",
        updated_at: new Date().toISOString(),
      })
      .eq("id", scoutId);

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;
    const ua = req.headers.get("user-agent")?.slice(0, 300) || null;
    await db.from("scout_access_logs").insert({
      scout_id: scoutId,
      email,
      event,
      ip,
      user_agent: ua,
    });
  } catch (e) {
    console.warn("[SCOUT_LOGIN_LOG]", e);
  }
}

export function sanitizeRole(role: unknown): ScoutRole {
  return role === "admin" || role === "viewer" ? role : "scout";
}
