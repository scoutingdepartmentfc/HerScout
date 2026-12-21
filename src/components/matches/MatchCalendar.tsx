"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, BookmarkCheck, Clock, Users, X } from "lucide-react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { LogoLiga } from "@/components/scouting/LogoLiga";
import { Bandera } from "@/components/scouting/Bandera";

export interface CalendarMatch {
  id: string;
  date: string;
  status: string;
  timeConfirmed: boolean;
  competition?: string;
  competitionId?: string;
  competitionCountry?: string;
  competitionLogoUrl?: string | null;
  home: { id?: string; name?: string; badgeUrl?: string | null; score?: number | null };
  away: { id?: string; name?: string; badgeUrl?: string | null; score?: number | null };
}

/** Local calendar day "YYYY-MM-DD" of a date (matches are grouped by the viewer's day, not the UTC one). */
export function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Intensity by number of matches: monochrome Sponda Mono steps
const LEVELS = [
  { min: 25, label: "25+", cell: "bg-[#232321] border-[#5A5A57]", text: "text-[var(--text)]", swatch: "bg-[#5A5A57]" },
  { min: 10, label: "10–24", cell: "bg-[#1B1B1A] border-[#3A3A36]", text: "text-[var(--text)]", swatch: "bg-[#3A3A36]" },
  { min: 3, label: "3–9", cell: "bg-[#151514] border-[#2A2A28]", text: "text-[var(--text)]", swatch: "bg-[#2A2A28]" },
  { min: 1, label: "1–2", cell: "bg-[#111110] border-[#222220]", text: "text-[var(--text-muted)]", swatch: "bg-[#1E1E1C]" },
];
const levelOf = (n: number) => LEVELS.find((l) => n >= l.min)!;

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface ReportMatchMeta {
  count: number;
  scouts: string[];
}

export function MatchCalendar({
  year,
  month,
  matchesByDay,
  reportsByMatch = {},
  reportMetaByMatch = {},
  highlightedTeamNames = [],
  tzShort,
  agenda,
  canOpen,
  onOpenMatch,
  onOpenReport,
  onToggleAgenda,
}: {
  year: number;
  month: number; // 0-11
  matchesByDay: Record<string, CalendarMatch[]>;
  reportsByMatch?: Record<string, number>;
  reportMetaByMatch?: Record<string, ReportMatchMeta>;
  highlightedTeamNames?: string[];
  tzShort?: string;
  agenda: Record<string, unknown>;
  canOpen: (m: CalendarMatch) => boolean;
  onOpenMatch: (m: CalendarMatch) => void;
  onOpenReport?: (m: CalendarMatch) => void;
  onToggleAgenda: (m: CalendarMatch, e: React.MouseEvent) => void;
}) {
  const [pinnedDay, setPinnedDay] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPinnedDay(null);
  }, [year, month]);

  useEffect(() => {
    if (!pinnedDay) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPinnedDay(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pinnedDay]);

  const cells = useMemo(() => {
    const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
    const total = new Date(year, month + 1, 0).getDate();
    const out: Array<string | null> = Array(offset).fill(null);
    for (let d = 1; d <= total; d++) out.push(localDayKey(new Date(year, month, d)));
    while (out.length % 7) out.push(null);
    return out;
  }, [year, month]);
  const today = localDayKey(new Date());
  const monthTotal = Object.entries(matchesByDay)
    .filter(([k]) => k.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`))
    .reduce((n, [, v]) => n + v.length, 0);

  return (
    <div
      ref={rootRef}
      className="pn relative p-3 sm:p-4"
    >
      <div className="grid grid-cols-7 gap-1.5 mb-1.5">
        {WEEKDAYS.map((d) => (
          <div
            key={d}
            className="text-center font-mono text-[10px] uppercase tracking-[0.16em] py-1 text-[var(--text-muted)]"
          >
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((day, idx) => {
          if (!day) return <div key={`e-${idx}`} className="h-16 sm:h-[82px]" />;
          const list = matchesByDay[day] || [];
          const n = list.length;
          const dayReports = list.reduce((sum, m) => sum + (reportsByMatch[m.id] || 0), 0);
          const dayAgenda = list.filter((m) => !!agenda[m.id]).length;
          const lvl = n ? levelOf(n) : null;
          const isToday = day === today;
          const isPast = day < today;
          const isOpen = pinnedDay === day;

          const hlLower = highlightedTeamNames.map((t) => t.toLowerCase());
          const hlMatch =
            hlLower.length > 0
              ? list.find(
                  (m) =>
                    hlLower.some((t) => (m.home.name || "").toLowerCase().includes(t)) ||
                    hlLower.some((t) => (m.away.name || "").toLowerCase().includes(t))
                ) || null
              : null;
          const isDimmedBySearch = hlLower.length > 0 && !hlMatch;

          let hlLabel = "";
          let hlTeam: CalendarMatch["home"] | null = null;
          if (hlMatch) {
            const homeIsTarget = hlLower.some((t) => (hlMatch.home.name || "").toLowerCase().includes(t));
            hlTeam = homeIsTarget ? hlMatch.home : hlMatch.away;
            const opp = homeIsTarget ? hlMatch.away.name : hlMatch.home.name;
            hlLabel = `${homeIsTarget ? "vs" : "at"} ${opp || ""}`;
          }

          return (
            <div key={day} className="relative">
              <button
                type="button"
                disabled={!n}
                onClick={() => setPinnedDay(pinnedDay === day ? null : day)}
                className={`group relative w-full h-16 sm:h-[82px] overflow-hidden border text-left transition-colors ${
                  hlMatch
                    ? "bg-[#1A1A18] border-[var(--paper)] cursor-pointer"
                    : lvl
                    ? `${lvl.cell} hover:border-[var(--text-muted)] cursor-pointer`
                    : "bg-[#0C0C0C] border-[var(--rule)] cursor-default"
                } ${isOpen ? "border-[var(--text)]" : ""} ${
                  isToday ? "border-[var(--text)]" : ""
                } ${isDimmedBySearch ? "opacity-30 hover:opacity-80" : isPast && !isOpen && !hlMatch ? "opacity-70 hover:opacity-100" : ""}`}
              >
                <span
                  className={`absolute left-1.5 top-1 text-[10px] font-mono font-bold ${
                    isToday
                      ? "bg-[var(--paper)] px-1 text-[var(--ink)]"
                      : n
                      ? "text-[var(--text-muted)]"
                      : "text-[var(--text-dim)]"
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
                {dayAgenda > 0 && (
                  <span
                    title={`${dayAgenda} in agenda`}
                    className="absolute right-1.5 top-1 font-mono text-[8.5px] text-[var(--text-muted)]"
                  >
                    ◇ {dayAgenda}
                  </span>
                )}
                {hlMatch && hlTeam ? (
                  <div className="absolute inset-x-1.5 top-5 bottom-5 flex items-center gap-1.5 min-w-0">
                    <EscudoEquipo teamId={hlTeam.id} badgeUrl={hlTeam.badgeUrl} name={hlTeam.name} size={18} />
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-bold text-white truncate">{hlLabel}</div>
                      <div className="font-mono text-[8.5px] uppercase text-[var(--text-muted)] truncate">
                        {hlMatch.status === "Played" ? "FT" : hlMatch.competition || ""}
                      </div>
                    </div>
                  </div>
                ) : (
                  lvl && (
                    <span className="absolute inset-0 flex flex-col items-center justify-center pb-2">
                      <span className={`font-score text-lg sm:text-xl font-bold leading-none ${lvl.text}`}>
                        {n}
                      </span>
                      <span className="hidden sm:block mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
                        {n === 1 ? "MATCH" : "MATCHES"}
                      </span>
                    </span>
                  )
                )}
                {dayReports > 0 && (
                  <span
                    title={`${dayReports} scouting report${dayReports === 1 ? "" : "s"}`}
                    className="absolute inset-x-1 bottom-1 py-[1px] px-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[8px] font-bold leading-tight truncate text-center"
                  >
                    ▣ {dayReports} {dayReports === 1 ? "REPORT" : "REPORTS"}
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {pinnedDay && (matchesByDay[pinnedDay]?.length ?? 0) > 0 && (
        <DayModal
          day={pinnedDay}
          matches={matchesByDay[pinnedDay]}
          reportsByMatch={reportsByMatch}
          reportMetaByMatch={reportMetaByMatch}
          tzShort={tzShort}
          agenda={agenda}
          canOpen={canOpen}
          onOpenMatch={(m) => {
            setPinnedDay(null);
            onOpenMatch(m);
          }}
          onOpenReport={onOpenReport}
          onToggleAgenda={onToggleAgenda}
          onClose={() => setPinnedDay(null)}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 font-mono text-[10px] text-[var(--text-dim)]">
        <div className="flex items-center gap-3">
          {[...LEVELS].reverse().map((l) => (
            <span key={l.label} className="flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 ${l.swatch}`} />
              {l.label}
            </span>
          ))}
        </div>
        <span>
          <span className="font-bold text-[var(--text)]">{monthTotal}</span> MATCHES THIS MONTH · CLICK A DAY TO VIEW
        </span>
      </div>
    </div>
  );
}

function DayModal({
  day,
  matches,
  reportsByMatch = {},
  reportMetaByMatch = {},
  tzShort,
  agenda,
  canOpen,
  onOpenMatch,
  onOpenReport,
  onToggleAgenda,
  onClose,
}: {
  day: string;
  matches: CalendarMatch[];
  reportsByMatch?: Record<string, number>;
  reportMetaByMatch?: Record<string, ReportMatchMeta>;
  tzShort?: string;
  agenda: Record<string, unknown>;
  canOpen: (m: CalendarMatch) => boolean;
  onOpenMatch: (m: CalendarMatch) => void;
  onOpenReport?: (m: CalendarMatch) => void;
  onToggleAgenda: (m: CalendarMatch, e: React.MouseEvent) => void;
  onClose: () => void;
}) {
  const [modalFilter, setModalFilter] = useState<"all" | "reports">("all");
  const withReportsCount = matches.filter((m) => (reportsByMatch[m.id] || 0) > 0).length;
  const visibleMatches = modalFilter === "reports" ? matches.filter((m) => (reportsByMatch[m.id] || 0) > 0) : matches;

  const groups = useMemo(() => {
    const map = new Map<string, CalendarMatch[]>();
    for (const m of [...visibleMatches].sort((a, b) => a.date.localeCompare(b.date))) {
      const k = m.competition || "Other";
      map.set(k, [...(map.get(k) || []), m]);
    }
    return Array.from(map.entries());
  }, [visibleMatches]);

  const title = new Date(day + "T00:00:00").toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6">
      <div className="fixed inset-0 bg-black/80 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className="pn relative z-10 w-full max-w-5xl max-h-[85vh] flex flex-col bg-[#0C0C0C] border border-[var(--panel-border)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[var(--rule)] shrink-0">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
              {title}
            </h2>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mt-1">
              {matches.length} {matches.length === 1 ? "MATCH" : "MATCHES"} · {withReportsCount} WITH MATCH REPORTS
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex border border-[var(--panel-border)]">
              <button
                type="button"
                onClick={() => setModalFilter("all")}
                className={`px-2.5 py-1 font-mono text-[9.5px] uppercase cursor-pointer ${
                  modalFilter === "all" ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)]"
                }`}
              >
                ALL
              </button>
              <button
                type="button"
                onClick={() => setModalFilter("reports")}
                className={`px-2.5 py-1 font-mono text-[9.5px] uppercase cursor-pointer ${
                  modalFilter === "reports" ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)]"
                }`}
              >
                WITH REPORTS · {withReportsCount}
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] transition-colors cursor-pointer"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Full-width summary list */}
        <div className="overflow-y-auto p-5 space-y-4">
          {groups.map(([league, list]) => (
            <div key={league} className="border border-[var(--panel-border)] bg-[#131312]">
              <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-[var(--rule)] bg-[#0E0E0D]">
                <LogoLiga
                  competitionId={list[0].competitionId}
                  competitionName={league}
                  logoUrl={list[0].competitionLogoUrl}
                  size={18}
                  className="shrink-0"
                />
                {list[0].competitionCountry && (
                  <Bandera country={list[0].competitionCountry} size="xs" className="shrink-0" />
                )}
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--text)] truncate">
                  {league}
                </span>
                <span className="ml-auto font-mono text-[10px] text-[var(--text-dim)]">
                  {list.length} {list.length === 1 ? "MATCH" : "MATCHES"}
                </span>
              </div>
              <div className="divide-y divide-[var(--rule)]">
                {list.map((m) => (
                  <MatchLine
                    key={m.id}
                    m={m}
                    reportCount={reportsByMatch[m.id] || 0}
                    reportMeta={reportMetaByMatch[m.id]}
                    tzShort={tzShort}
                    bookmarked={!!agenda[m.id]}
                    openable={canOpen(m)}
                    onOpen={() => onOpenMatch(m)}
                    onOpenReport={onOpenReport ? () => onOpenReport(m) : undefined}
                    onToggleAgenda={(e) => onToggleAgenda(m, e)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}

function MatchLine({
  m,
  reportCount = 0,
  reportMeta,
  tzShort,
  bookmarked,
  openable,
  onOpen,
  onOpenReport,
  onToggleAgenda,
}: {
  m: CalendarMatch;
  reportCount?: number;
  reportMeta?: ReportMatchMeta;
  tzShort?: string;
  bookmarked: boolean;
  openable: boolean;
  onOpen: () => void;
  onOpenReport?: () => void;
  onToggleAgenda: (e: React.MouseEvent) => void;
}) {
  const played = m.status === "Played";
  const live = m.status === "Playing";
  const d = new Date(m.date);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const homeWon = played && (m.home.score ?? 0) > (m.away.score ?? 0);
  const awayWon = played && (m.away.score ?? 0) > (m.home.score ?? 0);

  return (
    <div
      onClick={openable ? onOpen : undefined}
      className={`group grid grid-cols-[76px_1fr_auto_1fr_auto] items-center gap-3 px-4 py-3 transition-colors ${
        reportCount > 0 ? "border-l-2 border-l-[var(--paper)] bg-[#191918]" : ""
      } ${openable ? "cursor-pointer hover:bg-[var(--hi)]" : ""}`}
    >
      {/* Time / Status */}
      <div className="font-mono text-[11px]">
        {played ? (
          <span className="border border-[var(--panel-border)] px-1.5 py-0.5 text-[9.5px] uppercase text-[var(--text-muted)]">
            FT
          </span>
        ) : live ? (
          <span className="border border-[#D21F12] px-1.5 py-0.5 text-[9.5px] uppercase text-[#D21F12] font-bold">
            LIVE
          </span>
        ) : m.timeConfirmed ? (
          <span className="text-[var(--text)] font-bold">
            {time}
            {tzShort && <span className="ml-1 text-[9px] text-[var(--text-dim)]">{tzShort}</span>}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-dim)]">
            <Clock className="h-3 w-3" /> TBC
          </span>
        )}
      </div>

      {/* Home Team (right-aligned) */}
      <div className="flex items-center justify-end gap-2.5 min-w-0">
        <span className={`truncate text-[13px] text-right ${played && !homeWon ? "text-[var(--text-muted)]" : "text-[var(--text)] font-semibold"}`}>
          {m.home.name}
        </span>
        <EscudoEquipo teamId={m.home.id} badgeUrl={m.home.badgeUrl} name={m.home.name} size={20} />
      </div>

      {/* Score / VS */}
      <div className="w-16 text-center font-score text-[15px] font-bold tabular-nums text-[var(--text)]">
        {played || live ? `${m.home.score ?? 0} – ${m.away.score ?? 0}` : <span className="font-mono text-[10px] text-[var(--text-dim)]">VS</span>}
      </div>

      {/* Away Team (left-aligned) */}
      <div className="flex items-center gap-2.5 min-w-0">
        <EscudoEquipo teamId={m.away.id} badgeUrl={m.away.badgeUrl} name={m.away.name} size={20} />
        <span className={`truncate text-[13px] ${played && !awayWon ? "text-[var(--text-muted)]" : "text-[var(--text)] font-semibold"}`}>
          {m.away.name}
        </span>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {reportCount > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onOpenReport) onOpenReport();
              else onOpen();
            }}
            className="bg-[var(--paper)] text-[var(--ink)] px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase cursor-pointer hover:opacity-90"
          >
            ▣ MATCH REPORT{reportMeta?.scouts?.[0] ? ` · ${reportMeta.scouts[0]}` : ""} · {reportCount} RATED
          </button>
        ) : openable ? (
          <span className="border border-[var(--panel-border)] px-2.5 py-1 font-mono text-[9.5px] uppercase text-[var(--text-muted)] inline-flex items-center gap-1">
            <Users className="h-3 w-3" /> LINEUPS
          </span>
        ) : null}
        <button
          type="button"
          onClick={onToggleAgenda}
          className={`p-1.5 border transition-colors cursor-pointer ${
            bookmarked
              ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
              : "border-[var(--panel-border)] text-[var(--text-dim)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
          }`}
          title={bookmarked ? "Remove from Scouting Agenda" : "Add to Scouting Agenda"}
        >
          {bookmarked ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}
