/**
 * SPEC_AGENCIES_VALUE §2 — server side of the estimated and performance values.
 * scripts/recompute_values.mjs saves them in Storage (app-cache/player-values/latest.json.gz) after every import.
 * Bargain is worked out here, so a threshold changed in Administration applies at once, without recomputing.
 */
import { gunzipSync } from "node:zlib";
import { downloadCacheFile, invalidatePlayersSnapshots, uploadCacheFile } from "@/lib/playersSnapshot";
import { DEFAULT_BARGAIN, bargainRatio, validateBargain, type BargainSettings, type StoredValue } from "@/lib/marketValue";
import type { ValueFields } from "@/lib/valueDisplay";

const VALUES_FILE = "player-values/latest.json.gz";
const SETTINGS_FILE = "player-values/settings.json";
const TTL_MS = 5 * 60 * 1000;

type Row = [number | null, number | null, number | null, number | null, number | null, number | null, number | null, number, number[] | null, number[] | null];
interface ValuesFile {
  v: 1;
  computedAt: string;
  /** Players used as comparables: id, name, Soccerdonna value. */
  pool: [string, string, number][];
  players: Record<string, Row>;
}

export interface PlayerValues {
  computedAt: string | null;
  settings: BargainSettings;
  file: ValuesFile | null;
}

let cache: { at: number; data: PlayerValues } | null = null;
let inflight: Promise<PlayerValues> | null = null;

export async function loadBargainSettings(): Promise<BargainSettings> {
  const buf = await downloadCacheFile(SETTINGS_FILE).catch(() => null);
  if (!buf) return DEFAULT_BARGAIN;
  try {
    const s = { ...DEFAULT_BARGAIN, ...JSON.parse(buf.toString("utf8")) };
    return validateBargain(s) ? DEFAULT_BARGAIN : s;
  } catch {
    return DEFAULT_BARGAIN;
  }
}

export async function saveBargainSettings(s: BargainSettings) {
  await uploadCacheFile(SETTINGS_FILE, Buffer.from(JSON.stringify(s)), "application/json");
  cache = null;
  await invalidatePlayersSnapshots();
}

/** Never throws: without the file every player keeps her Soccerdonna value and nothing is estimated. */
export async function loadPlayerValues(fresh = false): Promise<PlayerValues> {
  if (!fresh && cache && Date.now() - cache.at < TTL_MS) return cache.data;
  if (!fresh && inflight) return inflight;
  const job = (async () => {
    const [buf, settings] = await Promise.all([downloadCacheFile(VALUES_FILE).catch(() => null), loadBargainSettings()]);
    let file: ValuesFile | null = null;
    try {
      if (buf) file = JSON.parse(gunzipSync(buf).toString("utf8"));
    } catch (e) {
      console.warn("[PLAYER_VALUES] unreadable file:", e);
    }
    const data = { computedAt: file?.computedAt ?? null, settings, file };
    if (file) cache = { at: Date.now(), data };
    return data;
  })();
  inflight = job;
  try {
    return await job;
  } finally {
    if (inflight === job) inflight = null;
  }
}

/** Value fields of a player for lists and profiles. `p` = row of players (market_value, its date, manual_overrides). */
export function valueFieldsOf(values: PlayerValues, p: { id: string; market_value?: any; market_value_updated_at?: string | null; manual_overrides?: any }): ValueFields {
  const manual = Number(p.manual_overrides?.marketValue) || null;
  const market = manual ?? (Number(p.market_value) || null);
  const r = values.file?.players[p.id];
  const stored: StoredValue | null = r
    ? { est: r[0], low: r[1], high: r[2], perf: r[3], score: r[4], minutes: r[5], share: r[6], leagueValues: r[7] }
    : null;
  const est = market ? null : stored?.est ?? null;
  return {
    marketValue: market,
    valueDate: market && !manual ? p.market_value_updated_at ?? null : null,
    valueEdited: !!manual,
    valueEst: est,
    valueLow: est ? stored!.low : null,
    valueHigh: est ? stored!.high : null,
    perfValue: stored?.perf ?? null,
    bargain: bargainRatio(stored, market ?? est, !market, values.settings),
  };
}

export interface Comparable {
  id: string;
  name: string;
  value: number;
}

/** The players behind each figure, nearest first. */
export function comparablesOf(values: PlayerValues, playerId: string): { market: Comparable[]; performance: Comparable[] } {
  const r = values.file?.players[playerId];
  const list = (ix: number[] | null | undefined) =>
    (ix || []).map((i) => values.file!.pool[i]).filter(Boolean).map(([id, name, value]) => ({ id, name, value }));
  return { market: list(r?.[8]), performance: list(r?.[9]) };
}
