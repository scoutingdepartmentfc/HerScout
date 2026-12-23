"use client";

import { useEffect, useState } from "react";
import { CompactRows, decodeRows } from "@/lib/compactRows";
import { idbGet, idbSet } from "@/lib/idbCache";
import type { ValueFields } from "@/lib/valueDisplay";

/** Row of the players list (/api/players): the population for the Database, Watchlists and The Lab. */
export interface PlayerListRow extends ValueFields {
  id: string;
  name: string;
  matchName?: string;
  country?: string;
  photoUrl?: string;
  birthDate?: string | null;
  position: string;
  grupoDemarcacion: string;
  perfil?: string | null;
  teamId?: string;
  teamName: string;
  badgeUrl?: string;
  leagueName?: string;
  leagueCountry?: string | null;
  leagueTier?: string | null;
  leagueLevel?: string | null;
  minutesPlayed?: number;
  matchesPlayed?: number;
  goals?: number;
  notaGlobal?: number | null; // League OVR (v3.9 §1)
  notaWorld?: number | null; // World OVR
  lowSample?: boolean;
  fewMinutes?: boolean; // under 450′ or 3 matches: after the rest when sorting by score
  contractUntil?: string | null;
  trend?: "up" | "neutral" | "down" | null;
  last5Ratings?: number[];
  [key: string]: unknown;
}

// Client cache of /api/players responses per season: memory (client-side navigation) + IndexedDB (reloads, new
// tabs and later visits), so revisits render instantly and refresh in the background.
// The API answers in the compact format (lib/compactRows): ~5x smaller than plain JSON.
export type PlayersResponse<R = PlayerListRow> = { players: R[]; evaluatedPeriod?: string; filters?: any };
export type PlayersWire = { compact?: CompactRows; players?: any[]; evaluatedPeriod?: string; filters?: any; incomplete?: boolean };
// Bump the version whenever the response shape changes, so stale cached rows are not shown
// v9: RATING_SPEC weighted scores; also drops lists cached while the database was overloaded (incomplete)
// v10: Low sample by minutes per team match, fewMinutes for the order
// v11: estimated values, performance value and Bargain; level and provider of each league
// v12: scoring v2 labels (minutes, rank and origin of the score)
const PLAYERS_CACHE_KEY = "players_data_v12_";
const PLAYERS_VERSION_KEY = "herscout:players-version";
export const memoryPlayersCache = new Map<string, { v: string; data: PlayersResponse<any> }>();

export function fromWire(json: PlayersWire): PlayersResponse<any> {
  const players = json.compact ? decodeRows<any>(json.compact) : json.players || [];
  return { players, evaluatedPeriod: json.evaluatedPeriod, filters: json.filters };
}

export async function readPlayersCache(season: string): Promise<PlayersResponse<any> | null> {
  const currentVersion = playersVersion();
  const mem = memoryPlayersCache.get(season);
  if (mem && mem.v === currentVersion) return mem.data;
  const stored = await idbGet<{ v: string; wire: PlayersWire }>(PLAYERS_CACHE_KEY + season);
  if (!stored || stored.v !== currentVersion) return null;
  const parsed = fromWire(stored.wire);
  memoryPlayersCache.set(season, { v: currentVersion, data: parsed });
  return parsed;
}

export function writePlayersCache(season: string, wire: PlayersWire, decoded: PlayersResponse<any>) {
  // Some players could not be read on the server: show it, but ask again next time
  if (wire.incomplete) return;
  memoryPlayersCache.set(season, { v: playersVersion(), data: decoded });
  void idbSet(PLAYERS_CACHE_KEY + season, { v: playersVersion(), wire });
}

/** Changes after a position edit: the next request skips the CDN copy and the cached lists */
export function playersVersion(): string {
  try {
    return localStorage.getItem(PLAYERS_VERSION_KEY) || "0";
  } catch {
    return "0";
  }
}

export function bumpPlayersVersion() {
  memoryPlayersCache.clear();
  try {
    localStorage.setItem(PLAYERS_VERSION_KEY, String(Date.now()));
  } catch {
    // storage blocked: only the cache bypass is lost
  }
}

export const playersUrl = (season: string, extra = "") =>
  `/api/players?season=${encodeURIComponent(season)}&format=compact&v=${encodeURIComponent(PLAYERS_CACHE_KEY + playersVersion())}${extra}`;


/**
 * The players list of a season ("all" = accumulated, as in the Database), cached like the Database:
 * memory + IndexedDB, refreshed in the background.
 */
export function usePlayersList<R = PlayerListRow>(season = "all") {
  const [players, setPlayers] = useState<R[]>(() => (memoryPlayersCache.get(season)?.data.players as R[]) || []);
  const [loading, setLoading] = useState(players.length === 0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const cached = await readPlayersCache(season);
        if (cancelled) return;
        if (cached) {
          setPlayers(cached.players as R[]);
          setLoading(false);
        }
        const res = await fetch(playersUrl(season));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const wire = (await res.json()) as PlayersWire;
        if (cancelled) return;
        const decoded = fromWire(wire);
        writePlayersCache(season, wire, decoded);
        setPlayers(decoded.players as R[]);
      } catch (e) {
        console.error("Failed to load players list:", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [season]);

  return { players, loading };
}
