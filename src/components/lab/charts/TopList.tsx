"use client";

import React from "react";
import Link from "next/link";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Avatar } from "@/components/watchlist/bits";
import { scoreColor } from "@/lib/scorePalette";
import { mono } from "../controls";
import { LabPlayer, fmtMetric, metricOf } from "../labData";
import { useLab } from "../labState";
import type { Pcts } from "./shared";

/** Average percentile of a player in the chart's metrics: the order of the list. */
export const avgPct = (p: LabPlayer, cols: string[], pcts: Pcts) => cols.reduce((a, c) => a + (pcts.get(p.id)?.[c] ?? 0), 0) / (cols.length || 1);

/**
 * Best first. Percentiles compare within a position, so a goalkeeper with 0.02 xG is "P100": in attacking metrics
 * goalkeepers go after the outfield players.
 */
export function rankPlayers(players: LabPlayer[], cols: string[], pcts: Pcts) {
  const attack = cols.some((c) => c.startsWith("of_") || c === "@xg_xa" || c === "_cat_ataque");
  const last = (p: LabPlayer) => (attack && p.grupo === "Porteros" ? 1 : 0);
  const score = new Map(players.map((p) => [p.id, avgPct(p, cols, pcts)]));
  return [...players].sort((a, b) => last(a) - last(b) || score.get(b.id)! - score.get(a.id)! || (b.ovr ?? 0) - (a.ovr ?? 0));
}

/** Ranked players beside the chart. */
export function TopList({
  rows,
  title,
  onClearSel,
  cols,
  pcts,
  tray,
  onToggle,
  onHover,
  total,
}: {
  rows: LabPlayer[];
  title: string;
  onClearSel?: () => void;
  cols: string[];
  pcts: Pcts;
  tray: string[];
  onToggle: (id: string) => void;
  onHover?: (id: string | null) => void;
  total: number;
}) {
  const { display } = useLab();
  const rowH = display.density === "compact" ? "py-1.5" : "py-2.5";
  const grid = { gridTemplateColumns: `22px minmax(0,1fr) ${cols.map(() => "60px").join(" ")}` };
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3 font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
        <span className="truncate">{title}</span>
        {onClearSel ? (
          <button type="button" onClick={onClearSel} className="shrink-0 uppercase hover:text-[var(--text)]">
            Clear selection
          </button>
        ) : (
          <span className="shrink-0">{cols.length > 1 ? "avg percentile ↓" : "percentile ↓"}</span>
        )}
      </div>
      <div className="mt-2 grid gap-x-2 border-b border-[var(--rule-strong)] pb-1.5 font-mono text-[10.5px] uppercase text-[var(--text-dim)]" style={grid}>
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
          onMouseEnter={() => onHover?.(p.id)}
          onMouseLeave={() => onHover?.(null)}
          className={`grid w-full items-center gap-x-2 border-b border-[var(--rule)] text-left transition-colors ${rowH} ${tray.includes(p.id) ? "bg-[var(--hi)]" : "hover:bg-[#181817]"}`}
          style={grid}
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
                {display.crests && <EscudoEquipo badgeUrl={p.badgeUrl} name={p.teamName} size={13} />}
                <span className="truncate">{p.teamName}</span>
              </span>
            </span>
          </span>
          {cols.map((c) => (
            <span key={c} className="text-right font-num text-[14px]" style={{ color: scoreColor(c === "@ovr" ? p.ovr : pcts.get(p.id)?.[c] ?? null, 100) }}>
              {display.values ? fmtMetric(c, p.v[c]) : `P${pcts.get(p.id)?.[c] ?? "—"}`}
            </span>
          ))}
        </button>
      ))}
      {!rows.length && <p className="py-6 text-center text-[12.5px] text-[var(--text-dim)]">No player passes the filters.</p>}
      <Link href="/lab?view=rankings" className={`${mono} mt-3 inline-block text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
        Show all {total.toLocaleString("en-GB")} → Rankings
      </Link>
    </div>
  );
}
