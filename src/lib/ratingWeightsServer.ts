/**
 * RATING_SPEC «Cuadro de pesos editable» — server side.
 *
 * Official weights: versions with one current. Stored in the table rating_weights when it exists
 * (supabase/migrations/20261214120000_rating_weights.sql); until then in Supabase Storage
 * (app-cache/rating-weights/versions.json), so saving works without the migration.
 * No versions → Sponda default (src/lib/ratingCatalogue.ts DEFAULT_WEIGHTS).
 * "Try for me only": user_view_prefs key rating_weights_test ({ active, weights }).
 */
import { randomUUID } from "node:crypto";
import { isMissingTable } from "@/lib/movesServer";
import { DEFAULT_WEIGHTS, RATING_POSITIONS, validateWeights, type PositionWeights, type RatingPosition } from "@/lib/ratingCatalogue";

export type WeightsSet = Record<RatingPosition, PositionWeights>;

export interface WeightsVersion {
  id: string | null;
  version: number;
  position: string | null;
  comment: string | null;
  created_by: string | null;
  created_at: string | null;
  is_current: boolean;
  weights: WeightsSet;
}

const TTL_MS = 60 * 1000;
let cache: { at: number; set: WeightsSet; version: number } | null = null;

const BUCKET = "app-cache";
export const WEIGHTS_FILE = "rating-weights/versions.json";

/** Every position present and valid; a missing or broken position falls back to the Sponda default. */
export function normaliseWeights(raw: any): WeightsSet {
  const out = {} as WeightsSet;
  for (const p of RATING_POSITIONS) {
    const pw = raw?.[p];
    out[p] = pw && !validateWeights(pw) ? pw : DEFAULT_WEIGHTS[p];
  }
  return out;
}

export const defaultVersion = (): WeightsVersion => ({
  id: null,
  version: 0,
  position: null,
  comment: "Sponda default · 8 metrics, Opta + Wyscout",
  created_by: "Sponda",
  created_at: null,
  is_current: true,
  weights: normaliseWeights(DEFAULT_WEIGHTS),
});

// ───────────── Storage backend (used while the table does not exist) ─────────────

async function readFile(db: any): Promise<WeightsVersion[]> {
  if (!db?.storage) return [];
  const { data, error } = await db.storage.from(BUCKET).download(WEIGHTS_FILE);
  if (error || !data) return [];
  try {
    const j = JSON.parse(Buffer.from(await data.arrayBuffer()).toString("utf8"));
    return Array.isArray(j?.versions) ? j.versions : [];
  } catch {
    return [];
  }
}

async function writeFile(db: any, versions: WeightsVersion[]) {
  const body = Buffer.from(JSON.stringify({ versions }));
  const put = () => db.storage.from(BUCKET).upload(WEIGHTS_FILE, body, { contentType: "application/json", upsert: true, cacheControl: "0" });
  let { error } = await put();
  if (error && /not found|bucket/i.test(error.message || "")) {
    await db.storage.createBucket(BUCKET, { public: false });
    ({ error } = await put());
  }
  if (error) throw new Error(error.message);
}

/** true = table rating_weights exists; false = use the Storage file. */
async function hasTable(db: any): Promise<boolean> {
  const { error } = await db.from("rating_weights").select("id").limit(1);
  if (!error) return true;
  if (isMissingTable(error)) return false;
  throw new Error(error.message);
}

// ───────────── API ─────────────

/**
 * Current official weights (cached 1 min). `minVersion` (the profile sends the version it knows): a cache older
 * than that is read again, so a response for the new version is never computed with the old weights.
 */
export async function loadOfficialWeights(db: any, minVersion = 0): Promise<{ set: WeightsSet; version: number }> {
  if (cache && Date.now() - cache.at < TTL_MS && cache.version >= minVersion) return cache;
  let set = normaliseWeights(DEFAULT_WEIGHTS);
  let version = 0;
  if (db) {
    const { data, error } = await db
      .from("rating_weights")
      .select("version, weights")
      .is("org_id", null)
      .eq("is_current", true)
      .maybeSingle();
    if (!error && data) {
      set = normaliseWeights(data.weights);
      version = Number(data.version) || 0;
    } else if (error && isMissingTable(error)) {
      const cur = (await readFile(db)).find((v) => v.is_current);
      if (cur) {
        set = normaliseWeights(cur.weights);
        version = Number(cur.version) || 0;
      }
    } else if (error) {
      console.warn("rating_weights:", error.message);
    }
  }
  cache = { at: Date.now(), set, version };
  return cache;
}

export function invalidateWeightsCache() {
  cache = null;
}

/** Versions, newest first; the Sponda default (version 0) is always there to restore. */
export async function listVersions(db: any): Promise<{ versions: WeightsVersion[]; tableMissing: boolean; storage: "table" | "file" }> {
  let versions: WeightsVersion[];
  let storage: "table" | "file" = "table";
  if (await hasTable(db)) {
    const { data, error } = await db
      .from("rating_weights")
      .select("id, version, position, comment, created_by, created_at, is_current, weights")
      .is("org_id", null)
      .order("version", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    versions = data || [];
  } else {
    storage = "file";
    versions = (await readFile(db)).sort((a, b) => b.version - a.version);
  }
  versions = versions.map((v) => ({ ...v, weights: normaliseWeights(v.weights) }));
  versions.push({ ...defaultVersion(), is_current: !versions.some((v) => v.is_current) });
  // tableMissing stays false: the file backend saves versions just as well
  return { versions, tableMissing: false, storage };
}

/** Save a new official version (all positions) and make it current. */
export async function saveVersion(
  db: any,
  weights: WeightsSet,
  meta: { position?: string | null; comment?: string | null; createdBy?: string | null }
): Promise<WeightsVersion> {
  for (const p of RATING_POSITIONS) {
    const err = validateWeights(weights[p]);
    if (err) throw new Error(`${p}: ${err}`);
  }
  const comment = (meta.comment || "").slice(0, 300) || null;
  const createdBy = (meta.createdBy || "Administrator").slice(0, 120);

  if (!(await hasTable(db))) {
    const list = await readFile(db);
    const version = list.reduce((a, v) => Math.max(a, Number(v.version) || 0), 0) + 1;
    const row: WeightsVersion = {
      id: randomUUID(),
      version,
      position: meta.position ?? null,
      comment,
      created_by: createdBy,
      created_at: new Date().toISOString(),
      is_current: true,
      weights,
    };
    await writeFile(db, [...list.map((v) => ({ ...v, is_current: false })), row]);
    invalidateWeightsCache();
    return row;
  }

  const { data: last } = await db.from("rating_weights").select("version").is("org_id", null).order("version", { ascending: false }).limit(1);
  const version = (Number(last?.[0]?.version) || 0) + 1;
  const { data, error } = await db
    .from("rating_weights")
    .insert({ org_id: null, version, position: meta.position ?? null, weights, comment, created_by: createdBy })
    .select("id, version, position, comment, created_by, created_at, is_current, weights")
    .single();
  if (error) throw new Error(error.message);
  await makeCurrent(db, data.id);
  return { ...data, is_current: true };
}

export async function makeCurrent(db: any, id: string) {
  if (!(await hasTable(db))) {
    const list = await readFile(db);
    if (!list.some((v) => v.id === id)) throw new Error("Version not found");
    await writeFile(db, list.map((v) => ({ ...v, is_current: v.id === id })));
    invalidateWeightsCache();
    return;
  }
  const { error } = await db.rpc("set_current_rating_weights", { p_id: id });
  if (error) throw new Error(error.message);
  invalidateWeightsCache();
}

/** Back to the Sponda default: a new version holding the default weights. */
export async function restoreDefault(db: any, createdBy?: string | null) {
  return saveVersion(db, normaliseWeights(DEFAULT_WEIGHTS), { comment: "Reset to Sponda default", createdBy });
}
