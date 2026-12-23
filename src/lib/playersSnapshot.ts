import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { supabaseAdmin } from "@/lib/supabase";

/**
 * Listado de jugadoras ya calculado, guardado comprimido en Supabase Storage.
 *
 * Construir el listado desde la base de datos cuesta ~15 s y decenas de consultas (egress). Cada instancia
 * nueva de Vercel lo hacía de cero; ahora lo lee de un único archivo. Se rehace cuando:
 *  - no existe o tiene más de SNAPSHOT_MAX_AGE_MS,
 *  - alguien lo invalida (pipeline diario, cambio de demarcación, import de Wyscout): se escribe una marca con
 *    la hora y vale solo un listado construido con datos leídos después de esa hora.
 */
const BUCKET = "app-cache";
// v3.9: League/World scores + leagueLevel (older snapshots ignored). Also in scripts/recompute_scores.mjs and the
// "Refrescar listado" step of .github/workflows/pipeline.yml: change the three together.
const DIR = "players-v39";
// Bump when the rows change shape: copies saved by older code are ignored (the marker keeps its path)
const SHAPE = "s3"; // s2: lowSample by minutes per team match, fewMinutes · s3: estimated values and Bargain
const MARKER = `${DIR}/_invalidated.json`;
export const SNAPSHOT_MAX_AGE_MS = 26 * 60 * 60 * 1000;

/**
 * Local preview of scoring v2 (lib/scoringV2/server): this computer must not write over the real saved copies, so its
 * own go to that folder, and are read from there first.
 */
const PREVIEW_DIR = process.env.SCORING_V2_DIR ? join(process.env.SCORING_V2_DIR, "preview") : "";
const previewFile = (path: string) => join(PREVIEW_DIR, path.replace(/\//g, "__"));

type Snapshot<T> = { builtFrom: number; season: string; value: T };

const fileFor = (season: string) => `${DIR}/${SHAPE}-${encodeURIComponent(season).replace(/%/g, "_")}.json.gz`;

export async function downloadCacheFile(path: string): Promise<Buffer | null> {
  if (PREVIEW_DIR) {
    const own = await readFile(previewFile(path)).catch(() => null);
    if (own) return own;
  }
  const db = supabaseAdmin as any;
  if (!db?.storage) return null;
  const { data, error } = await db.storage.from(BUCKET).download(path);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

/** When the pipeline (or an edit) last marked the saved copies as old. Also used by lib/labDataset. */
export async function playersInvalidatedAt(): Promise<number> {
  const buf = await downloadCacheFile(MARKER);
  if (!buf) return 0;
  try {
    return Number(JSON.parse(buf.toString("utf8")).at) || 0;
  } catch {
    return 0;
  }
}

/** El listado guardado de esa temporada, o null si no hay uno válido. Nunca lanza. */
export async function readPlayersSnapshot<T>(season: string): Promise<{ value: T; builtFrom: number } | null> {
  try {
    const [buf, invAt] = await Promise.all([downloadCacheFile(fileFor(season)), playersInvalidatedAt()]);
    if (!buf) return null;
    const snap = JSON.parse(gunzipSync(buf).toString("utf8")) as Snapshot<T>;
    if (snap.season !== season || !snap.builtFrom) return null;
    if (snap.builtFrom <= invAt || Date.now() - snap.builtFrom > SNAPSHOT_MAX_AGE_MS) return null;
    return { value: snap.value, builtFrom: snap.builtFrom };
  } catch (e) {
    console.warn("[PLAYERS_SNAPSHOT] read failed:", e);
    return null;
  }
}

export async function uploadCacheFile(path: string, body: Buffer, contentType: string) {
  if (PREVIEW_DIR) {
    await mkdir(PREVIEW_DIR, { recursive: true });
    await writeFile(previewFile(path), body);
    return;
  }
  const db = supabaseAdmin as any;
  const put = () => db.storage.from(BUCKET).upload(path, body, { contentType, upsert: true, cacheControl: "0" });
  let { error } = await put();
  if (error && /bucket not found|not found/i.test(error.message || "")) {
    await db.storage.createBucket(BUCKET, { public: false });
    ({ error } = await put());
  }
  if (error) throw error;
}

/**
 * Guarda el listado. `builtFrom` = hora en que se leyeron los datos de la base (no la de ahora): si alguien
 * invalidó entre medias, el listado no valdrá. Nunca lanza.
 */
export async function writePlayersSnapshot<T>(season: string, value: T, builtFrom: number) {
  try {
    if (builtFrom <= (await playersInvalidatedAt())) return;
    const snap: Snapshot<T> = { builtFrom, season, value };
    await uploadCacheFile(fileFor(season), gzipSync(Buffer.from(JSON.stringify(snap))), "application/gzip");
  } catch (e) {
    console.warn("[PLAYERS_SNAPSHOT] write failed:", e);
  }
}

/** Tras cambiar datos que salen en el listado: los listados guardados dejan de valer. Nunca lanza. */
export async function invalidatePlayersSnapshots() {
  (globalThis as { __herscoutPlayersCacheResetAt?: number }).__herscoutPlayersCacheResetAt = Date.now();
  try {
    await uploadCacheFile(MARKER, Buffer.from(JSON.stringify({ at: Date.now() })), "application/json");
  } catch (e) {
    console.warn("[PLAYERS_SNAPSHOT] invalidate failed:", e);
  }
}
