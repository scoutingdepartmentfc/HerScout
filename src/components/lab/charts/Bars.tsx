"use client";

import React, { useMemo, useState } from "react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Avatar } from "@/components/watchlist/bits";
import { scoreColor, heatScaleStyle } from "@/lib/scorePalette";
import { mono } from "../controls";
import { LabPlayer, fmtMetric, mean, median, metricOf } from "../labData";
import { useLab } from "../labState";
import { TopList, rankPlayers } from "./TopList";
import { ChartProps, Empty, GROUP_LABEL, Group, ScoringLegend, colourValue, domain, groupPlayers } from "./shared";

interface Row {
  id: string;
  value: number;
  /** 0–100 score that colours the bar */
  score: number | null;
  p?: LabPlayer;
  g?: Group;
}

/** Ranking in bars: players, or the average of a league, club, country… */
export function Bars({ pool, passing, pcts, s, tray, onToggle, watched }: ChartProps) {
  const { display, setFilters } = useLab();
  const [focus, setFocus] = useState<string | null>(null);
  const metric = s.x;
  const m = metricOf(metric);
  const colour = s.colour;
  const byPlayer = s.barsBy === "players";
  const compact = display.density === "compact";
  /** Value that puts a row first */
  const sign = (m.invert ? -1 : 1) * (s.barsOrder === "best" ? -1 : 1);

  const valued = useMemo(() => passing.filter((p) => p.v[metric] != null), [passing, metric]);
  const all = useMemo<Row[]>(() => {
    const score = (p: LabPlayer) => colourValue(p, colour, pcts);
    const rows: Row[] =
      s.barsBy === "players"
        ? valued.map((p) => ({ id: p.id, value: p.v[metric] as number, score: score(p), p }))
        : groupPlayers(valued, s.barsBy, 3).map((g) => ({
            id: g.id,
            value: mean(g.players.map((p) => p.v[metric] as number)) as number,
            score: mean(g.players.map(score).filter((x): x is number => x != null)),
            g,
          }));
    return rows.sort((a, b) => sign * (a.value - b.value));
  }, [valued, s.barsBy, metric, colour, pcts, sign]);
  const shown = all.slice(0, s.barsTop);

  const vals = useMemo(() => valued.map((p) => p.v[metric] as number), [valued, metric]);
  const avg = mean(vals);
  // The baseline is zero; metrics that go below it (goals prevented) grow to the left
  const lo = Math.min(0, ...shown.map((r) => r.value));
  const hi = Math.max(0, avg ?? 0, ...shown.map((r) => r.value));
  const minVal = vals.length ? Math.min(...vals) : 0;
  const maxVal = vals.length ? Math.max(...vals) : 1;
  const at = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;

  const focusRow = shown.find((r) => r.id === focus) || shown.find((r) => tray.includes(r.id)) || shown[0];
  const podium = byPlayer && s.barsOrder === "best" && shown.length >= 6 && display.photos;
  const list = podium ? shown.slice(3) : shown;

  const grid = `${compact ? "26px" : "32px"} minmax(150px, 250px) minmax(0,1fr) 68px`;
  // Averages are close to each other: one more decimal
  const groupValue = (v: number) => (!m.field && !m.isPct && Math.abs(v) < 10 ? v.toFixed(3) : fmtMetric(metric, v));
  const barFill = (r: Row) => {
    if (!r.p) {
      return r.id === focusRow?.id ? "#EDEBE6" : "linear-gradient(90deg, #3A3A38, #8A8A86)";
    }
    const mode = s.barsColour || "overall";
    if (mode === "white") return "#EDEBE6";
    if (mode === "grey") return "#6E6E6A";
    if (mode === "scale") {
      const ratio = maxVal > minVal ? (r.value - minVal) / (maxVal - minVal) : 1;
      return heatScaleStyle(m.invert ? 1 - ratio : ratio).background;
    }
    if (mode === "metric") {
      const mp = pcts.get(r.p.id)?.[metric] ?? null;
      const c = scoreColor(mp, 100);
      return `linear-gradient(90deg, ${c}59, ${c})`;
    }
    return `linear-gradient(90deg, ${scoreColor(r.score, 100)}59, ${scoreColor(r.score, 100)})`;
  };
  const show = (r: Row) => (!r.p ? groupValue(r.value) : display.values ? fmtMetric(metric, r.value) : `P${pcts.get(r.p.id)?.[metric] ?? "—"}`);
  const pick = (r: Row) => (r.p ? onToggle(r.p.id) : r.g && setFilters((f) => ({ ...f, ...r.g!.filter })));

  if (!all.length) return <Empty />;
  return (
    <div className="mt-4 grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0">
        {podium && (
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {shown.slice(0, 3).map((r, i) => {
              const p = r.p!;
              const pct = pcts.get(p.id)?.[metric];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pick(r)}
                  onMouseEnter={() => setFocus(p.id)}
                  className={`relative overflow-hidden rounded-[3px] border p-3.5 text-left transition-colors ${tray.includes(p.id) ? "border-[var(--paper)] bg-[var(--hi)]" : "border-[var(--rule-strong)] bg-[#161615] hover:border-[var(--text-dim)]"}`}
                >
                  <span className="pointer-events-none absolute right-3 -top-1 font-display text-[72px] font-extrabold leading-none text-white/[0.04]">{i + 1}</span>
                  <span className="flex items-center gap-3">
                    <Avatar url={p.photoUrl} size={54} />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                      <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                        {display.crests && <EscudoEquipo badgeUrl={p.badgeUrl} name={p.teamName} size={13} />}
                        <span className="truncate">{p.teamName}</span>
                      </span>
                    </span>
                  </span>
                  <span className="mt-3 flex items-end justify-between">
                    <span className="font-num text-[26px] leading-none text-[var(--text)]">{show(r)}</span>
                    <span className={`${mono} text-[10.5px] text-[var(--text-muted)]`}>
                      {pct != null && `P${pct}`}
                      {display.overall && p.ovr != null && (
                        <span className="ml-2" style={{ color: scoreColor(p.ovr, 100) }}>
                          {p.ovrText}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="mt-2.5 block h-1.5 rounded-full bg-[#232321]">
                    <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, at(r.value) - at(0))}%`, background: scoreColor(r.score, 100) }} />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className={`grid items-end gap-x-3 border-b border-[var(--rule-strong)] pb-1.5 font-mono text-[10.5px] uppercase text-[var(--text-dim)]`} style={{ gridTemplateColumns: grid }}>
          <span>#</span>
          <span>{byPlayer ? "Player" : GROUP_LABEL[s.barsBy as Exclude<typeof s.barsBy, "players">]}</span>
          <span className="relative h-3.5">
            {avg != null && display.leagueAvg && (
              <span className="absolute whitespace-nowrap text-[var(--text-muted)]" style={{ left: `${at(avg)}%`, transform: `translateX(${at(avg) > 80 ? "-100%" : at(avg) < 12 ? "0" : "-50%"})` }}>
                avg {fmtMetric(metric, avg)}
              </span>
            )}
          </span>
          <span className="truncate text-right" title={m.name}>
            {m.short.replace(" /90", "")}
          </span>
        </div>
        {list.map((r, i) => {
          const p = r.p;
          const on = tray.includes(r.id);
          const a = at(Math.min(0, r.value));
          const b = at(Math.max(0, r.value));
          return (
            <button
              key={r.id}
              type="button"
              onMouseEnter={() => setFocus(r.id)}
              onFocus={() => setFocus(r.id)}
              onClick={() => pick(r)}
              title={p ? `${p.teamName} · ${p.compName}` : `Show only ${r.g!.label}`}
              className={`group grid w-full items-center gap-x-3 border-b border-[var(--rule)] text-left transition-colors ${compact ? "h-9" : "h-[46px]"} ${on ? "bg-[var(--hi)]" : "hover:bg-[#181817]"}`}
              style={{ gridTemplateColumns: grid }}
            >
              <span className="font-mono text-[12px] text-[var(--text-muted)]">{i + (podium ? 4 : 1)}</span>
              <span className="flex min-w-0 items-center gap-2.5">
                {p ? (
                  <>
                    {display.photos && <Avatar url={p.photoUrl} size={compact ? 24 : 32} />}
                    <span className="min-w-0">
                      <span className="flex items-baseline gap-1.5">
                        <span className="truncate text-[14px] font-semibold">{p.name}</span>
                        {display.overall && p.ovr != null && (
                          <span className="whitespace-nowrap font-num text-[12px]" style={{ color: scoreColor(p.ovr, 100) }}>
                            {p.ovrText}
                          </span>
                        )}
                        {watched?.has(p.id) && (
                          <span className="text-[11px] text-[var(--text-muted)]" title="In a watchlist">
                            ★
                          </span>
                        )}
                      </span>
                      {!compact && (
                        <span className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                          {display.crests && <EscudoEquipo badgeUrl={p.badgeUrl} name={p.teamName} size={12} />}
                          <span className="truncate">{p.teamName}</span>
                        </span>
                      )}
                    </span>
                  </>
                ) : (
                  <>
                    {r.g!.icon}
                    <span className="truncate text-[14px] font-semibold">{r.g!.label}</span>
                    <span className="font-mono text-[11px] text-[var(--text-dim)]">{r.g!.players.length}</span>
                  </>
                )}
              </span>
              <span className="relative h-full">
                <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--rule)]" />
                <span
                  className={`absolute top-1/2 -translate-y-1/2 transition-[left,width] duration-500 group-hover:brightness-110 ${r.value < 0 ? "rounded-l-[4px]" : "rounded-r-[4px]"}`}
                  style={{ left: `${a}%`, width: `max(2px, ${b - a}%)`, height: compact ? 10 : 14, background: barFill(r) }}
                />
                {avg != null && display.leagueAvg && <span className="absolute inset-y-0 border-l border-dashed border-[#8A8A86]/70" style={{ left: `${at(avg)}%` }} />}
              </span>
              <span className="text-right font-num text-[14px] text-[var(--text)]">{show(r)}</span>
            </button>
          );
        })}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>
            {byPlayer ? "Click a row to compare" : "Average of each group (3 players or more) · click a row to filter by it"}
            {all.length > shown.length ? ` · ${shown.length} of ${all.length.toLocaleString("en-GB")}` : ""}
          </p>
          {byPlayer && <ScoringLegend label={colour === "@ovr" ? "Overall" : `${metricOf(colour).short} percentile`} />}
        </div>
      </div>

      <div className="space-y-8">
        <Distribution pool={pool} vals={vals} metric={metric} focus={focusRow} avg={avg} pct={focusRow?.p ? pcts.get(focusRow.p.id)?.[metric] ?? null : null} />
        {focusRow?.g && (
          <TopList rows={rankPlayers(focusRow.g.players, [metric], pcts).slice(0, 5)} title={`Best of ${focusRow.g.label}`} cols={[metric]} pcts={pcts} tray={tray} onToggle={onToggle} total={valued.length} />
        )}
        {byPlayer && <ByLeague players={valued} metric={metric} invert={!!m.invert} onPick={(g) => setFilters((f) => ({ ...f, ...g.filter }))} />}
      </div>
    </div>
  );
}

/** Where everybody is: the filtered players over the whole position, and where the row under the pointer falls. */
function Distribution({ pool, vals, metric, focus, avg, pct }: { pool: LabPlayer[]; vals: number[]; metric: string; focus?: Row; avg: number | null; pct: number | null }) {
  const BINS = 36;
  const { d, a, b, top, med } = useMemo(() => {
    const all = pool.map((p) => p.v[metric]).filter((v): v is number => v != null);
    const fit = domain(vals.length >= 30 ? vals : all);
    const dd: [number, number] = [Math.max(fit[0], all.reduce((x, v) => Math.min(x, v), Infinity)), fit[1]];
    const count = (xs: number[]) => {
      const out = new Array(BINS).fill(0);
      for (const v of xs) if (v >= dd[0] && v <= dd[1]) out[Math.min(BINS - 1, Math.floor(((v - dd[0]) / (dd[1] - dd[0] || 1)) * BINS))]++;
      return out as number[];
    };
    const ca = count(all);
    const cb = count(vals);
    return { d: dd, a: ca, b: cb, top: Math.max(1, ...ca), med: vals.length ? median(vals) : null };
  }, [pool, vals, metric]);
  const pos = (v: number) => Math.min(100, Math.max(0, ((v - d[0]) / (d[1] - d[0] || 1)) * 100));
  const name = focus?.p?.name || focus?.g?.label;
  return (
    <div>
      <div className={`${mono} text-[11px] text-[var(--text-muted)]`}>Distribution · {metricOf(metric).short}</div>
      <div className="relative mt-8 h-[130px]">
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {a.map((n, i) => (
            <span key={i} className="relative h-full flex-1" title={`${b[i]} filtered · ${n} in total`}>
              {n > 0 && <span className="absolute inset-x-0 bottom-0 rounded-t-[2px] bg-[#2A2A28]" style={{ height: `max(2px, ${(n / top) * 100}%)` }} />}
              {b[i] > 0 && <span className="absolute inset-x-0 bottom-0 rounded-t-[2px] bg-[#8A8A86]" style={{ height: `max(2px, ${(b[i] / top) * 100}%)` }} />}
            </span>
          ))}
        </div>
        {focus && (
          <span className="pointer-events-none absolute inset-y-0 w-[2px] bg-[var(--paper)] transition-[left] duration-300" style={{ left: `${pos(focus.value)}%` }}>
            <span className={`absolute -top-6 whitespace-nowrap text-[12.5px] font-semibold ${pos(focus.value) > 55 ? "right-0" : "left-0"}`}>{name}</span>
          </span>
        )}
      </div>
      <div className="mt-1.5 flex justify-between border-t border-[var(--rule-strong)] pt-1.5 font-mono text-[11px] text-[var(--text-dim)]">
        <span>{fmtMetric(metric, d[0])}</span>
        <span>{fmtMetric(metric, d[1])}</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {[
          ["This one", focus ? fmtMetric(metric, focus.value) : "—"],
          ["Percentile", pct != null ? `P${pct}` : "—"],
          ["Average", fmtMetric(metric, avg)],
          ["Median", fmtMetric(metric, med)],
        ].map(([l, v]) => (
          <div key={l}>
            <div className={`${mono} text-[10px] text-[var(--text-dim)]`}>{l}</div>
            <div className="mt-0.5 font-num text-[14px]">{v}</div>
          </div>
        ))}
      </div>
      <p className={`${mono} mt-2.5 text-[10.5px] text-[var(--text-dim)]`}>Light = filtered · dark = everybody in the position</p>
    </div>
  );
}

function ByLeague({ players, metric, invert, onPick }: { players: LabPlayer[]; metric: string; invert: boolean; onPick: (g: Group) => void }) {
  const rows = useMemo(
    () =>
      groupPlayers(players, "league", 5)
        .map((g) => ({ g, avg: mean(g.players.map((p) => p.v[metric] as number)) as number }))
        .sort((a, b) => (invert ? a.avg - b.avg : b.avg - a.avg))
        .slice(0, 8),
    [players, metric, invert]
  );
  const max = Math.max(...rows.map((r) => Math.abs(r.avg)), 1e-9);
  return (
    <div>
      <div className={`${mono} text-[11px] text-[var(--text-muted)]`}>Best leagues on average</div>
      <div className="mt-2">
        {rows.map(({ g, avg }) => (
          <button key={g.id} type="button" onClick={() => onPick(g)} title={`Show only ${g.label}`} className="grid w-full grid-cols-[minmax(0,1fr)_100px_52px] items-center gap-3 py-1.5 text-left text-[13px] hover:bg-[#181817]">
            <span className="flex min-w-0 items-center gap-2">
              {g.icon}
              <span className="truncate">{g.label}</span>
            </span>
            <span className="h-1.5 rounded-full bg-[#232321]">
              <span className="block h-full rounded-full bg-[#8A8A86]" style={{ width: `${(Math.abs(avg) / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono text-[12px]">{fmtMetric(metric, avg)}</span>
          </button>
        ))}
        {!rows.length && <p className="text-[12px] text-[var(--text-dim)]">Not enough players per league.</p>}
      </div>
    </div>
  );
}
