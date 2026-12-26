"use client";

import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { Dropdown, MetricPicker, Segmented, mono } from "./controls";
import { FilterBar } from "./FilterBar";
import { metricOf, percentiles, useLabData } from "./labData";
import { applyFilters, useLab, useViewState } from "./labState";
import { useWatchedIds } from "./Tray";
import { Bars } from "./charts/Bars";
import { Beeswarm } from "./charts/Beeswarm";
import { Heatmap } from "./charts/Heatmap";
import { Scatter } from "./charts/Scatter";
import { EXPLORE_DEFAULTS, GROUP_LABEL, GroupBy, OptionPick } from "./charts/shared";
import { DEFAULT_ROLE_IDS, ROLE_BY_ID, ROLE_GROUPS, ROLE_PRESETS, RolePreset, cleanRoleIds } from "./rolePresets";

const GROUPS = (Object.keys(GROUP_LABEL) as GroupBy[]).map((id) => ({ id, label: GROUP_LABEL[id] }));
const AVG_LINES = [
  { id: "avg", label: "Average" },
  { id: "none", label: "None" },
];

type Preset = RolePreset;

/** v3.9 §4: the roles in the Explore bar, per user (user_view_prefs 'app'.lab_roles, cached in localStorage). */
const ROLES_STORE = "herscout:lab-roles";
function useRoleIds(): [string[], (ids: string[]) => void] {
  const [ids, setIds] = useState<string[]>(DEFAULT_ROLE_IDS);
  useEffect(() => {
    try {
      const local = cleanRoleIds(JSON.parse(localStorage.getItem(ROLES_STORE) || "null"));
      if (local) setIds(local);
    } catch {}
    fetch("/api/user/prefs?key=lab_roles")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const server = cleanRoleIds(j?.value?.ids);
        if (!server) return;
        setIds(server);
        try {
          localStorage.setItem(ROLES_STORE, JSON.stringify(server));
        } catch {}
      })
      .catch(() => {});
  }, []);
  const save = useCallback((next: string[]) => {
    setIds(next);
    try {
      localStorage.setItem(ROLES_STORE, JSON.stringify(next));
    } catch {}
    fetch("/api/user/prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "lab_roles", value: { ids: next } }),
    }).catch(() => {});
  }, []);
  return [ids, save];
}

export function ExploreView() {
  const { filters, setFilters, display, tray, toggleTray } = useLab();
  const [s, set] = useViewState("explore", EXPLORE_DEFAULTS);
  const [full, setFull] = useState(false);
  const keys = useMemo(
    () => Array.from(new Set([s.x, s.y, s.colour, s.size, ...filters.metrics.map((m) => m.key)].filter((k) => k && k !== "none"))),
    [s.x, s.y, s.colour, s.size, filters.metrics]
  );
  const { data, loading, refreshing, error, retry } = useLabData(keys);
  const pcts = useMemo(() => percentiles(data, keys), [data, keys]);
  // The sliders move at once and the chart follows when it can
  const applied = useDeferredValue(filters);
  const pass = useMemo(() => applyFilters(data, pcts, applied), [data, pcts, applied]);
  const watched = useWatchedIds();
  const [roleIds, setRoleIds] = useRoleIds();
  const roles = roleIds.map((id) => ROLE_BY_ID.get(id)!).filter(Boolean);
  const activeRole = ROLE_BY_ID.get(s.preset);
  // Quadrant names only while the axes are still the role's
  const preset = activeRole && activeRole.x === s.x && activeRole.y === s.y ? activeRole : undefined;

  // Grey context = same positions (if any), with values; coloured = passing every filter
  const pool = useMemo(() => data.filter((p) => !applied.positions.length || applied.positions.includes(p.grupo)), [data, applied.positions]);
  const passing = useMemo(() => pool.filter((p) => pass.has(p.id)), [pool, pass]);

  const applyPreset = (p: Preset) => {
    set({ preset: p.id, x: p.x, y: p.y, colour: p.colour, size: p.size || "@minutes", chart: "scatter" });
    setFilters((f) => ({ ...f, positions: p.positions }));
  };

  const axisPick = (label: string, key: string, onPick: (k: string) => void, extra?: { id: string; label: string }[]) => (
    <Dropdown label={label} value={extra?.find((e) => e.id === key)?.label || metricOf(key).short} pill={false} width={340}>
      {(close) => (
        <div>
          {extra?.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                onPick(e.id);
                close();
              }}
              className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${key === e.id ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}
            >
              {e.label}
            </button>
          ))}
          <MetricPicker
            value={key}
            onPick={(k) => {
              onPick(k);
              close();
            }}
          />
        </div>
      )}
    </Dropdown>
  );

  const twoAxes = s.chart === "scatter" || (s.chart === "heatmap" && s.heatMode === "density");
  const chart = { pool, passing, pcts, s, full, tray, onToggle: toggleTray, watched: display.watchlist ? watched : null };

  return (
    <div className="space-y-3">
      <FilterBar pool={data} pcts={pcts} count={passing.length} />

      <div className="flex flex-wrap items-center gap-2">
        <span className={`${mono} shrink-0 text-[11px] text-[var(--text-dim)]`}>Roles</span>
        {roles.map((p) => {
          const on = activeRole?.id === p.id;
          return (
            <span
              key={p.id}
              className={`inline-flex h-8 shrink-0 items-center border text-[13px] whitespace-nowrap transition-colors ${
                on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <button type="button" onClick={() => applyPreset(p)} className="h-full pl-3 pr-1.5" title={`${metricOf(p.x).short} × ${metricOf(p.y).short} · colour ${metricOf(p.colour).short}`}>
                {p.label}
              </button>
              <button
                type="button"
                onClick={() => setRoleIds(roleIds.filter((id) => id !== p.id))}
                className={`h-full pr-2 pl-0.5 text-[12px] ${on ? "text-[var(--ink)]/60 hover:text-[var(--ink)]" : "text-[var(--text-dim)] hover:text-[var(--text)]"}`}
                title={`Remove ${p.label}`}
                aria-label={`Remove ${p.label}`}
              >
                ✕
              </button>
            </span>
          );
        })}
        <Dropdown value="+ Add role" pill={false} width={300}>
          {(close) => (
            <div className="max-h-[360px] overflow-y-auto">
              {ROLE_GROUPS.map((g) => (
                <div key={g.id} className="py-1">
                  <div className={`${mono} px-2 py-1 text-[10.5px] text-[var(--text-dim)]`}>
                    {g.id} · {g.label}
                  </div>
                  {ROLE_PRESETS.filter((r) => r.group === g.id).map((r) => {
                    const added = roleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={added}
                        onClick={() => {
                          setRoleIds([...roleIds, r.id]);
                          applyPreset(r);
                          close();
                        }}
                        className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-[13.5px] ${
                          added ? "cursor-default text-[var(--text-dim)]" : "text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)]"
                        }`}
                      >
                        <span>{r.label}</span>
                        <span className={`${mono} text-[10px] text-[var(--text-dim)]`}>{added ? "Added ✓" : `${metricOf(r.x).short} × ${metricOf(r.y).short}`}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </Dropdown>
      </div>

      <div className={`pn p-4 ${full ? "fixed inset-2 z-[60] overflow-auto" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${mono} mr-1 text-[11.5px] text-[var(--text)]`}>{s.chart}</span>
            {axisPick(twoAxes ? "X" : "Metric", s.x, (x) => set({ x, preset: "" }))}
            {twoAxes && axisPick("Y", s.y, (y) => set({ y, preset: "" }))}
            {s.chart !== "heatmap" && s.chart !== "bars" && axisPick("Colour", s.colour, (colour) => set({ colour }), [{ id: "@ovr", label: "Overall" }])}
            {s.chart === "bars" && s.barsBy === "players" && (
              <OptionPick
                label="Colour"
                value={s.barsColour || "overall"}
                options={[
                  { id: "overall" as const, label: "Score scale · Overall" },
                  { id: "metric" as const, label: "Score scale · this metric" },
                  { id: "white" as const, label: "White" },
                  { id: "grey" as const, label: "Grey" },
                  { id: "scale" as const, label: "Grey → white by value" },
                ]}
                onChange={(barsColour) => set({ barsColour })}
                width={230}
              />
            )}
            {s.chart === "scatter" && axisPick("Size", s.size, (size) => set({ size }), [{ id: "none", label: "Same size" }])}
            {twoAxes && <OptionPick label="Lines" value={s.lines} options={AVG_LINES} onChange={(lines) => set({ lines })} width={180} />}
            {s.chart === "bars" && (
              <>
                <OptionPick label="Rank" value={s.barsBy} options={[{ id: "players" as const, label: "Players" }, ...GROUPS]} onChange={(barsBy) => set({ barsBy })} />
                <OptionPick
                  label="Order"
                  value={s.barsOrder}
                  options={[
                    { id: "best" as const, label: "Best first" },
                    { id: "worst" as const, label: "Worst first" },
                  ]}
                  onChange={(barsOrder) => set({ barsOrder })}
                  width={180}
                />
                <OptionPick label="Show" value={s.barsTop} options={[10, 20, 50, 100].map((n) => ({ id: n, label: String(n) }))} onChange={(barsTop) => set({ barsTop })} width={140} />
              </>
            )}
            {s.chart === "heatmap" && (
              <>
                <OptionPick
                  label="View"
                  value={s.heatMode}
                  options={[
                    { id: "density" as const, label: "X × Y squares" },
                    { id: "matrix" as const, label: "Groups × positions" },
                  ]}
                  onChange={(heatMode) => set({ heatMode })}
                />
                {s.heatMode === "density" ? (
                  <OptionPick
                    label="Colour"
                    value={s.heatFill}
                    options={[
                      { id: "count" as const, label: "Number of players" },
                      { id: "score" as const, label: "Average overall" },
                    ]}
                    onChange={(heatFill) => set({ heatFill })}
                  />
                ) : (
                  <OptionPick label="Rows" value={s.heatRows} options={GROUPS.filter((g) => g.id !== "position")} onChange={(heatRows) => set({ heatRows })} />
                )}
              </>
            )}
            {s.chart === "beeswarm" && (
              <>
                <OptionPick label="Rows" value={s.beeBy} options={GROUPS} onChange={(beeBy) => set({ beeBy })} />
                <OptionPick
                  label="Order"
                  value={s.beeOrder}
                  options={[
                    { id: "players" as const, label: "Default" },
                    { id: "median" as const, label: "Highest median" },
                  ]}
                  onChange={(beeOrder) => set({ beeOrder })}
                />
                <OptionPick label="Show" value={s.beeRows} options={[5, 8, 12, 20].map((n) => ({ id: n, label: `${n} rows` }))} onChange={(beeRows) => set({ beeRows })} width={140} />
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Segmented
              value={s.chart}
              options={[
                { id: "scatter", label: "Scatter" },
                { id: "bars", label: "Bars" },
                { id: "heatmap", label: "Heatmap" },
                { id: "beeswarm", label: "Beeswarm" },
              ]}
              onChange={(chart) => set({ chart })}
            />
            <button type="button" onClick={() => setFull((f) => !f)} className="flex h-9 w-9 items-center justify-center border border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]" aria-label="Full screen">
              {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error ? (
          <div className="py-20 text-center">
            <p className="text-[14px] text-[var(--text)]">{error}</p>
            <button type="button" onClick={retry} className={`${mono} mt-4 h-9 bg-[var(--paper)] px-4 text-[11.5px] font-bold text-[var(--ink)] hover:bg-white`}>
              Try again
            </button>
          </div>
        ) : loading || (refreshing && !passing.some((p) => p.v[s.x] != null)) ? (
          <div className="flex flex-col items-center gap-4 py-24" role="status">
            <div className="flex h-9 items-end gap-1" aria-hidden="true">
              {[14, 26, 36, 22, 30].map((h, i) => (
                <span key={i} className="w-1.5 animate-pulse rounded-t-[2px] bg-[#5A5A57]" style={{ height: h, animationDelay: `${i * 140}ms` }} />
              ))}
            </div>
            <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>{loading ? "Loading players…" : "Reading this metric for the first time…"}</p>
          </div>
        ) : (
          <div className={`transition-opacity duration-200 ${refreshing || applied !== filters ? "opacity-60" : ""}`}>
            {s.chart === "scatter" ? <Scatter {...chart} preset={preset} /> : s.chart === "bars" ? <Bars {...chart} /> : s.chart === "heatmap" ? <Heatmap {...chart} /> : <Beeswarm {...chart} />}
          </div>
        )}
      </div>
    </div>
  );
}
