"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Maximize2, Minimize2, Plus, X } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Avatar } from "@/components/watchlist/bits";
import { RADAR_TEMPLATES, RadarTemplateId } from "@/lib/positionRadar";
import { scoreColor, heatScaleStyle } from "@/lib/scorePalette";
import { Dropdown, MetricPicker, Segmented, mono } from "./controls";
import { FilterBar } from "./FilterBar";
import { getPositionBadge } from "@/lib/positions";
import { LabPlayer, METRIC_BY_KEY, fmtMetric, metricOf, percentiles, useLabData } from "./labData";
import { LabMetricDrawer } from "./MetricDrawer";
import { applyFilters, useLab, useViewState } from "./labState";

type Mode = "pct" | "p90" | "total";
type ColourMode = "scale" | "score" | "off";

// Radar stats that are not stored metrics (or duplicate derived ones) map to the canonical Lab key
const KEY_ALIAS: Record<string, string> = {
  goal_conversion_pct: "of_conversion_pct",
  def_goles_menos_xgc_p90: "@goals_prevented",
};

export const METRIC_SETS: { id: string; label: string; keys: string[]; grupos: string[] }[] = (Object.keys(RADAR_TEMPLATES) as RadarTemplateId[]).map((id) => {
  const t = RADAR_TEMPLATES[id];
  const keys = Array.from(new Set(t.stats.map((s) => KEY_ALIAS[s.key] || s.key).filter((k) => METRIC_BY_KEY.has(k))));
  return { id, label: t.name, keys, grupos: [t.grupo] };
});

const GRUPO_SET: Record<string, string> = {
  Porteros: "GK",
  Centrales: "CB",
  Laterales: "FB",
  Medios: "CMF",
  Mediapuntas: "AMF",
  Extremos: "W",
  Delanteros: "CF",
};

const DEFAULTS = { set: "", extra: [] as string[], removed: [] as string[], order: [] as string[], sort: "", desc: true, mode: "pct" as Mode, colour: "" as ColourMode | "" };

/** Rankings (SPEC §5d · 10d): heat table of percentiles vs position. */
export function RankingsView() {
  const { filters, display, tray, toggleTray } = useLab();
  const [s, set] = useViewState("rankings", DEFAULTS);
  const [full, setFull] = useState(false);
  const [drawer, setDrawer] = useState<{ p: LabPlayer; k: string } | null>(null);
  const [dragCol, setDragCol] = useState<string | null>(null);

  const autoSet = filters.positions.length === 1 ? GRUPO_SET[filters.positions[0]] : filters.positions.some((g) => ["Mediapuntas", "Extremos", "Delanteros"].includes(g)) ? "AMF" : "CMF";
  const metricSet = METRIC_SETS.find((m) => m.id === (s.set || autoSet)) || METRIC_SETS[0];

  const cols = useMemo(() => {
    const base = [...metricSet.keys, ...s.extra].filter((k, i, a) => a.indexOf(k) === i && !s.removed.includes(k));
    const ordered = s.order.filter((k) => base.includes(k));
    return [...ordered, ...base.filter((k) => !ordered.includes(k))];
  }, [metricSet, s.extra, s.removed, s.order]);

  const keys = useMemo(() => Array.from(new Set([...cols, ...filters.metrics.map((m) => m.key)])), [cols, filters.metrics]);
  const { data, loading, error, retry } = useLabData(keys);
  const pcts = useMemo(() => percentiles(data, keys), [data, keys]);
  const pass = useMemo(() => applyFilters(data, pcts, filters), [data, pcts, filters]);
  const rows = useMemo(() => data.filter((p) => pass.has(p.id)), [data, pass]);

  const sortKey = s.sort && (cols.includes(s.sort) || ["@ovr", "@age", "@minutes"].includes(s.sort)) ? s.sort : cols[0];
  const colourMode: ColourMode = s.colour || (s.mode === "pct" ? "score" : "scale");
  const tieKey = cols.find((c) => c !== sortKey) || "@minutes";

  const cellValue = (p: LabPlayer, k: string): number | null => {
    if (k === "@ovr") return p.ovr;
    if (k === "@age") return p.age;
    if (k === "@minutes") return p.minutes;
    if (s.mode === "pct") return pcts.get(p.id)?.[k] ?? null;
    const v = p.v[k];
    if (v == null) return null;
    return s.mode === "total" && !metricOf(k).isPct ? (v * p.minutes) / 90 : v;
  };

  // Per-column min/max across all filtered rows for Scale gradient (SPEC §2.1)
  const colBounds = useMemo(() => {
    const out = new Map<string, { min: number; max: number; inv: boolean }>();
    for (const k of cols) {
      const inv = !!metricOf(k).invert;
      let min = Infinity;
      let max = -Infinity;
      for (const p of rows) {
        const v = cellValue(p, k);
        if (v != null && Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      if (min <= max) out.set(k, { min, max, inv });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, cols, s.mode, pcts]);

  const sorted = useMemo(() => {
    const out = [...rows];
    out.sort((a, b) => {
      const va = cellValue(a, sortKey);
      const vb = cellValue(b, sortKey);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const diff = s.desc ? vb - va : va - vb;
      if (diff !== 0) return diff;
      const ta = cellValue(a, tieKey);
      const tb = cellValue(b, tieKey);
      if (ta != null && tb != null && ta !== tb) return tb - ta;
      return (b.minutes || 0) - (a.minutes || 0);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sortKey, tieKey, s.desc, pcts, s.mode]);

  const [limit, setLimit] = useState(50);
  const shown = sorted.slice(0, limit);
  const sortBy = (k: string) => set(k === sortKey ? { desc: !s.desc } : { sort: k, desc: k !== "@age" });
  const rowH = display.density === "compact" ? "h-[44px]" : "h-[60px]";

  const fmtCell = (k: string, v: number | null) => {
    if (v == null) return "—";
    if (s.mode === "pct") return String(Math.round(v));
    if (s.mode === "total" && !metricOf(k).isPct) return Math.round(v).toLocaleString("en-GB");
    return fmtMetric(k, v);
  };

  const head = (k: string, label: string, title?: string) => (
    <th
      key={k}
      title={title}
      onClick={() => sortBy(k)}
      className={`cursor-pointer select-none whitespace-nowrap px-2 py-2.5 text-center font-normal hover:text-[var(--text)] ${sortKey === k ? "text-[var(--text)]" : ""}`}
    >
      {label} {sortKey === k && (s.desc ? <ArrowDown className="inline h-3 w-3" /> : <ArrowUp className="inline h-3 w-3" />)}
    </th>
  );

  return (
    <div className="space-y-3">
      <FilterBar pool={data} pcts={pcts} count={rows.length} />
      <div className={`pn p-4 ${full ? "fixed inset-2 z-[60] overflow-auto" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${mono} mr-1 text-[11.5px]`}>Heat table · score vs position</span>
            <Dropdown label="Metric set" value={metricSet.label} pill={false} width={260}>
              {(close) => (
                <div>
                  {METRIC_SETS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        set({ set: m.id, removed: [], order: [], sort: "" });
                        close();
                      }}
                      className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${m.id === metricSet.id ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
            </Dropdown>
            <span className={`${mono} inline-flex h-9 items-center border border-[var(--rule-strong)] px-3 text-[11px] text-[var(--text-muted)]`}>
              Sort{" "}
              <span className="ml-2 normal-case text-[13px] text-[var(--text)] font-bold">
                {sortKey.startsWith("@") ? metricOf(sortKey).short : metricOf(sortKey).short.replace(" /90", "")} {s.desc ? "↓" : "↑"}
              </span>
              <span className="ml-1.5 text-[10px] text-[var(--text-dim)]">
                · then {metricOf(tieKey).short.replace(" /90", "")}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className={`${mono} text-[10px] text-[var(--text-dim)]`}>COLOUR</span>
              <Segmented
                value={colourMode}
                options={[
                  { id: "scale", label: "Scale" },
                  { id: "score", label: "Score" },
                  { id: "off", label: "Off" },
                ]}
                onChange={(colour) => set({ colour })}
              />
            </div>
            <Segmented
              value={s.mode}
              options={[
                { id: "pct", label: "Score" },
                { id: "p90", label: "Per 90" },
                { id: "total", label: "Totals" },
              ]}
              onChange={(mode) => set({ mode, colour: "" })}
            />
            <Dropdown value={<span className={`${mono} inline-flex items-center gap-1 text-[11.5px]`}><Plus className="h-3.5 w-3.5" />Column</span>} pill={false} width={340} align="right">
              {(close) => (
                <MetricPicker
                  exclude={[...cols, "@ovr", "@age", "@minutes"]}
                  onPick={(k) => {
                    set({ extra: [...s.extra, k], removed: s.removed.filter((x) => x !== k) });
                    close();
                  }}
                />
              )}
            </Dropdown>
            <button type="button" onClick={() => setFull((f) => !f)} className="flex h-9 w-9 items-center justify-center border border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]" aria-label="Full screen">
              {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error ? (
          <div className="py-16 text-center">
            <p className="text-[14px] text-[var(--text)]">{error}</p>
            <button type="button" onClick={retry} className={`${mono} mt-4 h-9 bg-[var(--paper)] px-4 text-[11.5px] font-bold text-[var(--ink)] hover:bg-white`}>
              Try again
            </button>
          </div>
        ) : loading ? (
          <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading players…</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            {colourMode === "scale" && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
                <div className="flex items-center gap-2">
                  <span>WORST</span>
                  <span className="h-2 w-24 inline-block" style={{ background: "linear-gradient(90deg, rgb(27,27,26), rgb(228,226,220))" }} />
                  <span>BEST · PER COLUMN, VS ALL {rows.length} PLAYERS</span>
                </div>
                <span>↓ LOWER IS BETTER (SCALE INVERTED)</span>
              </div>
            )}
            <table className="w-full min-w-[980px] border-collapse">
              <thead>
                <tr className={`${mono} border-b border-[var(--rule-strong)] text-[11px] text-[var(--text-dim)]`}>
                  <th className="w-8 py-2.5 text-left font-normal">#</th>
                  <th className="py-2.5 pl-2 text-left font-normal">Player</th>
                  <th className="px-2 py-2.5 text-center font-normal">Position</th>
                  {display.overall && head("@ovr", "Ovr")}
                  {head("@age", "Age")}
                  {head("@minutes", "Min")}
                  {cols.map((k) => (
                    <th
                      key={k}
                      draggable
                      onDragStart={() => setDragCol(k)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (!dragCol || dragCol === k) return;
                        const next = cols.filter((c) => c !== dragCol);
                        next.splice(next.indexOf(k), 0, dragCol);
                        set({ order: next });
                        setDragCol(null);
                      }}
                      onClick={() => sortBy(k)}
                      title={metricOf(k).name}
                      className={`group cursor-pointer select-none whitespace-nowrap px-2 py-2.5 text-center font-normal hover:text-[var(--text)] ${sortKey === k ? "text-[var(--text)] font-bold underline underline-offset-4" : ""}`}
                    >
                      {metricOf(k).short.replace(" /90", "").replace(/ %$/, " %")}
                      {metricOf(k).invert && <span className="ml-0.5 text-[10px] opacity-70" title="Lower is better">↓</span>}
                      {sortKey === k && (s.desc ? <ArrowDown className="ml-0.5 inline h-3 w-3" /> : <ArrowUp className="ml-0.5 inline h-3 w-3" />)}
                      <span
                        role="button"
                        aria-label="Remove column"
                        onClick={(e) => {
                          e.stopPropagation();
                          set({ removed: [...s.removed, k], extra: s.extra.filter((x) => x !== k) });
                        }}
                        className="ml-1 inline-block opacity-0 group-hover:opacity-100"
                      >
                        <X className="inline h-3 w-3" />
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((p, i) => (
                  <tr key={p.id} className={`${rowH} border-b border-[var(--rule)] ${tray.includes(p.id) ? "bg-[#151514]" : ""}`}>
                    <td className="font-mono text-[12.5px] text-[var(--text-muted)]">{i + 1}</td>
                    <td className="pl-2 pr-3">
                      <button type="button" onClick={() => toggleTray(p.id)} className="flex min-w-0 items-center gap-2.5 text-left" title="Add to compare">
                        {display.photos && <Avatar url={p.photoUrl} size={display.density === "compact" ? 28 : 36} />}
                        <span className="min-w-0">
                          <Link href={`/players/${p.id}`} onClick={(e) => e.stopPropagation()} className="block max-w-[200px] truncate text-[15px] font-semibold hover:underline">
                            {p.name}
                          </Link>
                          <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                            {display.crests && <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={13} />}
                            <span className="max-w-[150px] truncate">{p.teamName}</span>
                            {display.flags && <Bandera country={p.country} size="xs" />}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-2 text-center whitespace-nowrap leading-tight">
                      <span className="block font-mono text-[12px] font-bold uppercase text-[var(--text)]">{getPositionBadge(p.position).code}</span>
                      {p.row.perfil && <span className="block font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{p.row.perfil}</span>}
                    </td>
                    {display.overall && (
                      <td className="text-center font-num text-[17px] whitespace-nowrap" style={{ color: scoreColor(p.ovr, 100) }}>
                        {p.ovrText}
                      </td>
                    )}
                    <td className="text-center font-mono text-[13px]">{p.age ?? "—"}</td>
                    <td className="text-center font-mono text-[13px]">{p.minutes.toLocaleString("en-GB")}&apos;</td>
                    {cols.map((k) => {
                      const pc = pcts.get(p.id)?.[k] ?? null;
                      const v = cellValue(p, k);
                      let cellStyle: React.CSSProperties = { color: "var(--text)" };
                      if (colourMode === "scale" && v != null) {
                        const b = colBounds.get(k);
                        if (b && b.max > b.min) {
                          const rawRatio = (v - b.min) / (b.max - b.min);
                          const ratio = b.inv && s.mode !== "pct" ? 1 - rawRatio : rawRatio;
                          cellStyle = heatScaleStyle(ratio);
                        }
                      } else if (colourMode === "score") {
                        const c = scoreColor(pc, 100);
                        const hot = pc != null && pc >= 60;
                        cellStyle = {
                          background: hot ? `color-mix(in srgb, ${c} 22%, transparent)` : undefined,
                          color: hot ? c : "var(--text)",
                        };
                      }
                      return (
                        <td
                          key={k}
                          onClick={() => setDrawer({ p, k })}
                          title={`${metricOf(k).name}: ${fmtMetric(k, p.v[k])} · P${pc ?? "—"}`}
                          className={`cursor-pointer text-center font-num text-[16px] hover:outline hover:outline-1 hover:-outline-offset-1 hover:outline-[var(--text-dim)] ${sortKey === k ? "font-bold" : ""}`}
                          style={cellStyle}
                        >
                          {display.values || s.mode === "pct" ? fmtCell(k, v) : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && <p className="py-10 text-center text-[13px] text-[var(--text-dim)]">No player passes the filters.</p>}
            {sorted.length > limit && (
              <button type="button" onClick={() => setLimit((l) => l + 100)} className={`${mono} mt-3 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
                Show more · {sorted.length - limit} left
              </button>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>Click a cell → metric drawer · click a header → sort · drag columns to reorder · click a name → compare tray</p>
          <span className={`${mono} flex items-center gap-2 text-[11px] text-[var(--text-muted)]`}>
            Scoring
            {[
              ["90-100", 95],
              ["80-89", 85],
              ["72-79", 75],
              ["60-71", 65],
              ["0-59", 30],
            ].map(([l, v]) => (
              <span key={l as string} style={{ color: scoreColor(v as number, 100) }}>
                {l}
              </span>
            ))}
          </span>
        </div>
      </div>
      {drawer && <LabMetricDrawer metric={drawer.k} player={drawer.p} rows={rows} pcts={pcts} onClose={() => setDrawer(null)} onToggle={toggleTray} />}
    </div>
  );
}
