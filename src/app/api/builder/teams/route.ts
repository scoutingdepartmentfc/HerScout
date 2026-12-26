import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminSession";

export const runtime = "nodejs";

const FORMATIONS = new Set(["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3", "5-3-2"]);
const MAX_PER_ROLE = 10;
const BASE_COLS = "id,name,formation,team,notes,team_note,colors,created_by_email,created_by_name,updated_by_email,updated_by_name,created_at,updated_at";
const EXT_COLS = `${BASE_COLS},board_state,last_opened_at`;

async function sessionUser(req: NextRequest): Promise<{ email: string | null; name: string } | null> {
  if (await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value)) {
    return { email: process.env.ADMIN_EMAIL || null, name: req.headers.get("x-scout-name") || "Administrator" };
  }
  const scoutName = req.headers.get("x-scout-name");
  if (scoutName) {
    return { email: null, name: scoutName };
  }
  return { email: null, name: "Scout" };
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

const toClient = (r: any) => {
  const rawNotes = isObj(r.notes) ? { ...r.notes } : {};
  let fallbackState: any = null;
  if (typeof rawNotes.__board_state === "string") {
    try {
      fallbackState = JSON.parse(rawNotes.__board_state);
    } catch {}
    delete rawNotes.__board_state;
  }
  const bs = isObj(r.board_state) && Object.keys(r.board_state).length > 0 ? r.board_state : fallbackState || {};
  return {
    id: r.id,
    name: r.name,
    formation: r.formation,
    team: r.team || {},
    notes: rawNotes,
    teamNote: r.team_note || "",
    colors: r.colors || {},
    boardState: {
      scoreMode: bs.scoreMode || "league",
      viewMode: bs.viewMode || "n1",
      filters: bs.filters || {},
      displayByView: bs.displayByView,
      showScope: bs.showScope,
      pickBy: bs.pickBy,
      note: bs.note || "",
      pinned: !!bs.pinned,
      archived: !!bs.archived,
      lastOpenedAt: bs.lastOpenedAt || r.last_opened_at || r.updated_at,
      shares: Array.isArray(bs.shares) ? bs.shares : [],
      history: Array.isArray(bs.history) ? bs.history.slice(0, 50) : [],
    },
    createdByName: r.created_by_name,
    createdByEmail: r.created_by_email,
    updatedByName: r.updated_by_name,
    createdAt: r.created_at,
    savedAt: r.updated_at,
    lastOpenedAt: bs.lastOpenedAt || r.last_opened_at || r.updated_at,
  };
};

function parseBody(body: any): { row: Record<string, any>; boardState: Record<string, any> } | { error: string } {
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 150) : "";
  if (!name) return { error: "The board needs a name" };
  if (!FORMATIONS.has(body?.formation)) return { error: "Unknown system" };
  if (!isObj(body?.team)) return { error: "Invalid team" };
  const team: Record<string, any[]> = {};
  for (const [role, list] of Object.entries(body.team)) {
    if (typeof role !== "string" || role.length > 8 || !Array.isArray(list)) return { error: "Invalid team" };
    team[role] = list.filter((p) => isObj(p) && typeof p.id === "string").slice(0, MAX_PER_ROLE);
  }
  const strMap = (v: unknown, max: number) =>
    Object.fromEntries(
      Object.entries(isObj(v) ? v : {})
        .filter(([k, x]) => k !== "__board_state" && typeof x === "string" && x.trim())
        .map(([k, x]) => [k, (x as string).slice(0, max)])
    );
  const boardState = isObj(body?.boardState) ? body.boardState : {};
  return {
    row: {
      name,
      formation: body.formation,
      team,
      notes: strMap(body.notes, 5000),
      team_note: typeof body.teamNote === "string" ? body.teamNote.slice(0, 20000) : null,
      colors: Object.fromEntries(
        Object.entries(strMap(body.colors, 16)).filter(([, c]) => /^#[0-9a-f]{3,8}$/i.test(c as string))
      ),
    },
    boardState,
  };
}

let hasExtCols: boolean | null = null;
async function checkExtCols(db: any) {
  if (hasExtCols !== null) return hasExtCols;
  const { error } = await db.from("builder_teams").select("board_state").limit(0);
  hasExtCols = !error;
  return hasExtCols;
}

function dbError(error: any) {
  return NextResponse.json({ error: error?.message || "Database error" }, { status: 500 });
}

export async function GET() {
  if (!supabaseAdmin) return NextResponse.json({ teams: [] });
  const db = supabaseAdmin as any;
  const ext = await checkExtCols(db);
  const { data, error } = await db
    .from("builder_teams")
    .select(ext ? EXT_COLS : BASE_COLS)
    .order("updated_at", { ascending: false });
  if (error) return dbError(error);
  return NextResponse.json({ teams: (data || []).map(toClient) });
}

export async function POST(req: NextRequest) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const db = supabaseAdmin as any;
  const parsed = parseBody(await req.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const ext = await checkExtCols(db);
  const now = new Date().toISOString();
  const payload: Record<string, any> = {
    ...parsed.row,
    created_by_email: user.email,
    created_by_name: user.name,
    updated_by_email: user.email,
    updated_by_name: user.name,
    created_at: now,
    updated_at: now,
  };
  if (ext) {
    payload.board_state = { ...parsed.boardState, lastOpenedAt: now };
    payload.last_opened_at = now;
  } else {
    payload.notes = { ...parsed.row.notes, __board_state: JSON.stringify({ ...parsed.boardState, lastOpenedAt: now }) };
  }
  const { data, error } = await db
    .from("builder_teams")
    .insert(payload)
    .select(ext ? EXT_COLS : BASE_COLS)
    .single();
  if (error) return dbError(error);
  return NextResponse.json({ team: toClient(data) });
}

export async function PUT(req: NextRequest) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string") return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const parsed = parseBody(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const ext = await checkExtCols(db);
  const now = new Date().toISOString();
  const payload: Record<string, any> = {
    ...parsed.row,
    updated_by_email: user.email,
    updated_by_name: user.name,
    updated_at: now,
  };
  if (ext) {
    payload.board_state = { ...parsed.boardState, lastOpenedAt: parsed.boardState.lastOpenedAt || now };
    payload.last_opened_at = parsed.boardState.lastOpenedAt || now;
  } else {
    payload.notes = {
      ...parsed.row.notes,
      __board_state: JSON.stringify({ ...parsed.boardState, lastOpenedAt: parsed.boardState.lastOpenedAt || now }),
    };
  }
  const { data, error } = await db
    .from("builder_teams")
    .update(payload)
    .eq("id", body.id)
    .select(ext ? EXT_COLS : BASE_COLS)
    .maybeSingle();
  if (error) return dbError(error);
  if (!data) return NextResponse.json({ error: "Board not found" }, { status: 404 });
  return NextResponse.json({ team: toClient(data) });
}

/** PATCH: touch lastOpenedAt or update metadata without bumping updated_at when only opening */
export async function PATCH(req: NextRequest) {
  if (!supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const db = supabaseAdmin as any;
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string") return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const ext = await checkExtCols(db);
  const { data: existing } = await db
    .from("builder_teams")
    .select(ext ? EXT_COLS : BASE_COLS)
    .eq("id", body.id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Board not found" }, { status: 404 });

  const cur = toClient(existing);
  const now = new Date().toISOString();
  const nextState = {
    ...cur.boardState,
    ...(isObj(body.boardState) ? body.boardState : {}),
    lastOpenedAt: body.touchOpened ? now : cur.boardState.lastOpenedAt || now,
  };
  const updatePayload: Record<string, any> = {};
  if (typeof body.name === "string" && body.name.trim()) updatePayload.name = body.name.trim().slice(0, 150);
  if (ext) {
    updatePayload.board_state = nextState;
    if (body.touchOpened) updatePayload.last_opened_at = now;
  } else {
    updatePayload.notes = { ...cur.notes, __board_state: JSON.stringify(nextState) };
  }
  const { data, error } = await db
    .from("builder_teams")
    .update(updatePayload)
    .eq("id", body.id)
    .select(ext ? EXT_COLS : BASE_COLS)
    .single();
  if (error) return dbError(error);
  return NextResponse.json({ team: toClient(data) });
}

export async function DELETE(req: NextRequest) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const { error } = await (supabaseAdmin as any).from("builder_teams").delete().eq("id", id);
  if (error) return dbError(error);
  return NextResponse.json({ ok: true });
}
