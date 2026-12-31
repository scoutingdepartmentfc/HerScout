import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { createScoutToken, SCOUT_COOKIE, SCOUT_SESSION_SECONDS } from "@/lib/adminSession";
import {
  getSessionIdentity,
  normalizePermissions,
  recordScoutLogin,
  sanitizeRole,
} from "@/lib/scoutAuthServer";

export const runtime = "nodejs";

/** GET: returns the current authenticated identity (admin or individual scout) and enforces live status/permissions. */
export async function GET(req: NextRequest) {
  const { isPlatformAdmin, scoutSession } = await getSessionIdentity(req);
  if (isPlatformAdmin) {
    return NextResponse.json({
      authenticated: true,
      isPlatformAdmin: true,
      email: process.env.ADMIN_EMAIL || null,
      scout: null,
    });
  }
  if (!scoutSession) {
    return NextResponse.json({ authenticated: false, isPlatformAdmin: false, scout: null });
  }
  const db = supabaseAdmin as any;
  if (!db) {
    return NextResponse.json({ authenticated: false, isPlatformAdmin: false, scout: null });
  }
  let { data: scout } = await db
    .from("scouts")
    .select("id, name, email, role, club_role, status, permissions, organization_id")
    .eq("id", scoutSession.scoutId)
    .maybeSingle();
  if (!scout) {
    ({ data: scout } = await db
      .from("scouts")
      .select("id, name, email, role, status, permissions, organization_id")
      .eq("id", scoutSession.scoutId)
      .maybeSingle());
  }

  if (!scout || scout.status === "disabled") {
    const res = NextResponse.json({ authenticated: false, isPlatformAdmin: false, scout: null });
    res.cookies.set(SCOUT_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  }

  let orgClubId: string | null = null;
  if (scout.organization_id) {
    const { data: org } = await db
      .from("organizations")
      .select("club_id")
      .eq("id", scout.organization_id)
      .maybeSingle();
    orgClubId = org?.club_id || null;
  }

  return NextResponse.json({
    authenticated: true,
    isPlatformAdmin: scout.role === "admin",
    email: scout.email,
    scout: {
      id: scout.id,
      name: scout.name,
      email: scout.email,
      role: sanitizeRole(scout.role),
      clubRole: scout.club_role || (scout.role === "admin" ? "admin" : scout.role === "viewer" ? "analyst" : "scout"),
      clubId: orgClubId,
      permissions: normalizePermissions(scout.permissions),
      organizationId: scout.organization_id || null,
    },
  });
}

/** POST: exchanges a Supabase Auth access_token (from invite/magic-link) for an hs_scout cookie, optionally setting password. */
export async function POST(req: NextRequest) {
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase admin is not configured" }, { status: 500 });
  }
  const { accessToken, password, name, event } = await req.json().catch(() => ({}));
  if (typeof accessToken !== "string" || !accessToken) {
    return NextResponse.json({ error: "accessToken is required" }, { status: 400 });
  }

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(accessToken);
  if (userErr || !userData.user?.email) {
    return NextResponse.json({ error: "Invalid or expired invitation link" }, { status: 401 });
  }

  const authUser = userData.user;
  const cleanEmail = authUser.email!.toLowerCase();
  const db = supabaseAdmin as any;

  const { data: scout } = await db
    .from("scouts")
    .select("id, name, email, role, status, auth_user_id")
    .or(`auth_user_id.eq.${authUser.id},email.ilike.${cleanEmail}`)
    .maybeSingle();

  if (!scout) {
    return NextResponse.json({ error: "No scout profile linked to this email" }, { status: 403 });
  }
  if (scout.status === "disabled") {
    return NextResponse.json({ error: "Your account has been disabled by an administrator" }, { status: 403 });
  }

  if (typeof password === "string" && password.length > 0) {
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }
    const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
      password,
      email_confirm: true,
    });
    if (pwErr) {
      return NextResponse.json({ error: pwErr.message || "Could not set password" }, { status: 400 });
    }
  }

  const nextName = typeof name === "string" && name.trim() ? name.trim().slice(0, 60) : scout.name;
  await db
    .from("scouts")
    .update({
      auth_user_id: authUser.id,
      name: nextName,
      status: "active",
      updated_at: new Date().toISOString(),
    })
    .eq("id", scout.id);

  await recordScoutLogin(
    scout.id,
    cleanEmail,
    event === "invite_accepted" ? "invite_accepted" : "magic_link",
    req
  );

  const token = await createScoutToken({
    scoutId: scout.id,
    authUserId: authUser.id,
    email: cleanEmail,
    name: nextName,
    role: sanitizeRole(scout.role),
  });

  const res = NextResponse.json({ ok: true, scout: { id: scout.id, name: nextName, role: scout.role } });
  res.cookies.set(SCOUT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SCOUT_SESSION_SECONDS,
  });
  return res;
}
