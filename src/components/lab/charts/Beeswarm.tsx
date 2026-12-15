"use client";

import React, { useMemo, useRef, useState } from "react";
import { mono } from "../controls";
import { LabPlayer, fmtMetric, metricOf } from "../labData";
import { useLab } from "../labState";
import { ChartProps, DotCanvas, Empty, Face, GROUP_LABEL, HALO, PlayerTip, ScoringLegend, TipBox, colourOf, colourValue, domain, dotAlpha, groupPlayers, quantile, ticks, useNearest, useWidth } from "./shared";

const L = 210;
const RIGHT = 84;
const TOP = 30;

/** Each player is a dot on her group's row; wide = many players there. Band = the middle half, line = median. */
export function Beeswarm({ passing, pcts, s, tray, onToggle, watched }: ChartProps) {
  const { display, setFilters } = useLab();
  const [box, W] = useWidth();
  const area = useRef<HTMLDivElement>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const metric = s.x;
  const invert = !!metricOf(metric).invert;

  const pts = useMemo(() => passing.filter((p) => p.v[metric] != null), [passing, metric]);
  const rows = useMemo(() => {
    const rs = groupPlayers(pts, s.beeBy, 3)
      .slice(0, s.beeRows)
      .map((g) => {
        const vals = g.players.map((p) => p.v[metric] as number).sort((a, b) => a - b);
        return { g, med: quantile(vals, 0.5), q1: quantile(vals, 0.25), q3: quantile(vals, 0.75) };
      });
    return s.beeOrder === "median" ? rs.sort((a, b) => (invert ? a.med - b.med : b.med - a.med)) : rs;
  }, [pts, s.beeBy, s.beeRows, s.beeOrder, metric, invert]);
  const d = useMemo(() => domain(rows.flatMap((r) => r.g.players.map((p) => p.v[metric] as number))), [rows, metric]);
  const pw = Math.max(1, W - L - RIGHT);
  const sx = (v: number) => L + Math.min(1, Math.max(0, (v - d[0]) / (d[1] - d[0] || 1))) * pw;

  const RH = (display.density === "compact" ? 56 : 74) + (rows.length <= 4 ? 34 : 0);
  const H = TOP + rows.length * RH + 8;

  const { dots, best } = useMemo(() => {
    // Most values come rounded (0.01). Players who share one spread evenly over that rounding step instead of piling
    // up in a stick: nobody moves more than half of it.
    const vals = rows.flatMap((r) => r.g.players.map((p) => p.v[metric] as number));
    const round = [1, 0.1, 0.01].find((u) => vals.filter((v) => Math.abs(v / u - Math.round(v / u)) < 1e-6).length >= vals.length * 0.5) || 0;
    const out: { p: LabPlayer; x: number; y: number; r: number; fill: string; alpha: number }[] = [];
    const lead: { p: LabPlayer; x: number; y: number }[] = [];
    rows.forEach(({ g }, ri) => {
      const mid = TOP + ri * RH + RH / 2;
      const n = g.players.length;
      const R = n > 900 ? 1.9 : n > 350 ? 2.5 : n > 120 ? 3.2 : 4;
      const step = R * 2 + 0.8;
      // One column per dot width; each column grows from the middle, highest score nearest to it
      const same = new Map<number, LabPlayer[]>();
      for (const p of g.players) {
        const v = p.v[metric] as number;
        const l = same.get(v);
        if (l) l.push(p);
        else same.set(v, [p]);
      }
      const colsOf = new Map<number, LabPlayer[]>();
      same.forEach((ps, v) => {
        const onStep = round > 0 && Math.abs(v / round - Math.round(v / round)) < 1e-6;
        ps.forEach((p, k) => {
          const c = Math.round((sx(onStep ? v + ((k + 0.5) / ps.length - 0.5) * round : v) - L) / step);
          const col = colsOf.get(c);
          if (col) col.push(p);
          else colsOf.set(c, [p]);
        });
      });
      let tallest = 1;
      colsOf.forEach((c) => (tallest = Math.max(tallest, c.length)));
      // Rows with many players are squeezed to fit, all at the same rate, so the shape stays true
      const gap = Math.min(step, (RH - 12 - R * 2) / Math.max(1, tallest - 1));
      colsOf.forEach((ps, c) => {
        const x = L + c * step;
        ps.sort((a, b) => (colourValue(b, s.colour, pcts) ?? -1) - (colourValue(a, s.colour, pcts) ?? -1));
        ps.forEach((p, k) => {
          const y = mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * gap;
          out.push({ p, x, y, r: R, fill: colourOf(p, s.colour, pcts), alpha: dotAlpha(colourValue(p, s.colour, pcts), Math.max(1800, n * 6)) });
        });
      });
      const first = [...g.players].sort((a, b) => (invert ? 1 : -1) * ((a.v[metric] as number) - (b.v[metric] as number)))[0];
      const spot = out.find((o) => o.p === first);
      if (spot) lead.push(spot);
    });
    out.sort((a, b) => (colourValue(a.p, s.colour, pcts) ?? -1) - (colourValue(b.p, s.colour, pcts) ?? -1));
    return { dots: out, best: lead };
  }, [rows, RH, W, d, metric, s.colour, pcts, invert]); // eslint-disable-line react-hooks/exhaustive-deps
  const nearest = useNearest(dots, 14);
  const by = useMemo(() => new Map(dots.map((o) => [o.p.id, o])), [dots]);
  const hover = hoverId ? by.get(hoverId) || null : null;
  const faces = [...best.filter((b) => !tray.includes(b.p.id)), ...tray.map((id) => by.get(id)).filter((o): o is NonNullable<typeof o> => !!o)];

  const at = (e: React.MouseEvent) => {
    const r = area.current!.getBoundingClientRect();
    return nearest(e.clientX - r.left, e.clientY - r.top);
  };

  if (!rows.length) return <Empty />;
  return (
    <div className="mt-4">
      <div ref={box}>
        {!!W && (
          <div
            ref={area}
            className={`relative ${hover ? "cursor-pointer" : ""}`}
            style={{ height: H }}
            onMouseMove={(e) => setHoverId(at(e)?.p.id || null)}
            onMouseLeave={() => setHoverId(null)}
            onClick={(e) => {
              const o = at(e);
              if (o) onToggle(o.p.id);
            }}
          >
            <svg width={W} height={H} className="absolute left-0 top-0" aria-hidden="true">
              {ticks(d, Math.max(3, Math.round(pw / 130))).map((t) => (
                <g key={t}>
                  <line x1={sx(t)} x2={sx(t)} y1={TOP} y2={H - 8} stroke="#1E1E1C" />
                  <text x={sx(t)} y={16} textAnchor="middle" className="fill-[#8A8A86] font-mono text-[12px]">
                    {fmtMetric(metric, t)}
                  </text>
                </g>
              ))}
              <text x={W} y={16} textAnchor="end" className="fill-[#5A5A57] font-mono text-[10.5px] uppercase">
                Median
              </text>
              {rows.map((r, i) => {
                const y = TOP + i * RH;
                return (
                  <g key={r.g.id}>
                    <line x1={0} x2={W} y1={y + RH} y2={y + RH} stroke="#1E1E1C" />
                    <rect x={sx(r.q1)} y={y + 5} width={Math.max(2, sx(r.q3) - sx(r.q1))} height={RH - 10} rx={4} fill="#EDEBE6" fillOpacity={0.05} />
                    <text x={W} y={y + RH / 2 + 5} textAnchor="end" className="fill-[var(--text)] font-num text-[14px]">
                      {fmtMetric(metric, r.med)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <DotCanvas width={W} height={H} dots={dots} />
            <svg width={W} height={H} className="pointer-events-none absolute left-0 top-0" aria-hidden="true">
              {rows.map((r, i) => (
                <line key={r.g.id} x1={sx(r.med)} x2={sx(r.med)} y1={TOP + i * RH + 5} y2={TOP + (i + 1) * RH - 5} stroke="var(--paper)" strokeWidth={2} />
              ))}
              {watched && dots.filter((o) => watched.has(o.p.id)).map((o) => <circle key={`w${o.p.id}`} cx={o.x} cy={o.y} r={o.r + 3} fill="none" stroke="#B5B5B0" strokeDasharray="2 2" />)}
              {display.photos && faces.map((o) => <Face key={`f${o.p.id}`} p={o.p} x={o.x} y={o.y} ring={tray.includes(o.p.id) ? "var(--paper)" : colourOf(o.p, s.colour, pcts)} r={11} />)}
              {display.names &&
                faces.map((o) => {
                  const left = o.x > L + pw - 130;
                  return (
                    <text key={`n${o.p.id}`} x={left ? o.x - 18 : o.x + 18} y={o.y - 12 < TOP ? o.y + 20 : o.y - 10} textAnchor={left ? "end" : "start"} className="fill-[var(--text)] text-[12px] font-semibold" style={HALO}>
                      {o.p.name}
                    </text>
                  );
                })}
              {hover && <circle cx={hover.x} cy={hover.y} r={hover.r + 3.5} fill="none" stroke="var(--paper)" strokeWidth={2} />}
            </svg>
            {rows.map((r, i) => (
              <button
                key={r.g.id}
                type="button"
                title={`Show only ${r.g.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setFilters((f) => ({ ...f, ...r.g.filter }));
                }}
                className="absolute left-0 flex flex-col justify-center pr-3 text-left hover:text-white"
                style={{ top: TOP + i * RH, height: RH, width: L - 14 }}
              >
                <span className="flex w-full items-center gap-2">
                  {r.g.icon}
                  <span className="truncate text-[13.5px] font-semibold">{r.g.label}</span>
                </span>
                <span className="mt-1 font-mono text-[10.5px] uppercase text-[var(--text-dim)]">{r.g.players.length.toLocaleString("en-GB")} players</span>
              </button>
            ))}
            {hover && (
              <TipBox x={hover.x} y={hover.y} width={W}>
                <PlayerTip p={hover.p} keys={[metric, s.colour]} pcts={pcts} />
              </TipBox>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>
          Line = median · band = middle half · face = best of each row · click a dot to compare, a {GROUP_LABEL[s.beeBy].toLowerCase()} to filter
        </p>
        <ScoringLegend label={s.colour === "@ovr" ? "Overall" : `${metricOf(s.colour).short} percentile`} />
      </div>
    </div>
  );
}
