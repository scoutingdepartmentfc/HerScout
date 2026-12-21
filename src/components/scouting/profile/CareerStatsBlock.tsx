"use client";

import React, { useMemo, useState } from "react";
import { ExpandableCard } from "./ExpandableCard";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";

export interface CareerSeasonRow {
  key: string;
  seasonName: string;
  teamId?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  leagueName?: string | null;
  minutes?: number;
  apps: number;
  goals: number;
  assists: number;
  yellows?: number;
  subIn?: number;
  subOut?: number;
  rating: number | null;
  otherComps?: string[];
}

interface CareerStatsBlockProps {
  rows: CareerSeasonRow[];
  nationalTeamLabel?: string | null;
}

export const CareerStatsBlock: React.FC<CareerStatsBlockProps> = ({ rows, nationalTeamLabel }) => {
  const [viewMode, setViewMode] = useState<"seasons" | "summary">("seasons");
  const [compScope, setCompScope] = useState<"league" | "all">("league");
  const [showAll, setShowAll] = useState(false);

  const uniqueSeasons = new Set(rows.map((r) => r.seasonName)).size;
  const uniqueClubs = new Set(rows.map((r) => r.teamName.replace(/\s+B$/i, ""))).size;

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        apps: acc.apps + (r.apps || 0),
        minutes: acc.minutes + (r.minutes || 0),
        goals: acc.goals + (r.goals || 0),
        assists: acc.assists + (r.assists || 0),
      }),
      { apps: 0, minutes: 0, goals: 0, assists: 0 }
    );
  }, [rows]);

  // Summary timeline: merge B team with main club ("incl. B")
  const summaryClubs = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        teamId?: string | null;
        teamName: string;
        badgeUrl?: string | null;
        seasons: string[];
        inclB: boolean;
        apps: number;
        goals: number;
        ratingSum: number;
        ratingCount: number;
      }
    >();
    for (const r of [...rows].reverse()) {
      const baseName = r.teamName.replace(/\s+B$/i, "");
      const isB = baseName !== r.teamName;
      const cur = map.get(baseName) || {
        key: baseName,
        teamId: r.teamId,
        teamName: baseName,
        badgeUrl: r.badgeUrl,
        seasons: [],
        inclB: false,
        apps: 0,
        goals: 0,
        ratingSum: 0,
        ratingCount: 0,
      };
      if (isB) cur.inclB = true;
      if (!cur.seasons.includes(r.seasonName)) cur.seasons.push(r.seasonName);
      cur.apps += r.apps || 0;
      cur.goals += r.goals || 0;
      if (r.rating != null) {
        cur.ratingSum += r.rating;
        cur.ratingCount += 1;
      }
      map.set(baseName, cur);
    }
    return Array.from(map.values()).map((c, idx, arr) => ({
      ...c,
      isCurrent: idx === arr.length - 1,
      span: c.seasons.length > 1 ? `${c.seasons[0]} – ${c.seasons[c.seasons.length - 1]}` : c.seasons[0] || "—",
      avgRating: c.ratingCount > 0 ? c.ratingSum / c.ratingCount : null,
    }));
  }, [rows]);

  const renderSummaryTimeline = () => (
    <div className="py-3">
      <div className="relative flex items-start justify-between gap-2 overflow-x-auto pb-2">
        <div className="absolute left-6 right-6 top-5 h-px bg-[var(--rule-strong)] z-0" />
        {summaryClubs.map((c) => (
          <div key={c.key} className="relative z-10 flex flex-col items-center text-center min-w-[96px] flex-1 px-1">
            <div
              className={`w-10 h-10 bg-[#0C0C0C] flex items-center justify-center border ${
                c.isCurrent ? "border-[var(--paper)]" : "border-[var(--panel-border)]"
              }`}
            >
              <EscudoEquipo teamId={c.teamId} badgeUrl={c.badgeUrl} name={c.teamName} size={24} />
            </div>
            <div className="text-[12px] font-bold text-[var(--text)] mt-2 truncate max-w-[110px]">{c.teamName}</div>
            <div className="font-mono text-[9.5px] text-[var(--text-muted)]">
              {c.span}
              {c.isCurrent ? " · NOW" : ""}
            </div>
            {c.inclB && (
              <div className="font-mono text-[8.5px] uppercase text-[var(--text-dim)]">INCL. B</div>
            )}
            <div className="font-mono text-[10px] text-[var(--text)] mt-1 tabular-nums">
              {c.apps} APPS · {c.goals} GLS
            </div>
            <div
              className="font-num text-[12px] font-bold mt-0.5 tabular-nums"
              style={{ color: c.avgRating != null ? scoreColor(c.avgRating, 10) : "var(--text-dim)" }}
            >
              {c.avgRating != null ? c.avgRating.toFixed(2) : "—"}
            </div>
          </div>
        ))}
      </div>
      {nationalTeamLabel && (
        <div className="mt-2 pt-2 border-t border-[var(--rule)] font-mono text-[10px] text-[var(--text-muted)]">
          {nationalTeamLabel}
        </div>
      )}
    </div>
  );

  const renderTable = (expanded = false) => {
    const visibleRows = expanded || showAll ? rows : rows.slice(0, 3);
    const hiddenCount = Math.max(0, rows.length - visibleRows.length);

    return (
      <div className="space-y-1">
        <table className="w-full border-collapse text-[12.5px] tabular-nums">
          <thead className="sticky top-0 z-10 bg-[var(--panel)]">
            <tr className="font-mono text-[10px] text-[var(--text-dim)] uppercase tracking-[0.06em] border-b border-[var(--rule)]">
              <th className="text-left font-normal py-1.5 px-1">Season</th>
              <th className="text-left font-normal py-1.5 px-1">Team</th>
              <th className="text-right font-normal py-1.5 px-1">Apps</th>
              <th className="text-right font-normal py-1.5 px-1">Min</th>
              <th className="text-right font-normal py-1.5 px-1">Gls</th>
              <th className="text-right font-normal py-1.5 px-1">Ast</th>
              {expanded && (
                <>
                  <th className="text-right font-normal py-1.5 px-1">Yel</th>
                  <th className="text-right font-normal py-1.5 px-1">Sub In</th>
                  <th className="text-right font-normal py-1.5 px-1">Sub Out</th>
                  <th className="text-right font-normal py-1.5 px-1">Min/Goal</th>
                </>
              )}
              <th className="text-right font-normal py-1.5 px-1">Rating</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => {
              const rtColor = r.rating != null ? scoreColor(r.rating, 10) : null;
              const minPerGoal = r.goals > 0 && r.minutes ? Math.round(r.minutes / r.goals) : null;
              return (
                <tr key={r.key} className="border-b border-[var(--rule)] hover:bg-white/[0.02]">
                  <td className="py-2 px-1 text-left font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                    {r.seasonName}
                  </td>
                  <td className="py-2 px-1 text-left">
                    <div className="inline-flex items-center gap-1.5 text-[var(--text)] font-medium">
                      <EscudoEquipo teamId={r.teamId} badgeUrl={r.badgeUrl} name={r.teamName} size={18} />
                      <span className="truncate max-w-[165px]">{r.teamName}</span>
                      {r.leagueName && (
                        <span className="hidden sm:inline font-mono text-[9.5px] uppercase text-[var(--text-dim)] truncate max-w-[100px]">
                          {r.leagueName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-1 text-right text-[var(--text)]">{r.apps}</td>
                  <td className="py-2 px-1 text-right text-[var(--text-muted)]">
                    {r.minutes != null ? `${r.minutes.toLocaleString()}'` : "—"}
                  </td>
                  <td className="py-2 px-1 text-right text-[var(--text)]">{r.goals}</td>
                  <td className="py-2 px-1 text-right text-[var(--text)]">{r.assists}</td>
                  {expanded && (
                    <>
                      <td className="py-2 px-1 text-right text-[var(--text-muted)]">{r.yellows ?? "—"}</td>
                      <td className="py-2 px-1 text-right text-[var(--text-muted)]">{r.subIn ?? "—"}</td>
                      <td className="py-2 px-1 text-right text-[var(--text-muted)]">{r.subOut ?? "—"}</td>
                      <td className="py-2 px-1 text-right text-[var(--text-muted)]">
                        {minPerGoal != null ? `${minPerGoal}'` : "—"}
                      </td>
                    </>
                  )}
                  <td className="py-2 px-1 text-right">
                    {r.rating != null && rtColor ? (
                      <span className="font-num font-bold text-[13px]" style={{ color: rtColor }}>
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

        {!expanded && rows.length > 3 && (
          <div className="flex items-center justify-between pt-1 font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>{hiddenCount > 0 ? `SCROLL ↕ · ${hiddenCount} MORE SEASONS` : `ALL ${rows.length} SEASONS SHOWN`}</span>
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="text-[var(--text-muted)] hover:text-white underline cursor-pointer"
            >
              {showAll ? "SHOW 3 ↑" : `SHOW ALL ${rows.length} ↓`}
            </button>
          </div>
        )}

        {/* Total · league row always visible */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--rule-strong)] font-mono text-[11px] text-[var(--text)] tabular-nums">
          <span className="font-bold">Total · {compScope === "league" ? "league" : "all comps"}</span>
          <div className="flex items-center gap-4">
            <span>{totals.apps} apps</span>
            <span>{totals.minutes.toLocaleString()}&apos;</span>
            <span>{totals.goals} gls</span>
            <span>{totals.assists} ast</span>
          </div>
        </div>
      </div>
    );
  };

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
          className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] transition-colors cursor-pointer ${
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
          className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] transition-colors cursor-pointer ${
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
      title="Career · Teams"
      subtitle={`${uniqueSeasons} ${uniqueSeasons === 1 ? "season" : "seasons"} · ${uniqueClubs} ${uniqueClubs === 1 ? "club" : "clubs"} · rating from 25/26 · before: Soccerdonna`}
      headerRight={controls}
      className="flex-none"
      expandedContent={
        <div className="space-y-4">
          {renderSummaryTimeline()}
          {renderTable(true)}
        </div>
      }
    >
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-[var(--text-muted)]">No career stats recorded.</div>
      ) : viewMode === "summary" ? (
        renderSummaryTimeline()
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto s1-scroll-fade pr-1">
          {renderTable(false)}
        </div>
      )}
    </ExpandableCard>
  );
};
