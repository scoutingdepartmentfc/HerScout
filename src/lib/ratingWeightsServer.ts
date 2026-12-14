/**
 * RATING_SPEC «Cuadro de pesos editable» — server side.
 *
 * Official weights: table rating_weights (versions, one current; supabase/migrations/20261214120000_rating_weights.sql).
 * Without the table or without rows → Sponda default (src/lib/ratingCatalogue.ts DEFAULT_WEIGHTS).
 * "Try for me only": user_view_prefs key rating_weights_test ({ active, weights }).
 */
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

/** Current official weights (cached 1 min). */
export async function loadOfficialWeights(db: any): Promise<{ set: WeightsSet; version: number }> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;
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
    } else if (error && !isMissingTable(error)) {
      console.warn("rating_weights:", error.message);
    }
  }
  cache = { at: Date.now(), set, version };
  return cache;
}

export function invalidateWeightsCache() {
  cache = null;
}

export async function listVersions(db: any): Promise<{ versions: WeightsVersion[]; tableMissing: boolean }> {
  const { data, error } = await db
    .from("rating_weights")
    .select("id, version, position, comment, created_by, created_at, is_current, weights")
    .is("org_id", null)
    .order("version", { ascending: false })
    .limit(100);
  if (error) {
    if (isMissingTable(error)) return { versions: [defaultVersion()], tableMissing: true };
    throw new Error(error.message);
  }
  const versions = (data || []).map((v: any) => ({ ...v, weights: normaliseWeights(v.weights) }));
  // The Sponda default is always there to restore (version 0)
  if (!versions.some((v: WeightsVersion) => v.is_current)) versions.push(defaultVersion());
  else versions.push({ ...defaultVersion(), is_current: false });
  return { versions, tableMissing: false };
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
  const { data: last } = await db.from("rating_weights").select("version").is("org_id", null).order("version", { ascending: false }).limit(1);
  const version = (Number(last?.[0]?.version) || 0) + 1;
  const { data, error } = await db
    .from("rating_weights")
    .insert({
      org_id: null,
      version,
      position: meta.position ?? null,
      weights,
      comment: (meta.comment || "").slice(0, 300) || null,
      created_by: (meta.createdBy || "Administrator").slice(0, 120),
    })
    .select("id, version, position, comment, created_by, created_at, is_current, weights")
    .single();
  if (error) throw new Error(error.message);
  await makeCurrent(db, data.id);
  return { ...data, is_current: true };
}

export async function makeCurrent(db: any, id: string) {
  const { error } = await db.rpc("set_current_rating_weights", { p_id: id });
  if (error) throw new Error(error.message);
  invalidateWeightsCache();
}

/** Back to the Sponda default: a new version holding the default weights. */
export async function restoreDefault(db: any, createdBy?: string | null) {
  return saveVersion(db, normaliseWeights(DEFAULT_WEIGHTS), { comment: "Reset to Sponda default", createdBy });
}
