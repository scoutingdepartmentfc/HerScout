"use client";

import React from "react";
import { ExternalLink } from "lucide-react";
import { shortSeason } from "@/lib/currentSeason";
import { ScoreModeSwitch } from "@/components/scouting/ScoreModeSwitch";

export interface FilterCompetition {
  id: string;
  name: string;
}

interface GlobalFiltersBarProps {
  competitions: FilterCompetition[];
  selectedCompetition: string; // "all" or competitionId
  onSelectCompetition: (id: string) => void;
  seasons: string[]; // unique season names e.g. ["2025/2026", "2024/2025"]
  /** this season: without minutes it is still listed, "26/27 · 0'" */
  currentSeason?: { name: string; minutes: number };
  selectedSeason: string; // season name or "all"
  onSelectSeason: (name: string) => void;
  metricMode: "per90" | "totals";
  onChangeMetricMode: (m: "per90" | "totals") => void;
  updatedAt?: string | null;
  sdUrl?: string | null;
}

export const GlobalFiltersBar: React.FC<GlobalFiltersBarProps> = ({
  competitions,
  selectedCompetition,
  onSelectCompetition,
  seasons,
  currentSeason,
  selectedSeason,
  onSelectSeason,
  metricMode,
  onChangeMetricMode,
  updatedAt,
  sdUrl,
}) => {
  // Data provider from the competitions shown (Wyscout imports use "wyscout-*" competition ids)
  const scope = selectedCompetition === "all" ? competitions : competitions.filter((c) => c.id === selectedCompetition);
  const hasWyscout = scope.some((c) => c.id.startsWith("wyscout-"));
  const hasOpta = scope.some((c) => !c.id.startsWith("wyscout-"));
  const dataSource = hasWyscout && hasOpta ? "Opta + Wyscout" : hasWyscout ? "Wyscout" : "Opta";
  const updatedStr = updatedAt
    ? new Date(updatedAt).toLocaleDateString("en-GB")
    : null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-[11.5px] shrink-0">
      {/* Competition Filter */}
      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => onSelectCompetition("all")}
          className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
            selectedCompetition === "all"
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          All
        </button>
        {competitions.map((comp) => (
          <button
            key={comp.id}
            type="button"
            onClick={() => onSelectCompetition(comp.id)}
            className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
              selectedCompetition === comp.id
                ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {comp.name}
          </button>
        ))}
      </div>

      {/* Season Filter */}
      {seasons.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap">
          {currentSeason && currentSeason.minutes === 0 && !seasons.includes(currentSeason.name) && (
            <span className="rounded-[2px] border border-[var(--rule)] px-2.5 py-[3px] font-mono text-[11px] text-[var(--text-dim)]" title="No minutes this season">
              {shortSeason(currentSeason.name)} · 0&prime;
            </span>
          )}
          {seasons.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onSelectSeason(s)}
              className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
                selectedSeason === s
                  ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {shortSeason(s)}
            </button>
          ))}
          {seasons.length > 1 && (
            <button
              type="button"
              onClick={() => onSelectSeason("all")}
              className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
                selectedSeason === "all"
                  ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              All
            </button>
          )}
        </div>
      )}

      {/* Metric Filter (Per 90' / Totals) */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChangeMetricMode("per90")}
          className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
            metricMode === "per90"
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          Per 90&apos;
        </button>
        <button
          type="button"
          onClick={() => onChangeMetricMode("totals")}
          className={`rounded-[2px] px-2.5 py-[3px] border font-mono text-[11px] uppercase transition-colors ${
            metricMode === "totals"
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          Totals
        </button>
      </div>

      {/* Score League | World | Both (v3.9 §1C): app-wide, saved per user */}
      <ScoreModeSwitch />

      {/* Right Data Source Info */}
      <div className="ml-auto flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
        <span>
          Data: {dataSource}{updatedStr ? ` · updated ${updatedStr}` : ""} · Profile source:
        </span>
        {sdUrl ? (
          <a
            href={sdUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[var(--text)] underline underline-offset-2 font-medium transition-colors"
          >
            Soccerdonna <ExternalLink className="w-2.5 h-2.5" />
          </a>
        ) : (
          <span>Soccerdonna</span>
        )}
      </div>
    </div>
  );
};
