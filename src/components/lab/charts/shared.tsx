"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Avatar } from "@/components/watchlist/bits";
import { scoreColor } from "@/lib/scorePalette";
import { CLUB_TIER_MAP, type ClubTier } from "@/lib/clubTiers";
import { Dropdown, mono } from "../controls";
import { LabPlayer, POSITION_GROUPS, fmtMetric, metricOf } from "../labData";
import type { LabFilters } from "../labState";

export type Pcts = Map<string, Record<string, number | null>>;

/** Settings of the Explore view, saved with boards (older boards: the defaults fill what they lack). */
export const EXPLORE_DEFAULTS = {
  chart: "scatter" as "scatter" | "bars" | "heatmap" | "beeswarm",
  x: "of_xG_p90",
  y: "of_xA_p90",
  colour: "@ovr",
  size: "@minutes",
  lines: "avg",
  preset: "",
  barsBy: "players" as "players" | GroupBy,
  barsOrder: "best" as "best" | "worst",
  barsTop: 20,
  barsColour: "overall" as "overall" | "metric" | "white" | "grey" | "scale",
  heatMode: "density" as "density" | "matrix",
  heatFill: "count" as "count" | "score",
  heatRows: "league" as GroupBy,
  beeBy: "league" as GroupBy,
  beeOrder: "players" as "players" | "median",
  beeRows: 8,
};
export type ExploreState = typeof EXPLORE_DEFAULTS;

export interface ChartProps {
  pool: LabPlayer[];
  passing: LabPlayer[];
  pcts: Pcts;
  s: ExploreState;
  full: boolean;
  tray: string[];
  onToggle: (id: string) => void;
  watched: Set<string> | null;
}

// ── Groups (bars, heatmap rows, beeswarm rows) ────────────────────────────────────────────────────
export type GroupBy = "league" | "club" | "country" | "position" | "age" | "level" | "clubTier";
export const GROUP_LABEL: Record<GroupBy, string> = {
  league: "League",
  club: "Club",
  country: "Nationality",
  position: "Position",
  age: "Age",
  level: "League level",
  clubTier: "Club tier",
};
const AGES: [number, number, string][] = [
  [15, 19, "Under 20"],
  [20, 22, "20–22"],
  [23, 25, "23–25"],
  [26, 28, "26–28"],
  [29, 31, "29–31"],
  [32, 40, "32 and over"],
];
/** These have an order of their own: never sorted by size. */
const ORDERED: GroupBy[] = ["position", "age", "level", "clubTier"];

export interface Group {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** what a click on the group adds to the filters */
  filter: Partial<LabFilters>;
  players: LabPlayer[];
  order: number;
}

function groupOf(p: LabPlayer, by: GroupBy): Omit<Group, "players"> | null {
  switch (by) {
    case "league":
      return { id: p.compId, label: p.compName, order: 0, icon: <Bandera country={p.compCountry || ""} size="xs" className="shrink-0" />, filter: { comps: [p.compId] } };
    case "club":
      if (!p.teamName || p.teamName === "Without club") return null;
      return { id: p.teamName, label: p.teamName, order: 0, icon: <EscudoEquipo badgeUrl={p.badgeUrl} name={p.teamName} size={18} />, filter: { clubs: [p.teamName] } };
    case "country":
      return p.country ? { id: p.country, label: p.country, order: 0, icon: <Bandera country={p.country} size="xs" className="shrink-0" />, filter: { countries: [p.country] } } : null;
    case "position": {
      const i = POSITION_GROUPS.findIndex((g) => g.id === p.grupo);
      return i < 0 ? null : { id: p.grupo, label: POSITION_GROUPS[i].label, order: i, filter: { positions: [p.grupo] } };
    }
    case "age": {
      const i = p.age == null ? -1 : AGES.findIndex(([a, b], k) => p.age! >= (k ? a : 0) && p.age! <= (k === AGES.length - 1 ? 99 : b));
      return i < 0 ? null : { id: AGES[i][2], label: AGES[i][2], order: i, filter: { age: [AGES[i][0], AGES[i][1]] } };
    }
    case "level":
      return p.compTier ? { id: p.compTier, label: `Level ${p.compTier}`, order: Number(p.compTier.slice(1)), filter: { tiers: [p.compTier] } } : null;
    case "clubTier":
      return p.clubTier
        ? { id: p.clubTier, label: `${p.clubTier} · ${CLUB_TIER_MAP.get(p.clubTier as ClubTier)?.name || ""}`, order: Number(p.clubTier.slice(1)), filter: { clubTiers: [p.clubTier] } }
        : null;
  }
}

/** Groups with at least `min` players, biggest first (or in their natural order). */
export function groupPlayers(players: LabPlayer[], by: GroupBy, min = 1): Group[] {
  const m = new Map<string, Group>();
  for (const p of players) {
    const g = groupOf(p, by);
    if (!g) continue;
    const prev = m.get(g.id);
    if (prev) prev.players.push(p);
    else m.set(g.id, { ...g, players: [p] });
  }
  const out = Array.from(m.values()).filter((g) => g.players.length >= min);
  return ORDERED.includes(by) ? out.sort((a, b) => a.order - b.order) : out.sort((a, b) => b.players.length - a.players.length);
}

// ── Scales ────────────────────────────────────────────────────────────────────────────────────────
export function domain(vals: number[]): [number, number] {
  if (!vals.length) return [0, 1];
  const sorted = [...vals].sort((a, b) => a - b);
  // ignore the extreme 0.5 % so one outlier does not squash the chart
  const lo = sorted[Math.floor(sorted.length * 0.003)];
  const hi = sorted[Math.ceil(sorted.length * 0.997) - 1];
  const pad = (hi - lo || 1) * 0.06;
  return [lo - pad, hi + pad];
}

export function ticks([a, b]: [number, number], n = 6) {
  const raw = (b - a) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) || raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}

export const quantile = (sorted: number[], q: number) => {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo);
};

// ── Colour ────────────────────────────────────────────────────────────────────────────────────────
/** Score (0–100) that colours a player: her overall, or her percentile in a metric. */
export const colourValue = (p: LabPlayer, key: string, pcts: Pcts) => (key === "@ovr" ? p.ovr : pcts.get(p.id)?.[key] ?? null);
export const colourOf = (p: LabPlayer, key: string, pcts: Pcts) => scoreColor(colourValue(p, key, pcts), 100);

/**
 * Opacity of a dot. With many players the lower bands step back, so the good ones stay visible instead of being
 * buried under thousands of white dots.
 */
export function dotAlpha(score: number | null, total: number) {
  const crowd = Math.min(1, Math.max(0, (total - 300) / 4000));
  const low = 0.85 - 0.65 * crowd;
  if (score == null) return low * 0.7;
  if (score >= 80) return 0.95;
  if (score >= 72) return 0.9 - 0.15 * crowd;
  if (score >= 60) return 0.88 - 0.38 * crowd;
  return low;
}
/** Dots shrink as the chart fills up. */
export const crowdScale = (total: number) => (total > 5000 ? 0.5 : total > 2000 ? 0.62 : total > 800 ? 0.78 : 1);

export function ScoringLegend({ label = "Scoring" }: { label?: string }) {
  return (
    <span className={`${mono} flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]`}>
      {label}
      {[
        ["90–100", 95],
        ["80–89", 85],
        ["72–79", 75],
        ["60–71", 65],
        ["0–59", 30],
      ].map(([l, v]) => (
        <span key={l as string} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: scoreColor(v as number, 100) }} />
          {l}
        </span>
      ))}
    </span>
  );
}

// ── Layout ────────────────────────────────────────────────────────────────────────────────────────
/** Real width of the chart, so text and dots keep their size on any screen. */
export function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.floor(el.clientWidth)));
    ro.observe(el);
    setW(Math.floor(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export interface Dot {
  x: number;
  y: number;
  r: number;
  fill: string;
  alpha: number;
}

/** Thousands of dots on one canvas: as page elements they froze the browser. */
export function DotCanvas({ width, height, dots, clip, ring }: { width: number; height: number; dots: Dot[]; clip?: { x: number; y: number; w: number; h: number }; ring?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g || !width) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = width * ratio;
    c.height = height * ratio;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    if (clip) {
      g.beginPath();
      g.rect(clip.x, clip.y, clip.w, clip.h);
      g.clip();
    }
    for (const d of dots) {
      if (ring) {
        g.globalAlpha = 1;
        g.fillStyle = "#131312";
        g.beginPath();
        g.arc(d.x, d.y, d.r + 1.25, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = d.alpha;
      g.fillStyle = d.fill;
      g.beginPath();
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      g.fill();
    }
  }, [width, height, dots, ring, clip?.x, clip?.y, clip?.w, clip?.h]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="pointer-events-none absolute left-0 top-0" style={{ width, height }} aria-hidden="true" />;
}

/** Finds the player nearest to the pointer (≤ `reach` px) without looking at all of them. */
export function useNearest<T extends { x: number; y: number }>(items: T[], reach = 16) {
  return useMemo(() => {
    const grid = new Map<string, T[]>();
    const k = (x: number, y: number) => `${Math.floor(x / reach)}:${Math.floor(y / reach)}`;
    for (const it of items) {
      const key = k(it.x, it.y);
      const cell = grid.get(key);
      if (cell) cell.push(it);
      else grid.set(key, [it]);
    }
    return (x: number, y: number): T | null => {
      let best: T | null = null;
      let bd = reach * reach;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const it of grid.get(k(x + i * reach, y + j * reach)) || []) {
            const d = (it.x - x) ** 2 + (it.y - y) ** 2;
            // Ties go to the last one: it is painted on top
            if (d <= bd) {
              bd = d;
              best = it;
            }
          }
      return best;
    };
  }, [items, reach]);
}

/** Places name labels beside their dots, skipping the ones that would cover another. */
export interface Placed {
  p: LabPlayer;
  x: number;
  y: number;
  tx: number;
  ty: number;
  anchor: "start" | "end";
}
export function placeLabels(cands: { p: LabPlayer; x: number; y: number; must?: boolean }[], box: { x0: number; x1: number; y0: number; y1: number }, textWidth: (p: LabPlayer) => number): { labels: Placed[]; faces: { p: LabPlayer; x: number; y: number }[] } {
  const R = 13;
  const taken: [number, number, number, number][] = [];
  const hits = (b: [number, number, number, number]) => taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
  const faces = cands.filter((c) => {
    if (c.x < box.x0 || c.x > box.x1 || c.y < box.y0 || c.y > box.y1) return false;
    const b: [number, number, number, number] = [c.x - R, c.y - R, c.x + R, c.y + R];
    if (hits(b) && !c.must) return false;
    taken.push(b);
    return true;
  });
  const labels: Placed[] = [];
  for (const c of faces) {
    const w = textWidth(c.p);
    const right = { tx: c.x + R + 6, anchor: "start" as const };
    const left = { tx: c.x - R - 6, anchor: "end" as const };
    const sides = c.x + R + 6 + w > box.x1 ? [left, right] : [right, left];
    search: for (const dy of [0, -15, 15, -27, 27])
      for (const sd of sides) {
        const x0 = sd.anchor === "start" ? sd.tx : sd.tx - w;
        const b: [number, number, number, number] = [x0, c.y + dy - 9, x0 + w, c.y + dy + 9];
        if (b[0] < box.x0 || b[2] > box.x1 || b[1] < box.y0 || b[3] > box.y1 || hits(b)) continue;
        taken.push(b);
        labels.push({ p: c.p, x: c.x, y: c.y, tx: sd.tx, ty: c.y + dy, anchor: sd.anchor });
        break search;
      }
  }
  return { labels, faces };
}

/** Face of a player on an SVG chart, ringed with her score colour. */
export function Face({ p, x, y, ring, r = 12 }: { p: LabPlayer; x: number; y: number; ring: string; r?: number }) {
  return (
    <g transform={`translate(${x},${y})`} className="pointer-events-none">
      <circle r={r + 2.5} fill="#131312" />
      <circle r={r} fill="#1C1C1B" stroke={ring} strokeWidth={2} />
      {!p.photoUrl && (
        <text y={3.5} textAnchor="middle" className="fill-[#B5B5B0] font-mono text-[10px] font-bold">
          {p.name.replace(/^\S+\s+/, "").slice(0, 2).toUpperCase()}
        </text>
      )}
      {p.photoUrl && (
        <foreignObject x={-r + 1} y={-r + 1} width={r * 2 - 2} height={r * 2 - 2}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.photoUrl} alt="" className="mono-photo h-full w-full rounded-full" />
        </foreignObject>
      )}
    </g>
  );
}

// ── Tooltip ───────────────────────────────────────────────────────────────────────────────────────
/** Box that follows the pointer and stays inside the chart. */
export function TipBox({ x, y, width, children, w = 250 }: { x: number; y: number; width: number; children: React.ReactNode; w?: number }) {
  const left = x + 18 + w > width ? Math.max(0, x - 18 - w) : x + 18;
  return (
    <div className="sp-fade-in pointer-events-none absolute z-20 rounded-[3px] border border-[#3A3A38] bg-[#161615] p-3 shadow-[0_18px_40px_rgba(0,0,0,.6)]" style={{ left, top: y, width: w, transform: "translateY(-30%)" }}>
      {children}
    </div>
  );
}

/** Who she is and where she stands in each metric of the chart. */
export function PlayerTip({ p, keys, pcts }: { p: LabPlayer; keys: string[]; pcts: Pcts }) {
  const shown = Array.from(new Set(keys.filter((k) => k && k !== "none" && k !== "@ovr")));
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <Avatar url={p.photoUrl} size={38} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-[var(--text)]">{p.name}</div>
          <div className="truncate font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{p.teamName}</div>
          <div className="truncate font-mono text-[10.5px] uppercase text-[var(--text-dim)]">
            {[p.compName, p.age != null ? `${p.age} y` : null, `${Math.round(p.minutes)}'`].filter(Boolean).join(" · ")}
          </div>
        </div>
        {p.ovr != null && (
          <span className="font-num text-[17px]" style={{ color: scoreColor(p.ovr, 100) }}>
            {p.ovrText}
          </span>
        )}
      </div>
      {!!shown.length && (
        <div className="mt-2.5 space-y-2 border-t border-[var(--rule-strong)] pt-2.5">
          {shown.map((k) => {
            const pct = pcts.get(p.id)?.[k];
            return (
              <div key={k}>
                <div className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="truncate text-[var(--text-muted)]">{metricOf(k).short}</span>
                  <span className="whitespace-nowrap font-semibold text-[var(--text)]">
                    {fmtMetric(k, p.v[k])}
                    {pct != null && <span className="ml-1.5 font-mono text-[10.5px] font-normal text-[var(--text-muted)]">P{pct}</span>}
                  </span>
                </div>
                {pct != null && (
                  <div className="mt-1 h-[3px] rounded-full bg-[#2A2A28]">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: scoreColor(pct, 100) }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Small controls ────────────────────────────────────────────────────────────────────────────────
/** Dropdown with a short list of options. */
export function OptionPick<T extends string | number>({ label, value, options, onChange, width = 220 }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; width?: number }) {
  return (
    <Dropdown label={label} value={options.find((o) => o.id === value)?.label || String(value)} pill={false} width={width}>
      {(close) => (
        <div>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                onChange(o.id);
                close();
              }}
              className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${o.id === value ? "bg-[var(--hi)] text-[var(--text)]" : "text-[var(--text-muted)]"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  );
}

export const Empty = () => <p className="py-24 text-center text-[13px] text-[var(--text-muted)]">No player passes the filters. Loosen one, or press Reset.</p>;

/** Text with a halo of the panel colour, readable over the dots. */
export const HALO: React.CSSProperties = { paintOrder: "stroke", stroke: "#131312", strokeWidth: 4, strokeLinejoin: "round" };
