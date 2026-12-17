import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import {
  createScoutToken,
  parseInviteToken,
  SCOUT_COOKIE,
  SCOUT_SESSION_SECONDS,
} from "@/lib/adminSession";
import { recordScoutLogin, sanitizeRole } from "@/lib/scoutAuthServer";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const token = new URL(req.url).searchParams.get("token");
  const parsed = await parseInviteToken(token);
  if (!parsed) {
    return NextResponse.json({ valid: false, error: "Invalid or expired registration link" }, { status: 400 });
  }
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ valid: false, error: "Database not configured" }, { status: 500 });

  const { data: scout } = await db
    .from("scouts")
    .select("id, name, email, status")
    .eq("id", parsed.scoutId)
    .maybeSingle();

  if (!scout || scout.status === "disabled") {
    return NextResponse.json({ valid: false, error: "This invitation is no longer active" }, { status: 403 });
  }
  if (scout.status === "active") {
    return NextResponse.json({
      valid: false,
      alreadyActive: true,
      error: "Account already activated. Please sign in on /login.",
    }, { status: 409 });
  }

  return NextResponse.json({ valid: true, name: scout.name, email: scout.email || parsed.email });
}

export async function POST(req: NextRequest) {
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase admin is not configured" }, { status: 500 });
  }
  const { token, password, name } = await req.json().catch(() => ({}));
  const parsed = await parseInviteToken(token);
  if (!parsed) {
    return NextResponse.json({ error: "Invalid or expired registration link" }, { status: 400 });
  }
  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  }

  const db = supabaseAdmin as any;
  const { data: scout } = await db
    .from("scouts")
    .select("id, name, email, role, status, auth_user_id")
    .eq("id", parsed.scoutId)
    .maybeSingle();

  if (!scout || scout.status === "disabled") {
    return NextResponse.json({ error: "This invitation is no longer active" }, { status: 403 });
  }
  if (scout.status === "active") {
    return NextResponse.json({ error: "Account already activated. Sign in on /login." }, { status: 409 });
  }

  const cleanEmail = (scout.email || parsed.email).trim().toLowerCase();
  let authUserId: string | null = scout.auth_user_id || null;

  if (authUserId) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
      password,
      email_confirm: true,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: { name: scout.name, role: scout.role },
    });
    if (cErr && /already|exists|registered/i.test(cErr.message || "")) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const existing = list?.users?.find((u) => u.email?.toLowerCase() === cleanEmail);
      if (!existing) return NextResponse.json({ error: cErr.message }, { status: 400 });
      authUserId = existing.id;
      await supabaseAdmin.auth.admin.updateUserById(authUserId, { password, email_confirm: true });
    } else if (cErr || !created?.user) {
      return NextResponse.json({ error: cErr?.message || "Could not create user" }, { status: 400 });
    } else {
      authUserId = created.user.id;
    }
  }

  const nextName = typeof name === "string" && name.trim() ? name.trim().slice(0, 60) : scout.name;
  await db
    .from("scouts")
    .update({
      auth_user_id: authUserId,
      name: nextName,
      status: "active",
      active: true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", scout.id);

  await recordScoutLogin(scout.id, cleanEmail, "invite_accepted", req);

  const sessionToken = await createScoutToken({
    scoutId: scout.id,
    authUserId: authUserId!,
    email: cleanEmail,
    name: nextName,
    role: sanitizeRole(scout.role),
  });

  const res = NextResponse.json({ ok: true, scout: { id: scout.id, name: nextName } });
  res.cookies.set(SCOUT_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SCOUT_SESSION_SECONDS,
  });
  return res;
}
