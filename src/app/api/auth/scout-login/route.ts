import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase";
import { createScoutToken, SCOUT_COOKIE, SCOUT_SESSION_SECONDS } from "@/lib/adminSession";
import { recordScoutLogin, sanitizeRole } from "@/lib/scoutAuthServer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || !supabaseAdmin) {
    return NextResponse.json({ error: "Supabase auth is not configured" }, { status: 500 });
  }

  const { email, password } = await req.json().catch(() => ({}));
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return NextResponse.json({ error: "Email and password required" }, { status: 400 });
  }

  const cleanEmail = email.trim().toLowerCase();
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authErr } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (authErr || !authData.user) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
  }

  const db = supabaseAdmin as any;
  const { data: scout } = await db
    .from("scouts")
    .select("id, name, email, role, status, auth_user_id")
    .or(`auth_user_id.eq.${authData.user.id},email.ilike.${cleanEmail}`)
    .maybeSingle();

  if (!scout) {
    return NextResponse.json({ error: "No scout profile linked to this email" }, { status: 403 });
  }
  if (scout.status === "disabled") {
    return NextResponse.json({ error: "Your account has been disabled by an administrator" }, { status: 403 });
  }

  if (!scout.auth_user_id) {
    await db.from("scouts").update({ auth_user_id: authData.user.id }).eq("id", scout.id);
  }

  await recordScoutLogin(scout.id, cleanEmail, "login", req);

  const token = await createScoutToken({
    scoutId: scout.id,
    authUserId: authData.user.id,
    email: cleanEmail,
    name: scout.name,
    role: sanitizeRole(scout.role),
  });

  const res = NextResponse.json({ ok: true, scout: { id: scout.id, name: scout.name, role: scout.role } });
  res.cookies.set(SCOUT_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SCOUT_SESSION_SECONDS,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SCOUT_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
