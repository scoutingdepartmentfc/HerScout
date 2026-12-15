"use client";

import React, { useMemo, useState } from "react";
import { scoreColor } from "@/lib/scorePalette";
import { mono } from "../controls";
import { LabPlayer, POSITION_GROUPS, fmtMetric, mean, metricOf } from "../labData";
import { useLab } from "../labState";
import { ChartProps, Empty, Face, GROUP_LABEL, HALO, ScoringLegend, TipBox, colourOf, domain, groupPlayers, placeLabels, ticks, useWidth } from "./shared";
import { TopList, rankPlayers } from "./TopList";

export function Heatmap(props: ChartProps) {
  return props.s.heatMode === "matrix" ? <Matrix {...props} /> : <Density {...props} />;
}

const PAD = { l: 52, r: 8, t: 8, b: 34 };
const CELL = 30;

/** How many players fall on each square of X × Y (or how good they are). Click a square to list them. */
function Density({ passing, pcts, s, full, tray, onToggle }: ChartProps) {
  const { display } = useLab();
  const [box, W] = useWidth();
  const H = full ? Math.max(480, (typeof window === "undefined" ? 900 : window.innerHeight) - 190) : Math.round(Math.min(620, Math.max(400, W * 0.48)));
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<{ axes: string; cell: string } | null>(null);
  const axes = `${s.x}|${s.y}`;

  const pts = useMemo(() => passing.filter((p) => p.v[s.x] != null && p.v[s.y] != null), [passing, s.x, s.y]);
  const dx = useMemo(() => domain(pts.map((p) => p.v[s.x] as number)), [pts, s.x]);
  const dy = useMemo(() => domain(pts.map((p) => p.v[s.y] as number)), [pts, s.y]);
  const pw = Math.max(1, W - PAD.l - PAD.r);
  const ph = H - PAD.t - PAD.b;
  const NX = Math.max(8, Math.round(pw / CELL));
  const NY = Math.max(6, Math.round(ph / CELL));
  const cw = pw / NX;
  const ch = ph / NY;
  const sx = (v: number) => PAD.l + ((v - dx[0]) / (dx[1] - dx[0])) * pw;
  const sy = (v: number) => H - PAD.b - ((v - dy[0]) / (dy[1] - dy[0])) * ph;

  const { cells, top } = useMemo(() => {
    const m = new Map<string, { i: number; j: number; players: LabPlayer[]; score: number | null }>();
    const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
    for (const p of pts) {
      const i = clamp(Math.floor((((p.v[s.x] as number) - dx[0]) / (dx[1] - dx[0] || 1)) * NX), NX);
      const j = clamp(Math.floor((((p.v[s.y] as number) - dy[0]) / (dy[1] - dy[0] || 1)) * NY), NY);
      const k = `${i}:${j}`;
      const c = m.get(k);
      if (c) c.players.push(p);
      else m.set(k, { i, j, players: [p], score: null });
    }
    let t = 1;
    m.forEach((c) => {
      t = Math.max(t, c.players.length);
      c.players.sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0));
      c.score = mean(c.players.map((p) => p.ovr).filter((v): v is number => v != null));
    });
    return { cells: m, top: t };
  }, [pts, s.x, s.y, dx, dy, NX, NY]);

  const ranked = useMemo(() => rankPlayers(pts, [s.x, s.y], pcts), [pts, pcts, s.x, s.y]);
  const ax = mean(pts.map((p) => p.v[s.x] as number));
  const ay = mean(pts.map((p) => p.v[s.y] as number));
  const pin = pinned?.axes === axes ? cells.get(pinned.cell) : undefined;
  const hot = hover ? cells.get(hover) : undefined;
  const score = s.heatFill === "score";
  const fill = (c: { players: LabPlayer[]; score: number | null }) =>
    score ? { fill: scoreColor(c.score, 100), fillOpacity: ((c.score ?? 0) < 60 ? 0.34 : 0.9) * (c.players.length < 3 ? 0.5 : 1) } : { fill: "var(--paper)", fillOpacity: 0.1 + 0.85 * Math.pow(c.players.length / top, 0.4) };
  const marks = placeLabels(
    pts.filter((p) => tray.includes(p.id)).map((p) => ({ p, x: Math.min(W - PAD.r, sx(p.v[s.x] as number)), y: Math.max(PAD.t, sy(p.v[s.y] as number)), must: true })),
    { x0: PAD.l, x1: W - PAD.r, y0: PAD.t, y1: H - PAD.b },
    (p) => p.name.length * 7.4
  );
  const range = (k: string, d: [number, number], i: number, n: number) => `${fmtMetric(k, d[0] + ((d[1] - d[0]) * i) / n)} – ${fmtMetric(k, d[0] + ((d[1] - d[0]) * (i + 1)) / n)}`;

  if (!pts.length) return <Empty />;
  return (
    <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <div className="flex justify-between font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
          <span>↑ {metricOf(s.y).short}</span>
          <span>{metricOf(s.x).short} →</span>
        </div>
        <div ref={box} className="relative mt-1" style={{ height: H }}>
          {!!W && (
            <svg width={W} height={H} className="absolute left-0 top-0" onMouseLeave={() => setHover(null)}>
              <rect x={PAD.l} y={PAD.t} width={pw} height={ph} fill="#0F0F0E" />
              {Array.from(cells.entries()).map(([k, c]) => {
                const on = pin === c;
                return (
                  <rect
                    key={k}
                    x={PAD.l + c.i * cw + 1}
                    y={H - PAD.b - (c.j + 1) * ch + 1}
                    width={cw - 2}
                    height={ch - 2}
                    rx={3}
                    {...fill(c)}
                    stroke={on || hover === k ? "var(--paper)" : "none"}
                    strokeWidth={on ? 2.5 : 1.5}
                    className="cursor-pointer transition-[fill-opacity] duration-300"
                    onMouseEnter={() => setHover(k)}
                    onClick={() => setPinned(on ? null : { axes, cell: k })}
                  />
                );
              })}
              {s.lines === "avg" && ax != null && ay != null && (
                <g stroke="#8A8A86" strokeDasharray="6 4" strokeWidth={1.25} className="pointer-events-none">
                  <line x1={sx(ax)} x2={sx(ax)} y1={PAD.t} y2={H - PAD.b} />
                  <line x1={PAD.l} x2={W - PAD.r} y1={sy(ay)} y2={sy(ay)} />
                </g>
              )}
              {ticks(dx, Math.max(3, Math.round(pw / 130))).map((t) => (
                <text key={`x${t}`} x={sx(t)} y={H - 12} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
                  {fmtMetric(s.x, t)}
                </text>
              ))}
              {ticks(dy, 6).map((t) => (
                <text key={`y${t}`} x={PAD.l - 8} y={sy(t) + 4} textAnchor="end" className="fill-[#8A8A86] font-mono text-[12px]">
                  {fmtMetric(s.y, t)}
                </text>
              ))}
              {marks.faces.map((f) => (
                <Face key={f.p.id} p={f.p} x={f.x} y={f.y} ring={colourOf(f.p, "@ovr", pcts)} />
              ))}
              {display.names &&
                marks.labels.map((l) => (
                  <text key={`l${l.p.id}`} x={l.tx} y={l.ty + 4.5} textAnchor={l.anchor} className="pointer-events-none fill-[var(--text)] text-[13px] font-semibold" style={HALO}>
                    {l.p.name}
                  </text>
                ))}
            </svg>
          )}
          {hot && (
            <TipBox x={PAD.l + (hot.i + 1) * cw - 10} y={H - PAD.b - (hot.j + 0.5) * ch} width={W} w={240}>
              <div className="flex items-baseline justify-between">
                <span className="text-[14px] font-semibold">
                  {hot.players.length} player{hot.players.length === 1 ? "" : "s"}
                </span>
                {hot.score != null && (
                  <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                    avg <span style={{ color: scoreColor(hot.score, 100) }}>{Math.round(hot.score)}</span>
                  </span>
                )}
              </div>
              <div className="mt-1 space-y-0.5 text-[12px] text-[var(--text-muted)]">
                <div>{metricOf(s.x).short}: {range(s.x, dx, hot.i, NX)}</div>
                <div>{metricOf(s.y).short}: {range(s.y, dy, hot.j, NY)}</div>
              </div>
              <div className="mt-2 space-y-1 border-t border-[var(--rule-strong)] pt-2">
                {hot.players.slice(0, 3).map((p) => (
                  <div key={p.id} className="flex justify-between gap-2 text-[12.5px]">
                    <span className="truncate">{p.name}</span>
                    <span className="font-num text-[11.5px]" style={{ color: scoreColor(p.ovr, 100) }}>{p.ovrText}</span>
                  </div>
                ))}
              </div>
            </TipBox>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>Click a square to list its players · faces = compare tray</p>
          {score ? <ScoringLegend label="Average overall" /> : <Ramp from="1" to={`${top} players`} />}
        </div>
      </div>
      <TopList
        rows={pin ? pin.players : ranked}
        title={pin ? `Square · ${pin.players.length}` : "Top matches"}
        onClearSel={pin ? () => setPinned(null) : undefined}
        cols={[s.x, s.y]}
        pcts={pcts}
        tray={tray}
        onToggle={onToggle}
        total={pts.length}
      />
    </div>
  );
}

function Ramp({ from, to }: { from: string; to: string }) {
  return (
    <span className={`${mono} flex items-center gap-2 text-[11px] text-[var(--text-muted)]`}>
      {from}
      <span className="flex gap-[2px]">
        {[0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95].map((o) => (
          <span key={o} className="h-2.5 w-4 rounded-[2px] bg-[var(--paper)]" style={{ opacity: o }} />
        ))}
      </span>
      {to}
    </span>
  );
}

/** One metric, group × position: where the good ones are. Colour = average percentile, so positions compare. */
function Matrix({ passing, pcts, s, tray, onToggle }: ChartProps) {
  const { display, filters, setFilters } = useLab();
  const [picked, setPicked] = useState<{ row: string; col: string } | null>(null);
  const metric = s.x;
  const by = s.heatRows;
  const valued = useMemo(() => passing.filter((p) => p.v[metric] != null), [passing, metric]);
  const cols = useMemo(() => POSITION_GROUPS.filter((g) => valued.some((p) => p.grupo === g.id)), [valued]);
  const { rows, lo, hi } = useMemo(() => {
    const score = (p: LabPlayer) => (metric === "@ovr" ? p.ovr : pcts.get(p.id)?.[metric] ?? null);
    const rs = groupPlayers(valued, by, 5)
      .slice(0, 16)
      .map((g) => ({
        g,
        cells: cols.map((c) => {
          const ps = g.players.filter((p) => p.grupo === c.id);
          const sc = ps.map(score).filter((x): x is number => x != null);
          return { n: ps.length, avg: mean(ps.map((p) => p.v[metric] as number)), score: mean(sc) };
        }),
      }));
    // Cells with 1–2 players are shown faded and do not stretch the scale
    const all = rs.flatMap((r) => r.cells.filter((c) => c.n >= 3 && c.score != null).map((c) => c.score as number));
    return { rows: rs, lo: Math.min(...all, 100), hi: Math.max(...all, 0) };
  }, [valued, by, cols, metric, pcts]);

  const list = useMemo(() => {
    const g = picked && rows.find((r) => r.g.id === picked.row)?.g;
    const ps = g ? g.players.filter((p) => p.grupo === picked!.col) : valued;
    return rankPlayers(ps, [metric], pcts);
  }, [picked, rows, valued, metric, pcts]);
  const pickedRow = picked && rows.find((r) => r.g.id === picked.row);

  if (!rows.length) return <Empty />;
  const grid = { gridTemplateColumns: `minmax(130px, 220px) repeat(${cols.length}, minmax(52px, 1fr))` };
  return (
    <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <div className="overflow-x-auto">
          <div className="min-w-[520px]">
            <div className="grid gap-[2px] pb-2 font-mono text-[11px] uppercase text-[var(--text-muted)]" style={grid}>
              <span>{GROUP_LABEL[by]}</span>
              {cols.map((c) => (
                <span key={c.id} className="text-center" title={c.label}>
                  {c.code}
                </span>
              ))}
            </div>
            {rows.map(({ g, cells }) => (
              <div key={g.id} className="grid gap-[2px] pb-[2px]" style={grid}>
                <button type="button" onClick={() => setFilters({ ...filters, ...g.filter })} title={`Show only ${g.label}`} className="flex min-w-0 items-center gap-2 pr-3 text-left hover:text-white">
                  {g.icon}
                  <span className="truncate text-[13.5px] font-semibold">{g.label}</span>
                  <span className="ml-auto font-mono text-[11px] text-[var(--text-dim)]">{g.players.length}</span>
                </button>
                {cells.map((c, i) => {
                  const t = c.score == null ? 0 : Math.min(1, Math.max(0, (c.score - lo) / (hi - lo || 1)));
                  const few = c.n < 3;
                  const o = few ? 0.05 : 0.08 + 0.84 * t;
                  const on = picked?.row === g.id && picked.col === cols[i].id;
                  return (
                    <button
                      key={cols[i].id}
                      type="button"
                      disabled={!c.n}
                      onClick={() => setPicked(on ? null : { row: g.id, col: cols[i].id })}
                      title={c.n ? `${g.label} · ${cols[i].label}: ${c.n} players, average percentile ${Math.round(c.score ?? 0)}` : "No players"}
                      className={`flex h-[42px] flex-col items-center justify-center rounded-[3px] leading-none transition-transform enabled:hover:scale-[1.04] ${on ? "outline outline-2 outline-offset-1 outline-[var(--paper)]" : ""}`}
                      style={{ background: c.n ? `rgba(237,235,230,${o})` : "#0F0F0E", color: o > 0.5 ? "var(--ink)" : few ? "var(--text-muted)" : "var(--text)" }}
                    >
                      <span className="font-num text-[13px]">{c.n ? (display.values ? fmtMetric(metric, c.avg) : `P${Math.round(c.score ?? 0)}`) : "·"}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>Number = average · click a square to list its players · faint = under 3 players</p>
          <Ramp from={`P${Math.round(lo)}`} to={`P${Math.round(hi)} average`} />
        </div>
      </div>
      <TopList
        rows={list}
        title={pickedRow ? `${pickedRow.g.label} · ${cols.find((c) => c.id === picked!.col)?.code} · ${list.length}` : "Best of all"}
        onClearSel={pickedRow ? () => setPicked(null) : undefined}
        cols={[metric]}
        pcts={pcts}
        tray={tray}
        onToggle={onToggle}
        total={valued.length}
      />
    </div>
  );
}
