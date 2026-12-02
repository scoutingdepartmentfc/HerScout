"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Bandera } from "@/components/scouting/Bandera";
import { LoadingState } from "@/components/ui/StatusStates";
import { scoreColor } from "@/lib/scorePalette";
import { Stars } from "./controls";
import { VS_DIMENSIONS, fmtDate } from "./types";

interface Props {
  playerId: string | null;
  matchId: string | null;
  matchLabel?: string;
  onClose: () => void;
  onOpenProfile: (id: string) => void;
}

const money = (v?: number | null) =>
  !v ? "—" : v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `€${Math.round(v / 1_000)}K` : `€${v}`;

const ageOf = (b?: string | null) => {
  if (!b) return "—";
  const d = new Date(b);
  if (isNaN(d.getTime())) return "—";
  return Math.floor((Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000));
};

function Big({ label, v }: { label: string; v: number | null | undefined }) {
  const c = v != null ? scoreColor(v, 10) : "var(--text-dim)";
  return (
    <div>
      <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">{label}</div>
      <div className="font-score text-[28px] font-bold leading-none tabular-nums mt-1" style={{ color: c }}>
        {v != null ? Number(v).toFixed(1) : "—"}
      </div>
    </div>
  );
}

export function MatchPlayerPopup({ playerId, matchId, onClose, onOpenProfile }: Props) {
  const [summary, setSummary] = useState<any>(null);
  const [scouting, setScouting] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "match" | "full">("overview");

  useEffect(() => {
    if (!playerId) return;
    setSummary(null);
    setScouting(null);
    setError(null);
    let cancelled = false;
    const qs = matchId ? `?matchId=${encodeURIComponent(matchId)}` : "";
    Promise.all([
      fetch(`/api/players/${encodeURIComponent(playerId)}/summary`).then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Player not available");
        return j;
      }),
      fetch(`/api/players/${encodeURIComponent(playerId)}/scouting${qs}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([s, sc]) => {
        if (cancelled) return;
        setSummary(s);
        setScouting(sc);
        setTab(sc?.thisMatch?.length ? "match" : "overview");
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [playerId, matchId]);

  useEffect(() => {
    if (!playerId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [playerId, onClose]);

  if (!playerId || typeof document === "undefined") return null;

  const s = summary?.season;
  const mr = scouting?.thisMatch?.[0] || null;
  const fr = scouting?.latestFullReport || null;
  const stars = scouting?.stars;
  const ovr = s?.rating != null ? Math.round(s.rating) : null;

  const contractExpiring = (() => {
    if (!summary?.contractUntil) return false;
    const ms = new Date(summary.contractUntil).getTime() - Date.now();
    return ms <= 365 * 24 * 3600 * 1000;
  })();

  const contractStr = summary?.contractUntil
    ? new Date(summary.contractUntil).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
    : "—";

  const tabBtn = (k: typeof tab, label: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setTab(k)}
      className={`pb-2 font-mono text-[10px] uppercase tracking-[0.12em] border-b-2 -mb-px transition-colors cursor-pointer ${
        tab === k
          ? "border-[var(--text)] text-[var(--text)] font-bold"
          : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
      }`}
    >
      {label}
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6">
      <div className="fixed inset-0 bg-black/80 backdrop-blur-[2px]" onClick={onClose} />
      <div className="pn relative z-10 w-full max-w-[920px] max-h-[90vh] overflow-y-auto bg-[#0C0C0C] border border-[var(--panel-border)] shadow-2xl">
        {error ? (
          <p className="p-10 text-center font-mono text-xs text-[var(--text-muted)]">{error}</p>
        ) : !summary ? (
          <div className="p-10">
            <LoadingState message="Loading player..." />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
            {/* Left Identity Card */}
            <div className="border-b sm:border-b-0 sm:border-r border-[var(--rule)] bg-[#111110] flex flex-col">
              <div className="relative aspect-[4/5] bg-[#181816] overflow-hidden">
                {summary.photoUrl ? (
                  <img
                    src={summary.photoUrl}
                    alt={summary.matchName || summary.name}
                    className="w-full h-full object-cover object-top mono-photo"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-display text-5xl font-bold text-[var(--text-dim)]">
                    {(summary.matchName || summary.name || "?").slice(0, 1)}
                  </div>
                )}
                <div className="absolute top-2.5 left-2.5 bg-[#0C0C0C]/90 border border-[var(--panel-border)] px-2 py-1">
                  <div
                    className="font-score text-lg font-bold leading-none"
                    style={{ color: ovr != null ? scoreColor(ovr, 100) : "var(--text-muted)" }}
                  >
                    {ovr ?? "—"}
                  </div>
                  <div className="font-mono text-[9px] uppercase text-[var(--text-muted)] mt-0.5">
                    {summary.position || "—"}
                  </div>
                </div>
              </div>

              <div className="p-3.5 space-y-2 mt-auto border-t border-[var(--rule)]">
                <div className="text-[13px] font-bold text-[var(--text)] truncate">
                  {summary.matchName || summary.name}
                </div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <Bandera country={summary.country} size="xs" className="shrink-0" />
                  <EscudoEquipo teamId={summary.teamId} badgeUrl={summary.badgeUrl} name={summary.teamName} size={14} />
                  <span className="truncate">{summary.teamName || "—"}</span>
                </div>
              </div>
            </div>

            {/* Right Content */}
            <div className="p-5 flex flex-col gap-4 min-w-0">
              {/* Top Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <h3 className="font-display text-3xl sm:text-4xl font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                      {summary.matchName || summary.name}
                    </h3>
                    {summary.shirtNumber && (
                      <span className="font-mono text-[12px] text-[var(--text-muted)]">#{summary.shirtNumber}</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    <span>{summary.position || "—"}</span>
                    <span>·</span>
                    <span className="truncate">{summary.teamName || "—"}</span>
                    {scouting?.teamTier && (
                      <span className="border border-[var(--panel-border)] px-1.5 py-0.5 text-[var(--text)]">
                        {scouting.teamTier}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] hover:text-[var(--text)] shrink-0 cursor-pointer"
                >
                  × ESC
                </button>
              </div>

              {/* 4x2 KPI Grid */}
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 pt-1">
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">AGE</dt>
                  <dd className="text-[13px] font-semibold text-[var(--text)] mt-0.5">{ageOf(summary.birthDate)}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">HEIGHT · FOOT</dt>
                  <dd className="text-[13px] font-semibold text-[var(--text)] mt-0.5">
                    {summary.height ? `${summary.height}` : "—"} · {summary.preferredFoot || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">VALUE</dt>
                  <dd className="text-[13px] font-semibold text-[var(--text)] mt-0.5">{money(summary.marketValue)}</dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">CONTRACT</dt>
                  <dd
                    className={`font-mono text-[12px] font-semibold mt-0.5 ${
                      contractExpiring ? "text-[#D21F12]" : "text-[var(--text)]"
                    }`}
                  >
                    {contractStr}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">APPS · MIN</dt>
                  <dd className="font-mono text-[12.5px] font-semibold text-[var(--text)] mt-0.5">
                    {s ? `${s.matches ?? "—"} · ${s.minutes ?? "—"}'` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">G · A</dt>
                  <dd className="font-mono text-[12.5px] font-semibold text-[var(--text)] mt-0.5">
                    {s ? `${s.goals ?? 0} · ${s.assists ?? 0}` : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">AVG RATING</dt>
                  <dd
                    className="font-mono text-[12.5px] font-bold mt-0.5"
                    style={{ color: s?.rating != null ? scoreColor(s.rating, 100) : "var(--text-dim)" }}
                  >
                    {s?.rating != null ? Number(s.rating).toFixed(2) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">STARS NOW · POT</dt>
                  <dd className="mt-1">
                    {stars?.now != null || stars?.potential != null ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Stars value={stars.now} size={11} />
                        <Stars value={stars.potential} size={11} />
                      </span>
                    ) : (
                      <span className="font-mono text-[12px] text-[var(--text-dim)]">—</span>
                    )}
                  </dd>
                </div>
              </dl>

              {/* Tabs */}
              <div className="flex items-end gap-5 border-b border-[var(--rule)] pt-1">
                {tabBtn("overview", "OVERVIEW")}
                {tabBtn("match", <>MATCH REPORT{mr ? ` · ${Number(mr.matchRating).toFixed(1)}` : ""}</>)}
                {tabBtn("full", <>FULL REPORT{fr?.decision ? ` · ${fr.decision}` : ""}</>)}
              </div>

              {/* Tab Body */}
              <div className="min-h-[170px]">
                {tab === "overview" &&
                  (s ? (
                    <div className="space-y-4">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        {s.competition} · {s.name}
                      </div>
                      <div className="grid grid-cols-5 gap-3 py-2 border-y border-[var(--rule)]">
                        {[
                          ["APPS", s.matches],
                          ["STARTS", s.starts],
                          ["MIN", s.minutes],
                          ["GOALS", s.goals],
                          ["ASSISTS", s.assists],
                        ].map(([k, v]) => (
                          <div key={String(k)}>
                            <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">{k}</div>
                            <div className="font-score text-lg font-bold text-[var(--text)] mt-0.5">{v ?? "—"}</div>
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-3">
                        {[
                          ["RATING", s.rating],
                          ["ATTACK", s.attack],
                          ["BUILD-UP", s.buildUp],
                          ["DEFENCE", s.defence],
                        ].map(([k, v]) => (
                          <div key={String(k)}>
                            <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">{k}</div>
                            <div
                              className="font-score text-xl font-bold mt-0.5"
                              style={{ color: v != null ? scoreColor(Number(v), 100) : "var(--text-dim)" }}
                            >
                              {v != null ? Math.round(Number(v)) : "—"}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="py-6 text-center font-mono text-[11px] text-[var(--text-dim)]">No season data yet.</p>
                  ))}

                {tab === "match" &&
                  (mr ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Left: Ratings + Eventing */}
                      <div className="space-y-3">
                        <div className="flex items-end gap-6">
                          <Big label="SCOUT" v={mr.matchRating} />
                          <Big label="OPTA" v={mr.optaRating} />
                          <Big label={`ADJ. VS ${mr.opponentTier || "TIER"}`} v={mr.adjustedRating} />
                        </div>
                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
                          {mr.scoutName} · {mr.mode === "video" ? "VIDEO" : "LIVE"} · {mr.positionStart || "—"}
                          {mr.positionEnd && mr.positionEnd !== mr.positionStart ? ` → ${mr.positionEnd}` : ""} ·{" "}
                          {mr.systemStart || "—"}
                          {mr.systemEnd && mr.systemEnd !== mr.systemStart ? ` → ${mr.systemEnd}` : ""}
                        </div>
                        <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)] text-[12px]">
                          {[
                            ["Goals · assists", `${mr.eventing?.goals ?? 0} · ${mr.eventing?.assists ?? 0}`],
                            [
                              "Shots (on)",
                              mr.eventing?.shots != null
                                ? `${mr.eventing.shots}${mr.eventing.shots_on != null ? ` (${mr.eventing.shots_on})` : ""}`
                                : "—",
                            ],
                            ["Key passes", mr.eventing?.key_passes ?? "—"],
                            [
                              "Dribbles",
                              mr.eventing?.dribbles_att != null
                                ? `${mr.eventing.dribbles_won ?? 0} / ${mr.eventing.dribbles_att}`
                                : "—",
                            ],
                            [
                              "Duels",
                              mr.eventing?.duels_total != null
                                ? `${mr.eventing.duels_won ?? 0} / ${mr.eventing.duels_total}`
                                : "—",
                            ],
                          ].map(([k, v]) => (
                            <div key={String(k)} className="py-1.5 flex items-center justify-between">
                              <span className="text-[var(--text-muted)]">{k}</span>
                              <span className="font-mono text-[var(--text)] tabular-nums">{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Right: Vs last time + Tags + Note */}
                      <div className="space-y-3.5">
                        <div>
                          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1.5">
                            VS LAST TIME
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {VS_DIMENSIONS.filter((d) => mr.vsLast?.[d.key] != null).map((d) => {
                              const v = mr.vsLast[d.key];
                              return (
                                <span
                                  key={d.key}
                                  className={`px-2 py-1 border font-mono text-[10px] uppercase ${
                                    v > 0
                                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                                      : v < 0
                                      ? "border-[#D21F12] text-[#D21F12]"
                                      : "border-[var(--panel-border)] text-[var(--text-muted)]"
                                  }`}
                                >
                                  {d.label} {v > 0 ? "▲" : v < 0 ? "▼" : "="}
                                </span>
                              );
                            })}
                            {!mr.vsLast && (
                              <span className="font-mono text-[10.5px] text-[var(--text-dim)]">First time seen.</span>
                            )}
                          </div>
                        </div>

                        {mr.tagsSeen?.length > 0 && (
                          <div>
                            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1.5">
                              TAGS SEEN
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {mr.tagsSeen.map((t: string) => (
                                <span
                                  key={t}
                                  className="px-2 py-1 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)]"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {mr.playerNote && (
                          <div>
                            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">
                              PLAYER NOTE
                            </div>
                            <p className="text-[12.5px] text-[var(--text)] leading-relaxed">{mr.playerNote}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-8 text-center space-y-3">
                      <p className="font-mono text-[11px] text-[var(--text-dim)]">
                        No match report for this player in this match yet.
                      </p>
                      {matchId && (
                        <Link
                          href={`/matches/${encodeURIComponent(matchId)}/report?player=${encodeURIComponent(playerId)}`}
                          className="inline-block px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em]"
                        >
                          RATE THIS PLAYER
                        </Link>
                      )}
                    </div>
                  ))}

                {tab === "full" &&
                  (fr ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-display text-2xl font-extrabold uppercase text-[var(--text)]">
                          {fr.decision || "—"}
                        </span>
                        {fr.score != null && (
                          <span
                            className="font-score text-lg font-bold"
                            style={{ color: scoreColor(fr.score, 100) }}
                          >
                            {fr.score}
                          </span>
                        )}
                        <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                          {fmtDate(fr.date, { day: "2-digit", month: "2-digit", year: "numeric" })} · {fr.scoutName}
                        </span>
                        <Link
                          href={`/reports/${fr.id}`}
                          className="ml-auto font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text)] hover:underline"
                        >
                          OPEN FULL REPORT ↗
                        </Link>
                      </div>
                      {fr.opinion && (
                        <p className="border-l-2 border-[var(--text)] pl-3 text-[13px] italic text-[var(--text-muted)]">
                          “{fr.opinion}”
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="py-6 text-center font-mono text-[11px] text-[var(--text-dim)]">No full report yet.</p>
                  ))}
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--rule)] mt-auto">
                {matchId && (
                  <Link
                    href={`/matches/${encodeURIComponent(matchId)}/report?player=${encodeURIComponent(playerId)}`}
                    className="px-3.5 py-2 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text)] hover:border-[var(--rule-strong)]"
                  >
                    {mr ? "EDIT MATCH REPORT" : "RATE THIS PLAYER"}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => onOpenProfile(summary.id)}
                  className="px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:opacity-90 cursor-pointer"
                >
                  ↗ FULL PROFILE
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
