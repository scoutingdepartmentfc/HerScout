import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { requireAdmin } from "@/lib/adminGuard";
import { checkAdminPassword } from "@/lib/adminPassword";
import { dispatchPipeline, pipelineRunsUrl } from "@/lib/githubDispatch";

export const runtime = "nodejs";

/** Soccerdonna leagues (sd_leagues): which ones to download, their Opta ID/seasons and the status of each part
 *  (Soccerdonna, Opta, FotMob photos). Downloads run in GitHub Actions (.github/workflows/pipeline.yml). */

const PARTS = ["soccerdonna", "opta", "fotmob"] as const;
const PAGE = 1000;

/** PostgREST returns at most 1000 rows per request: read every page. */
async function selectAll(build: (from: number, to: number) => any) {
  const out: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}

/** "todo" or a comma list of soccerdonna/opta/fotmob; also "catalogo". Anything else → null. */
function parsePasos(raw: unknown): string | null {
  const value = String(raw || "todo").replace(/\s/g, "");
  if (value === "todo" || value === "catalogo") return value;
  const parts = value.split(",").filter(Boolean);
  if (!parts.length || parts.some((p) => !(PARTS as readonly string[]).includes(p))) return null;
  // Same order as the pipeline
  return PARTS.filter((p) => parts.includes(p)).join(",");
}

/** https://www.soccerdonna.de/de/super-league/startseite/wettbewerb_SLV.html → { code: "SLV", url: "/en/super-league/..." }
 *  Cups too: …/startseite/pokalwettbewerb_CL.html → "CL" (same code as in the catalog) */
function parseLeagueUrl(raw: string): { code: string; url: string } | null {
  const m = String(raw || "").trim().match(/soccerdonna\.de\/(?:de|en)\/([^/\s]+)\/[a-z0-9]+\/(?:pokal)?wettbewerb_([A-Za-z0-9]+)\.html/i);
  if (!m) return null;
  const code = m[2].toUpperCase();
  return { code, url: `/en/${m[1]}/startseite/wettbewerb_${code}.html` };
}

interface LastMatch {
  /** Date of the last downloaded match: with player stats or, when the league has none, with its result */
  date: string | null;
  withStats: boolean;
  /** Last Opta download of the competition that finished well */
  downloadedAt: string | null;
}

// The panel reloads every 10 s while it is open: the matches are read at most once a minute
const LAST_MATCH_TTL_MS = 60_000;
let lastMatchCache: { at: number; key: string; value: Record<string, LastMatch> } | null = null;

/** Last downloaded match of each Opta competition, in one query (one row per competition). */
async function loadLastMatches(db: any, competitionIds: string[]): Promise<Record<string, LastMatch>> {
  const key = competitionIds.join(",");
  if (lastMatchCache && lastMatchCache.key === key && Date.now() - lastMatchCache.at < LAST_MATCH_TTL_MS) return lastMatchCache.value;
  const value: Record<string, LastMatch> = {};
  for (let i = 0; i < competitionIds.length; i += 100) {
    const { data, error } = await db
      .from("competitions")
      .select("id, ingestion_checkpoints(last_success_run), stats:matches(match_date), played:matches(match_date)")
      .in("id", competitionIds.slice(i, i + 100))
      .eq("stats.has_stats", true)
      .order("match_date", { referencedTable: "stats", ascending: false })
      .limit(1, { referencedTable: "stats" })
      .eq("played.status", "Played")
      .order("match_date", { referencedTable: "played", ascending: false })
      .limit(1, { referencedTable: "played" });
    if (error) throw error;
    for (const c of data || []) {
      const withStats = c.stats?.[0]?.match_date ?? null;
      const checkpoint = Array.isArray(c.ingestion_checkpoints) ? c.ingestion_checkpoints[0] : c.ingestion_checkpoints;
      value[c.id] = {
        date: withStats ?? c.played?.[0]?.match_date ?? null,
        withStats: !!withStats,
        downloadedAt: checkpoint?.last_success_run ?? null,
      };
    }
  }
  lastMatchCache = { at: Date.now(), key, value };
  return value;
}

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const db = supabaseAdmin as any;
  try {
    const [leagues, catalog, players, teams] = await Promise.all([
      db.from("sd_leagues").select("*").order("country").order("code"),
      selectAll((a, b) =>
        db.from("opta_catalog")
          .select("season_id, competition_id, competition_name, country, season_name, start_date, has_eventing, played_matches")
          .like("data_level", "jugadora%")
          .range(a, b)
      ),
      selectAll((a, b) =>
        db.from("players").select("id, sd_league_code, photo_url").not("sd_league_code", "is", null).range(a, b)
      ),
      selectAll((a, b) => db.from("teams").select("id, sd_league_code").not("sd_league_code", "is", null).range(a, b)),
    ]);
    // Opta competitions with only results or lineups (no per-player data): the pipeline stores just their
    // calendar (kick-off times and results), so /admin can tell them apart from IDs that are not in the catalog
    const withPlayerData = new Set(catalog.map((c: any) => c.competition_id));
    const resultsOnly = await selectAll((a, b) =>
      db.from("opta_catalog")
        .select("season_id, competition_id, competition_name, country, season_name, start_date, data_level")
        .in("data_level", ["resultado", "alineacion"])
        .range(a, b)
    );
    const calendarOnly: Record<string, any> = {};
    for (const c of resultsOnly) {
      if (withPlayerData.has(c.competition_id)) continue;
      const prev = calendarOnly[c.competition_id];
      if (!prev || (c.start_date || "") > (prev.start_date || "")) calendarOnly[c.competition_id] = c;
    }
    if (leagues.error) throw leagues.error;
    const competitionIds = Array.from(
      new Set((leagues.data || []).map((l: any) => String(l.opta_competition_id || "").trim()).filter(Boolean))
    ).sort() as string[];
    // An extra on the panel: if it fails, the leagues still load
    const lastMatches = await loadLastMatches(db, competitionIds).catch((e: any) => {
      console.warn("sd-leagues, last matches:", e?.message);
      return null;
    });
    // Seasons with per-player stats of each Opta competition, newest first; one entry per competition (latest)
    const optaSeasons: Record<string, any[]> = {};
    for (const c of catalog) (optaSeasons[c.competition_id] ||= []).push(c);
    for (const k in optaSeasons) optaSeasons[k].sort((a, b) => (b.start_date || "").localeCompare(a.start_date || ""));
    const optaCompetitions = Object.values(optaSeasons).map((s) => s[0]);
    // Status per league: players (Soccerdonna), with photo, linked to Opta (row id is the Opta id, not "sd-")
    const stats: Record<string, { players: number; photos: number; opta: number; teams: number }> = {};
    const row = (code: string) => (stats[code] ||= { players: 0, photos: 0, opta: 0, teams: 0 });
    for (const p of players) {
      const s = row(p.sd_league_code);
      s.players++;
      if (p.photo_url) s.photos++;
      if (!String(p.id).startsWith("sd-")) s.opta++;
    }
    for (const t of teams) if (String(t.id).startsWith("sd-")) row(t.sd_league_code).teams++;
    return NextResponse.json({
      leagues: leagues.data, optaCompetitions, optaCalendarOnly: Object.values(calendarOnly), optaSeasons, stats, lastMatches,
      runsUrl: pipelineRunsUrl(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Could not load leagues" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  const body = await req.json();
  const db = supabaseAdmin as any;
  if (body.action === "update") {
    const changes: Record<string, any> = { updated_at: new Date().toISOString() };
    if (typeof body.enabled === "boolean") changes.enabled = body.enabled;
    if (Array.isArray(body.optaSeasonIds)) changes.opta_season_ids = body.optaSeasonIds.map(String);
    const { data: before } = await db.from("sd_leagues")
      .select("enabled, last_download_at, opta_competition_id").eq("code", body.code).single();
    if (!before) return NextResponse.json({ error: "Unknown league" }, { status: 404 });
    if (body.optaCompetitionId !== undefined) {
      const id = String(body.optaCompetitionId || "").trim();
      if (id && !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
        return NextResponse.json({ error: "Opta ID: only letters, digits, - and _" }, { status: 400 });
      }
      changes.opta_competition_id = id || null;
      // Seasons belong to the previous competition
      if ((before.opta_competition_id || "") !== id) changes.opta_season_ids = [];
    }
    const { error } = await db.from("sd_leagues").update(changes).eq("code", body.code);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    // Activating does not download anything: downloads start only from the /admin buttons
    return NextResponse.json({ ok: true });
  }
  if (body.action === "addUrl") {
    // League pasted from soccerdonna.de: enable it (adding it to the catalog if it was not there)
    const parsed = parseLeagueUrl(body.url);
    if (!parsed) return NextResponse.json({ error: "Not a Soccerdonna league URL (…/wettbewerb_XXX.html)" }, { status: 400 });
    const { data: existing } = await db.from("sd_leagues").select("code").eq("code", parsed.code).maybeSingle();
    const now = new Date().toISOString();
    const { error } = existing
      ? await db.from("sd_leagues").update({ enabled: true, updated_at: now }).eq("code", parsed.code)
      // Name unknown until the pipeline reads the page (<h1>): the code meanwhile
      : await db.from("sd_leagues").insert({ code: parsed.code, name: parsed.code, url: parsed.url, enabled: true, updated_at: now });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, code: parsed.code, added: !existing });
  }
  if (body.action === "run") {
    const pasos = parsePasos(body.pasos);
    if (!pasos) return NextResponse.json({ error: "Unknown download part" }, { status: 400 });
    let liga: string | null = null;
    if (body.code) {
      const { data: league } = await db.from("sd_leagues").select("code").eq("code", String(body.code)).maybeSingle();
      if (!league) return NextResponse.json({ error: "Unknown league" }, { status: 404 });
      liga = league.code;
    }
    // Queue it and start the queue runner. GitHub keeps only ONE pending run per concurrency group (the rest are
    // cancelled), so each button leaves its request in ingestion_runs and the running job picks them all up in order
    const { error: queueError } = await db.from("ingestion_runs").insert({
      status: "queued",
      trigger_type: "admin",
      details: { pasos, liga, todas_temporadas: !!body.allSeasons },
    });
    if (queueError) return NextResponse.json({ error: queueError.message }, { status: 500 });
    try {
      await dispatchPipeline({ cola: "true" });
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, runsUrl: pipelineRunsUrl() });
  }
  if (body.action === "deleteData") {
    // Borra todo lo descargado de la liga: jugadoras y clubes de Soccerdonna y los datos Opta de su competición
    if (!checkAdminPassword(body.password)) {
      await new Promise((r) => setTimeout(r, 800));
      return NextResponse.json({ error: "Wrong password" }, { status: 401 });
    }
    try {
      const { data: league } = await db.from("sd_leagues").select("code, opta_competition_id").eq("code", body.code).single();
      if (!league) return NextResponse.json({ error: "Unknown league" }, { status: 404 });
      const comp = league.opta_competition_id;
      const ids = async (table: string, col: string, filter: (q: any) => any) => {
        const { data, error } = await filter(db.from(table).select(col)).limit(100000);
        if (error) throw error;
        return (data || []).map((r: any) => r[col]);
      };
      const teamIds = [
        ...(await ids("teams", "id", (q) => q.eq("sd_league_code", league.code))),
        ...(comp ? await ids("teams", "id", (q) => q.eq("competition_id", comp)) : []),
      ];
      const playerIds = new Set<string>(await ids("players", "id", (q) => q.eq("sd_league_code", league.code)));
      if (teamIds.length) {
        for (const id of await ids("players", "id", (q) => q.in("current_team_id", teamIds))) playerIds.add(id);
      }
      if (comp) {
        for (const id of await ids("squad_members", "player_id", (q) => q.eq("competition_id", comp))) playerIds.add(id);
        const seasons = await ids("seasons", "id", (q) => q.eq("competition_id", comp));
        // Caché de partidos procesados: sin borrarla, la próxima descarga se saltaría esos partidos
        if (seasons.length) await db.storage.from("pipeline-cache").remove(seasons.map((s: string) => `metricas_partidos/${s}.parquet`));
        // Partidos, estadísticas y temporadas cuelgan de la competición (ON DELETE CASCADE)
        const { error } = await db.from("competitions").delete().eq("id", comp);
        if (error) throw error;
      }
      // Valores, traspasos, lesiones y selección cuelgan de la jugadora (ON DELETE CASCADE)
      const list = Array.from(playerIds);
      for (let i = 0; i < list.length; i += 200) {
        const { error } = await db.from("players").delete().in("id", list.slice(i, i + 200));
        if (error) throw error;
      }
      if (teamIds.length) {
        const { error } = await db.from("teams").delete().in("id", teamIds);
        if (error) throw error;
      }
      await db.from("sd_leagues").update({ last_download_at: null, last_opta_at: null, last_fotmob_at: null }).eq("code", league.code);
      return NextResponse.json({ ok: true, players: list.length, teams: teamIds.length });
    } catch (err: any) {
      return NextResponse.json({ error: err.message || "Could not delete" }, { status: 500 });
    }
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
