"use client";

import { ModalPortal } from "./ModalPortal";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { ExpandableCard } from "./ExpandableCard";
import { LoadFailed } from "./LoadFailed";
import { LEAGUE_AVG_COLOR, SCORE_BANDS, scoreColor } from "@/lib/scorePalette";
import { useScoreMode } from "@/context/ScoreModeContext";

export interface PositionalStatItem {
  key: string;
  label: string;
  shortLabel: string;
  isPct?: boolean;
  invert?: boolean;
  value: number | null;
  playerMinutes: number;
  leagueRank: number | null;
  leagueTotal: number;
  leagueAvg: number | null;
  leagueAvgPercentile: number;
  leaguePercentile: number | null;
  worldPercentile?: number | null;
  worldMedian?: number | null;
  worldMedianPercentile?: number | null;
  worldRank?: number | null;
  worldTotal?: number | null;
  worldValue?: number | null;
  /** RATING_SPEC: weight of the metric in the rating of the position (the 8 add up to 100) */
  weight?: number;
  distribution: {
    playerId: string;
    name: string;
    teamName: string;
    value: number;
    percentile: number;
  }[];
}

interface PositionalStatsBlockProps {
  playerId: string;
  playerName: string;
  shortCode: string;
  leagueName: string | null;
  stats: PositionalStatItem[];
  metricMode: "per90" | "totals";
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
  poolWidened?: boolean;
  poolLabel?: string | null;
}

export const PositionalStatsBlock: React.FC<PositionalStatsBlockProps> = ({
  playerId,
  playerName,
  shortCode,
  leagueName,
  stats,
  metricMode,
  loading = false,
  onRetry,
  poolWidened = false,
  poolLabel = null,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<PositionalStatItem | null>(null);
  const { scoreMode } = useScoreMode();
  const [bothScope, setBothScope] = useState<"league" | "world">("league");
  const effectiveScope: "league" | "world" =
    scoreMode === "world" ? "world" : scoreMode === "both" ? bothScope : "league";

  useEffect(() => {
    if (!selectedMetric) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedMetric(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedMetric]);

  const displayValue = (v: number | null, isPct?: boolean, mins = 0) => {
    if (v == null) return "—";
    if (isPct) return `${Math.round(v)}%`;
    const scaled = metricMode === "totals" && mins > 0 ? (v * mins) / 90 : v;
    if (metricMode === "totals") return Math.abs(scaled) >= 10 ? Math.round(scaled).toString() : scaled.toFixed(1);
    return Math.abs(scaled) >= 10 ? scaled.toFixed(1) : scaled.toFixed(2);
  };

  const displayLabel = (label: string, isPct?: boolean) => {
    if (metricMode === "totals" && !isPct) {
      return label.replace(/\s*\/90/gi, "");
    }
    return label;
  };

  const renderRows = (compact = true) => (
    <div className={`flex flex-col ${compact ? "gap-[4px]" : "gap-[5px]"}`}>
      {stats.map((st) => {
        const useWorld = effectiveScope === "world" && st.worldPercentile != null;
        const pct = (useWorld ? st.worldPercentile : st.leaguePercentile) ?? 0;
        const hasPct = (useWorld ? st.worldPercentile : st.leaguePercentile) != null;
        const col = hasPct ? scoreColor(pct, 100) : "#5a6884";
        const valText = displayValue(useWorld ? (st.worldValue ?? st.value) : st.value, st.isPct, st.playerMinutes);
        const medVal = useWorld ? (st.worldMedian ?? st.leagueAvg) : st.leagueAvg;
        const avgText = displayValue(medVal, st.isPct, st.playerMinutes);
        const avgPos = Math.max(4, Math.min(92, (useWorld ? st.worldMedianPercentile : st.leagueAvgPercentile) ?? 50));
        const rankNum = useWorld ? (st.worldRank ?? st.leagueRank) : st.leagueRank;

        return (
          <button
            key={st.key}
            type="button"
            onClick={() => setSelectedMetric(st)}
            title="Click to inspect league distribution"
            className={`grid ${compact ? "grid-cols-[36px_1fr] gap-[8px]" : "grid-cols-[38px_1fr] gap-[9px]"} items-center text-left group rounded-md hover:bg-white/[0.03] transition-colors p-[1px]`}
          >
            {/* 0-100 Score Number (Mono: coloured text, never coloured box) */}
            <div
              className={`${compact ? "h-[28px] text-[15px]" : "h-[31px] text-[16px]"} font-num flex items-center justify-end pr-1 font-bold tabular-nums shrink-0`}
              style={{ color: col }}
            >
              {hasPct ? pct : "—"}
            </div>

            {/* Label + Value + Med + Rank + Thin 2px Bar (DESIGN_MONO §8) */}
            <div className="min-w-0">
              <div className="flex justify-between items-baseline text-[12px] mb-[4px] leading-tight">
                <span className="text-[var(--text)] truncate pr-2">
                  <span className="text-[var(--text-muted)]">{displayLabel(st.label, st.isPct)}</span>{" "}
                  <strong className="font-semibold text-[var(--text)] tabular-nums">{valText}</strong>
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                  {st.weight != null ? <span title="Weight in the rating">{st.weight}% · </span> : null}
                  {medVal != null ? `Med ${avgText} · ` : ""}
                  {rankNum != null ? `#${rankNum}` : "NO DATA"}
                </span>
              </div>

              <div className="h-[2px] bg-[var(--track)] relative">
                {hasPct && (
                  <div
                    className="absolute inset-y-0 left-0 transition-all duration-300"
                    style={{
                      width: `${Math.max(4, Math.min(100, pct))}%`,
                      backgroundColor: col,
                    }}
                  />
                )}

                {/* 1x8px League Median Marker */}
                {medVal != null && (
                  <div
                    className="absolute -top-[3px] w-[1px] h-[8px] z-10"
                    style={{ left: `${avgPos}%`, backgroundColor: LEAGUE_AVG_COLOR }}
                  />
                )}
              </div>
            </div>
          </button>
        );
      })}

      {/* Palette Legend */}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#8796b3] ${compact ? "mt-1" : "mt-3"}`}>
        {SCORE_BANDS.map((b) => (
          <span key={b.label} className="inline-flex items-center gap-1">
            <i className="w-2.5 h-2.5 rounded-[2px] inline-block" style={{ backgroundColor: b.color }} />
            {b.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <i className="w-[3px] h-2.5 rounded-[1px] inline-block" style={{ backgroundColor: LEAGUE_AVG_COLOR }} />
          {effectiveScope === "world" ? "All leagues med" : "League med"}
        </span>
      </div>
    </div>
  );

  return (
    <>
      <ExpandableCard
        title="Positional Stats"
        tag={effectiveScope === "world" ? `vs ${shortCode} · All leagues (adj.)` : `vs ${shortCode} · ${leagueName || "League"}`}
        tagTone="purple"
        headerRight={
          scoreMode === "both" ? (
            <div className="inline-flex border border-[#3A3A38] bg-[#0B0B0A] rounded-[2px] p-0.5">
              {(["league", "world"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBothScope(m)}
                  className={`px-1.5 py-0.5 font-mono text-[9.5px] uppercase rounded-[1px] ${
                    bothScope === m ? "bg-[#F4F4F1] text-[#050505] font-bold" : "text-[#9C9C98] hover:text-[#F4F4F1]"
                  }`}
                >
                  {m === "league" ? "League" : "All leagues (adj.)"}
                </button>
              ))}
            </div>
          ) : undefined
        }
        className="flex-none"
        expandedContent={renderRows(false)}
      >
        {loading && stats.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#8796b3] animate-pulse">
            Computing positional percentiles...
          </div>
        ) : stats.length === 0 && onRetry ? (
          <LoadFailed onRetry={onRetry} />
        ) : stats.length === 0 ? (
          <div className="py-10 text-center text-xs text-[#8796b3]">
            No positional Opta metrics available for this filter.
          </div>
        ) : (
          renderRows(true)
        )}
      </ExpandableCard>

      {/* Metric Drawer (DESIGN_MONO §8a / 1f) */}
      {selectedMetric && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 bg-black/75 flex justify-end"
          onClick={() => setSelectedMetric(null)}
        >
          <div
            className="w-full max-w-[640px] h-full bg-[var(--bg)] border-l border-[var(--rule-strong)] flex flex-col p-5 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[var(--rule-strong)] mb-4">
              <div>
                <div className="font-display text-[28px] font-extrabold uppercase leading-none text-[var(--text)]">
                  {displayLabel(selectedMetric.label, selectedMetric.isPct)}
                </div>
                <div className="font-mono text-[11.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1.5 flex flex-wrap items-center gap-2">
                  <span>{shortCode} · {leagueName || "League"} ({selectedMetric.leagueTotal} players)</span>
                  {poolWidened && poolLabel && (
                    <span className="text-[#F4C35C]">· Widened to {poolLabel} (&lt; 20 at position)</span>
                  )}
                  <span>·</span>
                  <span>{playerName}: <strong className="text-[var(--text)]">{displayValue(selectedMetric.value, selectedMetric.isPct, selectedMetric.playerMinutes)}</strong></span>
                  <span style={{ color: scoreColor(selectedMetric.leaguePercentile ?? 0, 100) }} className="font-bold">
                    P{selectedMetric.leaguePercentile ?? "—"}
                  </span>
                  <span>·</span>
                  <span className="text-[var(--text)] font-bold">Rank #{selectedMetric.leagueRank ?? "—"} / {selectedMetric.leagueTotal}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMetric(null)}
                aria-label="Close metric drawer"
                className="w-8 h-8 rounded-[2px] border border-[var(--rule-strong)] hover:border-[var(--text-dim)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Dot plot distribution */}
            <div className="pn p-3 mb-4 shrink-0">
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  League Distribution (0–100 Percentile)
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Med {displayValue(selectedMetric.leagueAvg, selectedMetric.isPct, selectedMetric.playerMinutes)}
                </span>
              </div>
              <div className="relative h-8 bg-[var(--bg)] border border-[var(--rule)] rounded-[2px]">
                <div
                  className="absolute top-0 bottom-0 w-px border-l border-dashed border-[var(--text-muted)]"
                  style={{ left: `${Math.max(4, Math.min(96, selectedMetric.leagueAvgPercentile ?? 50))}%` }}
                />
                {selectedMetric.distribution.map((row) => {
                  const isMe = row.playerId === playerId;
                  const col = scoreColor(row.percentile, 100);
                  return (
                    <span
                      key={row.playerId}
                      title={`${row.name}: ${displayValue(row.value, selectedMetric.isPct, selectedMetric.playerMinutes)} (P${row.percentile})`}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                        isMe ? "w-3 h-3 z-10 ring-2 ring-[var(--bg)]" : "w-1.5 h-1.5 opacity-65"
                      }`}
                      style={{
                        left: `${Math.max(2, Math.min(98, row.percentile))}%`,
                        backgroundColor: isMe ? col : "#8A8A86",
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Ranked table */}
            <div className="flex-1 overflow-y-auto border border-[var(--panel-border)] rounded-[4px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 bg-[var(--panel)] border-b border-[var(--rule-strong)]">
                  <tr className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    <th className="py-2 px-3 text-left">#</th>
                    <th className="py-2 px-3 text-left">Player</th>
                    <th className="py-2 px-3 text-left">Club</th>
                    <th className="py-2 px-3 text-right">Value</th>
                    <th className="py-2 px-3 text-right">Pct</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedMetric.distribution.map((row, idx) => {
                    const isMe = row.playerId === playerId;
                    const col = scoreColor(row.percentile, 100);
                    return (
                      <tr
                        key={row.playerId}
                        className={`border-b border-[var(--rule)] text-[13.5px] ${
                          isMe ? "bg-[var(--hi)]" : "hover:bg-[var(--panel)]"
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono text-[11.5px] text-[var(--text-muted)]">{idx + 1}</td>
                        <td className="py-2.5 px-3">
                          <Link
                            href={`/players/${row.playerId}`}
                            onClick={() => setSelectedMetric(null)}
                            className={`hover:underline ${isMe ? "font-semibold text-[var(--text)]" : "text-[var(--text)]"}`}
                          >
                            {row.name}
                          </Link>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-muted)] truncate max-w-[160px]">{row.teamName}</td>
                        <td className="py-2.5 px-3 text-right font-num text-[13px] text-[var(--text)]">
                          {displayValue(row.value, selectedMetric.isPct, selectedMetric.playerMinutes)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-num font-bold text-[14px]" style={{ color: col }}>
                          {row.percentile}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Actions */}
            <div className="pt-4 mt-4 border-t border-[var(--rule-strong)] flex flex-wrap items-center gap-2 shrink-0">
              <Link
                href={`/lab?view=compare&p1=${playerId}${selectedMetric.distribution[0]?.playerId && selectedMetric.distribution[0].playerId !== playerId ? `&p2=${selectedMetric.distribution[0].playerId}` : ""}`}
                className="h-[34px] px-3.5 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[11.5px] uppercase tracking-[0.04em] rounded-[2px] inline-flex items-center"
              >
                Compare top 5 on radar
              </Link>
              <Link
                href={`/players`}
                className="h-[34px] px-3.5 border border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-dim)] font-mono text-[11.5px] uppercase tracking-[0.04em] rounded-[2px] inline-flex items-center"
              >
                Use as Database filter
              </Link>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
