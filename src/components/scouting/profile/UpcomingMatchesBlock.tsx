"use client";

import { ModalPortal } from "./ModalPortal";
import React, { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";

export interface UpcomingMatchItem {
  id: string;
  date: string;
  week?: string | null;
  timeConfirmed?: boolean;
  venue?: string | null;
  isHome: boolean;
  competition: string;
  opponent: { id?: string; name: string; badgeUrl?: string | null };
  assignment: { id: string; scoutName: string; mode: "live" | "video"; status: string } | null;
}

interface UpcomingMatchesBlockProps {
  playerId: string;
  matches: UpcomingMatchItem[];
  defaultScoutName?: string;
  onUpdated: () => void;
}

export const UpcomingMatchesBlock: React.FC<UpcomingMatchesBlockProps> = ({
  playerId,
  matches,
  defaultScoutName = "Scout",
  onUpdated,
}) => {
  const [assignModalMatch, setAssignModalMatch] = useState<UpcomingMatchItem | null>(null);
  const [scoutName, setScoutName] = useState(defaultScoutName);
  const [mode, setMode] = useState<"live" | "video">("live");
  const [saving, setSaving] = useState(false);

  const assignedCount = matches.filter((m) => !!m.assignment).length;

  const openModal = (m: UpcomingMatchItem) => {
    setAssignModalMatch(m);
    setScoutName(m.assignment?.scoutName || defaultScoutName || "Scout");
    setMode(m.assignment?.mode || "live");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalMatch || !scoutName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/players/${playerId}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchId: assignModalMatch.id,
          scoutName: scoutName.trim(),
          mode,
        }),
      });
      if (res.ok) {
        setAssignModalMatch(null);
        onUpdated();
      } else {
        const j = await res.json();
        alert(j.error || "Failed to save assignment");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUnassign = async () => {
    if (!assignModalMatch) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/players/${playerId}/assignments?matchId=${encodeURIComponent(assignModalMatch.id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setAssignModalMatch(null);
        onUpdated();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="pn px-4 py-3.5 flex flex-col min-h-0">
        <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
          <span className="s1-title whitespace-nowrap">Upcoming matches</span>
          <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
            <span>{assignedCount}/{matches.length} assigned</span>
            <span>·</span>
            <Link href="/matches" className="hover:text-[var(--text)] transition-colors whitespace-nowrap">
              Assignments appear in Matches →
            </Link>
          </div>
        </div>

        {matches.length === 0 ? (
          <div className="py-3 text-xs text-[var(--text-muted)]">
            No upcoming fixtures scheduled for this club.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {matches.slice(0, 3).map((m) => {
              const dt = new Date(m.date);
              const dayNum = dt.toLocaleDateString("en-GB", { day: "2-digit" });
              const weekdayMonth = dt
                .toLocaleDateString("en-GB", { weekday: "short", month: "short" })
                .toUpperCase();
              const timeStr = m.timeConfirmed
                ? dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
                : "TBD";

              return (
                <div
                  key={m.id}
                  className="flex items-center gap-3.5 py-1 md:pr-4 md:border-r md:border-[var(--rule)] md:last:border-r-0 md:last:pr-0 min-w-0"
                >
                  <div className="shrink-0 font-num text-[14px] font-light text-[var(--text)] whitespace-nowrap w-[62px]">
                    {dayNum} {dt.toLocaleDateString("en-GB", { month: "short" })}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-[var(--text)] truncate">
                      {m.isHome ? "vs " : "at "}
                      {m.opponent.name}
                    </div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.03em] text-[var(--text-muted)] truncate mt-0.5">
                      {m.competition}
                      {m.week ? ` · J${m.week}` : ""} · {timeStr}
                    </div>
                  </div>

                  {m.assignment ? (
                    <button
                      type="button"
                      onClick={() => openModal(m)}
                      className="h-[28px] px-2.5 rounded-[2px] border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] whitespace-nowrap transition-colors shrink-0"
                    >
                      ✓ {m.assignment.scoutName} · {m.assignment.mode}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openModal(m)}
                      className="h-[28px] px-3 rounded-[2px] border border-[var(--rule-strong)] bg-transparent hover:border-[var(--text-dim)] text-[var(--text)] font-mono text-[11px] uppercase tracking-[0.04em] whitespace-nowrap transition-colors shrink-0"
                    >
                      + Scout
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {assignModalMatch && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAssignModalMatch(null)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="s1-card w-full max-w-md p-5 space-y-4 border-[#3b6ff5]/50 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#1c2a45] pb-2.5">
              <div>
                <div className="s1-title text-sm text-[#e6edf7]">Assign Scout</div>
                <div className="text-[11px] text-[#8796b3] mt-0.5">
                  {assignModalMatch.isHome ? "vs" : "@"} {assignModalMatch.opponent.name} ·{" "}
                  {new Date(assignModalMatch.date).toLocaleDateString("en-GB")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalMatch(null)}
                className="w-7 h-7 rounded-md border border-[#1c2a45] bg-[#0b1426] text-[#8796b3] hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-[#8796b3] mb-1">
                  Scout Name
                </label>
                <input
                  type="text"
                  required
                  value={scoutName}
                  onChange={(e) => setScoutName(e.target.value)}
                  placeholder="e.g. J. Martínez"
                  className="w-full px-3 py-2 rounded-[6px] bg-[#070d1a] border border-[#1c2a45] text-[#e6edf7] focus:outline-none focus:border-[#3B6FF5]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#8796b3] mb-1">
                  Observation Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["live", "video"] as const).map((mOpt) => (
                    <button
                      key={mOpt}
                      type="button"
                      onClick={() => setMode(mOpt)}
                      className={`py-2 rounded-[6px] border font-bold uppercase tracking-wider text-[11px] transition-colors ${
                        mode === mOpt
                          ? "bg-[#3B6FF5]/25 border-[#3B6FF5] text-white"
                          : "bg-[#070d1a] border-[#1c2a45] text-[#8796b3]"
                      }`}
                    >
                      {mOpt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#1c2a45]">
              {assignModalMatch.assignment ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleUnassign}
                  className="text-xs font-semibold text-[#F05252] hover:underline"
                >
                  Remove assignment
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignModalMatch(null)}
                  className="px-3 py-1.5 rounded-[6px] border border-[#1c2a45] text-xs font-semibold text-[#8796b3] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded-[6px] bg-[#3B6FF5] hover:bg-[#5B8CFF] text-xs font-bold text-white uppercase tracking-wider"
                >
                  {saving ? "Saving..." : "Save Assignment"}
                </button>
              </div>
            </div>
          </form>
        </div>
        </ModalPortal>
      )}
    </>
  );
};
