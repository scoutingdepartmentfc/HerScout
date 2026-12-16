"use client";

import React from "react";
import { ExpandableCard } from "./ExpandableCard";
import { LoadFailed } from "./LoadFailed";
import { PositionalStatItem } from "./PositionalStatsBlock";
import { scoreColor } from "@/lib/scorePalette";

interface Props {
  stats: PositionalStatItem[];
  metricMode: "per90" | "totals";
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
  count?: number;
}

export const StrengthsWeaknessesBlock: React.FC<Props> = ({ stats, metricMode, loading = false, onRetry, count = 3 }) => {
  const ranked = stats
    .filter((s) => s.leaguePercentile != null)
    .sort((a, b) => (b.leaguePercentile as number) - (a.leaguePercentile as number));

  const n = Math.min(count, Math.floor(ranked.length / 2));
  const strengths = ranked.slice(0, n);
  const weaknesses = ranked.slice(-n).reverse();

  const label = (st: PositionalStatItem) =>
    metricMode === "totals" && !st.isPct ? st.label.replace(/\s*\/90/gi, "") : st.label;

  const autoSummary =
    strengths.length > 0 && weaknesses.length > 0
      ? `Strongest in ${strengths.map((s) => label(s).toLowerCase()).join(", ")}; lower percentile output in ${weaknesses.map((w) => label(w).toLowerCase()).join(", ")}.`
      : null;

  const renderList = (items: PositionalStatItem[], title: string) => (
    <div className="flex flex-col min-w-0">
      <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
        {title}
      </div>
      {items.map((st) => {
        const pct = st.leaguePercentile as number;
        return (
          <div
            key={st.key}
            title={`${st.label}: percentile ${pct} · rank #${st.leagueRank ?? "—"} / ${st.leagueTotal || "—"}`}
            className="grid grid-cols-[40px_minmax(0,1fr)] gap-2.5 items-center py-2 border-b border-[var(--rule)] last:border-b-0"
          >
            <span
              className="font-num text-[20px] font-medium leading-none tabular-nums"
              style={{ color: scoreColor(pct, 100) }}
            >
              {pct}
            </span>
            <span className="text-[13.5px] text-[var(--text)] truncate">
              {label(st)}
            </span>
          </div>
        );
      })}
    </div>
  );

  const body = () =>
    loading && stats.length === 0 ? (
      <div className="py-6 text-center text-xs text-[var(--text-muted)] animate-pulse">Computing...</div>
    ) : stats.length === 0 && onRetry ? (
      <LoadFailed onRetry={onRetry} />
    ) : n === 0 ? (
      <div className="py-6 text-center text-xs text-[var(--text-muted)]">Not enough positional metrics for this filter.</div>
    ) : (
      <div className="flex flex-col flex-1 justify-between">
        <div className="grid grid-cols-2 gap-4">
          {renderList(strengths, "Strengths")}
          {renderList(weaknesses, "Weaknesses")}
        </div>
        {autoSummary && (
          <div className="mt-3.5 pt-3 border-t border-[var(--rule)]">
            <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
              Summary
            </div>
            <p className="text-[13px] leading-[1.5] text-[var(--text)]">{autoSummary}</p>
          </div>
        )}
      </div>
    );

  return (
    <ExpandableCard
      title="Strengths & Weaknesses"
      subtitle="Percentile vs league"
      className="h-full"
    >
      {body()}
    </ExpandableCard>
  );
};
