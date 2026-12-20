"use client";

import React, { useMemo, useState } from "react";
import { ExpandableCard } from "./ExpandableCard";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { SCORE_ON_TEXT, scoreColor } from "@/lib/scorePalette";

export interface CareerSeasonRow {
  key: string;
  seasonName: string;
  teamId?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  apps: number;
  goals: number;
  assists: number;
  rating: number | null;
}

interface CareerStatsBlockProps {
  rows: CareerSeasonRow[];
}

export const CareerStatsBlock: React.FC<CareerStatsBlockProps> = ({ rows }) => {
  const [viewMode, setViewMode] = useState<"seasons" | "summary">("seasons");
  const [compScope, setCompScope] = useState<"league" | "all">("all");
  const uniqueSeasons = new Set(rows.map((r) => r.seasonName)).size;
  const uniqueClubs = new Set(rows.map((r) => r.teamName)).size;

  const summaryRows = useMemo(() => {
    const map = new Map<string, { key: string; teamId?: string | null; teamName: string; badgeUrl?: string | null; seasons: Set<string>; apps: number; goals: number; assists: number; ratingSum: number; ratingCount: number }>();
    for (const r of rows) {
      const k = r.teamName || "Unknown";
      const cur = map.get(k) || {
        key: k,
        teamId: r.teamId,
        teamName: k,
        badgeUrl: r.badgeUrl,
        seasons: new Set<string>(),
        apps: 0,
        goals: 0,
        assists: 0,
        ratingSum: 0,
        ratingCount: 0,
      };
      cur.seasons.add(r.seasonName);
      cur.apps += r.apps || 0;
      cur.goals += r.goals || 0;
      cur.assists += r.assists || 0;
      if (r.rating != null) {
        cur.ratingSum += r.rating;
        cur.ratingCount += 1;
      }
      map.set(k, cur);
    }
    return Array.from(map.values()).map((c) => ({
      key: c.key,
      seasonName: `${c.seasons.size} ${c.seasons.size === 1 ? "yr" : "yrs"}`,
      teamId: c.teamId,
      teamName: c.teamName,
      badgeUrl: c.badgeUrl,
      apps: c.apps,
      goals: c.goals,
      assists: c.assists,
      rating: c.ratingCount > 0 ? c.ratingSum / c.ratingCount : null,
    }));
  }, [rows]);

  const activeRows = viewMode === "summary" ? summaryRows : rows;

  const renderTable = () => (
    <table className="w-full border-collapse text-[13px] tabular-nums">
      <thead className="sticky top-0 z-10 bg-[var(--panel)]">
        <tr className="font-mono text-[11px] text-[var(--text-muted)] uppercase tracking-[0.04em] border-b border-[var(--rule-strong)]">
          <th className="text-left font-normal py-1.5 px-1.5">{viewMode === "summary" ? "Span" : "Season"}</th>
          <th className="text-left font-normal py-1.5 px-1.5">Team</th>
          <th className="text-right font-normal py-1.5 px-1.5">Apps</th>
          <th className="text-right font-normal py-1.5 px-1.5">Gls</th>
          <th className="text-right font-normal py-1.5 px-1.5">Ast</th>
          <th className="text-right font-normal py-1.5 px-1.5">Rating</th>
        </tr>
      </thead>
      <tbody>
        {activeRows.map((r) => {
          const rtColor = r.rating != null ? scoreColor(r.rating, 10) : null;
          return (
            <tr key={r.key} className="border-b border-[var(--rule)] hover:bg-white/[0.02]">
              <td className="py-2 px-1.5 text-left text-[var(--text)] whitespace-nowrap">
                {r.seasonName}
              </td>
              <td className="py-2 px-1.5 text-left">
                <span className="inline-flex items-center gap-1.5 text-[var(--text)] font-medium">
                  <EscudoEquipo teamId={r.teamId} badgeUrl={r.badgeUrl} name={r.teamName} size={18} />
                  <span className="truncate max-w-[180px]">{r.teamName}</span>
                </span>
              </td>
              <td className="py-2 px-1.5 text-right text-[var(--text)]">{r.apps}</td>
              <td className="py-2 px-1.5 text-right text-[var(--text)]">{r.goals}</td>
              <td className="py-2 px-1.5 text-right text-[var(--text)]">{r.assists}</td>
              <td className="py-2 px-1.5 text-right">
                {r.rating != null && rtColor ? (
                  <span
                    className="font-num font-bold text-[13px]"
                    style={{ color: rtColor }}
                  >
                    {r.rating.toFixed(2)}
                  </span>
                ) : (
                  <span className="text-[var(--text-dim)]">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const controls = (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {(
        [
          ["seasons", "Seasons"],
          ["summary", "Summary"],
        ] as const
      ).map(([k, lbl]) => (
        <button
          key={k}
          type="button"
          onClick={() => setViewMode(k)}
          className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] transition-colors ${
            viewMode === k
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
          }`}
        >
          {lbl}
        </button>
      ))}
      <span className="text-[var(--text-dim)] px-0.5">|</span>
      {(
        [
          ["league", "League"],
          ["all", "All comps"],
        ] as const
      ).map(([k, lbl]) => (
        <button
          key={k}
          type="button"
          onClick={() => setCompScope(k)}
          className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] transition-colors ${
            compScope === k
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
          }`}
        >
          {lbl}
        </button>
      ))}
    </div>
  );

  return (
    <ExpandableCard
      title="Career Stats / Teams"
      subtitle={`${uniqueSeasons} ${uniqueSeasons === 1 ? "season" : "seasons"} · ${uniqueClubs} ${uniqueClubs === 1 ? "club" : "clubs"}`}
      headerRight={controls}
      className="flex-none fit:h-[168px]"
      expandedContent={renderTable()}
    >
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-[#8796b3]">No career stats recorded.</div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto s1-scroll-fade pr-1">
          {renderTable()}
        </div>
      )}
    </ExpandableCard>
  );
};
