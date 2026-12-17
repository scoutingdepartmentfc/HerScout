import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || !supabaseAdmin) {
    return NextResponse.json({ error: "Supabase auth is not configured" }, { status: 500 });
  }

  const { email } = await req.json().catch(() => ({}));
  if (typeof email !== "string" || !email.trim()) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }

  const cleanEmail = email.trim().toLowerCase();
  const db = supabaseAdmin as any;
  const { data: scout } = await db
    .from("scouts")
    .select("id, status")
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (!scout) {
    return NextResponse.json({ error: "This email is not registered as a scout. Ask an admin for an invitation." }, { status: 403 });
  }
  if (scout.status === "disabled") {
    return NextResponse.json({ error: "Your account has been disabled by an administrator" }, { status: 403 });
  }

  const origin = req.nextUrl.origin;
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${origin}/auth/callback?next=/hub`,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message || "Could not send magic link" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
