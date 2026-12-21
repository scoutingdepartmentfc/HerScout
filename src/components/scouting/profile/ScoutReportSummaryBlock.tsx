"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { ExpandableCard } from "./ExpandableCard";
import { PILLAR_BLOCKS_TO_SCORE, scoreColor, SCORE_ON_TEXT } from "@/lib/scorePalette";
import { Stars } from "@/components/matchReport/controls";

export interface ScoutReportSummaryItem {
  id: string;
  createdAt: string;
  status: string;
  scoutName: string;
  rating: number | null;
  recommendation: string;
  tacticalNotes: string;
  strengths: string[];
  weaknesses: string[];
  matchFixture: string;
  competition: string;
  observationDate: string;
  spondaData?: any;
}

export interface MatchReportSummaryItem {
  id: string;
  matchId: string;
  date: string;
  home: string;
  away: string;
  score: string | null;
  scoutName: string;
  mode: "live" | "video";
  ownTier: string | null;
  opponentTier: string | null;
  tierDiff: number | null;
  matchRating: number | null;
}

export interface StarsConsensusInfo {
  now: number | null;
  potential: number | null;
  scouts: number;
  ratings: number;
}

interface ScoutReportSummaryBlockProps {
  reports: ScoutReportSummaryItem[];
  matchReports?: MatchReportSummaryItem[];
  stars?: StarsConsensusInfo | null;
  onCreateReport: () => void;
}

const ctxArrow = (d: number | null) => (d == null ? "" : d > 0 ? " ▲" : d < 0 ? " ▼" : " =");

const DEFAULT_PILLARS = ["Technique", "Game Vision", "Decision Making", "Pace", "Strength"];

export const ScoutReportSummaryBlock: React.FC<ScoutReportSummaryBlockProps> = ({
  reports: allReports,
  matchReports = [],
  stars = null,
  onCreateReport,
}) => {
  const router = useRouter();
  // Stars-only drafts (created from match reports) are not shown as full reports
  const reports = allReports.filter((r) => !r.spondaData?.starsOnly);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [tab, setTab] = useState<"full" | "match">(reports.length || !matchReports.length ? "full" : "match");

  const report = reports[selectedIdx] || reports[0] || null;

  const tabs = (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {(
        [
          ["full", `Full · ${reports.length}`],
          ["match", `Match · ${matchReports.length}`],
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type="button"
          onClick={() => setTab(k)}
          className={`rounded-[2px] border px-2 py-[2px] font-mono text-[10.5px] whitespace-nowrap transition-colors ${
            tab === k
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
              : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const cardStyle = { background: "var(--panel)", borderColor: "var(--panel-border)" };

  if (tab === "match") {
    const ratedMatches = matchReports.filter((m) => m.matchRating != null);
    const avgScoutRating = ratedMatches.length
      ? ratedMatches.reduce((a, b) => a + Number(b.matchRating), 0) / ratedMatches.length
      : null;
    const optaGames = matchReports.filter((m: any) => m.optaRating != null);
    const avgOpta = optaGames.length
      ? optaGames.reduce((a: number, b: any) => a + Number(b.optaRating), 0) / optaGames.length
      : null;
    const scoutsList = Array.from(new Set(matchReports.map((m) => m.scoutName).filter(Boolean)));

    return (
      <ExpandableCard title="Scout Reports" hideExpand className="flex-1" style={cardStyle} headerRight={tabs}>
        {matchReports.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4 gap-3">
            <p className="text-xs text-[var(--text-muted)] max-w-[280px]">
              No match reports yet — rate her from a match lineup (Matches → match → Match report).
            </p>
            <button
              type="button"
              onClick={onCreateReport}
              className="inline-flex items-center gap-1.5 bg-[var(--paper)] hover:bg-white text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] px-3.5 py-2 rounded-[2px] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Full Report
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col gap-3">
            {/* Summary Strip (22c) */}
            <div className="grid grid-cols-3 gap-3 border-b border-[var(--rule)] pb-2.5">
              <div>
                <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  AVG SCOUT RATING
                </div>
                <div
                  className="font-score text-[20px] font-bold leading-none mt-1 tabular-nums"
                  style={{ color: avgScoutRating != null ? scoreColor(avgScoutRating, 10) : "var(--text-dim)" }}
                >
                  {avgScoutRating != null ? avgScoutRating.toFixed(1) : "—"}
                </div>
              </div>
              <div>
                <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  OPTA AVG · SAME GAMES
                </div>
                <div className="font-score text-[20px] font-bold leading-none mt-1 text-[var(--text)] tabular-nums">
                  {avgOpta != null ? avgOpta.toFixed(1) : "—"}
                </div>
              </div>
              <div>
                <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  SCOUTS
                </div>
                <div className="text-[12px] font-bold text-[var(--text)] mt-1 truncate">
                  {scoutsList.length} · {scoutsList.join(", ")}
                </div>
              </div>
            </div>

            {/* Match Report List */}
            <div className="flex-1 min-h-0 overflow-y-auto s1-scroll-fade pr-1 divide-y divide-[var(--rule)]">
              {matchReports.map((m: any) => (
                <div
                  key={m.id}
                  onClick={() => router.push(`/matches/${encodeURIComponent(m.matchId)}/report?view=summary`)}
                  className="py-2.5 cursor-pointer hover:bg-white/[0.02] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[13px] font-bold text-[var(--text)] truncate">
                        {m.home}{m.score ? ` ${m.score} ` : " – "}{m.away}
                      </span>
                      {m.competition && (
                        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                          {m.competition}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      {new Date(m.date).toLocaleDateString("en-GB")} · {m.scoutName} · {m.mode === "video" ? "VIDEO" : "LIVE"}
                    </div>
                    {m.playerNote && (
                      <p className="text-[12px] text-[var(--text-muted)] line-clamp-2">{m.playerNote}</p>
                    )}
                    {Array.isArray(m.tagsSeen) && m.tagsSeen.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {m.tagsSeen.map((t: string) => (
                          <span
                            key={t}
                            className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {m.matchRating != null && (
                    <span
                      className="font-score text-[24px] font-bold leading-none tabular-nums shrink-0"
                      style={{ color: scoreColor(m.matchRating, 10) }}
                    >
                      {Number.isInteger(m.matchRating) ? m.matchRating : m.matchRating.toFixed(1)}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between gap-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                CLICK A MATCH TO OPEN ITS REPORT
              </span>
              <button
                type="button"
                onClick={onCreateReport}
                className="border border-[var(--panel-border)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
              >
                + FULL REPORT
              </button>
            </div>
          </div>
        )}
      </ExpandableCard>
    );
  }

  if (!report) {
    return (
      <div className="pn px-4 py-3.5 flex-1 flex flex-col justify-between min-h-[220px]">
        <div className="flex items-center gap-2">
          <span className="s1-title">Scout Verdict</span>
          <div className="ml-auto">{tabs}</div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4 gap-3">
          <p className="text-xs text-[var(--text-muted)] max-w-[280px]">
            No full scouting report has been filed for this player yet.
          </p>
          <button
            type="button"
            onClick={onCreateReport}
            className="inline-flex items-center gap-1.5 bg-[var(--paper)] hover:bg-white text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] px-3.5 py-2 rounded-[2px] transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Create Scout Report
          </button>
        </div>
      </div>
    );
  }

  const sp = report.spondaData || {};

  // Compute 0-100 Scout Score (from spondaData.scoutScore, pillars, ratingStars, or report.rating)
  const scoutScore = (() => {
    if (typeof sp.scoutScore === "number") return Math.round(sp.scoutScore);
    if (Array.isArray(sp.pillars) && sp.pillars.length > 0) {
      const avg =
        sp.pillars.reduce((acc: number, p: any) => acc + (PILLAR_BLOCKS_TO_SCORE[Number(p.value)] ?? 62), 0) /
        sp.pillars.length;
      return Math.round(avg);
    }
    if (typeof sp.ratingStars === "number") return Math.round(sp.ratingStars * 20);
    if (report.rating != null) return Math.round(report.rating * 10);
    return 75;
  })();

  // Stars shown = average of each scout's latest value (SPEC §6.9); fall back to this report's own stars
  const ownNow = sp.ratingStars ?? (report.rating != null ? Math.round(report.rating) / 2 : null);
  const ownPot = sp.potentialStars ?? sp.ratingPotentialStars ?? null;
  const starsNow = stars?.now ?? ownNow;
  const starsPot = stars?.potential ?? ownPot;
  const starsHint = stars && stars.scouts > 0 ? `avg of ${stars.scouts} scout${stars.scouts === 1 ? "" : "s"} · ${stars.ratings} rating${stars.ratings === 1 ? "" : "s"}` : "this report";
  const reportNo = reports.length - selectedIdx;
  const ringColor = scoreColor(scoutScore, 100);

  const decisionLabel =
    sp.scoutDecision ||
    (report.recommendation === "sign_tier_a"
      ? "To Sign"
      : report.recommendation === "monitor_tier_b"
      ? "To Monitor"
      : report.recommendation === "pass"
      ? "To Decline"
      : "To Monitor");

  // 5 Pillar 10-block bars + scale colour (20b)
  const pillarRows: { name: string; value: number; score: number }[] = DEFAULT_PILLARS.map((name) => {
    if (Array.isArray(sp.pillars)) {
      const found = sp.pillars.find((p: any) => p.pillar === name);
      if (found) {
        const val = Math.max(1, Math.min(10, Math.round(Number(found.value))));
        const sc = found.score ?? PILLAR_BLOCKS_TO_SCORE[val] ?? 62;
        return { name, value: val, score: sc };
      }
    }
    const val = Math.max(1, Math.min(10, Math.round(scoutScore / 10)));
    return { name, value: val, score: scoutScore };
  });

  // Pros & Cons lists (2 pros, 1 con for compact card per 20b)
  const parseList = (raw: string | string[] | undefined, fallback: string[], limit: number) => {
    if (Array.isArray(raw) && raw.length > 0) return raw.slice(0, limit);
    if (typeof raw === "string" && raw.trim()) {
      return raw
        .split(/\n|•|;/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, limit);
    }
    return fallback.slice(0, limit);
  };

  const prosList = parseList(sp.prosList ?? sp.pros, report.strengths || [], 2);
  const consList = parseList(sp.consList ?? sp.cons, report.weaknesses || [], 1);
  const opinion = sp.scoutOpinion || report.tacticalNotes || "";
  const dateFmt = report.observationDate
    ? new Date(report.observationDate).toLocaleDateString("en-GB")
    : new Date(report.createdAt).toLocaleDateString("en-GB");

  const clubLevelStr =
    sp.tierNow && sp.tierPotential && sp.tierNow !== sp.tierPotential
      ? `${sp.tierNow} → ${sp.tierPotential}`
      : sp.tierNow || sp.clubsStatus || "—";
  const clipsCount = Array.isArray(sp.videos) ? sp.videos.length : sp.videoUrl ? 1 : 0;

  return (
    <ExpandableCard
      title="Scout Report"
      hideExpand
      onCardClick={() => router.push(`/reports/${report.id}`)}
      className="flex-1 cursor-pointer hover:border-[var(--rule-strong)] transition-colors"
      style={cardStyle}
      headerRight={tabs}
    >
      {/* Report navigation: Report x of y + Scout · Date */}
      <div
        className="flex items-center justify-between gap-2 mb-3 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={selectedIdx >= reports.length - 1}
            onClick={() => setSelectedIdx((i) => Math.min(reports.length - 1, i + 1))}
            className="w-5 h-5 border border-[var(--panel-border)] flex items-center justify-center hover:text-[var(--text)] disabled:opacity-30 cursor-pointer"
            aria-label="Previous report"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>
          <span className="text-[var(--text)] font-bold">
            REPORT {reportNo} OF {reports.length}
          </span>
          <button
            type="button"
            disabled={selectedIdx <= 0}
            onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
            className="w-5 h-5 border border-[var(--panel-border)] flex items-center justify-center hover:text-[var(--text)] disabled:opacity-30 cursor-pointer"
            aria-label="Next report"
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
        <span className="truncate">
          {report.scoutName} · {dateFmt}
          {report.status === "draft" ? " · DRAFT" : ""}
        </span>
      </div>

      {/* Top Score Ring + Decision + Stars (Mono, zero blue) */}
      <div className="flex gap-4 items-center pb-3 border-b border-[var(--rule)]">
        <div className="relative w-[72px] h-[72px] shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
            <circle cx="36" cy="36" r="30" fill="none" stroke="#2A2A28" strokeWidth="4.5" />
            <circle
              cx="36"
              cy="36"
              r="30"
              fill="none"
              stroke={ringColor}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={`${(Math.min(100, Math.max(0, scoutScore)) / 100) * 188.5} 188.5`}
            />
          </svg>
          <span
            className="absolute font-score text-[22px] font-bold leading-none tabular-nums"
            style={{ color: ringColor }}
          >
            {scoutScore}
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="font-display text-[24px] font-extrabold uppercase leading-none text-[var(--text)] tracking-tight truncate">
            {decisionLabel}
          </div>
          <div className="grid grid-cols-[72px_1fr] items-center gap-y-0.5 text-[10px] font-mono uppercase tracking-[0.08em] text-[var(--text-dim)]" title={starsHint}>
            <span>NOW</span>
            <Stars value={starsNow} tone="now" size={12} />
            <span>POTENTIAL</span>
            <Stars value={starsPot} tone="potential" size={12} />
          </div>
        </div>
      </div>

      {/* 3-col strip: Role · Club level · Speciality */}
      <div className="grid grid-cols-3 gap-2 py-2.5 border-b border-[var(--rule)]">
        <div className="min-w-0">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">ROLE</div>
          <div className="text-[12.5px] font-bold text-[var(--text)] truncate mt-0.5">{sp.role || "—"}</div>
        </div>
        <div className="min-w-0">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">CLUB LEVEL</div>
          <div className="text-[12.5px] font-bold text-[var(--text)] truncate mt-0.5">{clubLevelStr}</div>
        </div>
        <div className="min-w-0">
          <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SPECIALITY</div>
          <div className="text-[12.5px] font-bold text-[var(--text)] truncate mt-0.5">{sp.specialities?.[0] || "—"}</div>
        </div>
      </div>

      {/* 5 Pillars with 10-block bars + scale colour number */}
      <div className="space-y-1.5 py-2.5 border-b border-[var(--rule)]">
        {pillarRows.map((pb) => {
          const c = scoreColor(pb.score, 100);
          return (
            <div key={pb.name} className="grid grid-cols-[110px_1fr_28px] items-center gap-2.5 text-[11.5px]">
              <span className="text-[var(--text-muted)] truncate">{pb.name}</span>
              <span className="grid grid-cols-10 gap-[2px]">
                {Array.from({ length: 10 }).map((_, i) => (
                  <i
                    key={i}
                    className="h-[5px] block"
                    style={{ backgroundColor: i < pb.value ? c : "#2A2A28" }}
                  />
                ))}
              </span>
              <span className="font-score text-[13px] font-bold text-right tabular-nums" style={{ color: c }}>
                {pb.score}
              </span>
            </div>
          );
        })}
      </div>

      {/* Pros & Cons (2 pros, 1 con) */}
      {(prosList.length > 0 || consList.length > 0) && (
        <div className="grid grid-cols-2 gap-3 py-2.5 text-[11.5px]">
          <div className="min-w-0">
            <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">PROS</div>
            {prosList.length > 0 ? (
              <ul className="space-y-0.5 text-[var(--text)]">
                {prosList.map((item, idx) => (
                  <li key={idx} className="truncate">
                    <span className="font-mono mr-1">+</span>
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-[var(--text-dim)]">—</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">CONS</div>
            {consList.length > 0 ? (
              <ul className="space-y-0.5 text-[var(--text-muted)]">
                {consList.map((item, idx) => (
                  <li key={idx} className="truncate">
                    <span className="font-mono text-[#D21F12] mr-1">−</span>
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-[var(--text-dim)]">—</span>
            )}
          </div>
        </div>
      )}

      {/* One-line Opinion Quote */}
      {opinion && (
        <div className="mt-1 text-[12px] text-[var(--text)] leading-snug border-l-2 border-[var(--paper)] pl-2.5 line-clamp-2">
          &ldquo;{opinion}&rdquo;
        </div>
      )}

      {/* Card Footer */}
      <div className="mt-auto pt-2.5 border-t border-[var(--rule)] flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.08em]">
        <span className="text-[var(--text-dim)]">
          {clipsCount} CLIPS · {matchReports.length} MATCHES OBSERVED
        </span>
        <span className="bg-[var(--paper)] hover:bg-white text-[var(--ink)] px-2.5 py-1 rounded-[2px] font-bold tracking-[0.06em]">
          OPEN FULL REPORT →
        </span>
      </div>
    </ExpandableCard>
  );
};
