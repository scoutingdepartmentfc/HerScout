"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { mono } from "../controls";
import { LabPlayer, fmtMetric, mean, metricOf } from "../labData";
import { useLab } from "../labState";
import type { RolePreset } from "../rolePresets";
import { ChartProps, Dot, DotCanvas, Empty, Face, HALO, PlayerTip, ScoringLegend, TipBox, colourOf, colourValue, crowdScale, domain, dotAlpha, placeLabels, ticks, useNearest, useWidth } from "./shared";
import { TopList, rankPlayers } from "./TopList";

const PAD = { l: 52, r: 40, t: 40, b: 34 };
const BINS = 48;

export function Scatter({ pool, passing, pcts, s, full, preset, tray, onToggle, watched }: ChartProps & { preset?: RolePreset }) {
  const { display } = useLab();
  const [box, W] = useWidth();
  const H = full ? Math.max(480, (typeof window === "undefined" ? 900 : window.innerHeight) - 190) : Math.round(Math.min(640, Math.max(400, W * 0.5)));
  const [zoom, setZoom] = useState<{ axes: string; x: [number, number]; y: [number, number] } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number; select: boolean } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  // A zoom belongs to its two metrics: with other axes it would show an empty area
  const axes = `${s.x}|${s.y}`;
  const z = zoom?.axes === axes ? zoom : null;

  const has = useCallback((p: LabPlayer) => p.v[s.x] != null && p.v[s.y] != null, [s.x, s.y]);
  const pts = useMemo(() => pool.filter(has), [pool, has]);
  const ins = useMemo(() => passing.filter(has), [passing, has]);
  const { ranked, ax, ay } = useMemo(
    () => ({
      ranked: rankPlayers(ins, [s.x, s.y], pcts),
      ax: mean(ins.map((p) => p.v[s.x] as number)),
      ay: mean(ins.map((p) => p.v[s.y] as number)),
    }),
    [ins, pcts, s.x, s.y]
  );

  const base = useMemo(() => {
    // Axes fit the filtered players; with few of them, everybody in the position
    const of = ins.length >= 30 ? ins : pts;
    // The extremes are left out, but never the players the chart is naming
    const named = [...ranked.slice(0, 12), ...ins.filter((p) => tray.includes(p.id))];
    const fit = (k: string): [number, number] => {
      const d = domain(of.map((p) => p.v[k] as number));
      const pad = (d[1] - d[0]) * 0.09;
      const v = named.map((p) => p.v[k] as number);
      return [Math.min(d[0], ...v.map((x) => x - pad)), Math.max(d[1], ...v.map((x) => x + pad))];
    };
    return { x: fit(s.x), y: fit(s.y) };
  }, [ins, pts, ranked, tray, s.x, s.y]);
  const dx = z?.x || base.x;
  const dy = z?.y || base.y;
  const pw = Math.max(1, W - PAD.l - PAD.r);
  const ph = H - PAD.t - PAD.b;
  const sx = (v: number) => PAD.l + ((v - dx[0]) / (dx[1] - dx[0])) * pw;
  const sy = (v: number) => H - PAD.b - ((v - dy[0]) / (dy[1] - dy[0])) * ph;
  const ix = (px: number) => dx[0] + ((px - PAD.l) / pw) * (dx[1] - dx[0]);
  const iy = (py: number) => dy[0] + ((H - PAD.b - py) / ph) * (dy[1] - dy[0]);

  const { dots, spots } = useMemo(() => {
    const inside = new Set(ins.map((p) => p.id));
    const k = crowdScale(ins.length);
    let sMin = 0;
    let sMax = 1;
    if (s.size !== "none")
      for (const p of ins) {
        const v = p.v[s.size];
        if (v == null) continue;
        if (v < sMin) sMin = v;
        if (v > sMax) sMax = v;
      }
    const radius = (p: LabPlayer) => {
      if (s.size === "none") return 5 * k;
      const v = p.v[s.size];
      return v == null ? 3 * k : (3 + 6 * Math.sqrt((v - sMin) / (sMax - sMin || 1))) * k;
    };
    const grey: Dot[] = pts.filter((p) => !inside.has(p.id)).map((p) => ({ x: sx(p.v[s.x] as number), y: sy(p.v[s.y] as number), r: 1.8, fill: "#3A3A38", alpha: 0.55 }));
    // Best last, so they are painted on top
    const col = ins
      .map((p) => ({ p, c: colourValue(p, s.colour, pcts) }))
      .sort((a, b) => (a.c ?? -1) - (b.c ?? -1))
      .map(({ p, c }) => ({ p, x: sx(p.v[s.x] as number), y: sy(p.v[s.y] as number), r: radius(p), fill: colourOf(p, s.colour, pcts), alpha: dotAlpha(c, ins.length) }));
    return { dots: [...grey, ...col], spots: col };
  }, [pts, ins, s.x, s.y, s.size, s.colour, pcts, W, H, dx[0], dx[1], dy[0], dy[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const nearest = useNearest(spots);
  const spotBy = useMemo(() => new Map(spots.map((q) => [q.p.id, q])), [spots]);
  const hover = hoverId ? spotBy.get(hoverId) || null : null;
  const inPlot = (q: { x: number; y: number }) => q.x >= PAD.l && q.x <= W - PAD.r && q.y >= PAD.t && q.y <= H - PAD.b;

  const marked = useMemo(() => {
    const ids = [...tray, ...ranked.slice(0, 12).map((p) => p.id)].filter((id, i, a) => a.indexOf(id) === i);
    const c = ids.map((id) => spotBy.get(id)).filter((q): q is NonNullable<typeof q> => !!q);
    const text = (p: LabPlayer) => p.name.length * 7.4 + (display.overall && p.ovr != null ? p.ovrText.length * 8 + 6 : 0);
    return placeLabels(c.map((q) => ({ p: q.p, x: q.x, y: q.y, must: tray.includes(q.p.id) })), { x0: PAD.l, x1: W - PAD.r, y0: PAD.t + 22, y1: H - PAD.b - 22 }, text);
  }, [tray, ranked, spotBy, display.overall, W, H]);

  // How the filtered players spread along each axis, outside the plot
  const marg = useMemo(() => {
    const bx = new Array(BINS).fill(0);
    const by = new Array(BINS).fill(0);
    for (const q of spots) {
      if (q.x < PAD.l || q.x > W - PAD.r || q.y < PAD.t || q.y > H - PAD.b) continue;
      bx[Math.min(BINS - 1, Math.floor(((q.x - PAD.l) / pw) * BINS))]++;
      by[Math.min(BINS - 1, Math.floor(((q.y - PAD.t) / ph) * BINS))]++;
    }
    return { bx, by, mx: Math.max(1, ...bx), my: Math.max(1, ...by) };
  }, [spots, W, H, pw, ph]);

  const at = (e: React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onUp = () => {
    if (!drag) return;
    const [x0, x1] = [Math.max(PAD.l, Math.min(drag.x0, drag.x1)), Math.min(W - PAD.r, Math.max(drag.x0, drag.x1))];
    const [y0, y1] = [Math.max(PAD.t, Math.min(drag.y0, drag.y1)), Math.min(H - PAD.b, Math.max(drag.y0, drag.y1))];
    if (x1 - x0 > 12 && y1 - y0 > 12) {
      if (drag.select) setSelected(spots.filter((q) => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1).map((q) => q.p.id));
      else setZoom({ axes, x: [ix(x0), ix(x1)], y: [iy(y1), iy(y0)] });
    } else if (Math.abs(drag.x1 - drag.x0) < 4 && Math.abs(drag.y1 - drag.y0) < 4) {
      const q = nearest(drag.x1, drag.y1);
      if (q && inPlot(q)) onToggle(q.p.id);
    }
    setDrag(null);
  };

  const q = preset?.q || [`${metricOf(s.y).short} first`, "Above average in both", "Below average", `${metricOf(s.x).short} first`];
  const listRows = useMemo(() => {
    if (!selected.length) return ranked;
    const set = new Set(selected);
    return ranked.filter((p) => set.has(p.id));
  }, [selected, ranked]);
  const ring = [...tray, ...selected.slice(0, 200)].map((id) => spotBy.get(id)).filter((d): d is NonNullable<typeof d> => !!d && inPlot(d));
  const stars = watched ? spots.filter((d) => watched.has(d.p.id) && inPlot(d)) : [];

  return (
    <div className="mt-4 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <div className="flex items-center justify-between font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
          <span>↑ {metricOf(s.y).short}</span>
          <span className="flex items-center gap-3">
            {z && (
              <button type="button" onClick={() => setZoom(null)} className="uppercase text-[var(--text)] underline decoration-dotted">
                Reset zoom
              </button>
            )}
            {metricOf(s.x).short} →
          </span>
        </div>
        <div ref={box} className="relative mt-1" style={{ height: H }}>
          {!!W && (
            <>
              <svg width={W} height={H} className="absolute left-0 top-0" aria-hidden="true">
                {/* Better than average in both: the corner to look at */}
                {s.lines === "avg" && ax != null && ay != null && (
                  <rect
                    x={Math.min(W - PAD.r, Math.max(PAD.l, sx(ax)))}
                    y={PAD.t}
                    width={Math.max(0, W - PAD.r - Math.max(PAD.l, sx(ax)))}
                    height={Math.max(0, Math.min(H - PAD.b, sy(ay)) - PAD.t)}
                    fill="#EDEBE6"
                    fillOpacity={0.025}
                  />
                )}
                {ticks(dx, Math.max(3, Math.round(pw / 130))).map((t) => (
                  <g key={`x${t}`}>
                    <line x1={sx(t)} x2={sx(t)} y1={PAD.t} y2={H - PAD.b} stroke="#1E1E1C" />
                    <text x={sx(t)} y={H - 12} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
                      {fmtMetric(s.x, t)}
                    </text>
                  </g>
                ))}
                {ticks(dy, 6).map((t) => (
                  <g key={`y${t}`}>
                    <line x1={PAD.l} x2={W - PAD.r} y1={sy(t)} y2={sy(t)} stroke="#1E1E1C" />
                    <text x={PAD.l - 8} y={sy(t) + 4} textAnchor="end" className="fill-[#8A8A86] font-mono text-[12px]">
                      {fmtMetric(s.y, t)}
                    </text>
                  </g>
                ))}
                {marg.bx.map((n, i) => {
                  const h = n ? Math.max(1.5, (n / marg.mx) * 28) : 0;
                  return <rect key={`mx${i}`} x={PAD.l + (i * pw) / BINS + 1} y={PAD.t - 6 - h} width={pw / BINS - 2} height={h} rx={1} fill="#4A4A47" />;
                })}
                {marg.by.map((n, i) => {
                  const w = n ? Math.max(1.5, (n / marg.my) * 28) : 0;
                  return <rect key={`my${i}`} x={W - PAD.r + 6} y={PAD.t + (i * ph) / BINS + 1} width={w} height={Math.max(1, ph / BINS - 2)} rx={1} fill="#4A4A47" />;
                })}
              </svg>
              <DotCanvas width={W} height={H} dots={dots} ring={ins.length < 800} clip={{ x: PAD.l, y: PAD.t, w: pw, h: ph }} />
              <svg
                ref={svg}
                width={W}
                height={H}
                className={`absolute left-0 top-0 select-none ${hover ? "cursor-pointer" : "cursor-crosshair"}`}
                onMouseDown={(e) => {
                  const a = at(e);
                  setDrag({ x0: a.x, y0: a.y, x1: a.x, y1: a.y, select: e.shiftKey });
                }}
                onMouseMove={(e) => {
                  const a = at(e);
                  if (drag) setDrag({ ...drag, x1: a.x, y1: a.y });
                  const n = nearest(a.x, a.y);
                  setHoverId(n && inPlot(n) ? n.p.id : null);
                }}
                onMouseUp={onUp}
                onMouseLeave={() => {
                  setDrag(null);
                  setHoverId(null);
                }}
              >
                {s.lines === "avg" && ax != null && ay != null && (
                  <g stroke="#8A8A86" strokeDasharray="6 4" strokeWidth={1.25} className="pointer-events-none">
                    {sx(ax) > PAD.l && sx(ax) < W - PAD.r && <line x1={sx(ax)} x2={sx(ax)} y1={PAD.t} y2={H - PAD.b} />}
                    {sy(ay) > PAD.t && sy(ay) < H - PAD.b && <line x1={PAD.l} x2={W - PAD.r} y1={sy(ay)} y2={sy(ay)} />}
                  </g>
                )}
                {s.lines === "avg" && (
                  <g className="pointer-events-none fill-[#B5B5B0] font-mono text-[11px] uppercase tracking-[0.06em]" style={HALO}>
                    <text x={PAD.l + 10} y={PAD.t + 16}>{q[0]}</text>
                    <text x={W - PAD.r - 10} y={PAD.t + 16} textAnchor="end">{q[1]} ↗</text>
                    <text x={PAD.l + 10} y={H - PAD.b - 9}>{q[2]}</text>
                    <text x={W - PAD.r - 10} y={H - PAD.b - 9} textAnchor="end">{q[3]}</text>
                  </g>
                )}
                {stars.map((d) => (
                  <circle key={`w${d.p.id}`} cx={d.x} cy={d.y} r={d.r + 3.5} fill="none" stroke="#B5B5B0" strokeDasharray="2 2" />
                ))}
                {ring.map((d) => (
                  <circle key={`r${d.p.id}`} cx={d.x} cy={d.y} r={d.r + 3} fill="none" stroke="var(--paper)" strokeWidth={1.5} />
                ))}
                {display.names && (
                  <>
                    {display.photos && marked.faces.map((f) => <Face key={`f${f.p.id}`} p={f.p} x={f.x} y={f.y} ring={colourOf(f.p, s.colour, pcts)} />)}
                    {marked.labels.map((l) => (
                      <text key={`l${l.p.id}`} x={l.tx} y={l.ty + 4.5} textAnchor={l.anchor} className="pointer-events-none fill-[var(--text)] text-[13px] font-semibold" style={HALO}>
                        {l.p.name}
                        {display.overall && l.p.ovr != null && (
                          <tspan dx={5} className="fill-[#B5B5B0]">
                            {l.p.ovrText}
                          </tspan>
                        )}
                      </text>
                    ))}
                  </>
                )}
                {hover && !drag && (
                  <g className="pointer-events-none">
                    <line x1={hover.x} x2={hover.x} y1={hover.y} y2={H - PAD.b} stroke="var(--paper)" strokeOpacity={0.35} />
                    <line x1={PAD.l} x2={hover.x} y1={hover.y} y2={hover.y} stroke="var(--paper)" strokeOpacity={0.35} />
                    <circle cx={hover.x} cy={hover.y} r={hover.r + 3} fill="none" stroke="var(--paper)" strokeWidth={2} />
                  </g>
                )}
                {drag && (
                  <rect
                    x={Math.min(drag.x0, drag.x1)}
                    y={Math.min(drag.y0, drag.y1)}
                    width={Math.abs(drag.x1 - drag.x0)}
                    height={Math.abs(drag.y1 - drag.y0)}
                    fill="rgba(237,235,230,0.06)"
                    stroke="#8A8A86"
                    strokeDasharray={drag.select ? "4 4" : undefined}
                  />
                )}
              </svg>
              {hover && !drag && (
                <TipBox x={hover.x} y={hover.y} width={W}>
                  <PlayerTip p={hover.p} keys={[s.x, s.y, s.colour]} pcts={pcts} />
                </TipBox>
              )}
              {!ins.length && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Empty />
                </div>
              )}
            </>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>Click a dot to compare · drag to zoom · shift + drag to select · grey = outside filters</p>
          <ScoringLegend label={s.colour === "@ovr" ? "Overall" : `${metricOf(s.colour).short} percentile`} />
        </div>
      </div>

      <TopList
        rows={listRows}
        title={selected.length ? `Selected · ${listRows.length}` : "Top matches"}
        onClearSel={selected.length ? () => setSelected([]) : undefined}
        cols={[s.x, s.y]}
        pcts={pcts}
        tray={tray}
        onToggle={onToggle}
        onHover={setHoverId}
        total={ins.length}
      />
    </div>
  );
}
