"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LabPlayer } from "./labData";

// ── Filters ───────────────────────────────────────────────────────────────────────────────────────
export interface MetricFilter {
  key: string;
  /** pct = percentile vs position (0–100); raw = the metric's own unit */
  mode: "pct" | "raw";
  min: number | null;
  max: number | null;
}

export interface LabFilters {
  positions: string[];
  comps: string[];
  tiers: string[];
  age: [number, number] | null;
  minMinutes: number;
  contractMonths: number | null;
  metrics: MetricFilter[];
  // "+ Filter" extras. Optional: boards saved before they existed do not have them
  /** player ids, on top of the other filters */
  players?: string[];
  countries?: string[];
  /** club names */
  clubs?: string[];
  /** T1–T7 */
  clubTiers?: string[];
  /** right | left | both */
  feet?: string[];
  /** cm */
  height?: [number, number] | null;
  /** € */
  value?: [number | null, number | null] | null;
}

export const DEFAULT_FILTERS: LabFilters = {
  positions: [],
  comps: [],
  tiers: [],
  age: null,
  minMinutes: 450,
  contractMonths: null,
  metrics: [],
  players: [],
  countries: [],
  clubs: [],
  clubTiers: [],
  feet: [],
  height: null,
  value: null,
};

export function monthsLeft(until?: string | null) {
  if (!until) return null;
  const t = new Date(until).getTime();
  return isNaN(t) ? null : (t - Date.now()) / (30.4375 * 864e5);
}

/** Ids of the players that pass every filter. */
export function applyFilters(data: LabPlayer[], pcts: Map<string, Record<string, number | null>>, f: LabFilters): Set<string> {
  const ok = new Set<string>();
  const picked = f.players?.length ? new Set(f.players) : null;
  for (const p of data) {
    if (picked && !picked.has(p.id)) continue;
    if (f.positions.length && !f.positions.includes(p.grupo)) continue;
    if (f.comps.length && !f.comps.includes(p.compId)) continue;
    if (f.tiers.length && !f.tiers.includes(p.compTier || "")) continue;
    if (f.age && (p.age == null || p.age < f.age[0] || p.age > f.age[1])) continue;
    if (p.minutes < f.minMinutes) continue;
    if (f.contractMonths != null) {
      const m = monthsLeft(p.contractUntil);
      if (m == null || m > f.contractMonths) continue;
    }
    if (f.countries?.length && !f.countries.includes(p.country || "")) continue;
    if (f.clubs?.length && !f.clubs.includes(p.teamName)) continue;
    if (f.clubTiers?.length && !f.clubTiers.includes(p.clubTier || "")) continue;
    if (f.feet?.length && !f.feet.includes(p.foot || "")) continue;
    if (f.height && (p.height == null || p.height < f.height[0] || p.height > f.height[1])) continue;
    if (f.value && (p.marketValue == null || (f.value[0] != null && p.marketValue < f.value[0]) || (f.value[1] != null && p.marketValue > f.value[1]))) continue;
    let pass = true;
    for (const mf of f.metrics) {
      const v = mf.mode === "pct" ? pcts.get(p.id)?.[mf.key] : p.v[mf.key];
      if (v == null || (mf.min != null && v < mf.min) || (mf.max != null && v > mf.max)) {
        pass = false;
        break;
      }
    }
    if (pass) ok.add(p.id);
  }
  return ok;
}

// ── Display ───────────────────────────────────────────────────────────────────────────────────────
export interface LabDisplay {
  photos: boolean;
  crests: boolean;
  flags: boolean;
  overall: boolean;
  names: boolean;
  values: boolean;
  leagueAvg: boolean;
  watchlist: boolean;
  density: "compact" | "comfortable";
}

export const DEFAULT_DISPLAY: LabDisplay = {
  photos: true,
  crests: true,
  flags: false,
  overall: true,
  names: true,
  values: true,
  leagueAvg: true,
  watchlist: true,
  density: "comfortable",
};

// ── Context ───────────────────────────────────────────────────────────────────────────────────────
interface LabCtx {
  filters: LabFilters;
  setFilters: (f: LabFilters | ((f: LabFilters) => LabFilters)) => void;
  display: LabDisplay;
  setDisplay: (d: LabDisplay) => void;
  tray: string[];
  toggleTray: (id: string) => void;
  setTray: (ids: string[]) => void;
  /** per-view settings (axes, chart type…) saved with boards */
  viewState: Record<string, any>;
  setViewState: (view: string, s: any) => void;
}

const Ctx = createContext<LabCtx | null>(null);
const STORE = "sp_lab_state_v1";
const TRAY_MAX = 4;

export function LabProvider({ children }: { children: React.ReactNode }) {
  const [filters, setFiltersState] = useState<LabFilters>(DEFAULT_FILTERS);
  const [display, setDisplayState] = useState<LabDisplay>(DEFAULT_DISPLAY);
  const [tray, setTrayState] = useState<string[]>([]);
  const [viewState, setVS] = useState<Record<string, any>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || "{}");
      let nextFilters = s.filters ? { ...DEFAULT_FILTERS, ...s.filters } : { ...DEFAULT_FILTERS };
      let nextVS = s.viewState ? { ...s.viewState } : {};

      const qs = new URLSearchParams(window.location.search);
      const hasUrlFilter =
        qs.has("positions") || qs.has("ageMax") || qs.has("tiers") || qs.has("minMinutes") || qs.has("contractMonths") || qs.has("metric");
      if (hasUrlFilter) {
        nextFilters = {
          ...DEFAULT_FILTERS,
          positions: qs.get("positions") ? qs.get("positions")!.split(",").filter(Boolean) : [],
          tiers: qs.get("tiers") ? qs.get("tiers")!.split(",").filter(Boolean) : [],
          age: qs.get("ageMax") ? [15, Number(qs.get("ageMax"))] : null,
          minMinutes: qs.get("minMinutes") ? Number(qs.get("minMinutes")) : 450,
          contractMonths: qs.get("contractMonths") ? Number(qs.get("contractMonths")) : null,
        };
        const metric = qs.get("metric");
        if (metric) {
          nextVS = {
            ...nextVS,
            explore: {
              ...(nextVS.explore || {}),
              y: metric,
              colour: metric,
            },
          };
        }
      }

      setFiltersState(nextFilters);
      if (s.display) setDisplayState({ ...DEFAULT_DISPLAY, ...s.display });
      if (Array.isArray(s.tray)) setTrayState(s.tray.slice(0, TRAY_MAX));
      setVS(nextVS);
    } catch {}
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ filters, display, tray, viewState }));
    } catch {}
  }, [filters, display, tray, viewState, loaded]);

  const setFilters = useCallback((f: LabFilters | ((f: LabFilters) => LabFilters)) => setFiltersState((prev) => (typeof f === "function" ? f(prev) : f)), []);
  const toggleTray = useCallback(
    (id: string) => setTrayState((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= TRAY_MAX ? [...t.slice(1), id] : [...t, id])),
    []
  );
  const setViewState = useCallback((view: string, s: any) => setVS((p) => ({ ...p, [view]: { ...(p[view] || {}), ...s } })), []);

  const value = useMemo<LabCtx>(
    () => ({
      filters,
      setFilters,
      display,
      setDisplay: setDisplayState,
      tray,
      toggleTray,
      setTray: (ids) => setTrayState(ids.slice(0, TRAY_MAX)),
      viewState,
      setViewState,
    }),
    [filters, setFilters, display, tray, toggleTray, viewState, setViewState]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLab() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useLab outside LabProvider");
  return c;
}

/** Per-view settings with defaults. */
export function useViewState<T extends Record<string, any>>(view: string, defaults: T): [T, (s: Partial<T>) => void] {
  const { viewState, setViewState } = useLab();
  const s = useMemo(() => ({ ...defaults, ...(viewState[view] || {}) }) as T, [viewState, view]); // eslint-disable-line react-hooks/exhaustive-deps
  return [s, (p) => setViewState(view, p)];
}
