"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Eye, Pencil } from "lucide-react";
import { useThemeContext } from "@/context/ThemeContext";
import { useCurrentScout } from "@/lib/useCurrentScout";
import { tapRatingBlock } from "@/lib/matchReportLogic";
import { LoadingState, ErrorState } from "@/components/ui/StatusStates";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { ScoutSwitcher } from "@/components/layout/ScoutSwitcher";
import { PitchLineup } from "@/components/matchReport/PitchLineup";
import { RatingPanel } from "@/components/matchReport/RatingPanel";
import { MatchSummaryView } from "@/components/matchReport/MatchSummaryView";
import { QuickRateList, type ListFilter } from "@/components/matchReport/QuickRateList";
import { draftFrom, draftToPayload, type Draft, type MatchContext } from "@/components/matchReport/types";

export default function MatchReportPage() {
  const params = useParams();
  const search = useSearchParams();
  const matchId = params?.id as string;
  const { currentClub } = useThemeContext();
  const { scout, scoutId, loaded: scoutsLoaded } = useCurrentScout();

  const [ctx, setCtx] = useState<MatchContext | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [view, setView] = useState<"pitch" | "list">(search?.get("mode") === "list" ? "list" : "pitch");
  const [filter, setFilter] = useState<ListFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(search?.get("player") || null);
  const [mode, setMode] = useState<"live" | "video">("live");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [matchNote, setMatchNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [summaryView, setSummaryView] = useState<boolean>(search?.get("view") === "summary");
  const attendanceSent = useRef<string | null>(null);

  const headers = useMemo(
    () => ({ "Content-Type": "application/json", "x-user-org-id": currentClub.id }),
    [currentClub.id]
  );

  // Load the match context for the current scout
  const load = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = scoutId ? `?scoutId=${scoutId}` : "";
      const res = await fetch(`/api/matches/${matchId}/report${qs}`, { headers, cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const c = j as MatchContext;
      setCtx(c);
      setDrafts(Object.fromEntries(c.players.map((p) => [p.id, draftFrom(p)])));
      setMatchNote(c.matchNote || "");
      setMode(c.attendance?.mode || c.assignmentMode || "live");
      if (search?.get("view") === "summary" || (search?.get("edit") !== "1" && c.players.some((p) => p.report?.status === "published"))) {
        setSummaryView(true);
      }

      // Auto-select first ratable player if none selected
      if (!search?.get("player")) {
        const firstRatable = c.players.find((p) => p.inDatabase && p.watchlist) || c.players.find((p) => p.inDatabase);
        if (firstRatable) setSelectedId((prev) => prev || firstRatable.id);
      }

      const explicitMode = search?.get("mode");
      if (explicitMode !== "pitch") {
        const hasLineups = !!(
          c.match.home.formation ||
          c.match.away.formation ||
          c.players.some((p) => p.minutes != null)
        );
        if (!hasLineups) {
          setView("list");
        }
      }
    } catch (e: any) {
      setError(e.message || "Failed to load match");
    } finally {
      setLoading(false);
    }
  }, [matchId, scoutId, headers, search]);

  useEffect(() => {
    if (scoutsLoaded) load();
  }, [load, scoutsLoaded]);

  // Attendance: recorded when the scout opens the match report (SPEC §5.1)
  const recordAttendance = useCallback(
    (m: "live" | "video") => {
      if (!scoutId) return;
      fetch(`/api/matches/${matchId}/attendance`, {
        method: "POST",
        headers,
        body: JSON.stringify({ scoutId, mode: m }),
      }).catch(() => {});
    },
    [matchId, scoutId, headers]
  );

  useEffect(() => {
    if (!ctx || !scoutId || attendanceSent.current === scoutId) return;
    attendanceSent.current = scoutId;
    recordAttendance(ctx.attendance?.mode || ctx.assignmentMode || "live");
  }, [ctx, scoutId, recordAttendance]);

  const players = ctx?.players || [];
  const ratable = players.filter((p) => p.inDatabase);
  const selected = players.find((p) => p.id === selectedId) || null;
  const selIndex = selected ? ratable.findIndex((p) => p.id === selected.id) : -1;
  const ratedCount = players.filter((p) => p.report || drafts[p.id]?.matchRating != null).length;
  const targetsCount = players.filter((p) => p.watchlist).length;
  const notRatedCount = players.filter((p) => !p.report && drafts[p.id]?.matchRating == null).length;

  const patch = useCallback((pid: string, ch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], ...ch, dirty: true } }));
  }, []);

  const go = (delta: number) => {
    if (!ratable.length) return;
    const i = selIndex < 0 ? 0 : (selIndex + delta + ratable.length) % ratable.length;
    setSelectedId(ratable[i].id);
    setSaveError(null);
  };

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  /** Save (draft) or publish the given players. */
  const save = useCallback(
    async (ids: string[], publish: boolean) => {
      if (!ctx || !scoutId) {
        setSaveError("Select who you are (scout) first");
        return false;
      }
      const items = ids
        .map((id) => ctx.players.find((p) => p.id === id)!)
        .filter((p) => p && drafts[p.id]?.matchRating != null)
        .map((p) => draftToPayload(p, drafts[p.id]));
      if (!items.length) {
        setSaveError("Rate at least one player first");
        return false;
      }
      setSaving(true);
      setSaveError(null);
      try {
        const res = await fetch(`/api/matches/${matchId}/report`, {
          method: "POST",
          headers,
          body: JSON.stringify({ scoutId, mode, publish, reports: items }),
        });
        const j = await res.json();
        if (!res.ok) {
          if (j.problems?.[0]?.playerId) setSelectedId(j.problems[0].playerId);
          throw new Error(j.error || "Save failed");
        }
        const savedBy = new Map<string, any>((j.reports || []).map((r: any) => [r.player_id, r]));
        setCtx((c) =>
          c
            ? {
                ...c,
                players: c.players.map((p) => (savedBy.has(p.id) ? { ...p, report: savedBy.get(p.id) } : p)),
              }
            : c
        );
        setDrafts((prev) => {
          const next = { ...prev };
          savedBy.forEach((_r, pid) => (next[pid] = { ...next[pid], dirty: false }));
          return next;
        });
        flash(publish ? `Published ${savedBy.size} report${savedBy.size === 1 ? "" : "s"}` : `Saved ${savedBy.size}`);
        return true;
      } catch (e: any) {
        setSaveError(e.message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [ctx, scoutId, drafts, matchId, headers, mode]
  );

  const saveCurrent = async (next: boolean) => {
    if (!selected) return;
    const ok = await save([selected.id], false);
    if (ok && next) go(1);
  };

  const deleteCurrent = async () => {
    if (!selected || !selected.report) return;
    if (!confirm(`Delete match report for ${selected.name}?`)) return;
    setSaving(true);
    setSaveError(null);
    try {
      const qs = new URLSearchParams({ playerId: selected.id });
      if (scoutId) qs.set("scoutId", scoutId);
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/report?${qs.toString()}`, {
        method: "DELETE",
        headers,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Failed to delete");
      const fresh = await fetch(`/api/matches/${encodeURIComponent(matchId)}/report`, { headers, cache: "no-store" }).then((r) => r.json());
      if (fresh?.match) {
        setCtx(fresh);
        const nextDrafts: Record<string, Draft> = {};
        for (const p of fresh.players || []) nextDrafts[p.id] = draftFrom(p);
        setDrafts(nextDrafts);
      }
    } catch (e: any) {
      setSaveError(e?.message || "Failed to delete");
    } finally {
      setSaving(false);
    }
  };

  const publishAll = async () => {
    const ids = players.filter((p) => drafts[p.id]?.matchRating != null).map((p) => p.id);
    const ok = await save(ids, true);
    if (ok) setSummaryView(true);
  };

  const saveAllDirty = async () => {
    const ids = players.filter((p) => drafts[p.id]?.dirty && drafts[p.id]?.matchRating != null).map((p) => p.id);
    if (!ids.length) return flash("Nothing new to save");
    await save(ids, false);
  };

  // Keyboard: 1–0 rate the selected player (tap again = .5), N = save & next
  useEffect(() => {
    if (view !== "pitch" || !selected) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable))
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        const block = e.key === "0" ? 10 : Number(e.key);
        patch(selected.id, { matchRating: tapRatingBlock(drafts[selected.id]?.matchRating ?? null, block) });
        e.preventDefault();
      } else if (e.key === "n" || e.key === "N") {
        if (drafts[selected.id]?.matchRating != null) saveCurrent(true);
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selected, drafts, patch]);

  const saveNote = async () => {
    if (!scoutId) return;
    await fetch(`/api/matches/${matchId}/note`, {
      method: "PUT",
      headers,
      body: JSON.stringify({ scoutId, text: matchNote }),
    });
    setNoteOpen(false);
    flash("Match note saved");
  };

  if (!scoutsLoaded || (loading && !ctx)) return <LoadingState message="Loading match report…" />;
  if (error || !ctx) return <ErrorState title="Match report unavailable" message={error || "Match not found"} onRetry={load} />;

  if (summaryView) {
    return (
      <MatchSummaryView
        ctx={ctx}
        drafts={drafts}
        scoutName={scout?.name || ctx.players.find((p) => p.report)?.report?.scoutName || "Scout"}
        mode={mode}
        matchNote={matchNote}
        onEdit={() => setSummaryView(false)}
      />
    );
  }

  const m = ctx.match;
  const dateStr = m.date ? new Date(m.date).toLocaleDateString("en-GB") : "";

  // Tier difficulty text for header strip
  const homeTierNum = m.home.tier ? Number(m.home.tier.replace(/\D/g, "")) : null;
  const awayTierNum = m.away.tier ? Number(m.away.tier.replace(/\D/g, "")) : null;
  const tierDiffLabel =
    homeTierNum && awayTierNum
      ? homeTierNum < awayTierNum
        ? "▼ EASIER"
        : homeTierNum > awayTierNum
        ? "▲ HARDER"
        : "= SAME LEVEL"
      : null;

  return (
    <div className="flex flex-col gap-4 pb-8">
      {/* Top Meta Line (matches 4a & 4b) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] border-b border-[var(--rule)] pb-2.5">
        <Link href="/matches" className="hover:text-[var(--text)] transition-colors">
          ← MATCHES
        </Link>
        <span>·</span>
        <span>{[m.competition, m.week ? `MD${m.week}` : null, dateStr].filter(Boolean).join(" · ")}</span>
        {scout && (
          <>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Eye className="w-3 h-3" /> {scout.name}
            </span>
            <span>·</span>
            <select
              value={mode}
              onChange={(e) => {
                const v = e.target.value as "live" | "video";
                setMode(v);
                recordAttendance(v);
              }}
              className="bg-transparent text-[var(--text)] font-mono text-[10px] uppercase outline-none cursor-pointer"
            >
              <option value="live" className="bg-[#131312]">LIVE</option>
              <option value="video" className="bg-[#131312]">VIDEO</option>
            </select>
          </>
        )}
        <span>·</span>
        <span>
          RATED <strong className="text-[var(--text)]">{ratedCount}</strong> / {players.length} PLAYED
        </span>
      </div>

      {/* Main Header Row: MATCH REPORT + Fixture + View Toggle + Match Note + Publish All */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="page-title">
            MATCH REPORT
          </h1>

          <div className="flex items-center gap-2.5 text-[14px] font-bold text-[var(--text)]">
            <EscudoEquipo teamId={m.home.id} badgeUrl={m.home.badgeUrl} name={m.home.name} size={22} />
            <span className="truncate max-w-[165px]">{m.home.name}</span>
            <span className="font-score text-[20px] font-bold tracking-wide px-1 tabular-nums">
              {m.home.score ?? "–"}–{m.away.score ?? "–"}
            </span>
            <span className="truncate max-w-[165px]">{m.away.name}</span>
            <EscudoEquipo teamId={m.away.id} badgeUrl={m.away.badgeUrl} name={m.away.name} size={22} />
          </div>

          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            {[
              m.home.tier || m.away.tier ? `${m.home.tier || "T?"} VS ${m.away.tier || "T?"}` : null,
              tierDiffLabel,
              m.venue,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {/* PITCH | LIST Toggle */}
          <div className="inline-flex border border-[var(--panel-border)]">
            <button
              type="button"
              onClick={() => setView("pitch")}
              className={`px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                view === "pitch"
                  ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              PITCH
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={`px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                view === "list"
                  ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              LIST
            </button>
          </div>

          {/* MATCH NOTE */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNoteOpen(!noteOpen)}
              disabled={!scoutId}
              className="px-3 py-2 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              title={matchNote || "Shared match note"}
            >
              MATCH NOTE <Pencil className="w-3 h-3" />
              {matchNote ? " ✓" : ""}
            </button>
            {noteOpen && (
              <div className="pn absolute right-0 z-30 mt-1.5 w-[360px] p-3.5 shadow-2xl">
                <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)] mb-2">
                  SHARED MATCH NOTE
                </div>
                <textarea
                  autoFocus
                  value={matchNote}
                  onChange={(e) => setMatchNote(e.target.value)}
                  rows={4}
                  placeholder="Shared note for this match (one per match)..."
                  className="w-full resize-none border border-[var(--panel-border)] bg-[#0C0C0C] px-3 py-2 text-[12px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
                />
                <div className="mt-2.5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNoteOpen(false)}
                    className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    CANCEL
                  </button>
                  <button
                    type="button"
                    onClick={saveNote}
                    className="px-3.5 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase"
                  >
                    SAVE NOTE
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* PUBLISH ALL (n) */}
          <button
            type="button"
            onClick={publishAll}
            disabled={saving || !scoutId}
            className="px-4 py-2 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:opacity-90 disabled:opacity-40 cursor-pointer"
          >
            PUBLISH ALL ({ratedCount})
          </button>
        </div>
      </div>

      {/* Scout warning / toast */}
      {!scoutId && (
        <div className="pn flex flex-wrap items-center gap-3 px-4 py-2.5 font-mono text-[11px] text-[var(--text)]">
          <span>Choose who you are before rating — attendance, reports and stars are saved under your scout name.</span>
          <ScoutSwitcher pillClass="flex items-center gap-1.5 border border-[var(--rule-strong)] px-2.5 py-1 font-mono text-[10.5px]" />
        </div>
      )}
      {(saveError || toast) && (
        <div
          className={`border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.08em] ${
            saveError
              ? "border-[#D21F12] bg-[#D21F12]/10 text-[#D21F12]"
              : "border-[var(--rule-strong)] bg-[#131312] text-[var(--text)]"
          }`}
        >
          {saveError || toast}
        </div>
      )}

      {/* Main Content */}
      {players.length === 0 ? (
        <div className="pn p-10 text-center font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
          No lineup for this match yet — players who played appear here once the lineup and minutes are available.
        </div>
      ) : view === "pitch" ? (
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-4 items-stretch min-h-[600px]">
          <PitchLineup
            ctx={ctx}
            drafts={drafts}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setSaveError(null);
            }}
          />
          {selected && drafts[selected.id] ? (
            <RatingPanel
              ctx={ctx}
              player={selected}
              draft={drafts[selected.id]}
              onChange={(ch) => patch(selected.id, ch)}
              index={selIndex}
              total={ratable.length}
              onPrev={() => go(-1)}
              onNext={() => go(1)}
              onClose={() => setSelectedId(null)}
              onSkip={() => go(1)}
              onSave={() => saveCurrent(false)}
              onSaveNext={() => saveCurrent(true)}
              onDelete={deleteCurrent}
              saving={saving}
              error={saveError}
              matchNote={matchNote}
            />
          ) : (
            <div className="pn flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                Click a player on the pitch to rate her.
              </p>
              <button
                type="button"
                onClick={() => ratable[0] && setSelectedId(ratable[0].id)}
                className="px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] cursor-pointer"
              >
                START WITH FIRST PLAYER
              </button>
            </div>
          )}
        </div>
      ) : (
        /* LIST VIEW (matches 4b) */
        <div className="space-y-3">
          {/* Filter strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  ["all", `ALL ${players.length}`],
                  ["targets", `TARGETS ${targetsCount}`],
                  ["not_rated", `NOT RATED ${notRatedCount}`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`px-3 py-1.5 border font-mono text-[10px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                    filter === k
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
              TAB = NEXT PLAYER · CLICK A ROW = FULL PANEL
            </span>
          </div>

          {/* Table */}
          <div className="pn overflow-hidden">
            <QuickRateList
              ctx={ctx}
              drafts={drafts}
              onChange={patch}
              filter={filter}
              selectedId={selectedId}
              onOpen={(id) => {
                setSelectedId(id);
                setView("pitch");
              }}
            />

            {/* Footer bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] px-4 py-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {ratedCount} RATED · {players.length - ratedCount} TO GO
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={saveAllDirty}
                  disabled={saving || !scoutId}
                  className="px-4 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text)] hover:border-[var(--rule-strong)] disabled:opacity-35 cursor-pointer"
                >
                  SAVE DRAFT
                </button>
                <button
                  type="button"
                  onClick={publishAll}
                  disabled={saving || !scoutId}
                  className="px-4 py-1.5 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:opacity-90 disabled:opacity-35 cursor-pointer"
                >
                  PUBLISH ALL ({ratedCount})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
