"use client";

import React from "react";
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
  const uniqueSeasons = new Set(rows.map((r) => r.seasonName)).size;
  const uniqueClubs = new Set(rows.map((r) => r.teamName)).size;

  const renderTable = () => (
    <table className="w-full border-collapse text-[13px] tabular-nums">
      <thead className="sticky top-0 z-10 bg-[var(--panel)]">
        <tr className="font-mono text-[11px] text-[var(--text-muted)] uppercase tracking-[0.04em] border-b border-[var(--rule-strong)]">
          <th className="text-left font-normal py-1.5 px-1.5">Season</th>
          <th className="text-left font-normal py-1.5 px-1.5">Team</th>
          <th className="text-right font-normal py-1.5 px-1.5">Apps</th>
          <th className="text-right font-normal py-1.5 px-1.5">Gls</th>
          <th className="text-right font-normal py-1.5 px-1.5">Ast</th>
          <th className="text-right font-normal py-1.5 px-1.5">Rating</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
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

  return (
    <ExpandableCard
      title="Career Stats / Teams"
      subtitle={`${uniqueSeasons} ${uniqueSeasons === 1 ? "season" : "seasons"} · ${uniqueClubs} ${uniqueClubs === 1 ? "club" : "clubs"} · inner scroll ↕`}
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
