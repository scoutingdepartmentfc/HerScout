"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Pencil, Share2, User } from "lucide-react";
import { scoreColor } from "@/lib/scorePalette";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import type { Draft, MatchContext, Participant } from "./types";

interface MatchSummaryViewProps {
  ctx: MatchContext;
  drafts: Record<string, Draft>;
  scoutName: string;
  mode: "live" | "video";
  matchNote: string;
  onEdit: () => void;
}

export function MatchSummaryView({
  ctx,
  drafts,
  scoutName,
  mode,
  matchNote,
  onEdit,
}: MatchSummaryViewProps) {
  const [sortBy, setSortBy] = useState<"rating" | "position">("rating");
  const [copied, setCopied] = useState(false);

  const m = ctx.match;
  const dateStr = m.date ? new Date(m.date).toLocaleDateString("en-GB") : "";

  const ratedPlayers = useMemo(() => {
    return ctx.players
      .map((p) => {
        const rating = drafts[p.id]?.matchRating ?? (p.report ? Number(p.report.match_rating) : null);
        const note = drafts[p.id]?.playerNote ?? p.report?.player_note ?? "";
        const tags = drafts[p.id]?.tagsSeen ?? p.report?.tags_seen ?? [];
        const pos = drafts[p.id]?.positionStart ?? p.report?.position_start ?? p.positionStart ?? "—";
        return { p, rating, note, tags, pos };
      })
      .filter((x) => x.rating != null) as {
      p: Participant;
      rating: number;
      note: string;
      tags: string[];
      pos: string;
    }[];
  }, [ctx.players, drafts]);

  const avgRating = useMemo(() => {
    if (!ratedPlayers.length) return null;
    const sum = ratedPlayers.reduce((a, b) => a + b.rating, 0);
    return sum / ratedPlayers.length;
  }, [ratedPlayers]);

  const bestPlayer = useMemo(() => {
    if (!ratedPlayers.length) return null;
    return [...ratedPlayers].sort((a, b) => b.rating - a.rating)[0];
  }, [ratedPlayers]);

  const sortFn = (a: (typeof ratedPlayers)[0], b: (typeof ratedPlayers)[0]) => {
    if (sortBy === "rating") return b.rating - a.rating;
    return (a.pos || "").localeCompare(b.pos || "");
  };

  const homeRated = ratedPlayers.filter((x) => x.p.side === "home").sort(sortFn);
  const awayRated = ratedPlayers.filter((x) => x.p.side === "away").sort(sortFn);

  const handleShare = () => {
    if (typeof window !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const renderTeamSection = (teamName: string, list: typeof ratedPlayers) => (
    <div key={teamName} className="space-y-3">
      <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
          {teamName} · {list.length} RATED
        </span>
        <div className="inline-flex border border-[var(--panel-border)]">
          {(["rating", "position"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSortBy(k)}
              className={`px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.1em] cursor-pointer ${
                sortBy === k
                  ? "bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {k === "rating" ? "BY RATING" : "BY POSITION"}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="border border-dashed border-[var(--panel-border)] p-8 text-center font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
          {teamName} · no players rated
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {list.map(({ p, rating, note, tags, pos }) => (
            <div key={p.id} className="pn p-4 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full overflow-hidden bg-[#1B1B1A] border border-[var(--rule-strong)] shrink-0 flex items-center justify-center">
                    {p.photoUrl ? (
                      <img src={p.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />
                    ) : (
                      <User className="w-4 h-4 text-[var(--text-dim)]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <Link
                      href={`/players/${p.id}`}
                      className="text-[14px] font-bold text-[var(--text)] hover:underline truncate block"
                    >
                      {p.name}
                    </Link>
                    <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      {[pos, p.minutes != null ? `${p.minutes}'` : null, !p.starter ? "SUB" : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>
                </div>
                <span
                  className="font-score text-[28px] font-bold leading-none tabular-nums shrink-0"
                  style={{ color: scoreColor(rating, 10) }}
                >
                  {Number.isInteger(rating) ? rating : rating.toFixed(1)}
                </span>
              </div>

              <p className={`text-[12.5px] leading-relaxed ${note ? "text-[var(--text)]" : "text-[var(--text-dim)]"}`}>
                {note || "No comment"}
              </p>

              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="border border-[var(--panel-border)] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-5 pb-10">
      {/* Top Meta */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] border-b border-[var(--rule)] pb-2.5">
        <Link href="/matches" className="hover:text-[var(--text)] transition-colors">
          ← MATCHES
        </Link>
        <span>·</span>
        <span>{[m.competition, dateStr, m.venue].filter(Boolean).join(" · ")}</span>
      </div>

      {/* Title + Score + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="page-title">MATCH REPORT</h1>
          <div className="flex items-center gap-2.5 text-[16px] font-bold text-[var(--text)]">
            <EscudoEquipo teamId={m.home.id} badgeUrl={m.home.badgeUrl} name={m.home.name} size={24} />
            <span>{m.home.name}</span>
            <span className="font-score text-[24px] font-bold px-1.5 tabular-nums">
              {m.home.score ?? "–"} – {m.away.score ?? "–"}
            </span>
            <span>{m.away.name}</span>
            <EscudoEquipo teamId={m.away.id} badgeUrl={m.away.badgeUrl} name={m.away.name} size={24} />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="px-3.5 py-2 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text)] hover:border-[var(--rule-strong)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3 h-3" /> EDIT
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text)] hover:border-[var(--rule-strong)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3 h-3" /> PDF
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:opacity-90 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3 h-3" /> {copied ? "COPIED" : "SHARE"}
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="pn p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SCOUT</div>
          <div className="text-[16px] font-bold text-[var(--text)] mt-1">{scoutName || "Scout"}</div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">WATCHED</div>
          <div className="text-[16px] font-bold text-[var(--text)] mt-1 capitalize">{mode}</div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">PLAYERS RATED</div>
          <div className="text-[16px] font-bold text-[var(--text)] mt-1 tabular-nums">{ratedPlayers.length}</div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">AVG RATING</div>
          <div
            className="font-score text-[20px] font-bold mt-1 tabular-nums leading-none"
            style={{ color: avgRating != null ? scoreColor(avgRating, 10) : "var(--text-dim)" }}
          >
            {avgRating != null ? avgRating.toFixed(1) : "—"}
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">BEST</div>
          <div className="text-[14px] font-bold text-[var(--text)] mt-1 truncate">
            {bestPlayer ? `${bestPlayer.p.name} · ${bestPlayer.rating}` : "—"}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-3 lg:col-span-1">
          <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">MATCH NOTE</div>
          <div className="text-[12px] text-[var(--text-muted)] mt-1 line-clamp-2">
            {matchNote || "—"}
          </div>
        </div>
      </div>

      {/* Team Sections (show rated team(s) first) */}
      {awayRated.length > 0 && homeRated.length === 0 ? (
        <>
          {renderTeamSection(m.away.name, awayRated)}
          {renderTeamSection(m.home.name, homeRated)}
        </>
      ) : (
        <>
          {renderTeamSection(m.home.name, homeRated)}
          {renderTeamSection(m.away.name, awayRated)}
        </>
      )}
    </div>
  );
}
