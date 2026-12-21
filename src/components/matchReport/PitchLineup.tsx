"use client";

import React, { useEffect, useState } from "react";
import { scoreColor } from "@/lib/scorePalette";
import type { Draft, MatchContext, Participant } from "./types";

/**
 * Horizontal pitch coordinates (x: 0 = own goal on left, 100 = opponent goal on right; y: 0 = top, 100 = bottom).
 * Matches Sponda Mono 4a horizontal tactical pitch.
 */
const POS_LAYOUT: Record<string, { col: number; y?: number }> = {
  GK: { col: 0, y: 50 },
  LB: { col: 1, y: 16 },
  LWB: { col: 1.5, y: 14 },
  RB: { col: 1, y: 84 },
  RWB: { col: 1.5, y: 86 },
  CB: { col: 1 },
  LCB: { col: 1 },
  RCB: { col: 1 },
  CDM: { col: 2 },
  CM: { col: 2.8 },
  LM: { col: 3, y: 16 },
  RM: { col: 3, y: 84 },
  CAM: { col: 3.6 },
  LW: { col: 3.8, y: 18 },
  RW: { col: 3.8, y: 82 },
  CF: { col: 4.5 },
  ST: { col: 5 },
};

const COL_X = (col: number) => 10 + col * 16.5;

function layoutTeamHorizontal(players: Participant[], drafts: Record<string, Draft>) {
  const starters = players.filter((p) => p.starter);
  const cols = new Map<number, { p: Participant; y?: number }[]>();
  for (const p of starters) {
    const code = (drafts[p.id]?.positionStart || p.positionStart || "CM").toUpperCase();
    const l = POS_LAYOUT[code] || POS_LAYOUT.CM;
    if (!cols.has(l.col)) cols.set(l.col, []);
    cols.get(l.col)!.push({ p, y: l.y });
  }
  const out: { p: Participant; x: number; y: number; pos: string }[] = [];
  cols.forEach((items, col) => {
    const free = items.filter((i) => i.y == null);
    const fixed = items.filter((i) => i.y != null);
    const n = free.length;
    free.forEach((i, idx) => {
      const y = n === 1 ? 50 : 30 + (40 * idx) / (n - 1);
      const pos = (drafts[i.p.id]?.positionStart || i.p.positionStart || "").toUpperCase();
      out.push({ p: i.p, x: COL_X(col), y, pos });
    });
    // Group fixed players by y so two players with the same fixed y never stack on top of each other
    const byY = new Map<number, typeof fixed>();
    for (const i of fixed) {
      const arr = byY.get(i.y!) || [];
      arr.push(i);
      byY.set(i.y!, arr);
    }
    byY.forEach((group, baseY) => {
      group.forEach((i, idx) => {
        let y = baseY;
        if (group.length === 2) {
          y = baseY < 50 ? (idx === 0 ? 13 : 35) : (idx === 0 ? 65 : 87);
        } else if (group.length > 2) {
          y = baseY + (idx - (group.length - 1) / 2) * 14;
        }
        const pos = (drafts[i.p.id]?.positionStart || i.p.positionStart || "").toUpperCase();
        out.push({ p: i.p, x: COL_X(col), y: Math.max(10, Math.min(90, y)), pos });
      });
    });
  });
  return out;
}

function shortPlayerName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name;
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

export function PitchLineup({
  ctx,
  drafts,
  selectedId,
  onSelect,
}: {
  ctx: MatchContext;
  drafts: Record<string, Draft>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [activeSide, setActiveSide] = useState<"home" | "away">("home");

  // Auto-switch pitch side only when selectedId changes
  useEffect(() => {
    if (!selectedId) return;
    const found = ctx.players.find((p) => p.id === selectedId);
    if (found) {
      setActiveSide(found.side);
    }
  }, [selectedId, ctx.players]);

  const ratingOf = (p: Participant) => drafts[p.id]?.matchRating ?? (p.report ? Number(p.report.match_rating) : null);
  const home = ctx.players.filter((p) => p.side === "home");
  const away = ctx.players.filter((p) => p.side === "away");
  const homeRated = home.filter((p) => ratingOf(p) != null).length;
  const awayRated = away.filter((p) => ratingOf(p) != null).length;
  const activePlayers = activeSide === "home" ? home : away;
  const activeTeam = activeSide === "home" ? ctx.match.home : ctx.match.away;

  const hasLineups = !!(
    ctx.match.home.formation ||
    ctx.match.away.formation ||
    ctx.players.some((p) => p.minutes != null)
  );
  const tokens = hasLineups ? layoutTeamHorizontal(activePlayers, drafts) : [];
  const subs = activePlayers.filter((p) => !p.starter);

const OPTA_FORMATIONS: Record<string, string> = {
  "2": "4-4-2",
  "3": "4-1-2-1-2",
  "4": "4-3-3",
  "5": "4-5-1",
  "6": "4-4-1-1",
  "7": "4-1-4-1",
  "8": "4-2-3-1",
  "9": "4-3-2-1",
  "10": "5-3-2",
  "11": "5-4-1",
  "12": "3-5-2",
  "13": "3-4-3",
  "14": "4-2-2-2",
  "15": "3-4-2-1",
  "16": "3-4-1-2",
  "17": "3-1-4-2",
  "18": "4-3-1-2",
};

const fmtFormation = (f?: string | null) => (!f ? "—" : OPTA_FORMATIONS[f.trim()] || f);

  const formationLabel = () => {
    const first = activePlayers.find((x) => x.starter);
    const s = first ? drafts[first.id] : undefined;
    const start = fmtFormation(s?.systemStart || activeTeam.formation);
    const end = s?.systemEnd ? fmtFormation(s.systemEnd) : null;
    return `${activeTeam.name.toUpperCase()} · ${start}${end && end !== start ? ` → ${end}` : ""}`;
  };

  if (!hasLineups) {
    const renderSquadBox = (title: string, players: Participant[]) => (
      <div className="pn flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--rule)] shrink-0">
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--text)] truncate">
            {title}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] shrink-0">
            {players.length} PLAYERS
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 grid grid-cols-2 gap-1.5 content-start">
          {players.map((p) => {
            const isSel = p.id === selectedId;
            const r = ratingOf(p);
            const pos = drafts[p.id]?.positionStart || p.positionStart || "—";
            return (
              <button
                key={p.id}
                type="button"
                disabled={!p.inDatabase}
                onClick={() => p.inDatabase && onSelect(p.id)}
                className={`flex items-center gap-2.5 border px-2.5 py-2 text-left transition-colors ${
                  isSel
                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                    : p.inDatabase
                    ? "border-[var(--panel-border)] bg-[#0C0C0C] text-[var(--text)] hover:border-[var(--rule-strong)]"
                    : "border-[var(--panel-border)]/50 bg-[#0C0C0C]/50 opacity-40 cursor-not-allowed"
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full border overflow-hidden shrink-0 flex items-center justify-center font-mono text-[10px] font-bold ${
                    isSel ? "border-[var(--ink)]/30 bg-[var(--ink)]/10 text-[var(--ink)]" : "border-[var(--rule-strong)] bg-[#1B1B1A] text-[var(--text)]"
                  }`}
                >
                  {p.photoUrl ? (
                    <img src={p.photoUrl} alt={p.name} className="w-full h-full object-cover object-top mono-photo" />
                  ) : (
                    p.shirt ?? "•"
                  )}
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[11.5px] font-semibold truncate">
                    {p.shirt != null && (
                      <span className={`font-mono mr-1 ${isSel ? "text-[var(--ink)]/70" : "text-[var(--text-muted)]"}`}>
                        {p.shirt}
                      </span>
                    )}
                    {p.name}
                    {p.watchlist && <span className="ml-1">★</span>}
                  </div>
                  <div className={`font-mono text-[9.5px] truncate ${isSel ? "text-[var(--ink)]/70" : "text-[var(--text-muted)]"}`}>
                    {pos}
                  </div>
                </div>
                {r != null && (
                  <span
                    className="font-mono text-[11px] font-bold shrink-0"
                    style={{ color: isSel ? "#111111" : scoreColor(r, 10) }}
                  >
                    {r.toFixed(1)}
                  </span>
                )}
              </button>
            );
          })}
          {players.length === 0 && (
            <div className="col-span-2 py-6 text-center font-mono text-[10.5px] text-[var(--text-dim)]">
              No players found for this team
            </div>
          )}
        </div>
      </div>
    );

    return (
      <div className="flex flex-col gap-3 h-full min-h-[520px]">
        {renderSquadBox(ctx.match.home.name, home)}
        {renderSquadBox(ctx.match.away.name, away)}
      </div>
    );
  }

  return (
    <div className="pn p-4 flex flex-col gap-3 h-full min-h-0">
      {/* Top row: formation + team switcher + legend */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex border border-[var(--panel-border)]">
            <button
              type="button"
              onClick={() => setActiveSide("home")}
              className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                activeSide === "home"
                  ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {ctx.match.home.name} · {homeRated} / {home.length}
            </button>
            <button
              type="button"
              onClick={() => setActiveSide("away")}
              className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                activeSide === "away"
                  ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {ctx.match.away.name} · {awayRated} / {away.length}
            </button>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
            {formationLabel()}
          </span>
        </div>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
          ★ = TARGET · CLICK A PLAYER
        </span>
      </div>

      {/* Monochrome Horizontal Pitch */}
      <div className="relative flex-1 min-h-[420px] bg-[#0C0C0C] border border-[var(--panel-border)] overflow-hidden select-none">
        <svg
          viewBox="0 0 600 380"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Outer boundary */}
          <rect x="14" y="14" width="572" height="352" fill="none" stroke="#222220" strokeWidth="1" />
          {/* Halfway line */}
          <line x1="300" y1="14" x2="300" y2="366" stroke="#222220" strokeWidth="1" />
          {/* Center circle */}
          <circle cx="300" cy="190" r="52" fill="none" stroke="#222220" strokeWidth="1" />
          <circle cx="300" cy="190" r="2" fill="#222220" />
          {/* Left penalty box */}
          <rect x="14" y="96" width="84" height="188" fill="none" stroke="#222220" strokeWidth="1" />
          <rect x="14" y="142" width="30" height="96" fill="none" stroke="#222220" strokeWidth="1" />
          {/* Right penalty box */}
          <rect x="502" y="96" width="84" height="188" fill="none" stroke="#222220" strokeWidth="1" />
          <rect x="556" y="142" width="30" height="96" fill="none" stroke="#222220" strokeWidth="1" />
        </svg>

        {tokens.map(({ p, x, y, pos }) => {
          const r = ratingOf(p);
          const sel = p.id === selectedId;
          return (
              <button
              key={p.id}
              type="button"
              onClick={() => p.inDatabase && onSelect(p.id)}
              disabled={!p.inDatabase}
              title={p.inDatabase ? p.name : `${p.name} · not in the Player Database`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center w-[98px] group disabled:opacity-35 cursor-pointer transition-opacity ${
                r == null && !sel ? "opacity-55 hover:opacity-100" : ""
              }`}
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              <span className="relative">
                <span
                  className={`block w-9 h-9 rounded-full overflow-hidden bg-[#1B1B1A] transition-all ${
                    sel
                      ? "border-2 border-[var(--paper)] ring-4 ring-[var(--paper)]/20"
                      : "border border-white/70 group-hover:border-[var(--paper)]"
                  }`}
                >
                  {p.photoUrl ? (
                    <img src={p.photoUrl} alt={p.name} className="w-full h-full object-cover object-top mono-photo" />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center font-mono text-[10px] font-bold text-[var(--text-muted)]">
                      {p.shirt ?? "•"}
                    </span>
                  )}
                </span>
                {p.shirt != null && (
                  <span className="absolute -bottom-0.5 -left-2.5 min-w-[18px] text-center bg-[#0C0C0C] border border-white/30 px-1 py-[1px] font-mono text-[9.5px] font-bold leading-none text-[var(--text)]">
                    {p.shirt}
                  </span>
                )}
              </span>
              <span
                className={`mt-1.5 text-[11px] font-semibold whitespace-nowrap truncate max-w-[96px] ${
                  sel ? "text-[var(--text)]" : "text-[var(--text)]/90"
                }`}
              >
                {shortPlayerName(p.name)}
                {p.watchlist && <span className="ml-1 text-[var(--text)]">★</span>}
              </span>
              {r != null ? (
                <span
                  className="font-mono text-[10.5px] font-bold leading-tight mt-0.5 inline-flex items-center gap-0.5"
                  style={{ color: scoreColor(r, 10) }}
                >
                  <span>✓</span>
                  <span>{r.toFixed(1)}</span>
                </span>
              ) : (
                <span className="font-mono text-[9.5px] uppercase text-[var(--text-dim)] leading-tight mt-0.5">
                  {pos || "—"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Subs who played */}
      {subs.length > 0 && (
        <div className="pt-1 space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            SUBS WHO PLAYED
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px]">
            {subs.map((p) => {
              const r = ratingOf(p);
              const on = p.events.find((e) => e.type === "sub_on")?.min;
              const sel = p.id === selectedId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => p.inDatabase && onSelect(p.id)}
                  disabled={!p.inDatabase}
                  className={`inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer ${
                    sel ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <span className="font-semibold text-[var(--text)]">{shortPlayerName(p.name)}</span>
                  {on != null && <span className="font-mono text-[10px] text-[var(--text-dim)]">{on}&apos;</span>}
                  {r != null ? (
                    <span className="font-mono text-[11px] font-bold" style={{ color: scoreColor(r, 10) }}>
                      {r.toFixed(1)}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] text-[var(--text-dim)]">—</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
