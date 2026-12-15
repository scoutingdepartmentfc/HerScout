import { gunzipSync, gzipSync } from "node:zlib";
import { downloadCacheFile, playersInvalidatedAt, SNAPSHOT_MAX_AGE_MS, uploadCacheFile } from "@/lib/playersSnapshot";
import { ROLE_PRESETS } from "@/components/lab/rolePresets";
import type { LabBase } from "@/lib/labServer";

/**
 * The Lab dataset: one row per player (her domestic competition with the most minutes this season) and, per
 * metric, one column of values.
 *
 * Reading a metric means Postgres opening the radar_data JSON (~9 KB) of every row: 3–20 s for the ~13,000 rows,
 * and over the 8 s statement timeout when the database is busy. So each metric is read once, kept in memory and in
 * one compressed file in Supabase Storage, and changing axes only reads the metrics never asked before. The file is
 * rebuilt when the pipeline brings new data (same mark as the players list) or after SNAPSHOT_MAX_AGE_MS.
 */
type Row = [id: string, playerId: string, competitionId: string, teamId: string | null, minutes: number, grupo: string];
export interface LabDataset {
  builtFrom: number;
  rows: Row[];
  values: Record<string, (number | null)[]>;
}

const FILE = "lab-v1/dataset.json.gz";
const PAGE = 500;
const MIN_PAGE = 50;
const CONCURRENCY = 6;
/** With an older copy at hand, how long a request waits for the new one */
const STALE_WAIT_MS = 4000;

/** Metrics of the role presets and the default axes: read in advance so those views open at once. */
export const LAB_WARM_KEYS: string[] = Array.from(
  new Set(["of_xG_p90", "of_xA_p90", "def_goles_menos_xgc_p90", ...ROLE_PRESETS.flatMap((r) => [r.x, r.y, r.colour, r.size || ""])])
).filter((k) => k && !k.startsWith("@"));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isTimeout = (e: any) => e?.code === "57014" || /statement timeout|fetch failed|50[234]|upstream/i.test(String(e?.message || ""));

/** Every row of the given seasons, by id. A page that times out is asked again, smaller, instead of failing it all. */
async function readSeasons(db: any, seasonIds: string[], columns: string, onRow: (r: any) => void) {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < seasonIds.length && !failed) {
      const sid = seasonIds[next++];
      let last: string | null = null;
      let size = PAGE;
      let tries = 0;
      for (;;) {
        let q = db.from("player_season_stats").select(columns).eq("season_id", sid).gt("minutes_played", 0).not("radar_data", "is", null);
        if (last) q = q.gt("id", last);
        const { data, error } = await q.order("id").limit(size);
        if (error) {
          if (!isTimeout(error) || ++tries > 5) {
            failed = true;
            throw new Error(error.message);
          }
          size = Math.max(MIN_PAGE, Math.floor(size / 2));
          await sleep(400 * tries);
          continue;
        }
        tries = 0;
        (data || []).forEach(onRow);
        if (!data || data.length < size) break;
        last = data[data.length - 1].id;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

const metricColumns = (keys: string[]) => keys.map((k, i) => `k${i}:radar_data->metricas->${k}->0`);
const clean = (v: unknown) => {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : null;
};

async function build(db: any, base: LabBase, keys: string[]): Promise<LabDataset> {
  const builtFrom = Date.now();
  const best = new Map<string, any>();
  await readSeasons(db, base.seasonIds, ["id", "player_id", "competition_id", "team_id", "minutes_played", "grupo_demarcacion", ...metricColumns(keys)].join(", "), (r) => {
    if (!base.comps.has(r.competition_id)) return;
    const prev = best.get(r.player_id);
    if (!prev || (Number(r.minutes_played) || 0) > (Number(prev.minutes_played) || 0)) best.set(r.player_id, r);
  });
  const list = Array.from(best.values());
  const values: LabDataset["values"] = {};
  keys.forEach((k, i) => (values[k] = list.map((r) => clean(r[`k${i}`]))));
  return {
    builtFrom,
    rows: list.map((r) => [r.id, r.player_id, r.competition_id, r.team_id, Number(r.minutes_played) || 0, r.grupo_demarcacion || ""]),
    values,
  };
}

async function addKeys(db: any, base: LabBase, ds: LabDataset, keys: string[]) {
  const at = new Map(ds.rows.map((r, i) => [r[0], i]));
  const cols = keys.map(() => new Array<number | null>(ds.rows.length).fill(null));
  await readSeasons(db, base.seasonIds, ["id", ...metricColumns(keys)].join(", "), (r) => {
    const i = at.get(r.id);
    if (i != null) keys.forEach((_, k) => (cols[k][i] = clean(r[`k${k}`])));
  });
  keys.forEach((k, i) => (ds.values[k] = cols[i]));
}

let memory: LabDataset | null = null;
let checkedAt = 0;
let invalidAt = 0;
/** One read of the database at a time: two people opening the Lab share it. */
let queue: Promise<unknown> = Promise.resolve();

const isFresh = (ds: LabDataset) => ds.builtFrom > invalidAt && Date.now() - ds.builtFrom < SNAPSHOT_MAX_AGE_MS;
const missing = (ds: LabDataset, keys: string[]) => keys.filter((k) => !ds.values[k]);

async function load(): Promise<LabDataset | null> {
  // The pipeline's mark is looked up at most once a minute
  if (Date.now() - checkedAt > 60_000) {
    invalidAt = await playersInvalidatedAt();
    checkedAt = Date.now();
    if (!memory || !isFresh(memory)) {
      try {
        const buf = await downloadCacheFile(FILE);
        const ds = buf ? (JSON.parse(gunzipSync(buf).toString("utf8")) as LabDataset) : null;
        if (ds?.rows?.length && ds.values && (!memory || ds.builtFrom > memory.builtFrom)) memory = ds;
      } catch (e) {
        console.warn("[LAB] saved copy not readable:", e);
      }
    }
  }
  return memory;
}

async function save(ds: LabDataset) {
  try {
    await uploadCacheFile(FILE, gzipSync(Buffer.from(JSON.stringify(ds))), "application/gzip");
  } catch (e) {
    console.warn("[LAB] save failed:", e);
  }
}

function refresh(db: any, base: LabBase, keys: string[]): Promise<LabDataset> {
  const run = queue.then(async () => {
    // Someone may have read it while this one waited
    if (memory && isFresh(memory)) {
      const need = missing(memory, keys);
      if (need.length) {
        await addKeys(db, base, memory, need);
        await save(memory);
      }
      return memory;
    }
    const ds = await build(db, base, keys);
    // An empty answer is never worth keeping
    if (!ds.rows.length) return ds;
    memory = ds;
    await save(ds);
    return ds;
  });
  queue = run.catch(() => {});
  return run;
}

/** The dataset with at least `keys`. With an older copy that has them, waits only a little for the new one. */
export async function labDataset(db: any, base: LabBase, keys: string[]): Promise<LabDataset> {
  const ds = await load();
  if (ds && isFresh(ds) && !missing(ds, keys).length) return ds;
  // New data: bring back every metric in use, not only the ones of this view
  const all = ds && !isFresh(ds) ? Array.from(new Set([...keys, ...Object.keys(ds.values)])) : keys;
  const job = refresh(db, base, all);
  if (!ds || missing(ds, keys).length) return job;
  return Promise.race([job.catch(() => ds), sleep(STALE_WAIT_MS).then(() => ds)]);
}
