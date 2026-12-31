import { NextRequest, NextResponse } from "next/server";
import { resolveMyClubSession } from "@/lib/myClubServer";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ requests: [], rockets: [], reportsToReview: 0 });

  const session = await resolveMyClubSession(req);
  const orgId = session?.organizationId || null;
  const playerId = new URL(req.url).searchParams.get("playerId") || null;

  let reqQ = db
    .from("player_requests")
    .select("*, players:player_id(id, name, match_name)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (orgId) reqQ = reqQ.eq("organization_id", orgId);
  if (playerId) reqQ = reqQ.eq("player_id", playerId);

  let rocQ = db.from("player_rockets").select("*");
  if (orgId) rocQ = rocQ.eq("organization_id", orgId);
  if (playerId) rocQ = rocQ.eq("player_id", playerId);

  let revQ = db.from("report_review_queue").select("id", { count: "exact", head: true }).eq("status", "pending");
  if (orgId) revQ = revQ.eq("organization_id", orgId);

  const [reqRes, rocRes, revRes] = await Promise.all([reqQ, rocQ, revQ]);

  const requests = (reqRes.data || []).map((r: any) => ({
    ...r,
    player_name: r.players?.match_name || r.players?.name || r.player_id,
  }));

  return NextResponse.json({
    requests,
    rockets: rocRes.data || [],
    reportsToReview: revRes.count || 0,
  });
}

export async function POST(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 500 });

  const session = await resolveMyClubSession(req);
  const body = await req.json().catch(() => ({}));
  const playerIds: string[] = Array.isArray(body.playerIds)
    ? body.playerIds
    : body.playerId
    ? [body.playerId]
    : [];

  if (!playerIds.length) {
    return NextResponse.json({ error: "playerId(s) required" }, { status: 400 });
  }

  const rows = playerIds.map((pid) => ({
    organization_id: session?.organizationId || null,
    player_id: pid,
    match_id: body.matchId || null,
    source: body.source || "profile",
    request_type: body.requestType || "take_a_look",
    requester_scout_id: session?.scoutId || null,
    requester_name: session?.userName || "Scout",
    assignee_ids: Array.isArray(body.assigneeIds) ? body.assigneeIds : [],
    assignee_names: Array.isArray(body.assigneeNames) ? body.assigneeNames : [],
    due_date: body.dueDate || null,
    priority: body.priority === "high" ? "high" : "normal",
    note: body.note || null,
    status: "open",
  }));

  const { data: created, error } = await db.from("player_requests").insert(rows).select();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Send notifications to assignees
  const assigneeIds: string[] = Array.isArray(body.assigneeIds) ? body.assigneeIds : [];
  if (assigneeIds.length > 0) {
    const notes = assigneeIds.map((sid) => ({
      scout_id: sid,
      kind: "request",
      text: `${session?.userName || "A colleague"} assigned a ${String(body.requestType || "take_a_look").replace(/_/g, " ")} request`,
      link: `/players/${playerIds[0]}`,
    }));
    await db.from("notifications").insert(notes).catch(() => {});
  }

  return NextResponse.json({ requests: created || [] });
}

export async function PATCH(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 500 });

  const session = await resolveMyClubSession(req);
  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const { data: existing } = await db.from("player_requests").select("*").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (["open", "in_progress", "done", "declined"].includes(body.status)) patch.status = body.status;
  if (body.declineReason !== undefined) patch.decline_reason = body.declineReason || null;
  if (["rocket", "worth_following", "not_for_us"].includes(body.verdict)) {
    patch.verdict = body.verdict;
    patch.status = "done";
    patch.answered_by = session?.userName || "Scout";
    patch.answered_at = new Date().toISOString();
  }
  if (body.verdictComment !== undefined) patch.verdict_comment = body.verdictComment || null;
  if (body.agentInfoNote !== undefined) {
    patch.agent_info_note = body.agentInfoNote || null;
    if (body.agentInfoNote) {
      patch.status = "done";
      patch.answered_by = session?.userName || "Scout";
      patch.answered_at = new Date().toISOString();
    }
  }
  if (body.linkedReportId !== undefined) {
    patch.linked_report_id = body.linkedReportId;
    patch.status = "done";
  }

  const { error } = await db.from("player_requests").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (patch.verdict === "rocket") {
    await db.from("player_rockets").upsert(
      {
        organization_id: existing.organization_id || session?.organizationId || null,
        player_id: existing.player_id,
        request_id: id,
        given_by_scout_id: session?.scoutId || null,
        given_by_name: session?.userName || "Scout",
        given_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,player_id" }
    );
  }

  if (patch.status === "done" && existing.requester_scout_id) {
    await db
      .from("notifications")
      .insert({
        scout_id: existing.requester_scout_id,
        kind: "request_done",
        text: `${session?.userName || "Colleague"} completed your request`,
        link: `/players/${existing.player_id}`,
      })
      .catch(() => {});
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const db = supabaseAdmin as any;
  if (!db) return NextResponse.json({ error: "DB not configured" }, { status: 500 });
  const session = await resolveMyClubSession(req);
  const rocketPlayerId = new URL(req.url).searchParams.get("rocketPlayerId");
  if (!rocketPlayerId) return NextResponse.json({ error: "rocketPlayerId required" }, { status: 400 });

  let q = db.from("player_rockets").delete().eq("player_id", rocketPlayerId);
  if (session?.organizationId) q = q.eq("organization_id", session.organizationId);
  await q;
  return NextResponse.json({ ok: true });
}
