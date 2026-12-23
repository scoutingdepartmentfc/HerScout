/**
 * Scoring v2 — reading what scripts/recompute_scores_v2.mjs stored. The only way the app gets a v2 score: Player
 * Database, profile, clubs, Lab and 11 Builder all go through here (§5.4, one source).
 *
 * Off by default: `on` in app-cache/scoring-v2/settings.json is changed in Administration › Data checks.
 * Local preview without touching Storage: SCORING_V2=on SCORING_V2_DIR=<folder of --out> npm run dev
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { downloadCacheFile, invalidatePlayersSnapshots, uploadCacheFile } from "@/lib/playersSnapshot";
import { FILES, unpackScore, type IndexFile, type RunMeta, type StoredScore } from "./store";
import type { RowV2 } from "@/lib/currentSeason";
import { DEFAULT_DISPLAY_MIN } from "./headerRow";
import type { CheckResult } from "./checks";
import type { GroupOut, PoolPlayer, RowOut, WorldGroupOut } from "./engine";

export interface V2Settings {
  on: boolean;
  displayMin: number;
}
export type CurrentRun = RunMeta & { failed: number; newFailures: number; failing: string[] };

const TTL_MS = 60 * 1000;
const LOCAL = process.env.SCORING_V2_DIR || "";

async function file(path: string): Promise<Buffer | null> {
  if (!LOCAL) return downloadCacheFile(path);
  return readFile(join(LOCAL, path)).catch(() => null);
}
const parse = <T,>(buf: Buffer | null, gz = false): T | null => (buf ? (JSON.parse((gz ? gunzipSync(buf) : buf).toString("utf8")) as T) : null);

let stateCache: { at: number; settings: V2Settings; current: CurrentRun | null } | null = null;

export async function v2State(fresh = false) {
  if (!fresh && stateCache && Date.now() - stateCache.at < TTL_MS) return stateCache;
  const [s, current] = await Promise.all([file(FILES.settings), file(FILES.current)]);
  const saved = parse<Partial<V2Settings>>(s);
  stateCache = {
    at: Date.now(),
    settings: { on: process.env.SCORING_V2 === "on" || saved?.on === true, displayMin: Number(saved?.displayMin) || DEFAULT_DISPLAY_MIN },
    current: parse<CurrentRun>(current),
  };
  return stateCache;
}

export async function saveV2Settings(next: V2Settings) {
  await uploadCacheFile(FILES.settings, Buffer.from(JSON.stringify(next)), "application/json");
  stateCache = null;
  await invalidatePlayersSnapshots();
}

export class V2Scores {
  readonly meta: RunMeta;
  private file: IndexFile;
  constructor(f: IndexFile) {
    this.file = f;
    this.meta = { v: 2, run: f.run, at: f.at, weightsVersion: f.weightsVersion, displayMin: f.displayMin };
  }
  of(rowId: string | null | undefined): StoredScore | null {
    return rowId ? unpackScore(this.file.rows[rowId]) : null;
  }
  /** The season row her score comes from, and whether it is her current club and season (§3.6). */
  header(playerId: string): { rowId: string; current: boolean } | null {
    const h = this.file.header[playerId];
    return h ? { rowId: h[0], current: h[1] === 1 } : null;
  }
}

let indexCache: V2Scores | null = null;
let inflight: Promise<V2Scores> | null = null;

/** Which scores are in use: a list saved with other scores is not valid any more. */
export async function scoresTag(): Promise<string> {
  const { settings, current } = await v2State();
  return settings.on ? `v2:${current?.run ?? ""}` : "v1";
}

/** null = the switch is off (v1 scores). On but unreadable → throws: half a list with each scale would be worse. */
export async function v2Scores(): Promise<V2Scores | null> {
  const { settings, current } = await v2State();
  if (!settings.on) return null;
  if (!current) throw new Error("Scoring v2 is on but has no scores yet");
  if (indexCache?.meta.run === current.run) return indexCache;
  inflight ??= (async () => {
    const f = parse<IndexFile>(await file(FILES.index(current.run)), true);
    if (!f) throw new Error("Scoring v2 scores could not be read");
    return (indexCache = new V2Scores(f));
  })().finally(() => (inflight = null));
  return inflight;
}

/**
 * Puts the v2 score of each row (needs `id` and `player_id`) where the app reads ovr_league / ovr_world, and marks the
 * one her score comes from: pickScoreSeason (lib/currentSeason) returns it everywhere. No v2 score → no score.
 */
export function withV2<T>(rows: T[], v2: V2Scores | null, league = "ovr_league"): T[] {
  if (v2)
    for (const r of rows as any[]) {
      const s = v2.of(r.id);
      const h = v2.header(r.player_id);
      r[league] = s?.league ?? null;
      r.ovr_world = s?.world ?? null;
      r.v2 = { few: s?.few ?? true, low: s?.low ?? false, incomplete: s?.incomplete ?? false, rank: s?.rank ?? null, total: s?.total ?? 0, header: h?.rowId === r.id, current: h?.rowId === r.id && h!.current } satisfies RowV2;
    }
  return rows;
}

export interface LeagueFile {
  rows: Record<string, RowOut>;
  groups: Record<string, GroupOut>;
}
const fileCache = new Map<string, Promise<unknown>>();
function cached<T>(path: string): Promise<T | null> {
  let p = fileCache.get(path) as Promise<T | null> | undefined;
  if (!p) {
    if (fileCache.size > 60) fileCache.clear();
    p = file(path).then((b) => parse<T>(b, true));
    p.then((v) => v ?? fileCache.delete(path), () => fileCache.delete(path));
    fileCache.set(path, p);
  }
  return p;
}
export const leagueFile = (run: string, comp: string, season: string) => cached<LeagueFile>(FILES.league(run, comp, season));
export const worldFile = (run: string) => cached<Record<string, WorldGroupOut>>(FILES.world(run));
export const poolFile = (run: string, key: string) => cached<PoolPlayer[]>(FILES.pool(run, key));
export const checksFile = (run: string) => cached<RunMeta & { checks: (CheckResult & { compName: string | null; seasonName: string | null })[] }>(FILES.checks(run));
