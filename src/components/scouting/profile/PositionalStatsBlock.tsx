"use client";

import { ModalPortal } from "./ModalPortal";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { ExpandableCard } from "./ExpandableCard";
import { LoadFailed } from "./LoadFailed";
import { LEAGUE_AVG_COLOR, SCORE_BANDS, scoreColor } from "@/lib/scorePalette";
import { percentileLinear } from "@/lib/positionalScoring";
import { useScoreMode } from "@/context/ScoreModeContext";

export interface OtherLeagueStat {
  compId: string;
  name: string;
  coef: number;
  isOwn: boolean;
  count: number;
  p5: number | null;
  p95: number | null;
  values: number[];
  /** Scoring v2: the same values with the league coefficient, as World reads them */
  adjusted?: number[];
}

export interface PositionalStatItem {
  key: string;
  label: string;
  shortLabel: string;
  isPct?: boolean;
  invert?: boolean;
  value: number | null;
  adjustedValue?: number | null;
  playerMinutes: number;
  belowPoolMin?: boolean;
  leagueRank: number | null;
  leagueTotal: number;
  leagueP5?: number | null;
  leagueP95?: number | null;
  leagueAvg: number | null;
  leagueAvgPercentile: number;
  leaguePercentile: number | null;
  worldPercentile?: number | null;
  worldMedian?: number | null;
  worldMedianPercentile?: number | null;
  worldRank?: number | null;
  worldTotal?: number | null;
  worldValue?: number | null;
  /** Scoring v2: her value on the scale every league shares, before the coefficient */
  commonValue?: number | null;
  excluded?: string | null;
  excludedReason?: string | null;
  /** Goals prevented /90 = xGOT faced − goals conceded */
  parts?: { xgot: number; goals: number } | null;
  /** Goal contributions /90 breakdown for Expected tooltip & check */
  contribParts?: {
    npGoals: number;
    assists: number;
    npXgP90: number;
    xaP90: number;
    xaTotal: number;
  } | null;
  /** RATING_SPEC: weight of the metric in the rating of the position (the 8 add up to 100) */
  weight?: number;
  distribution: {
    playerId: string;
    name: string;
    teamName: string;
    value: number;
    percentile: number;
  }[];
  otherLeagues?: OtherLeagueStat[];
}

interface PositionalStatsBlockProps {
  playerId: string;
  playerName: string;
  shortCode: string;
  leagueName: string | null;
  leagueCoef?: number | null;
  minMinutes?: number;
  earlySeason?: boolean;
  scaleSourceLabel?: string | null;
  stats: PositionalStatItem[];
  metricMode: "per90" | "totals";
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
  poolWidened?: boolean;
  poolLabel?: string | null;
  compareMode?: "median" | "lastSeason";
  onCompareModeChange?: (mode: "median" | "lastSeason") => void;
  lastSeasonLabel?: string | null;
  lastSeasonStats?: Record<string, { value: number | null; score: number | null }> | null;
}

export const PositionalStatsBlock: React.FC<PositionalStatsBlockProps> = ({
  playerId,
  playerName,
  shortCode,
  leagueName,
  leagueCoef = 0.7,
  minMinutes = 450,
  earlySeason = false,
  scaleSourceLabel = null,
  stats,
  metricMode,
  loading = false,
  onRetry,
  poolWidened = false,
  poolLabel = null,
  compareMode = "median",
  onCompareModeChange,
  lastSeasonLabel = null,
  lastSeasonStats = null,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<PositionalStatItem | null>(null);
  const [drawerTab, setDrawerTab] = useState<"league" | "others">("league");
  const [otherMode, setOtherMode] = useState<"raw" | "adjusted">("raw");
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

  const displayValue = (v: number | null, isPct?: boolean, mins = 0, key?: string) => {
    if (v == null) return "—";
    if (isPct) return `${Math.round(v)}%`;
    const scaled = metricMode === "totals" && mins > 0 ? (v * mins) / 90 : v;
    if (metricMode === "totals") {
      const n = Math.abs(scaled) >= 10 ? Math.round(scaled).toString() : scaled.toFixed(1).replace(/\.0$/, "");
      return key === "rt_goal_contrib_p90" ? `${n} G+A` : n;
    }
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
        const valText = displayValue(useWorld ? (st.worldValue ?? st.value) : st.value, st.isPct, st.playerMinutes, st.key);
        const medVal = useWorld ? (st.worldMedian ?? st.leagueAvg) : st.leagueAvg;
        const avgText = displayValue(medVal, st.isPct, st.playerMinutes, st.key);
        const avgPos = Math.max(4, Math.min(92, (useWorld ? st.worldMedianPercentile : st.leagueAvgPercentile) ?? 50));
        const rankNum = useWorld ? (st.worldRank ?? st.leagueRank) : st.leagueRank;

        const prevEntry = compareMode === "lastSeason" && lastSeasonStats ? lastSeasonStats[st.key] : null;
        const prevScore = prevEntry?.score ?? null;
        const prevValText = prevEntry?.value != null ? displayValue(prevEntry.value, st.isPct, st.playerMinutes) : "—";
        const diff = hasPct && prevScore != null ? pct - prevScore : null;
        const tickPos =
          compareMode === "lastSeason" && prevScore != null
            ? Math.max(4, Math.min(96, prevScore))
            : avgPos;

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

            {/* Label + Value + Med (or Last Season) + Rank + Thin 2px Bar */}
            <div className="min-w-0">
              <div className="flex justify-between items-baseline text-[12px] mb-[4px] leading-tight">
                <span className="text-[var(--text)] truncate pr-2">
                  <span className="text-[var(--text-muted)]">{displayLabel(st.label, st.isPct)}</span>{" "}
                  <strong className="font-semibold text-[var(--text)] tabular-nums">{valText}</strong>
                </span>
                {compareMode === "lastSeason" && lastSeasonLabel ? (
                  <span className="font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                    {prevValText} ·{" "}
                    {diff == null ? (
                      "—"
                    ) : Math.abs(diff) <= 4 ? (
                      <span className="text-[var(--text-muted)]">=</span>
                    ) : diff > 0 ? (
                      <span className="text-[#6EE891]">▲ +{diff}</span>
                    ) : (
                      <span className="text-[#F4C35C]">▼ {diff}</span>
                    )}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                    {st.weight != null ? <span title="Weight in the rating">{st.weight}% · </span> : null}
                    {medVal != null ? `Med ${avgText} · ` : ""}
                    {st.excluded && st.excluded !== "no_data" ? <span title={st.excludedReason || undefined}>EXCLUDED</span> : rankNum != null ? `#${rankNum}` : "NO DATA"}
                  </span>
                )}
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

                {/* 1x8px League Median or Last Season Marker */}
                {(compareMode === "lastSeason" ? prevScore != null : medVal != null) && (
                  <div
                    className="absolute -top-[3px] w-[1px] h-[8px] z-10"
                    style={{ left: `${tickPos}%`, backgroundColor: LEAGUE_AVG_COLOR }}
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
        tag={
          lastSeasonLabel && onCompareModeChange
            ? undefined
            : effectiveScope === "world"
              ? `vs ${shortCode} · All leagues (adj.)`
              : `vs ${shortCode} · ${leagueName || "League"}`
        }
        headerRight={
          (lastSeasonLabel && onCompareModeChange) || scoreMode === "both" ? (
            <div className="flex items-center gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
              {lastSeasonLabel && onCompareModeChange && (
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[9.5px] uppercase text-[var(--text-muted)] mr-0.5">vs</span>
                  {(
                    [
                      ["median", "League median"],
                      ["lastSeason", lastSeasonLabel],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => onCompareModeChange(k)}
                      className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] whitespace-nowrap transition-colors ${
                        compareMode === k
                          ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                          : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
              {scoreMode === "both" && (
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
              )}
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
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--rule-strong)] mb-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display text-[26px] font-extrabold uppercase leading-none text-[var(--text)]">
                    {displayLabel(selectedMetric.label, selectedMetric.isPct)}
                  </span>
                  {earlySeason && (
                    <span className="px-1.5 py-0.5 border border-[var(--rule-strong)] font-mono text-[9.5px] uppercase text-[#F4C35C]">
                      {scaleSourceLabel || "Early season"}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1.5 flex flex-wrap items-center gap-2">
                  <span>{shortCode} · {leagueName || "League"} ({selectedMetric.leagueTotal})</span>
                  {poolWidened && poolLabel && (
                    <span className="text-[#F4C35C]">· Widened to {poolLabel}</span>
                  )}
                  <span>·</span>
                  <span>
                    Value: <strong className="text-[var(--text)]">{displayValue(selectedMetric.value, selectedMetric.isPct, selectedMetric.playerMinutes)}</strong>
                  </span>
                  <span>·</span>
                  <span style={{ color: scoreColor(selectedMetric.leaguePercentile ?? 0, 100) }} className="font-bold">
                    Score {selectedMetric.leaguePercentile ?? "—"}
                  </span>
                  <span>·</span>
                  <span className="text-[var(--text)] font-bold">
                    {selectedMetric.belowPoolMin
                      ? `would rank #${selectedMetric.leagueRank ?? "—"} · below ${minMinutes}′`
                      : `Rank #${selectedMetric.leagueRank ?? "—"} / ${selectedMetric.leagueTotal}`}
                  </span>
                  <span>·</span>
                  <span>Median {displayValue(selectedMetric.leagueAvg, selectedMetric.isPct, selectedMetric.playerMinutes)}</span>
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

            {selectedMetric.excludedReason && (
              <p className="mb-3 text-[12px] text-[var(--text-muted)] shrink-0">
                <span className="font-mono text-[10.5px] uppercase text-[var(--alert)]">Excluded</span> · {selectedMetric.excludedReason}. It does not count in her score.
              </p>
            )}
            {selectedMetric.parts && (
              <div className="mb-3 shrink-0 border border-[var(--rule-strong)] text-[13px]">
                {(
                  [
                    ["xGOT faced /90", selectedMetric.parts.xgot],
                    ["Goals conceded /90", selectedMetric.parts.goals],
                  ] as const
                ).map(([lbl, v]) => (
                  <div key={lbl} className="flex justify-between px-3 py-1.5 border-b last:border-0 border-[var(--rule)]">
                    <span className="text-[var(--text-muted)]">{lbl}</span>
                    <span className="font-num tabular-nums">{v.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}

            {selectedMetric.contribParts && (() => {
              const cp = selectedMetric.contribParts;
              const mins = selectedMetric.playerMinutes;
              const actualP90 = selectedMetric.value ?? 0;
              const expP90 = (cp.npXgP90 || 0) + (cp.xaP90 || 0);
              const diff = actualP90 - expP90;
              const aboveExpected = mins >= 450 && diff >= 0.15;
              const checkAssists = cp.assists >= 3 && (cp.xaTotal === 0 || cp.assists / cp.xaTotal >= 3);
              return (
                <div className="mb-3 shrink-0 border border-[var(--rule-strong)] p-3 space-y-1.5 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--text)]">
                      {cp.npGoals} NP goals + {cp.assists} assists · {mins.toLocaleString()}&apos;
                    </span>
                    {aboveExpected && (
                      <span className="px-1.5 py-0.5 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text)]">
                        ↑ Above expected
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">
                    Expected (NP xG + xA): {expP90.toFixed(2)} · {diff >= 0 ? "+" : ""}{diff.toFixed(2)} {diff >= 0 ? "above" : "below"}
                  </div>
                  {checkAssists && (
                    <div className="font-mono text-[10.5px] text-[#F4C35C]">
                      Assists {cp.assists} vs xA {cp.xaTotal.toFixed(1)} — check assists data
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Drawer Tab Switcher (§2.6) */}
            <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
              <div className="inline-flex border border-[var(--rule-strong)]">
                {(
                  [
                    ["league", "Her league"],
                    ["others", "In other leagues"],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDrawerTab(k)}
                    className={`px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.06em] transition-colors ${
                      drawerTab === k
                        ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                        : "text-[var(--text-muted)] hover:text-white"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {drawerTab === "others" && (
                <div className="inline-flex border border-[var(--rule-strong)]">
                  {(
                    [
                      ["raw", selectedMetric.commonValue !== undefined ? "Common scale" : "Raw value"],
                      ["adjusted", "Adjusted by league level"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setOtherMode(k)}
                      className={`px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.05em] transition-colors ${
                        otherMode === k
                          ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                          : "text-[var(--text-muted)] hover:text-white"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {drawerTab === "others" ? (
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                <p className="font-mono text-[10px] text-[var(--text-muted)] pb-1">
                  {selectedMetric.commonValue !== undefined
                    ? otherMode === "raw"
                      ? "Every league on the same scale (Opta and Wyscout count things differently), before the league level."
                      : "The same values with the league-level coefficient, exactly as the World score reads them."
                    : otherMode === "raw"
                    ? "Her raw value compared against each league's ≥ 450′ group. Raw values are not equally hard in every league."
                    : "Value adjusted by league-level coefficient (World scale logic) before comparing across leagues."}
                </p>
                {(selectedMetric.otherLeagues || []).length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No other leagues with ≥ 8 players in this position group.
                  </div>
                ) : (
                  (selectedMetric.otherLeagues || []).map((league) => {
                    const v2 = selectedMetric.commonValue !== undefined;
                    const lg = v2 && otherMode === "adjusted" && league.adjusted ? { ...league, values: league.adjusted, p5: percentileLinear(league.adjusted, 5), p95: percentileLinear(league.adjusted, 95) } : league;
                    const myRaw = selectedMetric.value;
                    const myAdj = v2
                      ? (otherMode === "adjusted" ? selectedMetric.worldValue : selectedMetric.commonValue) ?? null
                      : myRaw == null
                        ? null
                        : otherMode === "adjusted"
                          ? selectedMetric.isPct
                            ? (selectedMetric.leagueAvg ?? myRaw) + (myRaw - (selectedMetric.leagueAvg ?? myRaw)) * ((leagueCoef || 0.7) / (lg.coef || 0.7))
                            : myRaw * ((leagueCoef || 0.7) / (lg.coef || 0.7))
                          : myRaw;
                    const L = lg.p5 ?? lg.values[0];
                    const H = lg.p95 ?? lg.values[lg.values.length - 1];
                    const sc =
                      myAdj == null || L == null || H == null
                        ? null
                        : Math.abs(H - L) < 1e-12
                          ? 50
                          : Math.round(
                              100 *
                                Math.max(
                                  0,
                                  Math.min(1, selectedMetric.invert ? (H - myAdj) / (H - L) : (myAdj - L) / (H - L))
                                )
                            );
                    const better =
                      myAdj == null
                        ? 0
                        : selectedMetric.invert
                          ? lg.values.filter((v) => v < myAdj).length
                          : lg.values.filter((v) => v > myAdj).length;
                    const wouldRank = better + 1;
                    const minV = lg.values[0] ?? 0;
                    const maxV = lg.values[lg.values.length - 1] ?? 1;
                    const span = Math.max(1e-9, maxV - minV);
                    const xPos = (v: number) => {
                      const ratio = selectedMetric.invert ? (maxV - v) / span : (v - minV) / span;
                      return Math.max(2, Math.min(98, ratio * 100));
                    };

                    return (
                      <div
                        key={lg.compId}
                        className={`pn p-2.5 flex items-center justify-between gap-3 ${
                          lg.isOwn ? "border-[var(--paper)]" : ""
                        }`}
                      >
                        <div className="w-[155px] shrink-0 min-w-0">
                          <div className="text-[12px] font-bold text-white truncate">
                            {lg.name} {lg.isOwn && <span className="font-mono text-[9px] text-[var(--text-muted)]">(HER)</span>}
                          </div>
                          <div className="font-mono text-[9.5px] text-[var(--text-muted)]">
                            {lg.count} players · ×{lg.coef.toFixed(2)}
                          </div>
                        </div>

                        <div className="relative flex-1 h-6 bg-[var(--bg)] border border-[var(--rule)] rounded-[2px]">
                          {lg.values.map((v, idx) => (
                            <span
                              key={idx}
                              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#686864] opacity-70"
                              style={{ left: `${xPos(v)}%` }}
                            />
                          ))}
                          {myAdj != null && (
                            <span
                              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white border-2 border-black z-10"
                              style={{ left: `${xPos(myAdj)}%` }}
                              title={`${playerName}: ${displayValue(myAdj, selectedMetric.isPct, selectedMetric.playerMinutes)}`}
                            />
                          )}
                        </div>

                        <div className="w-[95px] shrink-0 text-right font-mono">
                          <div className="text-[11px] font-bold text-white">
                            #{wouldRank} / {Math.max(wouldRank, lg.count)}
                          </div>
                          <div className="text-[11px] font-bold" style={{ color: scoreColor(sc ?? 0, 100) }}>
                            Score {sc ?? "—"}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
            <>
            {/* Real-value dot plot distribution (§2.4) */}
            <div className="pn p-3 mb-3 shrink-0">
              {(() => {
                const vals = selectedMetric.distribution.map((r) => r.value).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
                const med = vals.length
                  ? vals.length % 2 === 1
                    ? vals[(vals.length - 1) / 2]
                    : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2
                  : selectedMetric.leagueAvg;
                const minV = vals[0] ?? 0;
                const maxV = vals[vals.length - 1] ?? 1;
                const span = Math.max(1e-9, maxV - minV);
                const xPos = (v: number) => {
                  const ratio = selectedMetric.invert ? (maxV - v) / span : (v - minV) / span;
                  return Math.max(2, Math.min(98, ratio * 100));
                };
                const lMark = selectedMetric.leagueP5;
                const hMark = selectedMetric.leagueP95;

                return (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Real-value scale (P5 = 0 · P95 = 100)
                      </span>
                      <span className="font-mono text-[11px] text-white">
                        {displayValue(selectedMetric.value, selectedMetric.isPct, selectedMetric.playerMinutes)}
                        {" · "}
                        <span className="text-[var(--text-muted)]">
                          median {displayValue(med, selectedMetric.isPct, selectedMetric.playerMinutes)}
                        </span>
                      </span>
                    </div>
                    <div className="relative h-9 bg-[var(--bg)] border border-[var(--rule)] rounded-[2px]">
                      {lMark != null && (
                        <div className="absolute top-0 bottom-0 w-px bg-[var(--rule-strong)]" style={{ left: `${xPos(lMark)}%` }}>
                          <span className="absolute bottom-0.5 left-1 font-mono text-[8px] text-[var(--text-dim)]">0</span>
                        </div>
                      )}
                      {hMark != null && (
                        <div className="absolute top-0 bottom-0 w-px bg-[var(--rule-strong)]" style={{ left: `${xPos(hMark)}%` }}>
                          <span className="absolute bottom-0.5 right-1 font-mono text-[8px] text-[var(--text-dim)]">100</span>
                        </div>
                      )}
                      {med != null && (
                        <div
                          className="absolute top-0 bottom-0 w-px border-l border-dashed border-[var(--paper)]/70"
                          style={{ left: `${xPos(med)}%` }}
                          title="Median"
                        >
                          <span className="absolute -top-0.5 left-1 font-mono text-[8px] uppercase text-[var(--text-muted)]">med</span>
                        </div>
                      )}
                      {selectedMetric.distribution.map((row) => {
                        const isMe = row.playerId === playerId;
                        const col = scoreColor(row.percentile, 100);
                        return (
                          <span
                            key={row.playerId}
                            title={`${row.name}: ${displayValue(row.value, selectedMetric.isPct, selectedMetric.playerMinutes)} (Score ${row.percentile})`}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                              isMe ? "w-3.5 h-3.5 z-10 ring-2 ring-black bg-white" : "w-1.5 h-1.5 opacity-75"
                            }`}
                            style={{
                              left: `${xPos(row.value)}%`,
                              backgroundColor: isMe ? "#FFFFFF" : col,
                            }}
                          />
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Ranked table (Score replaces PCT) */}
            <div className="flex-1 overflow-y-auto border border-[var(--panel-border)] rounded-[4px]">
              <table className="w-full border-collapse">
                <thead className="sticky top-0 bg-[var(--panel)] border-b border-[var(--rule-strong)]">
                  <tr className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    <th className="py-2 px-3 text-left">#</th>
                    <th className="py-2 px-3 text-left">Player</th>
                    <th className="py-2 px-3 text-left">Club</th>
                    <th className="py-2 px-3 text-right">Value</th>
                    <th className="py-2 px-3 text-right">Score</th>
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
            <div className="pt-2 font-mono text-[9.5px] text-[var(--text-dim)] shrink-0">
              Score 0 = level of the worst 5 % · 100 = level of the best 5 % · players below {minMinutes}′ are scored but not counted
              {selectedMetric.commonValue !== undefined ? " · in order of the value adjusted by sample size" : ""}
            </div>
            </>
            )}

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
