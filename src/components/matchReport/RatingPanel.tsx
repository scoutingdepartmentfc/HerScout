"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pencil, Plus, User } from "lucide-react";
import { adjustedRating, isOptaConsistent } from "@/lib/matchReportLogic";
import { scoreColor } from "@/lib/scorePalette";
import { SPONDA_TEC_TAC_TAGS } from "@/lib/spondaReportOptions";
import { RatingBar, ScoreChip, StarsAdjust, TriToggle } from "./controls";
import {
  FORMATIONS,
  PILLARS,
  POSITION_CODES,
  VS_DIMENSIONS,
  fmtDate,
  type Draft,
  type MatchContext,
  type Participant,
} from "./types";

function suggestedTags(code: string | null): string[] {
  const all = SPONDA_TEC_TAC_TAGS.flatMap((c) => c.tags);
  const pick = (names: string[]) => names.filter((n) => all.includes(n));
  const c = (code || "").toUpperCase();
  if (c === "GK") return pick(["GK 1v1", "Advanced GK", "Aerial Balls"]);
  if (["CB", "LCB", "RCB"].includes(c)) return pick(["Defensive Duels", "Aerial Balls", "Defensive Anticipation", "Long Pass", "Defensive Covering"]);
  if (["LB", "RB", "LWB", "RWB"].includes(c)) return pick(["Overlapping Runs", "Crosser", "Defensive Recovery", "Tracking Back", "1v1"]);
  if (["CDM", "CM"].includes(c)) return pick(["Line-Breaking Pass", "Pressure Reception", "Game Vision", "Defensive Positioning", "Scanning"]);
  if (["CAM", "LM", "RM"].includes(c)) return pick(["Between-Lines Reception", "Magic Pass", "Late Box Arrival", "Tight-Space Dribbling", "Long Shooter"]);
  if (["LW", "RW"].includes(c)) return pick(["1v1", "Crosser", "Width Creation", "Runs in Behind", "Driving Line-Breaker"]);
  return pick(["Goal Hunter", "Runs in Behind", "Header", "Box Arrival", "Ball Protector"]);
}

const ALL_TAGS = Array.from(new Set(SPONDA_TEC_TAC_TAGS.flatMap((c) => c.tags)));

const OPTA_FORMATIONS: Record<string, string> = {
  "2": "4-4-2", "442": "4-4-2", "3": "4-1-2-1-2", "4": "4-3-3", "433": "4-3-3", "5": "4-5-1", "6": "4-4-1-1",
  "7": "4-1-4-1", "8": "4-2-3-1", "4231": "4-2-3-1", "9": "4-3-2-1", "10": "5-3-2", "11": "5-4-1",
  "12": "3-5-2", "13": "3-4-3", "14": "4-2-2-2", "15": "3-4-2-1", "16": "3-4-1-2",
  "17": "3-1-4-2", "18": "4-3-1-2",
};
const fmtFormation = (f?: string | null) => (!f ? "—" : OPTA_FORMATIONS[f.trim()] || f);

export function RatingPanel({
  ctx,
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
  onClose?: () => void;
  onSkip: () => void;
  onSave: () => void;
  onSaveNext: () => void;
  saving: boolean;
  error: string | null;
  matchNote?: string;
}) {
  const [editPos, setEditPos] = useState(false);
  const [editSys, setEditSys] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const [showTagInput, setShowTagInput] = useState(false);

  const h = p.history;
  const rating = d.matchRating;
  const consistent = rating == null || isOptaConsistent(rating, p.optaRating);
  const adjusted = rating != null ? adjustedRating(rating, p.tierDiff) : null;
  const optaDelta = rating != null && p.optaRating != null ? Math.abs(rating - p.optaRating) : null;

  const tagOptions = useMemo(() => {
    const base = h.tags.length ? h.tags : suggestedTags(d.positionStart);
    return Array.from(new Set([...base, ...d.tagsSeen]));
  }, [h.tags, d.positionStart, d.tagsSeen]);

  const tagMatches = tagQuery.trim()
    ? ALL_TAGS.filter((t) => t.toLowerCase().includes(tagQuery.toLowerCase()) && !tagOptions.includes(t)).slice(0, 6)
    : [];

  const toggleTag = (t: string) =>
    onChange({ tagsSeen: d.tagsSeen.includes(t) ? d.tagsSeen.filter((x) => x !== t) : [...d.tagsSeen, t] });

  const ev = p.eventing;
  const kv = (v: number | null | undefined) => (v == null ? "—" : v);

  const selCls =
    "bg-[#0C0C0C] border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text)] outline-none focus:border-[var(--text)]";

  return (
    <div className="pn flex flex-col h-full min-h-0 overflow-hidden">
      {/* Player Header (matches 4a) */}
      <div className="px-5 py-3.5 border-b border-[var(--rule)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-14 h-14 rounded-full overflow-hidden bg-[#1B1B1A] border border-[var(--rule-strong)] shrink-0 flex items-center justify-center">
            {p.photoUrl ? (
              <img src={p.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />
            ) : (
              <User className="w-4 h-4 text-[var(--text-dim)]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Link
                href={`/players/${p.id}`}
                target="_blank"
                className="text-[15px] font-bold text-[var(--text)] hover:underline truncate"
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
            </div>
          </div>
        </div>

        {/* Right: Pagination ‹ 9 / 26 › */}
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
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3.5 space-y-4">
        {/* 6-col Eventing Strip */}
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

        {/* MATCH RATING /10 · REQUIRED */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
            <span className="text-[var(--text-muted)]">MATCH RATING /10 · REQUIRED</span>
            <span className="text-[var(--text-dim)] flex flex-wrap items-center gap-1.5">
              <span>
                OPTA <ScoreChip value={p.optaRating} className="text-[10px]" />
              </span>
              {optaDelta != null && (
                <span className={consistent ? "text-[var(--text-muted)]" : "text-[var(--text)] font-bold"}>
                  · Δ {optaDelta.toFixed(1)} {consistent ? "✓" : "⚠"}
                </span>
              )}
              <span>
                · ADJ. VS TIER <ScoreChip value={adjusted} className="text-[10px]" />
              </span>
              <span>· HER AVG {h.avgRating != null ? h.avgRating.toFixed(1) : "—"}</span>
            </span>
          </div>

          <RatingBar value={rating} onChange={(v) => onChange({ matchRating: v })} />

          <div className="flex items-baseline justify-between">
            <span
              className="font-score text-[26px] font-bold leading-none tabular-nums"
              style={{ color: rating != null ? scoreColor(rating, 10) : "var(--text-dim)" }}
            >
              {rating != null ? rating.toFixed(1) : "—"}
            </span>
            {!consistent && (
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text)]">
                ⚠ DIFFERS FROM OPTA · NOTE REQUIRED
              </span>
            )}
          </div>

          {!consistent && (
            <input
              value={d.consistencyNote}
              onChange={(e) => onChange({ consistencyNote: e.target.value })}
              placeholder="Why does your rating differ from Opta? (required to publish)"
              className="w-full px-3 py-1.5 bg-[#0C0C0C] border border-[var(--text-muted)] text-[11.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
            />
          )}
        </div>

        {/* STARS */}
        <div className="pt-2 border-t border-[var(--rule)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
            <span className="text-[var(--text-muted)]">STARS</span>
            <span className="text-[var(--text-dim)]">
              {p.stars.source === "none" && p.stars.mineNow == null
                ? "FIRST TIME · SET STARS"
                : `YOUR LAST ${p.stars.mineNow != null ? p.stars.mineNow.toFixed(1) : "—"} · SCOUTS AVG ${
                    p.stars.avgNow != null ? p.stars.avgNow.toFixed(1) : "—"
                  } (${p.stars.scouts})`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">NOW</span>
              <StarsAdjust value={d.ratingNow} tone="now" onChange={(v) => onChange({ ratingNow: v })} />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">POTENTIAL</span>
              <StarsAdjust value={d.ratingPotential} tone="potential" onChange={(v) => onChange({ ratingPotential: v })} />
            </div>
          </div>
        </div>

        {/* SINCE LAST TIME / PILLAR FLASH */}
        <div className="pt-2 border-t border-[var(--rule)] space-y-2">
          {h.seenBefore ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.1em]">
                <span className="text-[var(--text-muted)]">SINCE LAST TIME</span>
                <span className="text-[var(--text-dim)]">
                  LAST SEEN {fmtDate(h.lastSeen?.date)}
                  {h.lastSeen?.opponent ? ` @ ${h.lastSeen.opponent.toUpperCase()}` : ""}
                  {h.lastSeen?.rating != null ? ` · ${h.lastSeen.rating.toFixed(1)}` : ""}
                  {h.fullReport?.score != null ? ` · FULL REPORT ${h.fullReport.score}` : ""}
                </span>
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                PLAYED MORE?{" "}
                <span className="text-[var(--text)]">
                  {p.minutes != null ? `${p.minutes}'` : "—"} VS AVG {h.avgMinutes != null ? `${h.avgMinutes}'` : "—"}
                  {p.minutes != null && h.avgMinutes != null ? (p.minutes >= h.avgMinutes ? " ▲" : " ▼") : ""}
                </span>
              </div>
              <div className="space-y-1.5 pt-1">
                {VS_DIMENSIONS.map((dim) => (
                  <div key={dim.key} className="grid grid-cols-[120px_1fr] items-center gap-3">
                    <span className="text-[12px] text-[var(--text-muted)]">{dim.label}</span>
                    <TriToggle
                      value={d.vsLast[dim.key]}
                      onChange={(v) => {
                        const next = { ...d.vsLast };
                        if (v === undefined) delete next[dim.key];
                        else next[dim.key] = v;
                        onChange({ vsLast: next });
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.1em]">
                <span className="text-[var(--text-muted)]">PILLAR FLASH</span>
                <span className="text-[var(--text-dim)]">FIRST TIME · OPTIONAL</span>
              </div>
              <div className="space-y-1.5 pt-1">
                {PILLARS.map((pl) => (
                  <div key={pl.key} className="grid grid-cols-[120px_1fr] items-center gap-3">
                    <span className="text-[12px] text-[var(--text-muted)]">{pl.label}</span>
                    <TriToggle
                      value={d.pillarFlash[pl.key]}
                      onChange={(v) => {
                        const next = { ...d.pillarFlash };
                        if (v === undefined) delete next[pl.key];
                        else next[pl.key] = v;
                        onChange({ pillarFlash: next });
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* WATCH FOR (her weaknesses) */}
        {h.watchFor.length > 0 && (
          <div className="pt-2 border-t border-[var(--rule)] space-y-2">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              WATCH FOR
            </div>
            <div className="flex flex-wrap gap-1.5">
              {h.watchFor.map((item) => {
                const cur = d.watchFor[item];
                const active = cur === "better";
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      const next = { ...d.watchFor };
                      if (!cur) next[item] = "better";
                      else if (cur === "better") next[item] = "same";
                      else if (cur === "same") next[item] = "worse";
                      else delete next[item];
                      onChange({ watchFor: next });
                    }}
                    title="Click to cycle: Improved → Same → Worse → Clear"
                    className={`px-2.5 py-1 border font-mono text-[10px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                        : cur === "worse"
                        ? "border-[#D21F12] text-[#D21F12]"
                        : cur === "same"
                        ? "border-[var(--text-muted)] text-[var(--text)]"
                        : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    {cur === "better" ? "✓ " : cur === "worse" ? "▼ " : cur === "same" ? "= " : ""}
                    {item}
                    {cur === "better" ? " IMPROVED" : ""}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAGS SEEN TODAY */}
        <div className="pt-2 border-t border-[var(--rule)] space-y-2">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            TAGS SEEN TODAY
          </div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {tagOptions.map((t) => {
              const on = d.tagsSeen.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  tabIndex={-1}
                  onClick={() => toggleTag(t)}
                  className={`px-2.5 py-1 border font-mono text-[10px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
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

            {showTagInput ? (
              <div className="relative">
                <input
                  autoFocus
                  value={tagQuery}
                  onChange={(e) => setTagQuery(e.target.value)}
                  onBlur={() => setTimeout(() => setShowTagInput(false), 180)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && tagQuery.trim()) {
                      toggleTag(tagMatches[0] || tagQuery.trim());
                      setTagQuery("");
                      setShowTagInput(false);
                    }
                  }}
                  placeholder="Add tag..."
                  className="w-28 px-2 py-1 bg-[#0C0C0C] border border-[var(--text)] font-mono text-[10px] text-[var(--text)] outline-none"
                />
                {tagMatches.length > 0 && (
                  <div className="absolute z-20 mt-1 w-52 border border-[var(--panel-border)] bg-[#131312] p-1 shadow-xl">
                    {tagMatches.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          toggleTag(t);
                          setTagQuery("");
                          setShowTagInput(false);
                        }}
                        className="block w-full px-2 py-1 text-left font-mono text-[10.5px] text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)]"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowTagInput(true)}
                className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> TAG
              </button>
            )}
          </div>
        </div>

        {/* Player note */}
        <div className="pt-1">
          <input
            type="text"
            value={d.playerNote}
            onChange={(e) => onChange({ playerNote: e.target.value })}
            placeholder="Player note..."
            className="w-full px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
          />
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
