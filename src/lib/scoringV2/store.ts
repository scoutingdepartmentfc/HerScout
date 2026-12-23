/** Scoring v2 — files of a run and the compact index of every score. Pure: shared by the script and the app. */
import type { RowOut } from "./engine.ts";

const DIR = "scoring-v2";
/** Supabase Storage refuses names with ~, | or accents ("Invalid key"). */
const safe = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]/g, "_");

export const FILES = {
  /** { on, displayMin } — Administration › Data checks */
  settings: `${DIR}/settings.json`,
  /** Which run is live */
  current: `${DIR}/current.json`,
  /** pipeline/extras_v2.py */
  matches: `${DIR}/partidos.jsonl.gz`,
  index: (run: string) => `${DIR}/runs/${run}/index.json.gz`,
  world: (run: string) => `${DIR}/runs/${run}/world.json.gz`,
  /** World players of a position group: key = `${season start year}|${group}` */
  pool: (run: string, key: string) => `${DIR}/runs/${run}/pools/${safe(key)}.json.gz`,
  checks: (run: string) => `${DIR}/runs/${run}/checks.json.gz`,
  league: (run: string, comp: string, season: string) => `${DIR}/runs/${run}/leagues/${safe(`${comp}__${season}`)}.json.gz`,
};

export interface RunMeta {
  v: 2;
  run: string;
  at: string;
  /** Version of the weights (Administration › Rating weights) behind these scores */
  weightsVersion: number;
  displayMin: number;
}

/** What lists need of one score. */
export interface StoredScore {
  league: number | null;
  world: number | null;
  rank: number | null;
  total: number;
  worldRank: number | null;
  worldTotal: number;
  low: boolean;
  few: boolean;
  incomplete: boolean;
}

const LOW = 1;
const FEW = 2;
const INCOMPLETE = 4;
type Packed = [number | null, number | null, number, number | null, number, number | null, number];
export interface IndexFile extends RunMeta {
  rows: Record<string, Packed>;
  /** player → [row, 1 = her current club and season] */
  header: Record<string, [string, 0 | 1]>;
}

export function packIndex(x: RunMeta & { rows: Map<string, RowOut>; header: IndexFile["header"] }): IndexFile {
  const rows: IndexFile["rows"] = {};
  for (const [id, r] of Array.from(x.rows.entries()))
    rows[id] = [r.league, r.world, (r.low ? LOW : 0) | (r.few ? FEW : 0) | (r.incomplete ? INCOMPLETE : 0), r.rank, r.total, r.worldRank, r.worldTotal];
  return { v: 2, run: x.run, at: x.at, weightsVersion: x.weightsVersion, displayMin: x.displayMin, rows, header: x.header };
}

export function unpackScore(p: Packed | undefined): StoredScore | null {
  if (!p) return null;
  const [league, world, flags, rank, total, worldRank, worldTotal] = p;
  return { league, world, rank, total, worldRank, worldTotal, low: !!(flags & LOW), few: !!(flags & FEW), incomplete: !!(flags & INCOMPLETE) };
}
