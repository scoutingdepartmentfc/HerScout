"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pencil, Plus, User, X } from "lucide-react";
import { snapMatchRating } from "@/lib/matchReportLogic";
import { scoreColor } from "@/lib/scorePalette";
import { SPONDA_TEC_TAC_TAGS } from "@/lib/spondaReportOptions";
import { RatingBar } from "./controls";
import {
  FORMATIONS,
  POSITION_CODES,
  type Draft,
  type MatchContext,
  type Participant,
} from "./types";

const OPTA_FORMATIONS: Record<string, string> = {
  "2": "4-4-2", "442": "4-4-2", "3": "4-1-2-1-2", "4": "4-3-3", "433": "4-3-3", "5": "4-5-1", "6": "4-4-1-1",
  "7": "4-1-4-1", "8": "4-2-3-1", "4231": "4-2-3-1", "9": "4-3-2-1", "10": "5-3-2", "11": "5-4-1",
  "12": "3-5-2", "13": "3-4-3", "14": "4-2-2-2", "15": "3-4-2-1", "16": "3-4-1-2",
  "17": "3-1-4-2", "18": "4-3-1-2",
};
const fmtFormation = (f?: string | null) => (!f ? "—" : OPTA_FORMATIONS[f.trim()] || f);

const TAG_CATEGORIES = SPONDA_TEC_TAC_TAGS.filter((c) => !c.gkOnly);
const ALL_TAGS = Array.from(new Set(SPONDA_TEC_TAC_TAGS.flatMap((c) => c.tags)));

export function RatingPanel({
  player: p,
  draft: d,
  onChange,
  index,
  total,
  onPrev,
  onNext,
  onSkip,
  onSave,
  onSaveNext,
  onDelete,
  saving,
  error,
}: {
  ctx: MatchContext;
  player: Participant;
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
  onSave: () => void;
  onSaveNext: () => void;
  onDelete?: () => void;
  saving: boolean;
  error: string | null;
  onClose?: () => void;
  matchNote?: string;
}) {
  const [editPos, setEditPos] = useState(false);
  const [editSys, setEditSys] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const [selectedCat, setSelectedCat] = useState<string>(TAG_CATEGORIES[0]?.category || "01 On the ball");

  const rating = d.matchRating;
  const ev = p.eventing;
  const kv = (v: number | null | undefined) => (v == null ? "—" : v);

  const categoryTags = useMemo(() => {
    const found = SPONDA_TEC_TAC_TAGS.find((c) => c.category === selectedCat);
    return found ? found.tags : [];
  }, [selectedCat]);

  const tagMatches = tagQuery.trim()
    ? ALL_TAGS.filter((t) => t.toLowerCase().includes(tagQuery.toLowerCase()) && !d.tagsSeen.includes(t)).slice(0, 8)
    : [];

  const toggleTag = (t: string) =>
    onChange({ tagsSeen: d.tagsSeen.includes(t) ? d.tagsSeen.filter((x) => x !== t) : [...d.tagsSeen, t] });

  const selCls =
    "bg-[#0C0C0C] border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text)] outline-none focus:border-[var(--text)]";

  return (
    <div className="pn flex flex-col h-full min-h-0 overflow-hidden">
      {/* Player Header */}
      <div className="px-5 py-3.5 border-b border-[var(--rule)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-14 h-14 rounded-full overflow-hidden bg-[#1B1B1A] border border-[var(--rule-strong)] shrink-0 flex items-center justify-center">
            {p.photoUrl ? (
              <img src={p.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />
            ) : (
              <User className="w-5 h-5 text-[var(--text-dim)]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Link
                href={`/players/${p.id}`}
                target="_blank"
                className="text-[16px] font-bold text-[var(--text)] hover:underline truncate"
              >
                {p.name}
              </Link>
              {p.watchlist && <span className="text-[var(--text)] text-[12px]">★</span>}
            </div>
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
              {p.shirt != null && <span>#{p.shirt}</span>}
              <span>·</span>
              {editPos ? (
                <span className="inline-flex items-center gap-1">
                  <select className={selCls} value={d.positionStart || ""} onChange={(e) => onChange({ positionStart: e.target.value })}>
                    {POSITION_CODES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <span>→</span>
                  <select className={selCls} value={d.positionEnd || ""} onChange={(e) => onChange({ positionEnd: e.target.value })}>
                    {POSITION_CODES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <button type="button" onClick={() => setEditPos(false)} className="text-[var(--text)] underline ml-0.5">
                    OK
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditPos(true)}
                  className="inline-flex items-center gap-1 hover:text-[var(--text)] cursor-pointer"
                  title="Edit position"
                >
                  <span>
                    {d.positionStart || "—"}
                    {d.positionEnd && d.positionEnd !== d.positionStart ? ` → ${d.positionEnd}` : ""}
                  </span>
                  <Pencil className="w-2.5 h-2.5 opacity-60" />
                </button>
              )}
              <span>·</span>
              {editSys ? (
                <span className="inline-flex items-center gap-1">
                  <select className={selCls} value={d.systemStart || ""} onChange={(e) => onChange({ systemStart: e.target.value })}>
                    <option value="">—</option>
                    {FORMATIONS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <span>→</span>
                  <select className={selCls} value={d.systemEnd || ""} onChange={(e) => onChange({ systemEnd: e.target.value })}>
                    <option value="">—</option>
                    {FORMATIONS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <button type="button" onClick={() => setEditSys(false)} className="text-[var(--text)] underline ml-0.5">
                    OK
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditSys(true)}
                  className="inline-flex items-center gap-1 hover:text-[var(--text)] cursor-pointer"
                  title="Edit system"
                >
                  <span>
                    {fmtFormation(d.systemStart)}
                    {d.systemEnd && d.systemEnd !== d.systemStart ? ` → ${fmtFormation(d.systemEnd)}` : ""}
                  </span>
                </button>
              )}
              {p.minutes != null && (
                <>
                  <span>·</span>
                  <span>{p.minutes}&apos;</span>
                </>
              )}
              {ev.goals ? (
                <>
                  <span>·</span>
                  <span>{ev.goals} GOAL{ev.goals > 1 ? "S" : ""}</span>
                </>
              ) : null}
              {ev.assists ? (
                <>
                  <span>·</span>
                  <span>{ev.assists} AST</span>
                </>
              ) : null}
            </div>
          </div>
        </div>

        {/* Right: Pagination */}
        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10.5px] text-[var(--text-muted)]">
          <button
            type="button"
            onClick={onPrev}
            className="p-1 hover:text-[var(--text)] transition-colors cursor-pointer"
            aria-label="Previous player"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="tabular-nums">
            {index + 1} / {total}
          </span>
          <button
            type="button"
            onClick={onNext}
            className="p-1 hover:text-[var(--text)] transition-colors cursor-pointer"
            aria-label="Next player"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
        {/* 6-col Eventing Strip (read-only) */}
        <div className="grid grid-cols-6 gap-2 pb-3 border-b border-[var(--rule)]">
          {[
            ["GOALS", kv(ev.goals)],
            ["AST", kv(ev.assists)],
            ["SHOTS", ev.shots != null ? `${ev.shots}${ev.shots_on != null ? ` (${ev.shots_on})` : ""}` : "—"],
            ["KEY P.", kv(ev.key_passes)],
            ["DRIB.", ev.dribbles_att != null ? `${ev.dribbles_won ?? 0}/${ev.dribbles_att}` : "—"],
            ["DUELS", ev.duels_total != null ? `${ev.duels_won ?? 0}/${ev.duels_total}` : "—"],
          ].map(([label, val]) => (
            <div key={String(label)}>
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">{label}</div>
              <div className="text-[14px] font-bold text-[var(--text)] tabular-nums mt-0.5">{val}</div>
            </div>
          ))}
        </div>

        {/* MATCH RATING /10 (keys 1-0 + -½ / +½) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.12em]">
            <span className="text-[var(--text-muted)]">MATCH RATING /10 · KEYS 1–0</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ matchRating: snapMatchRating((rating ?? 6) - 0.5) })}
                className="px-2 py-0.5 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
              >
                − ½
              </button>
              <button
                type="button"
                onClick={() => onChange({ matchRating: snapMatchRating((rating ?? 6) + 0.5) })}
                className="px-2 py-0.5 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
              >
                + ½
              </button>
            </div>
          </div>

          <RatingBar value={rating} onChange={(v) => onChange({ matchRating: v })} />

          <div className="flex items-baseline gap-2">
            <span
              className="font-score text-[34px] font-bold leading-none tabular-nums"
              style={{ color: rating != null ? scoreColor(rating, 10) : "var(--text-dim)" }}
            >
              {rating != null ? rating.toFixed(1) : "—"}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-dim)]">/ 10</span>
          </div>
        </div>

        {/* COMMENT (optional) */}
        <div className="pt-2 border-t border-[var(--rule)] space-y-2">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            COMMENT · OPTIONAL
          </div>
          <textarea
            rows={3}
            value={d.playerNote}
            onChange={(e) => onChange({ playerNote: e.target.value })}
            placeholder="What did you see today? (optional)"
            className="w-full px-3 py-2.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)] resize-y"
          />
        </div>

        {/* TAGS SEEN TODAY (with category dropdown + search/create) */}
        <div className="pt-2 border-t border-[var(--rule)] space-y-3">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            TAGS SEEN TODAY
          </div>

          {/* Chosen tags */}
          {d.tagsSeen.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {d.tagsSeen.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleTag(t)}
                  className="px-2.5 py-1 bg-[var(--paper)] text-[var(--ink)] border border-[var(--paper)] font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{t}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
            </div>
          )}

          {/* Add tag search + Category dropdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="relative">
              <div className="flex items-center border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1.5">
                <Plus className="w-3.5 h-3.5 text-[var(--text-dim)] mr-1.5 shrink-0" />
                <input
                  value={tagQuery}
                  onChange={(e) => setTagQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && tagQuery.trim()) {
                      e.preventDefault();
                      toggleTag(tagMatches[0] || tagQuery.trim());
                      setTagQuery("");
                    }
                  }}
                  placeholder="Add tag..."
                  className="w-full bg-transparent text-[11.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none"
                />
              </div>
              {tagMatches.length > 0 && (
                <div className="absolute z-20 mt-1 w-full border border-[var(--panel-border)] bg-[#131312] p-1 shadow-xl max-h-40 overflow-y-auto">
                  {tagMatches.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        toggleTag(t);
                        setTagQuery("");
                      }}
                      className="block w-full px-2.5 py-1.5 text-left font-mono text-[10.5px] text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)]"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <select
              value={selectedCat}
              onChange={(e) => setSelectedCat(e.target.value)}
              className="border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1.5 font-mono text-[10.5px] uppercase text-[var(--text)] outline-none focus:border-[var(--text)]"
            >
              {TAG_CATEGORIES.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category}
                </option>
              ))}
              {p.positionStart === "GK" && <option value="GK">GK</option>}
            </select>
          </div>

          {/* Category toggle chips */}
          <div className="flex flex-wrap gap-1.5">
            {categoryTags.map((t) => {
              const on = d.tagsSeen.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleTag(t)}
                  className={`px-2.5 py-1 border font-mono text-[10px] uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                    on
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:border-[var(--rule-strong)] hover:text-[var(--text)]"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {t}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="px-5 py-3 border-t border-[var(--rule)] flex items-center justify-between gap-2">
        {error ? (
          <span className="font-mono text-[10px] text-[#D21F12] truncate">{error}</span>
        ) : (
          <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            KEYS 1–0 · N = SAVE &amp; NEXT
          </span>
        )}
        <div className="flex items-center gap-2 ml-auto shrink-0">
          {p.report && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={saving}
              className="px-3 py-1.5 border border-[#D21F12]/50 font-mono text-[10px] uppercase tracking-[0.1em] text-[#D21F12] hover:bg-[#D21F12]/10 disabled:opacity-35 cursor-pointer"
              title="Delete this match report"
            >
              DELETE
            </button>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="px-3.5 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
          >
            SKIP
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || rating == null}
            className="px-3.5 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text)] hover:border-[var(--rule-strong)] disabled:opacity-35 cursor-pointer"
          >
            SAVE
          </button>
          <button
            type="button"
            onClick={onSaveNext}
            disabled={saving || rating == null}
            className="px-4 py-1.5 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.1em] hover:opacity-90 disabled:opacity-35 cursor-pointer"
          >
            {saving ? "SAVING..." : "SAVE & NEXT →"}
          </button>
        </div>
      </div>
    </div>
  );
}
