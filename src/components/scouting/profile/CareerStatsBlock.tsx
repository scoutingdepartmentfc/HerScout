"use client";

import React, { useMemo, useState } from "react";
import { ExpandableCard } from "./ExpandableCard";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";
import {
  buildCareer,
  buildCareerClubs,
  careerTotals,
  optaLines,
  type CareerRow,
  type SdCareerRow,
} from "@/lib/careerHistory";

interface CareerStatsBlockProps {
  /** Opta season rows (player_season_stats with seasons, competitions and teams) */
  seasonStats: any[];
  /** Soccerdonna club history (players.career_history); null while it has not been downloaded */
  history: SdCareerRow[] | null;
  playerName: string;
  currentTeam?: { id?: string | null; name?: string | null };
  nationalTeam?: { name: string; caps: number; goals: number } | null;
}

const VISIBLE = 3;
const ROW_H = 41;

const Toggle = <T extends string>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) => (
  <div className="flex items-center gap-1">
    {options.map(([k, label]) => (
      <button
        key={k}
        type="button"
        aria-pressed={value === k}
        onClick={() => onChange(k)}
        className={`rounded-[2px] border px-2 py-[3px] font-mono text-[10.5px] uppercase tracking-[0.04em] transition-colors ${
          value === k
            ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
            : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);

const Rating = ({ v }: { v: number | null }) =>
  v != null ? (
    <span className="font-num" style={{ color: scoreColor(v, 10) }}>{v.toFixed(2)}</span>
  ) : (
    <span className="text-[var(--text-dim)]">—</span>
  );

export const CareerStatsBlock: React.FC<CareerStatsBlockProps> = ({ seasonStats, history, playerName, currentTeam, nationalTeam }) => {
  const [view, setView] = useState<"seasons" | "summary">("seasons");
  const [scope, setScope] = useState<"league" | "all">("league");
  const [showAll, setShowAll] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);

  const rows = useMemo(
    () => buildCareer(optaLines(seasonStats, currentTeam || {}), history, scope),
    [seasonStats, history, scope, currentTeam]
  );
  const clubs = useMemo(() => buildCareerClubs(rows, currentTeam?.name), [rows, currentTeam?.name]);
  const totals = useMemo(() => careerTotals(rows), [rows]);

  const nSeasons = new Set(rows.map((r) => r.seasonName)).size;
  const count = `${nSeasons} ${nSeasons === 1 ? "season" : "seasons"} · ${clubs.length} ${clubs.length === 1 ? "club" : "clubs"}`;
  const source = history ? "rating from 25/26 · before: Soccerdonna" : "rating from 25/26 · earlier seasons not downloaded yet";

  const scopeToggle = <Toggle value={scope} onChange={setScope} options={[["league", "League"], ["all", "All comps"]] as const} />;

  const ntLine = nationalTeam && (
    <a href="#national-team" className="mt-3 flex border-t border-[var(--rule)] pt-2.5 text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]">
      {nationalTeam.name} · {nationalTeam.caps} caps · {nationalTeam.goals} goals →
    </a>
  );

  const summary = (
    <div>
      <div className="flex overflow-x-auto py-1">
        {clubs.map((c, i) => (
          <div key={c.key} className="relative flex min-w-[112px] flex-1 flex-col items-center px-1.5 text-center">
            {i > 0 && <span className="absolute right-1/2 top-6 mr-8 h-px bg-[var(--rule-strong)]" style={{ left: "calc(-50% + 32px)" }} />}
            <span className={`flex h-12 w-12 items-center justify-center border ${c.isCurrent ? "border-[var(--paper)]" : "border-transparent"}`}>
              <EscudoEquipo teamId={c.teamId} badgeUrl={c.badgeUrl} name={c.teamName} size={36} />
            </span>
            <span className="mt-2 max-w-full text-[13px] font-semibold leading-tight text-[var(--text)]">{c.teamName}</span>
            <span className="mt-1 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{c.span}</span>
            <span className="min-h-[15px] font-mono text-[10.5px] uppercase text-[var(--text-muted)] inline-flex items-center gap-1 justify-center">
              {[c.level, c.inclB && "incl. B"].filter(Boolean).join(" · ")}
              <span className="border border-[var(--rule-strong)] px-1 py-[1px] text-[9px] text-[var(--text)]">
                {(c as any).tier || "T–"}
              </span>
            </span>
            <span className="mt-1 font-num text-[13px] text-[var(--text)]">
              {c.apps} <small className="font-mono text-[9.5px] text-[var(--text-muted)]">APPS</small> · {c.goals}{" "}
              <small className="font-mono text-[9.5px] text-[var(--text-muted)]">GLS</small>
            </span>
            <span className="text-[13.5px]"><Rating v={c.rating} /></span>
          </div>
        ))}
      </div>
      {ntLine}
    </div>
  );

  const table = (full: boolean) => {
    const th = "py-1.5 px-1.5 font-normal text-right";
    const td = "py-2 px-1.5 text-right font-num text-[13px] text-[var(--text)] whitespace-nowrap";
    const minPerGoal = (min: number, g: number) => (g > 0 && min > 0 ? `${Math.round(min / g)}\u2032` : "—");
    const extra = (r: Pick<CareerRow, "yellows" | "subIn" | "subOut" | "minutes" | "goals">) => (
      <>
        <td className={td}>{r.yellows ?? "—"}</td>
        <td className={td}>{r.subIn ?? "—"}</td>
        <td className={td}>{r.subOut ?? "—"}</td>
        <td className={td}>{minPerGoal(r.minutes, r.goals)}</td>
      </>
    );
    const hidden = Math.max(0, rows.length - VISIBLE);
    return (
      <div>
        <div
          className={full ? "overflow-x-auto" : "overflow-auto"}
          style={full || showAll || !hidden ? undefined : { maxHeight: 28 + VISIBLE * ROW_H }}
        >
          <table className="w-full border-collapse tabular-nums">
            <thead className="sticky top-0 z-10 bg-[var(--panel)]">
              <tr className="border-b border-[var(--rule)] font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                <th className={`${th} !text-left`}>Season</th>
                <th className={`${th} !text-left`}>Team</th>
                <th className={th}>Apps</th>
                <th className={th}>Min</th>
                <th className={th}>Gls</th>
                <th className={th}>Ast</th>
                {full && ["Yel", "Sub in", "Sub out", "Min/goal"].map((h) => <th key={h} className={th}>{h}</th>)}
                <th className={th}>Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const canOpen = full && r.comps.length > 1;
                const open = canOpen && openRow === r.key;
                return (
                  <React.Fragment key={r.key}>
                    <tr
                      className={`border-b border-[var(--rule)] ${canOpen ? "cursor-pointer hover:bg-white/[0.03]" : ""}`}
                      onClick={canOpen ? () => setOpenRow(open ? null : r.key) : undefined}
                      title={canOpen ? "Show each competition" : undefined}
                    >
                      <td className={`${td} !text-left`}>{r.seasonName}</td>
                      <td className="py-2 px-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <EscudoEquipo teamId={r.teamId} badgeUrl={r.badgeUrl} name={r.teamName} size={22} />
                          <span className="truncate text-[13.5px] font-semibold text-[var(--text)]">{r.teamName}</span>
                          <span className="truncate font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                            {[r.leagueName, r.level].filter(Boolean).join(" · ")}
                          </span>
                          <span className="shrink-0 border border-[var(--rule-strong)] px-1 py-[1px] font-mono text-[9px] uppercase text-[var(--text)]">
                            {(r as any).tier || "T–"}
                          </span>
                          {r.otherComps.length > 0 && (
                            <span className="shrink-0 font-mono text-[10px] text-[var(--text-dim)]">{r.otherComps.join(" · ")}</span>
                          )}
                          {canOpen && <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{open ? "▴" : "▾"}</span>}
                        </div>
                      </td>
                      <td className={td}>{r.apps}</td>
                      <td className={td}>{r.minutes.toLocaleString("en-US")}&prime;</td>
                      <td className={td}>{r.goals}</td>
                      <td className={td}>{r.assists}</td>
                      {full && extra(r)}
                      <td className={td}><Rating v={r.rating} /></td>
                    </tr>
                    {open &&
                      r.comps.map((c, i) => (
                        <tr key={`${r.key}-${i}`} className="border-b border-[var(--rule)] bg-white/[0.02] opacity-80">
                          <td />
                          <td className="py-1.5 pl-9 pr-1.5 text-[12.5px] text-[var(--text-muted)]">{c.compName}</td>
                          <td className={td}>{c.apps}</td>
                          <td className={td}>{c.minutes.toLocaleString("en-US")}&prime;</td>
                          <td className={td}>{c.goals}</td>
                          <td className={td}>{c.assists}</td>
                          {extra(c)}
                          <td className={td}><Rating v={c.rating} /></td>
                        </tr>
                      ))}
                  </React.Fragment>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-[var(--panel)]">
              <tr className="font-bold">
                <td colSpan={2} className="px-1.5 py-2.5 text-[13.5px] text-[var(--text)]">Total · {scope === "league" ? "league" : "all comps"}</td>
                <td className={td}>{totals.apps}</td>
                <td className={td}>{totals.minutes.toLocaleString("en-US")}&prime;</td>
                <td className={td}>{totals.goals}</td>
                <td className={td}>{totals.assists}</td>
                {full && extra(totals)}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {!full && hidden > 0 && (
          <div className="flex items-center justify-between pt-1.5 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
            <span>{showAll ? "" : `Scroll ↕ · ${hidden} more ${hidden === 1 ? "season" : "seasons"}`}</span>
            <button type="button" onClick={() => setShowAll((v) => !v)} className="uppercase text-[var(--text)] underline underline-offset-2">
              {showAll ? "Show less ↑" : `Show all ${rows.length} ↓`}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <ExpandableCard
      title="Career · Teams"
      expandedTitle={`Career · ${playerName}`}
      expandedSubtitle={`${count} · ${scope === "league" ? "league only" : "all competitions"} · before 25/26: Soccerdonna, no rating`}
      expandedHeaderRight={scopeToggle}
      headerRight={
        <div className="flex flex-wrap items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          <Toggle value={view} onChange={setView} options={[["seasons", "Seasons"], ["summary", "Summary"]] as const} />
          {scopeToggle}
        </div>
      }
      className="flex-none"
      expandedContent={
        <div className="space-y-4">
          <div className="border-b border-[var(--rule)] pb-4">{summary}</div>
          {table(true)}
        </div>
      }
    >
      <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.03em] text-[var(--text-muted)]">
        {count} · rating from 25/26 · {source}
      </div>
      {rows.length === 0 ? (
        <div className="py-6 text-center text-xs text-[var(--text-muted)]">
          {scope === "league" ? "No league seasons recorded." : "No career stats recorded."}
        </div>
      ) : view === "summary" ? (
        summary
      ) : (
        table(false)
      )}
    </ExpandableCard>
  );
};
