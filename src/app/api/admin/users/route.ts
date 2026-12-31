import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { createInviteToken } from "@/lib/adminSession";
import {
  DEFAULT_SCOUT_PERMISSIONS,
  isAdminRequest,
  normalizePermissions,
  sanitizeRole,
} from "@/lib/scoutAuthServer";

export const runtime = "nodejs";

function buildInviteEmailHtml(name: string, email: string, confirmUrl: string, origin: string) {
  const logoUrl = origin.includes("localhost") ? "https://her-scout.vercel.app/logo1.png" : `${origin}/logo1.png`;
  const safeName = name.replace(/[<>&"]/g, "");
  return `
<div style="background-color:#0A0A0A;padding:40px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#F5F5F2;">
  <div style="max-width:520px;margin:0 auto;background-color:#141413;border:1px solid #2A2A28;border-radius:8px;overflow:hidden;">
    <div style="padding:28px 32px;border-bottom:1px solid #242422;text-align:center;background:#181816;">
      <img src="${logoUrl}" alt="SPONDA" width="56" height="56" style="display:block;margin:0 auto 14px auto;object-fit:contain;" />
      <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#9E9E98;margin-bottom:6px;">
        SPONDA · ELITE WOMEN'S FOOTBALL INTELLIGENCE
      </div>
      <h1 style="margin:0;font-size:22px;font-weight:800;color:#FFFFFF;">
        Te damos la bienvenida, ${safeName}
      </h1>
    </div>
    <div style="padding:28px 32px;">
      <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#D6D6D0;">
        Has sido invitado como <strong>Scout</strong> a la plataforma <strong>SPONDA</strong> (${email}). Tendrás acceso completo a la base de datos de jugadoras, análisis tácticos, 11 Builder, informes y seguimiento de ligas.
      </p>
      <p style="margin:0 0 26px 0;font-size:14px;line-height:1.6;color:#9E9E98;">
        Pulsa el botón para crear tu contraseña personal y activar tu acceso:
      </p>
      <div style="text-align:center;margin:28px 0;">
        <a href="${confirmUrl}" style="display:inline-block;background-color:#F5F5F2;color:#0A0A0A;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;padding:13px 26px;border-radius:4px;">
          Activar cuenta y entrar →
        </a>
      </div>
      <p style="margin:24px 0 0 0;font-size:11px;line-height:1.5;color:#6E6E69;border-top:1px solid #242422;padding-top:16px;">
        Si el botón no funciona, copia y pega este enlace en tu navegador:<br />
        <span style="color:#9E9E98;word-break:break-all;">${confirmUrl}</span>
      </p>
    </div>
  </div>
</div>`.trim();
}

export async function GET(req: NextRequest) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const url = new URL(req.url);
  const logsFor = url.searchParams.get("logs");
  if (logsFor) {
    const { data, error } = await db
      .from("scout_access_logs")
      .select("id, email, event, ip, user_agent, logged_in_at")
      .eq("scout_id", logsFor)
      .order("logged_in_at", { ascending: false })
      .limit(30);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ logs: data || [] });
  }

  let { data, error } = await db
    .from("scouts")
    .select("id, name, email, auth_user_id, role, club_role, status, permissions, login_count, last_login_at, invited_at, created_at, active")
    .order("name");
  if (error && /club_role/i.test(error.message || "")) {
    ({ data, error } = await db
      .from("scouts")
      .select("id, name, email, auth_user_id, role, status, permissions, login_count, last_login_at, invited_at, created_at, active")
      .order("name"));
  }

  if (error) {
    return NextResponse.json(
      { error: error.message, migrationMissing: /column .* does not exist/i.test(error.message) },
      { status: 500 }
    );
  }
  return NextResponse.json({
    users: (data || []).map((u: any) => ({
      ...u,
      role: sanitizeRole(u.role),
      club_role: u.club_role || (u.role === "admin" ? "admin" : u.role === "viewer" ? "analyst" : "scout"),
      permissions: normalizePermissions(u.permissions),
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const db = supabaseAdmin as any;
  if (!db || !supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = sanitizeRole(body.role);
  const validClubRoles = new Set(["coach", "analyst", "scout", "sporting_director", "admin"]);
  const clubRole = typeof body.club_role === "string" && validClubRoles.has(body.club_role)
    ? body.club_role
    : role === "admin"
    ? "admin"
    : role === "viewer"
    ? "analyst"
    : "scout";
  const permissions = normalizePermissions(body.permissions ?? DEFAULT_SCOUT_PERMISSIONS);
  const sendEmail = body.sendEmail !== false;

  if (!name || !email || !email.includes("@")) {
    return NextResponse.json({ error: "Valid name and email are required" }, { status: 400 });
  }

  const origin = req.nextUrl.origin;

  // Upsert into public.scouts (match by email or existing name without email)
  const { data: byEmail } = await db.from("scouts").select("id, auth_user_id").ilike("email", email).maybeSingle();
  const { data: byName } = !byEmail
    ? await db.from("scouts").select("id, auth_user_id").ilike("name", name).is("email", null).maybeSingle()
    : { data: null };
  const targetId = byEmail?.id || byName?.id || null;

  const payload = {
    name,
    email,
    role,
    club_role: clubRole,
    status: "invited",
    active: true,
    permissions,
    invited_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: saved, error: saveErr } = targetId
    ? await db.from("scouts").update(payload).eq("id", targetId).select().single()
    : await db.from("scouts").insert(payload).select().single();

  if (saveErr || !saved) return NextResponse.json({ error: saveErr?.message || "Could not save scout" }, { status: 500 });

  const token = await createInviteToken({ scoutId: saved.id, email, name });
  const inviteLink = `${origin}/register?token=${encodeURIComponent(token)}`;

  let emailSent = false;
  let emailWarning: string | null = null;
  const resendKey = process.env.RESEND_API_KEY;
  if (sendEmail && resendKey) {
    const resendFrom = process.env.RESEND_FROM || "SPONDA <onboarding@resend.dev>";
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [email],
          subject: "Invitación a SPONDA · Activa tu acceso de Scout",
          html: buildInviteEmailHtml(name, email, inviteLink, origin),
        }),
      });
      if (r.ok) emailSent = true;
      else {
        const errBody = await r.json().catch(() => ({}));
        emailWarning = errBody?.message || `Resend HTTP ${r.status}`;
      }
    } catch (e: any) {
      emailWarning = e?.message || "Could not send email via Resend";
    }
  }

  return NextResponse.json({
    user: saved,
    inviteLink,
    emailSent,
    emailWarning,
  });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const db = supabaseAdmin as any;
  if (!db || !supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const { data: existing, error: exErr } = await db
    .from("scouts")
    .select("id, name, email, auth_user_id, role, status, permissions")
    .eq("id", id)
    .maybeSingle();
  if (exErr || !existing) return NextResponse.json({ error: "User not found" }, { status: 404 });

  if (body.action === "resend_invite" && existing.email) {
    const origin = req.nextUrl.origin;
    if (existing.status === "invited") {
      const token = await createInviteToken({ scoutId: existing.id, email: existing.email, name: existing.name });
      return NextResponse.json({ inviteLink: `${origin}/register?token=${encodeURIComponent(token)}` });
    }
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: existing.email,
      options: { redirectTo: `${origin}/auth/callback?next=/hub` },
    });
    if (linkErr) return NextResponse.json({ error: linkErr.message }, { status: 400 });
    return NextResponse.json({ inviteLink: linkData?.properties?.action_link || null });
  }

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim().slice(0, 60);
  if (typeof body.email === "string" && body.email.trim()) patch.email = body.email.trim().toLowerCase();
  if (body.role !== undefined) patch.role = sanitizeRole(body.role);
  if (typeof body.club_role === "string" && ["coach", "analyst", "scout", "sporting_director", "admin"].includes(body.club_role)) {
    patch.club_role = body.club_role;
  }
  if (body.permissions !== undefined) patch.permissions = normalizePermissions(body.permissions);
  if (body.status === "active" || body.status === "disabled" || body.status === "invited") {
    patch.status = body.status;
    patch.active = body.status !== "disabled";
  }

  const { data: updated, error: upErr } = await db.from("scouts").update(patch).eq("id", id).select().single();
  if (upErr) return NextResponse.json({ error: upErr.message }, { status: 500 });

  if (existing.auth_user_id && patch.status) {
    await supabaseAdmin.auth.admin
      .updateUserById(existing.auth_user_id, {
        ban_duration: patch.status === "disabled" ? "876000h" : "none",
      })
      .catch(() => {});
  }

  return NextResponse.json({ user: updated });
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminRequest(req))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const db = supabaseAdmin as any;
  if (!db || !supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const { data: existing } = await db
    .from("scouts")
    .select("id, auth_user_id")
    .eq("id", id)
    .maybeSingle();

  if (existing?.auth_user_id) {
    await supabaseAdmin.auth.admin.deleteUser(existing.auth_user_id).catch(() => {});
  }

  const { error } = await db.from("scouts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
