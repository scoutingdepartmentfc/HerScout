"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Maximize2, Minimize2 } from "lucide-react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Avatar } from "@/components/watchlist/bits";
import { scoreColor } from "@/lib/scorePalette";
import { Dropdown, MetricPicker, Segmented, mono } from "./controls";
import { FilterBar } from "./FilterBar";
import { LabPlayer, fmtMetric, mean, metricOf, percentiles, useLabData } from "./labData";
import { applyFilters, useLab, useViewState } from "./labState";
import { useWatchedIds } from "./Tray";
import { DEFAULT_ROLE_IDS, ROLE_BY_ID, ROLE_GROUPS, ROLE_PRESETS, RolePreset, cleanRoleIds } from "./rolePresets";

type Chart = "scatter" | "bars" | "heatmap" | "beeswarm";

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

const DEFAULTS = { chart: "scatter" as Chart, x: "of_xG_p90", y: "of_xA_p90", colour: "@ovr", size: "@minutes", lines: "avg", preset: "" };

export function ExploreView() {
  const { filters, setFilters, display, tray, toggleTray } = useLab();
  const [s, set] = useViewState("explore", DEFAULTS);
  const [full, setFull] = useState(false);
  const keys = useMemo(
    () => Array.from(new Set([s.x, s.y, s.colour, s.size, ...filters.metrics.map((m) => m.key)].filter((k) => k && k !== "none"))),
    [s.x, s.y, s.colour, s.size, filters.metrics]
  );
  const { data, loading, error } = useLabData(keys);
  const pcts = useMemo(() => percentiles(data, keys), [data, keys]);
  const pass = useMemo(() => applyFilters(data, pcts, filters), [data, pcts, filters]);
  const watched = useWatchedIds();
  const [roleIds, setRoleIds] = useRoleIds();
  const roles = roleIds.map((id) => ROLE_BY_ID.get(id)!).filter(Boolean);
  const activeRole = ROLE_BY_ID.get(s.preset);
  // Quadrant names only while the axes are still the role's
  const preset = activeRole && activeRole.x === s.x && activeRole.y === s.y ? activeRole : undefined;

  // Grey context = same positions (if any), with values; coloured = passing every filter
  const pool = useMemo(() => data.filter((p) => !filters.positions.length || filters.positions.includes(p.grupo)), [data, filters.positions]);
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
            {axisPick(s.chart === "scatter" || s.chart === "heatmap" ? "X" : "Metric", s.x, (x) => set({ x, preset: "" }))}
            {(s.chart === "scatter" || s.chart === "heatmap") && axisPick("Y", s.y, (y) => set({ y, preset: "" }))}
            {s.chart !== "heatmap" && axisPick("Colour", s.colour, (colour) => set({ colour }), [{ id: "@ovr", label: "Overall" }])}
            {s.chart === "scatter" && axisPick("Size", s.size, (size) => set({ size }), [{ id: "none", label: "Same size" }])}
            {s.chart === "scatter" && (
              <Dropdown label="Lines" value={s.lines === "avg" ? "Average" : "None"} pill={false} width={200}>
                {(close) => (
                  <div>
                    {[
                      { id: "avg", label: "Average of filtered players" },
                      { id: "none", label: "None" },
                    ].map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          set({ lines: o.id });
                          close();
                        }}
                        className="block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)]"
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </Dropdown>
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
          <p className="py-16 text-center text-[13px] text-[var(--alert)]">{error}</p>
        ) : loading ? (
          <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading players…</p>
        ) : s.chart === "scatter" ? (
          <ScatterWithList pool={pool} passing={passing} pcts={pcts} s={s} preset={preset} tray={tray} onToggle={toggleTray} watched={display.watchlist ? watched : null} />
        ) : s.chart === "bars" ? (
          <BarsChart pool={pool} passing={passing} pcts={pcts} metric={s.x} colour={s.colour} tray={tray} onToggle={toggleTray} watched={display.watchlist ? watched : null} />
        ) : s.chart === "heatmap" ? (
          <Heatmap passing={passing} x={s.x} y={s.y} tray={tray} />
        ) : (
          <Beeswarm passing={passing} pcts={pcts} metric={s.x} colour={s.colour} tray={tray} onToggle={toggleTray} />
        )}
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────────────────────────
const colourOf = (p: LabPlayer, key: string, pcts: Map<string, Record<string, number | null>>) =>
  key === "@ovr" ? scoreColor(p.ovr, 100) : scoreColor(pcts.get(p.id)?.[key] ?? null, 100);

function domain(vals: number[]): [number, number] {
  if (!vals.length) return [0, 1];
  const sorted = [...vals].sort((a, b) => a - b);
  // ignore the extreme 0.5 % so one outlier does not squash the chart
  const lo = sorted[Math.floor(sorted.length * 0.003)];
  const hi = sorted[Math.ceil(sorted.length * 0.997) - 1];
  const pad = (hi - lo || 1) * 0.06;
  return [lo - pad, hi + pad];
}

function ticks([a, b]: [number, number], n = 6) {
  const raw = (b - a) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) || raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

function ScoringLegend() {
  return (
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
  );
}

// ── Scatter ───────────────────────────────────────────────────────────────────────────────────────
const W = 1150;
const H = 500;
const PAD = { l: 56, r: 20, t: 34, b: 34 };

function ScatterWithList({
  pool,
  passing,
  pcts,
  s,
  preset,
  tray,
  onToggle,
  watched,
}: {
  pool: LabPlayer[];
  passing: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  s: typeof DEFAULTS;
  preset?: Preset;
  tray: string[];
  onToggle: (id: string) => void;
  watched: Set<string> | null;
}) {
  const { display } = useLab();
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState<{ x: [number, number]; y: [number, number] } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number; select: boolean } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [hover, setHover] = useState<{ p: LabPlayer; x: number; y: number } | null>(null);

  const pts = useMemo(() => pool.filter((p) => p.v[s.x] != null && p.v[s.y] != null), [pool, s.x, s.y]);
  const ins = useMemo(() => passing.filter((p) => p.v[s.x] != null && p.v[s.y] != null), [passing, s.x, s.y]);
  const insSet = useMemo(() => new Set(ins.map((p) => p.id)), [ins]);
  const dx = zoom?.x || domain(pts.map((p) => p.v[s.x] as number));
  const dy = zoom?.y || domain(pts.map((p) => p.v[s.y] as number));
  const sx = (v: number) => PAD.l + ((v - dx[0]) / (dx[1] - dx[0])) * (W - PAD.l - PAD.r);
  const sy = (v: number) => H - PAD.b - ((v - dy[0]) / (dy[1] - dy[0])) * (H - PAD.t - PAD.b);
  const ix = (px: number) => dx[0] + ((px - PAD.l) / (W - PAD.l - PAD.r)) * (dx[1] - dx[0]);
  const iy = (py: number) => dy[0] + ((H - PAD.b - py) / (H - PAD.t - PAD.b)) * (dy[1] - dy[0]);
  const ax = mean(ins.map((p) => p.v[s.x] as number));
  const ay = mean(ins.map((p) => p.v[s.y] as number));

  const sizeVals = s.size !== "none" ? ins.map((p) => p.v[s.size]).filter((v): v is number => v != null) : [];
  const sMin = Math.min(...sizeVals, 0);
  const sMax = Math.max(...sizeVals, 1);
  const radius = (p: LabPlayer) => {
    if (s.size === "none") return 4.5;
    const v = p.v[s.size];
    if (v == null) return 3.5;
    return 3 + 5.5 * Math.sqrt((v - sMin) / (sMax - sMin || 1));
  };

  const score = (p: LabPlayer) => ((pcts.get(p.id)?.[s.x] ?? 0) + (pcts.get(p.id)?.[s.y] ?? 0)) / 2;
  const ranked = useMemo(() => [...ins].sort((a, b) => score(b) - score(a)), [ins, pcts, s.x, s.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const labelled = new Set([...ranked.slice(0, 8).map((p) => p.id), ...tray]);

  const toSvg = (e: React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const onUp = () => {
    if (!drag) return;
    const [x0, x1] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)];
    const [y0, y1] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)];
    if (x1 - x0 > 12 && y1 - y0 > 12) {
      if (drag.select) {
        setSelected(ins.filter((p) => {
          const px = sx(p.v[s.x] as number);
          const py = sy(p.v[s.y] as number);
          return px >= x0 && px <= x1 && py >= y0 && py <= y1;
        }).map((p) => p.id));
      } else setZoom({ x: [ix(x0), ix(x1)], y: [iy(y1), iy(y0)] });
    }
    setDrag(null);
  };

  const q = preset?.q || [`${metricOf(s.y).short} first`, "Above average in both", "Below average", `${metricOf(s.x).short} first`];
  const listRows = selected.length ? ins.filter((p) => selected.includes(p.id)).sort((a, b) => score(b) - score(a)) : ranked;

  return (
    <div className="mt-4 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-5">
      <div className="relative min-w-0">
        <div className="flex items-center justify-between font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
          <span>↑ {metricOf(s.y).short}</span>
          <span className="flex items-center gap-3">
            {zoom && (
              <button type="button" onClick={() => setZoom(null)} className="text-[var(--text)] underline decoration-dotted">
                Reset zoom
              </button>
            )}
            {metricOf(s.x).short} →
          </span>
        </div>
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          className="mt-1 w-full select-none"
          onMouseDown={(e) => {
            const p = toSvg(e);
            setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y, select: e.shiftKey });
          }}
          onMouseMove={(e) => drag && setDrag({ ...drag, ...(() => { const p = toSvg(e); return { x1: p.x, y1: p.y }; })() })}
          onMouseUp={onUp}
          onMouseLeave={() => {
            setDrag(null);
            setHover(null);
          }}
        >
          <defs>
            <clipPath id="sp-plot">
              <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} />
            </clipPath>
            <clipPath id="sp-avatar">
              <circle cx="0" cy="0" r="11" />
            </clipPath>
          </defs>
          {ticks(dx).map((t) => (
            <g key={`x${t}`}>
              <line x1={sx(t)} x2={sx(t)} y1={PAD.t} y2={H - PAD.b} stroke="#1E1E1C" />
              <text x={sx(t)} y={H - 12} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
                {fmtMetric(s.x, t)}
              </text>
            </g>
          ))}
          {ticks(dy, 5).map((t) => (
            <g key={`y${t}`}>
              <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#1E1E1C" />
              <text x={PAD.l - 8} y={sy(t) + 4} textAnchor="end" className="fill-[#8A8A86] font-mono text-[12px]">
                {fmtMetric(s.y, t)}
              </text>
            </g>
          ))}

          {s.lines === "avg" && display.leagueAvg && ax != null && ay != null && (
            <g clipPath="url(#sp-plot)">
              <line x1={sx(ax)} x2={sx(ax)} y1={PAD.t} y2={H - PAD.b} stroke="#8A8A86" strokeDasharray="4 5" />
              <line x1={PAD.l} x2={W - PAD.r} y1={sy(ay)} y2={sy(ay)} stroke="#8A8A86" strokeDasharray="4 5" />
            </g>
          )}
          {s.lines === "avg" && (
            <g className="fill-[#8A8A86] font-mono text-[11.5px] uppercase tracking-[0.06em]">
              <text x={PAD.l + 12} y={PAD.t + 16}>{q[0]}</text>
              <text x={W - PAD.r - 12} y={PAD.t + 16} textAnchor="end">{q[1]} ↗</text>
              <text x={PAD.l + 12} y={H - PAD.b - 10}>{q[2]}</text>
              <text x={W - PAD.r - 12} y={H - PAD.b - 10} textAnchor="end">{q[3]}</text>
            </g>
          )}

          <g clipPath="url(#sp-plot)">
            {pts.filter((p) => !insSet.has(p.id)).map((p) => (
              <circle key={p.id} cx={sx(p.v[s.x] as number)} cy={sy(p.v[s.y] as number)} r={3} fill="#3A3A38" />
            ))}
            {ins.map((p) => {
              const cx = sx(p.v[s.x] as number);
              const cy = sy(p.v[s.y] as number);
              const sel = tray.includes(p.id) || selected.includes(p.id);
              return (
                <g key={p.id} onMouseEnter={() => setHover({ p, x: cx, y: cy })} onMouseLeave={() => setHover(null)} onMouseDown={(e) => e.stopPropagation()} onClick={() => onToggle(p.id)} className="cursor-pointer">
                  <circle cx={cx} cy={cy} r={radius(p)} fill={colourOf(p, s.colour, pcts)} fillOpacity={0.9} />
                  {watched?.has(p.id) && <circle cx={cx} cy={cy} r={radius(p) + 3} fill="none" stroke="#8A8A86" strokeDasharray="2 2" />}
                  {sel && <circle cx={cx} cy={cy} r={radius(p) + 5} fill="none" stroke="var(--paper)" strokeWidth={1.6} />}
                </g>
              );
            })}
            {display.names &&
              ins
                .filter((p) => labelled.has(p.id))
                .map((p) => {
                  const cx = sx(p.v[s.x] as number);
                  const cy = sy(p.v[s.y] as number);
                  const right = cx < W - 220;
                  const tx = right ? cx + 14 : cx - 14;
                  return (
                    <g key={`l${p.id}`} className="pointer-events-none">
                      {display.photos && (
                        <g transform={`translate(${right ? cx - 18 : cx + 18},${cy})`}>
                          <circle r={12} fill="#1C1C1B" stroke="#0C0C0C" strokeWidth={1.5} />
                          {p.photoUrl && <image href={p.photoUrl} x={-11} y={-11} width={22} height={22} clipPath="url(#sp-avatar)" preserveAspectRatio="xMidYMid slice" style={{ filter: "grayscale(1)" }} />}
                        </g>
                      )}
                      {display.crests && p.badgeUrl && <image href={p.badgeUrl} x={right ? tx : tx - 16} y={cy - 8} width={16} height={16} />}
                      <text
                        x={display.crests && p.badgeUrl ? (right ? tx + 20 : tx - 20) : tx}
                        y={cy + 4.5}
                        textAnchor={right ? "start" : "end"}
                        className="fill-[var(--text)] text-[13px] font-semibold"
                        style={{ paintOrder: "stroke", stroke: "#0C0C0C", strokeWidth: 3 }}
                      >
                        {p.name}
                        {display.overall && p.ovr != null ? ` ${p.ovrText}` : ""}
                      </text>
                    </g>
                  );
                })}
          </g>
          {drag && (
            <rect
              x={Math.min(drag.x0, drag.x1)}
              y={Math.min(drag.y0, drag.y1)}
              width={Math.abs(drag.x1 - drag.x0)}
              height={Math.abs(drag.y1 - drag.y0)}
              fill={drag.select ? "rgba(237,235,230,0.06)" : "none"}
              stroke="#8A8A86"
              strokeDasharray="4 4"
            />
          )}
        </svg>
        {hover && (
          <div
            className="pointer-events-none absolute z-10 border border-[var(--rule-strong)] bg-[var(--panel)] px-3 py-2 shadow-xl"
            style={{ left: `${(hover.x / W) * 100}%`, top: `${(hover.y / H) * 100}%`, transform: "translate(12px, 8px)" }}
          >
            <div className="text-[13.5px] font-semibold">{hover.p.name}</div>
            <div className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
              {hover.p.teamName} · {hover.p.compName}
            </div>
            <div className="mt-1 font-mono text-[11.5px]">
              {metricOf(s.x).short}: {fmtMetric(s.x, hover.p.v[s.x])} · P{pcts.get(hover.p.id)?.[s.x] ?? "—"}
              <br />
              {metricOf(s.y).short}: {fmtMetric(s.y, hover.p.v[s.y])} · P{pcts.get(hover.p.id)?.[s.y] ?? "—"}
            </div>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>
            Grey = outside filters · click a dot to add to compare · drag to zoom · shift + drag to select
          </p>
          <ScoringLegend />
        </div>
      </div>

      <TopList
        rows={listRows}
        title={selected.length ? `Selected · ${selected.length}` : "Top matches"}
        onClearSel={selected.length ? () => setSelected([]) : undefined}
        cols={[s.x, s.y]}
        pcts={pcts}
        tray={tray}
        onToggle={onToggle}
        total={ins.length}
      />
    </div>
  );
}

function TopList({
  rows,
  title,
  onClearSel,
  cols,
  pcts,
  tray,
  onToggle,
  total,
}: {
  rows: LabPlayer[];
  title: string;
  onClearSel?: () => void;
  cols: string[];
  pcts: Map<string, Record<string, number | null>>;
  tray: string[];
  onToggle: (id: string) => void;
  total: number;
}) {
  const { display } = useLab();
  const rowH = display.density === "compact" ? "py-1.5" : "py-2.5";
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
        <span>{title}</span>
        {onClearSel ? (
          <button type="button" onClick={onClearSel} className="hover:text-[var(--text)]">
            Clear selection
          </button>
        ) : (
          <span>avg percentile ↓</span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-[22px_minmax(0,1fr)_56px_56px] gap-x-2 border-b border-[var(--rule-strong)] pb-1.5 font-mono text-[10.5px] uppercase text-[var(--text-dim)]">
        <span>#</span>
        <span>Player</span>
        {cols.map((c) => (
          <span key={c} className="truncate text-right" title={metricOf(c).name}>
            {metricOf(c).short.replace(" /90", "")}
          </span>
        ))}
      </div>
      {rows.slice(0, 10).map((p, i) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onToggle(p.id)}
          className={`grid w-full grid-cols-[22px_minmax(0,1fr)_56px_56px] items-center gap-x-2 border-b border-[var(--rule)] text-left ${rowH} ${tray.includes(p.id) ? "bg-[#151514]" : "hover:bg-[#121211]"}`}
        >
          <span className="font-mono text-[12px] text-[var(--text-muted)]">{i + 1}</span>
          <span className="flex min-w-0 items-center gap-2.5">
            {display.photos && <Avatar url={p.photoUrl} size={display.density === "compact" ? 26 : 34} />}
            <span className="min-w-0">
              <span className="flex items-baseline gap-1.5">
                <span className="truncate text-[14.5px] font-semibold">{p.name}</span>
                {display.overall && p.ovr != null && (
                  <span className="font-num text-[13px] whitespace-nowrap" style={{ color: scoreColor(p.ovr, 100) }}>
                    {p.ovrText}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                {display.crests && <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={13} />}
                <span className="truncate">{p.teamName}</span>
              </span>
            </span>
          </span>
          {cols.map((c) => (
            <span key={c} className="text-right font-num text-[15px]" style={{ color: scoreColor(pcts.get(p.id)?.[c] ?? null, 100) }}>
              {display.values ? fmtMetric(c, p.v[c]) : `P${pcts.get(p.id)?.[c] ?? "—"}`}
            </span>
          ))}
        </button>
      ))}
      {!rows.length && <p className="py-6 text-center text-[12.5px] text-[var(--text-dim)]">No player passes the filters.</p>}
      <Link href={`/lab?view=rankings`} className={`${mono} mt-3 inline-block text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
        Show all {total} → Rankings
      </Link>
    </div>
  );
}

// ── Bars ──────────────────────────────────────────────────────────────────────────────────────────
function BarsChart({
  pool,
  passing,
  pcts,
  metric,
  colour,
  tray,
  onToggle,
  watched,
}: {
  pool: LabPlayer[];
  passing: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  metric: string;
  colour: string;
  tray: string[];
  onToggle: (id: string) => void;
  watched: Set<string> | null;
}) {
  const { display } = useLab();
  const [focus, setFocus] = useState<string | null>(null);
  const inv = !!metricOf(metric).invert;
  const rows = useMemo(
    () => passing.filter((p) => p.v[metric] != null).sort((a, b) => (inv ? (a.v[metric] as number) - (b.v[metric] as number) : (b.v[metric] as number) - (a.v[metric] as number))),
    [passing, metric, inv]
  );
  const vals = rows.map((p) => p.v[metric] as number);
  const max = Math.max(...vals.map(Math.abs), 1e-9);
  const avg = mean(vals);
  const shown = rows.slice(0, display.density === "compact" ? 30 : 20);
  const focusP = rows.find((p) => p.id === (focus || tray[0])) || rows[0];

  // distribution of the whole position pool
  const poolVals = pool.map((p) => p.v[metric]).filter((v): v is number => v != null);
  const [d0, d1] = domain(poolVals);
  const BINS = 30;
  const bins = new Array(BINS).fill(0);
  for (const v of poolVals) bins[Math.min(BINS - 1, Math.max(0, Math.floor(((v - d0) / (d1 - d0 || 1)) * BINS)))]++;
  const top = Math.max(1, ...bins);
  const focusBin = focusP ? Math.min(BINS - 1, Math.max(0, Math.floor((((focusP.v[metric] as number) - d0) / (d1 - d0 || 1)) * BINS))) : -1;

  const byLeague = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const p of passing) if (p.v[metric] != null) m.set(p.compName, [...(m.get(p.compName) || []), p.v[metric] as number]);
    return Array.from(m.entries())
      .filter(([, v]) => v.length >= 3)
      .map(([n, v]) => ({ n, avg: mean(v) as number, count: v.length }))
      .sort((a, b) => (inv ? a.avg - b.avg : b.avg - a.avg))
      .slice(0, 8);
  }, [passing, metric, inv]);
  const lMax = Math.max(...byLeague.map((l) => Math.abs(l.avg)), 1e-9);

  return (
    <div className="mt-4 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6">
      <div className="min-w-0">
        <div className="relative">
          {avg != null && display.leagueAvg && (
            <div className="pointer-events-none absolute inset-y-0 z-10 border-l border-dashed border-[#8A8A86]" style={{ left: `calc(260px + (100% - 260px - 64px) * ${Math.abs(avg) / max})` }}>
              <span className={`${mono} absolute -top-5 -translate-x-1/2 whitespace-nowrap text-[10.5px] text-[var(--text-muted)]`}>avg {fmtMetric(metric, avg)}</span>
            </div>
          )}
          <div className="pt-5">
            {shown.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onMouseEnter={() => setFocus(p.id)}
                onClick={() => onToggle(p.id)}
                className={`grid w-full grid-cols-[28px_232px_minmax(0,1fr)_64px] items-center text-left ${display.density === "compact" ? "h-8" : "h-11"} ${tray.includes(p.id) ? "bg-[#151514]" : "hover:bg-[#121211]"}`}
              >
                <span className="font-mono text-[12px] text-[var(--text-muted)]">{i + 1}</span>
                <span className="flex min-w-0 items-center gap-2 pr-3">
                  {display.photos && <Avatar url={p.photoUrl} size={display.density === "compact" ? 24 : 32} />}
                  {display.crests && <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={14} />}
                  <span className="truncate text-[14px] font-semibold">{p.name}</span>
                  {display.overall && p.ovr != null && (
                    <span className="font-num text-[12.5px] whitespace-nowrap" style={{ color: scoreColor(p.ovr, 100) }}>
                      {p.ovrText}
                    </span>
                  )}
                  {watched?.has(p.id) && <span className="text-[11px] text-[var(--text-muted)]" title="In a watchlist">★</span>}
                </span>
                <span className="relative h-[14px]">
                  <span className="absolute inset-y-0 left-0" style={{ width: `${(Math.abs(p.v[metric] as number) / max) * 100}%`, background: colourOf(p, colour === "@ovr" ? metric : colour, pcts) }} />
                </span>
                <span className="text-right font-num text-[14px]">{display.values ? fmtMetric(metric, p.v[metric]) : `P${pcts.get(p.id)?.[metric] ?? "—"}`}</span>
              </button>
            ))}
          </div>
        </div>
        <p className={`${mono} mt-3 text-[11px] text-[var(--text-muted)]`}>
          Bar colour = percentile vs position · dashed line = average of the filtered players · click a row to add to compare
        </p>
      </div>

      <div className="space-y-6">
        <div>
          <div className={`${mono} text-[11px] text-[var(--text-muted)]`}>Distribution · {metricOf(metric).short}</div>
          <div className="mt-3 flex h-[110px] items-end gap-[2px]">
            {bins.map((n, i) => (
              <span key={i} className="flex-1" style={{ height: `${Math.max(2, (n / top) * 100)}%`, background: i === focusBin ? "var(--paper)" : "#3A3A38" }} />
            ))}
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-[var(--text-dim)]">
            <span>{fmtMetric(metric, d0)}</span>
            <span>{fmtMetric(metric, d1)}</span>
          </div>
          {focusP && (
            <p className="mt-2 text-[13px] text-[var(--text-muted)]">
              <span className="text-[var(--text)]">{focusP.name}</span> · {fmtMetric(metric, focusP.v[metric])} · P{pcts.get(focusP.id)?.[metric] ?? "—"} vs position
            </p>
          )}
        </div>
        <div>
          <div className={`${mono} text-[11px] text-[var(--text-muted)]`}>Average by league</div>
          <div className="mt-2 space-y-1.5">
            {byLeague.map((l) => (
              <div key={l.n} className="grid grid-cols-[minmax(0,1fr)_110px_52px] items-center gap-2 text-[13px]">
                <span className="truncate">{l.n}</span>
                <span className="relative h-[8px] bg-[#1C1C1B]">
                  <span className="absolute inset-y-0 left-0 bg-[#8A8A86]" style={{ width: `${(Math.abs(l.avg) / lMax) * 100}%` }} />
                </span>
                <span className="text-right font-mono text-[12px]">{fmtMetric(metric, l.avg)}</span>
              </div>
            ))}
            {!byLeague.length && <p className="text-[12px] text-[var(--text-dim)]">Not enough players per league.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Heatmap ───────────────────────────────────────────────────────────────────────────────────────
function Heatmap({ passing, x, y, tray }: { passing: LabPlayer[]; x: string; y: string; tray: string[] }) {
  const pts = passing.filter((p) => p.v[x] != null && p.v[y] != null);
  const dx = domain(pts.map((p) => p.v[x] as number));
  const dy = domain(pts.map((p) => p.v[y] as number));
  const NX = 28;
  const NY = 12;
  const grid: number[][] = Array.from({ length: NY }, () => new Array(NX).fill(0));
  const cell = (p: LabPlayer) => [
    Math.min(NX - 1, Math.max(0, Math.floor((((p.v[x] as number) - dx[0]) / (dx[1] - dx[0] || 1)) * NX))),
    Math.min(NY - 1, Math.max(0, Math.floor((((p.v[y] as number) - dy[0]) / (dy[1] - dy[0] || 1)) * NY))),
  ];
  for (const p of pts) {
    const [i, j] = cell(p);
    grid[j][i]++;
  }
  const top = Math.max(1, ...grid.flat());
  const cw = (W - PAD.l - PAD.r) / NX;
  const ch = (H - PAD.t - PAD.b) / NY;
  const sel = pts.filter((p) => tray.includes(p.id));
  return (
    <div className="mt-4">
      <div className="flex justify-between font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
        <span>↑ {metricOf(y).short}</span>
        <span>{metricOf(x).short} →</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full">
        {grid.map((row, j) =>
          row.map((n, i) =>
            n ? (
              <rect key={`${i}-${j}`} x={PAD.l + i * cw + 1} y={H - PAD.b - (j + 1) * ch + 1} width={cw - 2} height={ch - 2} fill="var(--paper)" fillOpacity={0.08 + 0.82 * Math.sqrt(n / top)}>
                <title>{`${n} players`}</title>
              </rect>
            ) : null
          )
        )}
        {ticks(dx).map((t) => (
          <text key={t} x={PAD.l + ((t - dx[0]) / (dx[1] - dx[0])) * (W - PAD.l - PAD.r)} y={H - 12} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
            {fmtMetric(x, t)}
          </text>
        ))}
        {ticks(dy, 5).map((t) => (
          <text key={t} x={PAD.l - 8} y={H - PAD.b - ((t - dy[0]) / (dy[1] - dy[0])) * (H - PAD.t - PAD.b) + 4} textAnchor="end" className="fill-[#8A8A86] font-mono text-[12px]">
            {fmtMetric(y, t)}
          </text>
        ))}
        {sel.map((p) => {
          const cx = PAD.l + (((p.v[x] as number) - dx[0]) / (dx[1] - dx[0])) * (W - PAD.l - PAD.r);
          const cy = H - PAD.b - (((p.v[y] as number) - dy[0]) / (dy[1] - dy[0])) * (H - PAD.t - PAD.b);
          return (
            <g key={p.id}>
              <circle cx={cx} cy={cy} r={6} fill="#0C0C0C" stroke="var(--s-80)" strokeWidth={2} />
              <text x={cx + 10} y={cy + 4} className="fill-[var(--text)] text-[13px] font-semibold" style={{ paintOrder: "stroke", stroke: "#0C0C0C", strokeWidth: 3 }}>
                {p.name}
              </text>
            </g>
          );
        })}
      </svg>
      <p className={`${mono} mt-2 text-[11px] text-[var(--text-muted)]`}>Brighter = more of the filtered players there · players in the compare tray are marked</p>
    </div>
  );
}

// ── Beeswarm ──────────────────────────────────────────────────────────────────────────────────────
function Beeswarm({
  passing,
  pcts,
  metric,
  colour,
  tray,
  onToggle,
}: {
  passing: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  metric: string;
  colour: string;
  tray: string[];
  onToggle: (id: string) => void;
}) {
  const [hover, setHover] = useState<LabPlayer | null>(null);
  const pts = passing.filter((p) => p.v[metric] != null);
  // rows = leagues (top 8 by players) — the rest grouped
  const counts = new Map<string, number>();
  for (const p of pts) counts.set(p.compName, (counts.get(p.compName) || 0) + 1);
  const leagues = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
  const rowOf = (p: LabPlayer) => (leagues.includes(p.compName) ? p.compName : "Other leagues");
  const rows = [...leagues, ...(pts.some((p) => !leagues.includes(p.compName)) ? ["Other leagues"] : [])];
  const RH = 54;
  const L = 200;
  const h = rows.length * RH + 40;
  const d = domain(pts.map((p) => p.v[metric] as number));
  const sx = (v: number) => L + ((v - d[0]) / (d[1] - d[0] || 1)) * (W - L - 20);
  const R = 3.4;

  // simple swarm: per row, place dots in value order, nudging up/down until no overlap
  const placed = useMemo(() => {
    const out: { p: LabPlayer; x: number; y: number }[] = [];
    rows.forEach((r, ri) => {
      const mid = 20 + ri * RH + RH / 2;
      const taken: { x: number; y: number }[] = [];
      for (const p of pts.filter((q) => rowOf(q) === r).sort((a, b) => (a.v[metric] as number) - (b.v[metric] as number))) {
        const x = sx(p.v[metric] as number);
        let y = mid;
        for (let k = 0; k < 40; k++) {
          const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (R * 2 + 0.6);
          y = mid + off;
          if (Math.abs(off) > RH / 2 - R) break;
          if (!taken.some((t) => Math.abs(t.x - x) < R * 2 && Math.abs(t.y - y) < R * 2)) break;
        }
        taken.push({ x, y });
        out.push({ p, x, y });
      }
    });
    return out;
  }, [pts.length, metric, rows.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${h}`} className="w-full">
        {rows.map((r, i) => (
          <g key={r}>
            <line x1={L} x2={W - 20} y1={20 + i * RH + RH} y2={20 + i * RH + RH} stroke="#1E1E1C" />
            <text x={L - 12} y={20 + i * RH + RH / 2 + 4} textAnchor="end" className="fill-[#8A8A86] font-mono text-[12px] uppercase">
              {r.length > 24 ? `${r.slice(0, 23)}…` : r}
            </text>
          </g>
        ))}
        {ticks(d).map((t) => (
          <text key={t} x={sx(t)} y={14} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
            {fmtMetric(metric, t)}
          </text>
        ))}
        {placed.map(({ p, x, y }) => (
          <circle
            key={p.id}
            cx={x}
            cy={y}
            r={tray.includes(p.id) ? R + 1.5 : R}
            fill={colourOf(p, colour === "@ovr" ? "@ovr" : colour, pcts)}
            stroke={tray.includes(p.id) ? "var(--paper)" : "none"}
            strokeWidth={1.5}
            className="cursor-pointer"
            onMouseEnter={() => setHover(p)}
            onMouseLeave={() => setHover(null)}
            onClick={() => onToggle(p.id)}
          />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>
          {hover ? `${hover.name} · ${hover.teamName} · ${fmtMetric(metric, hover.v[metric])}` : "Each dot is a player, spread by her value · click to add to compare"}
        </p>
        <ScoringLegend />
      </div>
    </div>
  );
}
