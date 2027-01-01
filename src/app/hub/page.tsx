"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useThemeContext } from "@/context/ThemeContext";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { idbGet, idbSet } from "@/lib/idbCache";
import { DEFAULT_LAYOUT, mergeLayout, moveTile, TILE_SPANS, TileKey, TileLayout } from "@/lib/hub/logic";
import { Dropdown, HubContextData, HubFilters, HubProvider, hubStyles as s, Tile, useHub } from "@/components/hub/HubContext";
import { MustWatchTile } from "@/components/hub/MustWatchTile";
import { FormTicker } from "@/components/hub/FormTicker";
import { MorningBrief } from "@/components/hub/MorningBrief";
import { NewsTile } from "@/components/hub/NewsTile";
import { HighlightsTile } from "@/components/hub/HighlightsTile";
import { ActivityTile, ContractsTile, MovesTile, ReportsTile, SpottedTile, StandingsTile, TotwTile } from "@/components/hub/StaticTiles";
import { HubPicksAndRequests, HubPicksTile } from "@/components/hub/HubPicksAndRequests";

/**
 * THE HUB (SPEC_HUB §5g): the home page after login. One-screen summary of today; every tile expands in
 * a pop-up window (⤢) and opens its section (→). Global filters (leagues, watchlists) apply to every tile.
 */

const TILES: Partial<Record<TileKey, React.ComponentType>> = {
  mustwatch: MustWatchTile,
  news: NewsTile,
  highlights: HighlightsTile,
  contracts: ContractsTile,
  reports: ReportsTile,
  standings: StandingsTile,
  totw: TotwTile,
  picks: HubPicksTile,
  spotted: SpottedTile,
  activity: ActivityTile,
  moves: MovesTile,
};

const TITLES: Record<TileKey, [string, string]> = {
  mustwatch: ["Must-watch today", "/matches"],
  news: ["News", "/hub"],
  highlights: ["Highlights", "/hub"],
  contracts: ["Contracts", "/players"],
  reports: ["New reports", "/reports"],
  standings: ["Standings", "/clubs"],
  totw: ["Team of the week", "/builder"],
  picks: ["Sponda picks", "/lab?view=insights"],
  spotted: ["Sponda spotted", "/lab"],
  activity: ["Watchlist activity", "/watchlist"],
  moves: ["Moves", "/clubs?tab=moves"],
};

function Placeholder({ k }: { k: TileKey }) {
  const [title, href] = TITLES[k];
  return (
    <Tile k={k} title={title} href={href}>
      <p className={s.empty}>Nothing here yet</p>
    </Tile>
  );
}

function greeting(tz: string) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 19 ? "Good afternoon" : "Good evening";
}

function MultiFilter({ label, all, options, value, onChange }: { label: string; all: string; options: { id: string; name: string }[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  const on = new Set(value || []);
  const text = !value?.length ? all : value.length === 1 ? options.find((o) => o.id === value[0])?.name || label : `${value.length} ${label}`;
  return (
    <Dropdown label={<span className="max-w-[180px] truncate">{text}</span>}>
      {() => (
        <>
          <button type="button" className={s.menuItem} onClick={() => onChange(null)}>
            {all} {!value?.length && <span aria-hidden>✓</span>}
          </button>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              className={s.menuItem}
              onClick={() => {
                const next = new Set(on);
                if (next.has(o.id)) next.delete(o.id);
                else next.add(o.id);
                onChange(next.size ? Array.from(next) : null);
              }}
            >
              <span className="truncate">{o.name}</span> {on.has(o.id) && <span aria-hidden>✓</span>}
            </button>
          ))}
          {!options.length && <p className={`${s.empty} px-2`}>None yet</p>}
        </>
      )}
    </Dropdown>
  );
}

const ZONES: string[] = (() => {
  try {
    return (Intl as any).supportedValuesOf("timeZone") as string[];
  } catch {
    return ["Europe/Madrid", "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Stockholm", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];
  }
})();

/** Customise bar: the current scout's timezone (brief at 07:30, "today") and base city (Assign popover). */
function ProfileFields({ profile, onSave }: { profile: { timezone: string; baseCity: string | null }; onSave: (p: { timezone?: string; baseCity?: string }) => void }) {
  const [city, setCity] = useState(profile.baseCity || "");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <label className={`${s.mono} ${s.muted}`} htmlFor="hub-tz">
        Timezone
      </label>
      <select id="hub-tz" className={`${s.btn} max-w-[200px]`} value={profile.timezone} onChange={(e) => onSave({ timezone: e.target.value })}>
        {(ZONES.includes(profile.timezone) ? ZONES : [profile.timezone, ...ZONES]).map((z) => (
          <option key={z} value={z}>
            {z.replace(/_/g, " ")}
          </option>
        ))}
      </select>
      <label className={`${s.mono} ${s.muted}`} htmlFor="hub-city">
        Base city
      </label>
      <input
        id="hub-city"
        className={`${s.btn} w-[140px] normal-case`}
        value={city}
        placeholder="e.g. Madrid"
        onChange={(e) => setCity(e.target.value)}
        onBlur={() => city !== (profile.baseCity || "") && onSave({ baseCity: city })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
    </span>
  );
}

function Grid() {
  const { layout, editing } = useHub();
  const visible = layout.filter((t) => editing || !t.hidden);
  return (
    <div className={s.grid}>
      {visible.map((t) => {
        const C = TILES[t.key];
        const span = TILE_SPANS[t.key][t.size];
        return (
          <div key={t.key} style={{ gridColumn: `span ${span}` }} className="flex min-w-0 flex-col [&>section]:flex-1">
            {C ? <C /> : <Placeholder k={t.key} />}
          </div>
        );
      })}
      {/* §8: slot for the tiles that will come later */}
      {editing && (
        <div style={{ gridColumn: "span 4" }} className={s.add} title="More tiles are coming soon" aria-disabled>
          <b aria-hidden>+</b>
          Add tile · Upcoming · Scout tasks · Alerts · Notes
        </div>
      )}
    </div>
  );
}

export default function HubPage() {
  const { user } = useThemeContext();
  const { call, scoutId, orgId } = useScopedFetch();
  const [ctx, setCtx] = useState<HubContextData | null>(null);
  const [layout, setLayout] = useState<TileLayout[]>(DEFAULT_LAYOUT);
  const [filters, setFiltersState] = useState<HubFilters>({ leagues: null, watchlists: null });
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let alive = true;
    const ctxKey = `hub:ctx:${orgId || "default"}:${scoutId || "anon"}`;
    const applyCtx = (c: HubContextData) => {
      setCtx(c);
      setLayout(mergeLayout(c.layout));
      const valid = (ids: string[] | null, opts: { id: string }[]) => {
        const v = (ids || []).filter((id) => opts.some((o) => o.id === id));
        return v.length ? v : null;
      };
      setFiltersState({ leagues: valid(c.filters?.leagues, c.leagues), watchlists: valid(c.filters?.watchlists, c.watchlists) });
    };
    let hasCached = false;
    void idbGet<HubContextData>(ctxKey).then((stored) => {
      if (!alive || !stored) return;
      hasCached = true;
      applyCtx(stored);
    });
    call<HubContextData>("/api/hub/context")
      .then((c) => {
        if (!alive) return;
        applyCtx(c);
        void idbSet(ctxKey, c);
      })
      .catch(() => alive && !hasCached && setCtx({ leagues: [], watchlists: [], profile: null, layout: DEFAULT_LAYOUT, standingsTabs: null, filters: { leagues: null, watchlists: null }, flags: {} }));
    return () => {
      alive = false;
    };
  }, [call, scoutId, orgId]);

  const savePrefs = useCallback((patch: Record<string, unknown>) => call("/api/hub/prefs", { method: "PUT", body: { view: "hub", patch } }).catch(() => {}), [call]);
  const setFilters = (f: HubFilters) => {
    setFiltersState(f);
    savePrefs({ filters: f });
  };
  const persistLayout = (next: TileLayout[]) => {
    setLayout(next);
    savePrefs({ tiles: next });
  };
  const setTile = (key: TileKey, patch: Partial<TileLayout>) => persistLayout(layout.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  const dropOn = (from: TileKey, to: TileKey) => persistLayout(moveTile(layout, from, to));

  const tz = ctx?.profile?.timezone || "Europe/Madrid";
  const firstName = (ctx?.profile?.name || user?.name || "").split(/\s+/)[0];
  const today = useMemo(
    () => new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "2-digit", month: "short", year: "numeric" }).format(new Date()).replace(/,/g, ""),
    [tz]
  );

  return (
    <HubProvider ctx={ctx} editing={editing} layout={layout} setTile={setTile} dropOn={dropOn} filters={filters} setFilters={setFilters}>
      <div className="flex flex-col gap-[18px] px-0 pb-8 pt-2 lg:px-4">
        <div className={s.top}>
          <div>
            <h1 className="page-title">The Hub</h1>
            <p className={`${s.mono} ${s.muted} mt-2`}>
              {today}
              {firstName ? ` · ${greeting(tz)}, ${firstName}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MultiFilter label="leagues" all="All leagues" options={ctx?.leagues || []} value={filters.leagues} onChange={(v) => setFilters({ ...filters, leagues: v })} />
            <MultiFilter label="watchlists" all="All watchlists" options={ctx?.watchlists || []} value={filters.watchlists} onChange={(v) => setFilters({ ...filters, watchlists: v })} />
            <button type="button" className={`${s.btn} ${editing ? s.btnPri : ""}`} onClick={() => setEditing((e) => !e)}>
              ⚙ Customise
            </button>
          </div>
        </div>

        {editing && (
          <div className={s.ebar}>
            <span className={s.mono}>Customise · drag tiles to reorder, resize or hide them</span>
            {scoutId && ctx?.profile && (
              <ProfileFields
                profile={ctx.profile}
                onSave={async (patch) => {
                  await call("/api/hub/profile", { method: "PUT", body: patch }).catch(() => {});
                  setCtx((c) => (c && c.profile ? { ...c, profile: { ...c.profile, ...patch } } : c));
                }}
              />
            )}
            <span className="flex gap-2">
              <button type="button" className={s.btn} onClick={() => persistLayout(DEFAULT_LAYOUT.map((t) => ({ ...t })))}>
                Reset
              </button>
              <button type="button" className={`${s.btn} ${s.btnPri}`} onClick={() => setEditing(false)}>
                Done
              </button>
            </span>
          </div>
        )}

        {!editing && <MorningBrief />}
        {!editing && <FormTicker />}
        {!editing && <HubPicksAndRequests />}

        <Grid />
      </div>
    </HubProvider>
  );
}
