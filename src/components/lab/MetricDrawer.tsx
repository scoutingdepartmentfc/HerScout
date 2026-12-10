"use client";

import React, { useEffect, useMemo } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";
import { mono } from "./controls";
import { LabPlayer, fmtMetric, groupCode, median, metricOf } from "./labData";

/**
 * Metric drawer (DESIGN §8a) for The Lab: distribution of one metric in the player's position group among the
 * filtered players, her rank, and the ranked list.
 */
export function LabMetricDrawer({
  metric,
  player,
  rows,
  pcts,
  onClose,
  onToggle,
}: {
  metric: string;
  player: LabPlayer;
  rows: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  onClose: () => void;
  onToggle: (id: string) => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const m = metricOf(metric);
  const peers = useMemo(
    () =>
      rows
        .filter((p) => p.grupo === player.grupo && p.v[metric] != null)
        .sort((a, b) => (pcts.get(b.id)?.[metric] ?? 0) - (pcts.get(a.id)?.[metric] ?? 0)),
    [rows, player.grupo, metric, pcts]
  );
  const rank = peers.findIndex((p) => p.id === player.id) + 1;
  const avg = median(peers.map((p) => p.v[metric] as number)); // v3.9 §1A.2: median, not mean
  const myPct = pcts.get(player.id)?.[metric] ?? null;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end bg-black/75" onClick={onClose}>
      <div className="sp-drawer-in flex h-full w-full max-w-[640px] flex-col border-l border-[var(--rule-strong)] bg-[var(--bg)] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[var(--rule-strong)] pb-3.5">
          <div>
            <div className="font-display text-[28px] font-extrabold uppercase leading-none">{m.short}</div>
            <div className={`${mono} mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[var(--text-muted)]`}>
              <span>
                {groupCode(player.grupo)} · filtered players ({peers.length})
              </span>
              <span>·</span>
              <span>
                {player.name}: <strong className="text-[var(--text)]">{fmtMetric(metric, player.v[metric])}</strong>
              </span>
              <span className="font-bold" style={{ color: scoreColor(myPct, 100) }}>
                P{myPct ?? "—"}
              </span>
              {rank > 0 && (
                <>
                  <span>·</span>
                  <span className="font-bold text-[var(--text)]">
                    Rank #{rank} / {peers.length}
                  </span>
                </>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close metric drawer" className="flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="pn mb-4 shrink-0 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Distribution (percentile vs position)</span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">Med {fmtMetric(metric, avg)}</span>
          </div>
          <div className="relative h-8 border border-[var(--rule)] bg-[var(--bg)]">
            {peers.map((p) => {
              const me = p.id === player.id;
              const pc = pcts.get(p.id)?.[metric] ?? 0;
              return (
                <span
                  key={p.id}
                  title={`${p.name}: ${fmtMetric(metric, p.v[metric])} (P${pc})`}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${me ? "z-10 h-3 w-3 ring-2 ring-[var(--bg)]" : "h-1.5 w-1.5 opacity-65"}`}
                  style={{ left: `${Math.max(2, Math.min(98, pc))}%`, backgroundColor: me ? scoreColor(pc, 100) : "#8A8A86" }}
                />
              );
            })}
          </div>
          <p className="mt-2 text-[12px] text-[var(--text-dim)]">{m.name}. Each dot is a player of the same position that passes the filters.</p>
        </div>

        <div className="flex-1 overflow-y-auto border border-[var(--rule-strong)]">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 border-b border-[var(--rule-strong)] bg-[var(--panel)]">
              <tr className={`${mono} text-[11px] text-[var(--text-muted)]`}>
                <th className="px-3 py-2 text-left font-normal">#</th>
                <th className="px-3 py-2 text-left font-normal">Player</th>
                <th className="px-3 py-2 text-right font-normal">Value</th>
                <th className="px-3 py-2 text-right font-normal">Pct</th>
              </tr>
            </thead>
            <tbody>
              {peers.slice(0, 200).map((p, i) => (
                <tr key={p.id} className={`border-b border-[var(--rule)] text-[13.5px] ${p.id === player.id ? "bg-[var(--hi)]" : "hover:bg-[var(--panel)]"}`}>
                  <td className="px-3 py-2 font-mono text-[11.5px] text-[var(--text-muted)]">{i + 1}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={14} />
                      <Link href={`/players/${p.id}`} className="hover:underline">
                        {p.name}
                      </Link>
                      <span className="truncate text-[12px] text-[var(--text-dim)]">{p.teamName}</span>
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-num text-[13px]">{fmtMetric(metric, p.v[metric])}</td>
                  <td className="px-3 py-2 text-right font-num text-[14px] font-bold" style={{ color: scoreColor(pcts.get(p.id)?.[metric] ?? null, 100) }}>
                    {pcts.get(p.id)?.[metric] ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex shrink-0 gap-2 border-t border-[var(--rule-strong)] pt-4">
          <Link href={`/players/${player.id}`} className={`${mono} inline-flex h-[34px] items-center bg-[var(--paper)] px-3.5 text-[11.5px] font-bold text-[var(--ink)]`}>
            Open profile
          </Link>
          <button type="button" onClick={() => onToggle(player.id)} className={`${mono} h-[34px] border border-[var(--rule-strong)] px-3.5 text-[11.5px]`}>
            Add to compare
          </button>
        </div>
      </div>
    </div>
  );
}
