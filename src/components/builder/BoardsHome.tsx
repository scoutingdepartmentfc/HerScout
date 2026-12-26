"use client";

import React, { useMemo, useState } from "react";
import { MoreHorizontal, Plus, Search, Star } from "lucide-react";
import {
  type BuilderBoard,
  filterChipsOf,
  formatRelativeTime,
} from "@/lib/builderBoard";
import { scoreColor } from "@/lib/scorePalette";

const MINI_COORDS: Record<string, { x: number; y: number }[]> = {
  "4-3-3": [
    { x: 8, y: 50 },
    { x: 25, y: 18 }, { x: 25, y: 40 }, { x: 25, y: 60 }, { x: 25, y: 82 },
    { x: 50, y: 26 }, { x: 47, y: 50 }, { x: 50, y: 74 },
    { x: 76, y: 20 }, { x: 82, y: 50 }, { x: 76, y: 80 },
  ],
  "4-4-2": [
    { x: 8, y: 50 },
    { x: 25, y: 18 }, { x: 25, y: 40 }, { x: 25, y: 60 }, { x: 25, y: 82 },
    { x: 52, y: 18 }, { x: 52, y: 40 }, { x: 52, y: 60 }, { x: 52, y: 82 },
    { x: 78, y: 36 }, { x: 78, y: 64 },
  ],
  "4-2-3-1": [
    { x: 8, y: 50 },
    { x: 25, y: 18 }, { x: 25, y: 40 }, { x: 25, y: 60 }, { x: 25, y: 82 },
    { x: 44, y: 36 }, { x: 44, y: 64 },
    { x: 64, y: 20 }, { x: 64, y: 50 }, { x: 64, y: 80 },
    { x: 82, y: 50 },
  ],
  "3-5-2": [
    { x: 8, y: 50 },
    { x: 25, y: 26 }, { x: 25, y: 50 }, { x: 25, y: 74 },
    { x: 50, y: 14 }, { x: 46, y: 35 }, { x: 54, y: 50 }, { x: 46, y: 65 }, { x: 50, y: 86 },
    { x: 78, y: 36 }, { x: 78, y: 64 },
  ],
  "3-4-3": [
    { x: 8, y: 50 },
    { x: 25, y: 26 }, { x: 25, y: 50 }, { x: 25, y: 74 },
    { x: 52, y: 18 }, { x: 52, y: 40 }, { x: 52, y: 60 }, { x: 52, y: 82 },
    { x: 78, y: 20 }, { x: 82, y: 50 }, { x: 78, y: 80 },
  ],
  "5-3-2": [
    { x: 8, y: 50 },
    { x: 28, y: 14 }, { x: 24, y: 34 }, { x: 24, y: 50 }, { x: 24, y: 66 }, { x: 28, y: 86 },
    { x: 52, y: 28 }, { x: 50, y: 50 }, { x: 52, y: 72 },
    { x: 78, y: 36 }, { x: 78, y: 64 },
  ],
};

function MiniPitch({ formation, pinned }: { formation: string; pinned?: boolean }) {
  const dots = MINI_COORDS[formation] || MINI_COORDS["4-3-3"];
  return (
    <div className="relative w-full h-[142px] bg-[#0B0B0A] border border-[var(--rule)] overflow-hidden">
      <svg viewBox="0 0 200 120" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
        <line x1="100" y1="0" x2="100" y2="120" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        <circle cx="100" cy="60" r="18" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        <rect x="0" y="28" width="24" height="64" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        <rect x="176" y="28" width="24" height="64" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
      </svg>
      <span className="absolute left-2.5 top-2 font-mono text-[9.5px] text-[var(--text-dim)]">{formation}</span>
      {pinned && <Star className="w-3 h-3 text-[var(--text)] fill-current absolute right-2.5 top-2" />}
      {dots.map((d, i) => (
        <span
          key={i}
          style={{ left: `${d.x}%`, top: `${d.y}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-[var(--paper)]"
        />
      ))}
    </div>
  );
}

function boardSummary(b: BuilderBoard) {
  const starters = Object.values(b.team || {})
    .map((arr) => (Array.isArray(arr) ? arr[0] : null))
    .filter(Boolean);
  const sorted = [...starters].sort((a, x) => (x.notaGlobal ?? 0) - (a.notaGlobal ?? 0));
  const scores = starters.map((p) => p.notaGlobal).filter((v) => typeof v === "number") as number[];
  const avg = scores.length ? scores.reduce((a, c) => a + c, 0) / scores.length : null;
  return {
    faces: sorted.slice(0, 3),
    avg,
    count: starters.length,
  };
}

interface BoardsHomeProps {
  boards: BuilderBoard[];
  currentUserName: string;
  leagues: { id: string; name: string }[];
  onOpenBoard: (b: BuilderBoard) => void;
  onCreateBlank: () => void;
  onCreateBestXI: (leagueName: string) => void;
  onCreateFromSquad: () => void;
  onDuplicateBoard: (b: BuilderBoard) => void;
  onRenameBoard: (id: string, name: string) => void;
  onEditNote: (id: string, note: string) => void;
  onTogglePin: (b: BuilderBoard) => void;
  onToggleArchive: (b: BuilderBoard) => void;
  onOpenShare: (b: BuilderBoard) => void;
  onDeleteBoard: (b: BuilderBoard) => void;
}

export function BoardsHome({
  boards,
  currentUserName,
  leagues,
  onOpenBoard,
  onCreateBlank,
  onCreateBestXI,
  onCreateFromSquad,
  onDuplicateBoard,
  onRenameBoard,
  onEditNote,
  onTogglePin,
  onToggleArchive,
  onOpenShare,
  onDeleteBoard,
}: BoardsHomeProps) {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"all" | "mine" | "shared" | "pinned" | "archived">("all");
  const [sortBy, setSortBy] = useState<"opened" | "edited" | "name" | "created">("opened");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [leaguePickerOpen, setLeaguePickerOpen] = useState(false);

  const activeBoards = useMemo(() => boards.filter((b) => !b.boardState?.archived), [boards]);
  const archivedBoards = useMemo(() => boards.filter((b) => !!b.boardState?.archived), [boards]);
  const mineBoards = useMemo(
    () => activeBoards.filter((b) => !b.createdByName || b.createdByName === currentUserName),
    [activeBoards, currentUserName]
  );
  const sharedBoards = useMemo(
    () => activeBoards.filter((b) => (b.boardState?.shares?.length || 0) > 0 || (b.createdByName && b.createdByName !== currentUserName)),
    [activeBoards, currentUserName]
  );
  const pinnedBoards = useMemo(() => activeBoards.filter((b) => !!b.boardState?.pinned), [activeBoards]);

  const continueBoard = useMemo(() => {
    if (!activeBoards.length) return null;
    return [...activeBoards].sort((a, b) =>
      String(b.lastOpenedAt || b.savedAt).localeCompare(String(a.lastOpenedAt || a.savedAt))
    )[0];
  }, [activeBoards]);

  const filtered = useMemo(() => {
    const base =
      tab === "archived"
        ? archivedBoards
        : tab === "mine"
        ? mineBoards
        : tab === "shared"
        ? sharedBoards
        : tab === "pinned"
        ? pinnedBoards
        : activeBoards;
    const q = search.trim().toLowerCase();
    const matched = q
      ? base.filter(
          (b) =>
            b.name.toLowerCase().includes(q) ||
            (b.boardState?.note || "").toLowerCase().includes(q) ||
            filterChipsOf(b.boardState?.filters || ({} as any)).some((c) => c.toLowerCase().includes(q))
        )
      : base;
    return [...matched].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "created") return String(b.createdAt).localeCompare(String(a.createdAt));
      if (sortBy === "edited") return String(b.savedAt).localeCompare(String(a.savedAt));
      return String(b.lastOpenedAt || b.savedAt).localeCompare(String(a.lastOpenedAt || a.savedAt));
    });
  }, [tab, archivedBoards, mineBoards, sharedBoards, pinnedBoards, activeBoards, search, sortBy]);

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
        <div>
          <h1 className="page-title">11 BUILDER</h1>
          <p className="page-subtitle mt-1">Open a board or start a new one. Everything saves automatically.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="SEARCH BOARDS"
              className="pl-8 pr-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)] w-[180px]"
            />
          </div>
          <button
            type="button"
            onClick={onCreateBlank}
            className="px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" /> NEW BOARD
          </button>
        </div>
      </div>

      {/* Continue card first (26a) */}
      {continueBoard && !search.trim() && tab === "all" && (() => {
        const s = boardSummary(continueBoard);
        const chips = filterChipsOf(continueBoard.boardState?.filters || ({} as any));
        return (
          <div className="pn p-4 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-center">
            <MiniPitch formation={continueBoard.formation} pinned={continueBoard.boardState?.pinned} />
            <div className="flex flex-col justify-between gap-3 min-w-0">
              <div className="space-y-2">
                <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  CONTINUE WHERE YOU LEFT OFF
                </div>
                <div className="font-display text-[28px] font-extrabold uppercase text-[var(--text)] leading-none truncate">
                  {continueBoard.name}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {chips.slice(0, 3).map((c) => (
                    <span key={c} className="border border-[var(--panel-border)] px-2 py-0.5 font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                      {c}
                    </span>
                  ))}
                  <span className="border border-[var(--panel-border)] px-2 py-0.5 font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                    {(continueBoard.boardState?.scoreMode || "league").toUpperCase()}
                  </span>
                  <span className="border border-[var(--panel-border)] px-2 py-0.5 font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                    {continueBoard.boardState?.viewMode === "top10" ? "TOP 10" : "Nº1 ONLY"}
                  </span>
                </div>
                {continueBoard.boardState?.note && (
                  <p className="text-[12.5px] text-[var(--text-muted)] truncate">{continueBoard.boardState.note}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {s.faces.map((f: any) => (
                      <div key={f.id} className="w-7 h-7 rounded-full overflow-hidden border border-[#0C0C0C] bg-[#1B1B1A]">
                        {f.photoUrl && <img src={f.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
                      </div>
                    ))}
                  </div>
                  {s.avg != null && (
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      AVG <strong className="font-score text-[13px]" style={{ color: scoreColor(Math.round(s.avg), 100) }}>{s.avg.toFixed(1)}</strong> · {s.count}
                    </span>
                  )}
                </div>

                <span className="font-mono text-[10px] text-[var(--text-dim)]">
                  Opened {formatRelativeTime(continueBoard.lastOpenedAt)} · {continueBoard.updatedByName || continueBoard.createdByName || "Scout"}
                </span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenBoard(continueBoard)}
                  className="px-4 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.1em] cursor-pointer"
                >
                  OPEN
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateBoard(continueBoard)}
                  className="px-4 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
                >
                  DUPLICATE
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Filter Tabs + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap border border-[var(--panel-border)]">
          {(
            [
              ["all", `ALL · ${activeBoards.length}`],
              ["mine", `MINE · ${mineBoards.length}`],
              ["shared", `SHARED WITH ME · ${sharedBoards.length}`],
              ["pinned", `★ PINNED · ${pinnedBoards.length}`],
              ["archived", `ARCHIVED${archivedBoards.length ? ` · ${archivedBoards.length}` : ""}`],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer ${
                tab === k ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)] hover:text-white"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-[var(--text-muted)]">
          <span>SORT ·</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-[#0C0C0C] border border-[var(--panel-border)] px-2.5 py-1.5 text-[var(--text)] outline-none cursor-pointer"
          >
            <option value="opened">Last opened</option>
            <option value="edited">Last edited</option>
            <option value="name">Name</option>
            <option value="created">Created</option>
          </select>
        </div>
      </div>

      {/* Boards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* + New board quick card (26a) */}
        <div className="border border-dashed border-[var(--panel-border)] bg-[#0C0C0C] p-5 flex flex-col justify-center items-center gap-3 min-h-[270px]">
          <Plus className="w-5 h-5 text-[var(--text-muted)]" />
          <div className="text-[14px] font-bold text-[var(--text)]">New board</div>
          <div className="w-full space-y-1.5 pt-1">
            <button
              type="button"
              onClick={onCreateBlank}
              className="w-full py-2 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-white hover:border-[var(--rule-strong)] cursor-pointer"
            >
              BLANK PITCH
            </button>
            <button
              type="button"
              onClick={() => setLeaguePickerOpen((v) => !v)}
              className="w-full py-2 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-white hover:border-[var(--rule-strong)] cursor-pointer"
            >
              BEST XI OF A LEAGUE
            </button>
            {leaguePickerOpen && (
              <select
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    setLeaguePickerOpen(false);
                    onCreateBestXI(e.target.value);
                  }
                }}
                className="w-full px-2 py-1.5 bg-[#131312] border border-[var(--paper)] font-mono text-[10px] text-white outline-none"
              >
                <option value="">Choose league...</option>
                {leagues.map((l) => (
                  <option key={l.id} value={l.name}>{l.name}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onCreateFromSquad}
              className="w-full py-2 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-white hover:border-[var(--rule-strong)] cursor-pointer"
            >
              FROM MY SQUAD
            </button>
            <button
              type="button"
              onClick={() => continueBoard && onDuplicateBoard(continueBoard)}
              disabled={!continueBoard}
              className="w-full py-2 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-white hover:border-[var(--rule-strong)] disabled:opacity-35 cursor-pointer"
            >
              DUPLICATE A BOARD
            </button>
          </div>
        </div>

        {/* Board Cards */}
        {filtered.map((b) => {
          const s = boardSummary(b);
          const chips = filterChipsOf(b.boardState?.filters || ({} as any));
          const extraChips = Math.max(0, chips.length - 3);
          return (
            <div
              key={b.id}
              onClick={() => onOpenBoard(b)}
              className="pn p-3.5 flex flex-col gap-2.5 cursor-pointer hover:border-[var(--rule-strong)] transition-colors relative"
            >
              <MiniPitch formation={b.formation} pinned={b.boardState?.pinned} />

              <div className="flex items-start justify-between gap-2">
                <div className="text-[15px] font-bold text-[var(--text)] truncate">{b.name}</div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuId(menuId === b.id ? null : b.id);
                  }}
                  className="p-1 text-[var(--text-muted)] hover:text-white shrink-0"
                  aria-label="Board menu"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {menuId === b.id && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-3 top-[185px] z-30 w-40 bg-[#131312] border border-[var(--rule-strong)] py-1 shadow-2xl font-mono text-[10px] uppercase"
                >
                  {[
                    ["Rename", () => {
                      const next = window.prompt("Rename board:", b.name)?.trim();
                      if (next) onRenameBoard(b.id, next);
                    }],
                    ["Edit note", () => {
                      const next = window.prompt("Board note:", b.boardState?.note || "");
                      if (next !== null) onEditNote(b.id, next);
                    }],
                    ["Duplicate", () => onDuplicateBoard(b)],
                    ["Share", () => onOpenShare(b)],
                    [b.boardState?.pinned ? "Unpin" : "Pin", () => onTogglePin(b)],
                    [b.boardState?.archived ? "Unarchive" : "Archive", () => onToggleArchive(b)],
                    ["Delete", () => {
                      if (window.confirm(`Delete "${b.name}"?`)) onDeleteBoard(b);
                    }],
                  ].map(([lbl, fn]) => (
                    <button
                      key={lbl as string}
                      type="button"
                      onClick={() => {
                        setMenuId(null);
                        (fn as () => void)();
                      }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[var(--hi)] cursor-pointer ${
                        lbl === "Delete" ? "text-[#D21F12]" : "text-[var(--text)]"
                      }`}
                    >
                      {lbl as string}
                    </button>
                  ))}
                </div>
              )}

              {/* Filter Chips */}
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {chips.slice(0, 3).map((c) => (
                    <span key={c} className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[8.5px] uppercase text-[var(--text-muted)]">
                      {c}
                    </span>
                  ))}
                  {extraChips > 0 && (
                    <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[8.5px] text-[var(--text-dim)]">
                      +{extraChips}
                    </span>
                  )}
                </div>
              )}

              {b.boardState?.note && (
                <p className="text-[11.5px] text-[var(--text-muted)] truncate">{b.boardState.note}</p>
              )}

              <div className="mt-auto pt-2 border-t border-[var(--rule)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="flex -space-x-1.5">
                    {s.faces.map((f: any) => (
                      <div key={f.id} className="w-6 h-6 rounded-full overflow-hidden border border-[#0C0C0C] bg-[#1B1B1A]">
                        {f.photoUrl && <img src={f.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
                      </div>
                    ))}
                  </div>
                  {s.avg != null && (
                    <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      AVG <strong style={{ color: scoreColor(Math.round(s.avg), 100) }}>{s.avg.toFixed(1)}</strong> · {s.count}
                    </span>
                  )}
                </div>
                <span className="font-mono text-[9.5px] text-[var(--text-dim)] truncate">
                  Opened {formatRelativeTime(b.lastOpenedAt)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
