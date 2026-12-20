"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  Pencil,
  Play,
  Share2,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  Video,
  Zap,
} from "lucide-react";
import { ScoutingReport } from "@/lib/reports";
import { PlayerHeaderBlock } from "./profile/PlayerHeaderBlock";
import {
  ClubTierId,
  computeDataPillarsFromMetricas,
  computeScoutScore,
  normalizePositionCode,
  PILLAR_BLOCKS_TO_SCORE,
  PILLAR_WEIGHTS_BY_POSITION,
  PillarEntry,
  PillarName,
  SPONDA_CLUB_TIERS,
  SPONDA_PILLARS,
  SPONDA_POSITIONS,
  SPONDA_SCOUTING_STATUS,
  SPONDA_TEC_TAC_TAGS,
} from "@/lib/spondaReportOptions";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { getPositionBadge } from "@/lib/positions";
import { seasonRatingRow } from "@/lib/currentSeason";
import { getTeamColors } from "@/lib/teamColors";
import { scoreColor, SCORE_ON_TEXT, getContractStatus } from "@/lib/scorePalette";

interface ScoutReportDossierViewProps {
  report: ScoutingReport;
  playerData: any;
  playerReports: ScoutingReport[];
  isDeleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onPrint: () => void;
}

const VERTICAL_PITCH_COORDS: Record<string, { x: number; y: number }> = {
  GK: { x: 50, y: 90 },
  CB: { x: 50, y: 74 },
  "RB/LB": { x: 82, y: 70 },
  RB: { x: 82, y: 70 },
  LB: { x: 18, y: 70 },
  DMF: { x: 50, y: 58 },
  MF: { x: 50, y: 45 },
  OMF: { x: 50, y: 31 },
  WIN: { x: 20, y: 24 },
  RW: { x: 80, y: 24 },
  LW: { x: 20, y: 24 },
  CF: { x: 50, y: 15 },
};

const getVerticalCoords = (code?: string | null): { x: number; y: number } => {
  if (!code) return { x: 50, y: 50 };
  if (VERTICAL_PITCH_COORDS[code]) return VERTICAL_PITCH_COORDS[code];
  const norm = normalizePositionCode(code);
  return VERTICAL_PITCH_COORDS[norm] || { x: 50, y: 50 };
};

const fmtMoney = (v?: number | null) =>
  v == null || !Number.isFinite(Number(v)) || Number(v) <= 0
    ? "—"
    : Number(v) >= 1_000_000
      ? `€${(Number(v) / 1_000_000).toFixed(2)}m`
      : `€${Math.round(Number(v) / 1000)}k`;

const fmtDateShort = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return v;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const renderStars = (count: number, colorClass: string, emptyClass: string) => {
  const rounded = Math.round(count * 2) / 2;
return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => {
        const filled = rounded >= i;
        const half = !filled && rounded >= i - 0.5;
      return (
          <Star
            key={i}
            className={`w-3.5 h-3.5 ${
              filled
                ? `${colorClass} fill-current`
                : half
                  ? `${colorClass} fill-current opacity-60`
                  : emptyClass
            }`}
          />
        );
      })}
    </div>
  );
};

const LevelBars = ({ level, activeColor }: { level: number; activeColor: string }) => (
  <div className="inline-flex items-center gap-0.5 shrink-0">
    {[1, 2, 3].map((idx) => (
      <span
        key={idx}
        className="w-2.5 h-1.5 rounded-[1px]"
        style={{ backgroundColor: idx <= level ? activeColor : "rgba(255,255,255,0.12)" }}
      />
    ))}
  </div>
);

export const ScoutReportDossierView: React.FC<ScoutReportDossierViewProps> = ({
  report,
  playerData,
  playerReports,
  isDeleting,
  onEdit,
  onDelete,
  onPrint,
}) => {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [videoMeta, setVideoMeta] = useState<{ title?: string; thumbnailUrl?: string | null; embedUrl?: string; isDirectVideo?: boolean } | null>(null);
  const [playingVideo, setPlayingVideo] = useState<{ url: string; title: string; embedUrl?: string; isDirectVideo?: boolean } | null>(null);

  const sp = report.spondaData || {};
  const p = playerData?.player || {};

  // Identity & header stats
  const displayName = p.matchName || report.playerName;
  const fullName = p.name || report.playerName;
  const photoUrl = p.photoUrl || report.playerPhotoUrl;
  const teamName = p.teamName || report.playerClub || "Unattached";
  const teamId = p.teamId || report.playerClubId;
  const badgeUrl = p.badgeUrl || report.playerClubBadgeUrl;
  const leagueName = p.leagueName || "—";
  const country = p.country || report.playerCountry;
  const flagUrl = getFlagUrl(country, 80);
  const birthDate = p.birthDate || report.playerBirthDate;
  const age = birthDate
    ? Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))
    : null;
  const dobFmt = birthDate ? fmtDateShort(birthDate) : null;
  const contractUntil = p.contractUntil;
  const contractFmt = contractUntil ? fmtDateShort(contractUntil) : "—";
  const contractStatus = getContractStatus(contractUntil);
  const marketValue = p.marketValue;
  const height = p.height;
  const preferredFoot = p.preferredFoot;

  // Season aggregates from playerData
  const seasonStats: any[] = playerData?.seasonStats || [];
  const totalMatches = seasonStats.reduce((s, r) => s + (Number(r.matches_played) || 0), 0) || null;
  const totalMinutes = seasonStats.reduce((s, r) => s + (Number(r.minutes_played) || 0), 0) || null;
  const totalGoals = seasonStats.reduce(
    (s, r) => s + Math.round(((Number(r.goals_p90) || 0) * (Number(r.minutes_played) || 0)) / 90),
    0
  );
  const totalAssists = seasonStats.reduce(
    (s, r) => s + Math.round(((Number(r.assists_p90) || 0) * (Number(r.minutes_played) || 0)) / 90),
    0
  );
  // v3.9: the rating is her domestic league's in the current season (latest rated season if none), League and
  // World, the same row as the profile and Player Database; the header shows League | World | Both
  const ratedRows = seasonStats.filter((r) => !r.esTotal && !r.sinNotas && Number(r.nota_global) > 0);
  const scoreRow: any = seasonRatingRow(ratedRows);
  const notaGlobalAvg = scoreRow ? Math.round(Number(scoreRow.nota_global)) : null;
  const worldAvg = scoreRow && scoreRow.ovr_world != null ? Math.round(Number(scoreRow.ovr_world)) : null;

  let matchRatingSum = 0;
  let matchRatingMin = 0;
  for (const r of seasonStats) {
    const m = Number(r.minutes_played) || 0;
    if (r.avgMatchRating != null && m > 0) {
      matchRatingSum += Number(r.avgMatchRating) * m;
      matchRatingMin += m;
    }
  }
  const avgRating = matchRatingMin > 0 ? matchRatingSum / matchRatingMin : notaGlobalAvg != null ? notaGlobalAvg / 10 : null;
  const overallScore =
    p.overallScore ??
    notaGlobalAvg ??
    sp.scoutScore ??
    (report.overallRating != null ? Math.round(report.overallRating * 10) : null);

  const intlCaps = playerData?.nationalTeam?.caps ?? null;
  const intlGoals = playerData?.nationalTeam?.goals ?? null;

  // Positions
  const bestPosRaw = sp.bestPosition?.[0] || report.playerDemarcacion || p.primaryPosition || report.primaryPosition || "MF";
  const bestPosCode = normalizePositionCode(bestPosRaw);
  const bestPosLabel = SPONDA_POSITIONS.find((x) => x.code === bestPosCode)?.label || getPositionBadge(bestPosRaw).fullEn;
  const primaryBadge = getPositionBadge(p.primaryPosition || report.playerDemarcacion || bestPosRaw);
  const secondaryPositions: string[] = sp.secondaryPositions?.length
    ? sp.secondaryPositions
    : (p.otherPositions || []).slice(0, 2);

  // Pillars & Weights (never invent pillar scores when none were rated by the scout)
  const weights = PILLAR_WEIGHTS_BY_POSITION[bestPosCode] || PILLAR_WEIGHTS_BY_POSITION.MF;
  const pillars: PillarEntry[] = useMemo(() => {
    if (Array.isArray(sp.pillars) && sp.pillars.length > 0) return sp.pillars;
    return [];
  }, [sp.pillars]);

  const scoutScore = sp.scoutScore ?? computeScoutScore(pillars, bestPosCode);

  // Data pillars for Consistency
  const mainSeasonRow = seasonStats.find((r) => r.radar_data?.metricas) || seasonStats[0];
  const dataPillars = useMemo(
    () => computeDataPillarsFromMetricas(mainSeasonRow?.radar_data?.metricas),
    [mainSeasonRow]
  );
  const computedDataScore = useMemo(() => {
    const valid = Object.entries(dataPillars).filter(([, v]) => v != null) as [PillarName, number][];
    if (!valid.length) return sp.dataScore ?? notaGlobalAvg ?? null;
    let wSum = 0;
    let vSum = 0;
    for (const [k, v] of valid) {
      const w = weights[k] || 20;
      wSum += w;
      vSum += v * w;
    }
    return Math.round(vSum / (wSum || 1));
  }, [dataPillars, weights, sp.dataScore, notaGlobalAvg]);

  const dataDelta = computedDataScore != null ? scoutScore - computedDataScore : null;
  const consistencyLabel =
    dataDelta == null ? "No data" : Math.abs(dataDelta) <= 8 ? "High" : Math.abs(dataDelta) <= 16 ? "Medium" : "Divergent";

  // Scout decision styling
  const decisionRaw = sp.scoutDecision || (report.recommendation === "sign_tier_a" ? "To Sign" : report.recommendation === "pass" ? "To Decline" : "To Monitor");
  const decisionUpper = decisionRaw.toUpperCase();
  const isSign = decisionUpper.includes("SIGN");
  const isDecline = decisionUpper.includes("DECLINE") || decisionUpper.includes("PASS");
  const decisionTheme = isSign
    ? { border: "border-emerald-500/45", bg: "from-emerald-950/80 to-emerald-900/25", text: "text-emerald-400" }
    : isDecline
      ? { border: "border-rose-500/45", bg: "from-rose-950/80 to-rose-900/25", text: "text-rose-400" }
      : { border: "border-amber-500/45", bg: "from-amber-950/80 to-amber-900/25", text: "text-amber-400" };

  // Stars
  const ratingNow = sp.ratingStars ?? (report.overallRating != null ? report.overallRating / 2 : 3.5);
  const ratingPot = sp.ratingPotentialStars ?? Math.min(5, ratingNow + 0.5);

  // Scouting status pipeline
  const currentStatus = (sp.scoutingStatus || "Monitoring").toLowerCase();

  // Reports history for this player
  const sortedHistory = useMemo(() => {
    const list = playerReports.length ? [...playerReports] : [report];
    return list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [playerReports, report]);
  const currentIndex = sortedHistory.findIndex((r) => r.id === report.id);
  const prevReport = currentIndex > 0 ? sortedHistory[currentIndex - 1] : null;
  const prevScoutScore = prevReport?.spondaData?.scoutScore ?? (prevReport?.overallRating != null ? prevReport.overallRating * 10 : null);

  // Signature traits & 4 columns
  const selectedTags = sp.tecTacTags || [];
  const tagLevels = sp.tagLevels || {};
  const signatureTags = useMemo(() => {
    const withCat = selectedTags.map((tag) => {
      const cat = SPONDA_TEC_TAC_TAGS.find((g) => g.tags.includes(tag))?.category || "Trait";
      return { tag, cat: cat.replace(/^\d+\s+/, ""), level: tagLevels[tag] || 2 };
    });
    return withCat.sort((a, b) => b.level - a.level).slice(0, 4);
  }, [selectedTags, tagLevels]);

  const weaknessList = sp.debilities || [];
  const weaknessLevels = sp.weaknessLevels || {};

  // Pros & Cons
  const prosList: string[] = sp.prosList?.length
    ? sp.prosList
    : sp.pros
      ? sp.pros.split("\n").map((s) => s.trim()).filter(Boolean)
      : report.strengths || [];
  const consList: string[] = sp.consList?.length
    ? sp.consList
    : sp.cons
      ? sp.cons.split("\n").map((s) => s.trim()).filter(Boolean)
      : report.weaknesses || [];

  // Videos & Matches
  const videos = sp.videos?.length
    ? sp.videos
    : sp.videoUrl
      ? [{ url: sp.videoUrl, title: "Main Highlights", isMain: true, kind: "link" as const }]
      : [];
  const mainVideo = videos.find((v) => v.isMain) || videos[0] || null;

  useEffect(() => {
    if (!mainVideo?.url) {
      setVideoMeta(null);
      return;
    }
    let active = true;
    fetch(`/api/video/meta?url=${encodeURIComponent(mainVideo.url)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (active && m) setVideoMeta(m);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mainVideo?.url]);
  const recentMatches: any[] = (playerData?.matchLog || []).slice(0, 3);

  const clubColors = getTeamColors(teamName);
  const hasCustomClub = !(clubColors.primary === "#FFFFFF" && clubColors.secondary === "#0F172A");
  const photoBg = hasCustomClub
    ? `linear-gradient(160deg, ${clubColors.primary}, ${clubColors.secondary})`
    : "linear-gradient(160deg, #2b4fa8, #8a1d4b)";

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const isMatchReport = report.reportType === "match" || report.reportType === "match_observation";
  const matchRating10 = report.overallRating != null ? Number(report.overallRating) : null;
  const matchIdRef = (sp as any).matchId || null;

  if (isMatchReport) {
    return (
      <div className="w-full space-y-4 text-[var(--text)] print:hidden pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule-strong)] pb-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <Link
              href={report.playerId ? `/players/${report.playerId}` : "/reports"}
              className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] hover:text-[var(--text)] underline underline-offset-4 transition-colors"
            >
              <ArrowLeft className="w-3 h-3" /> Profile
            </Link>
            <span className="font-display text-[32px] font-extrabold uppercase leading-none tracking-[0.01em] text-[var(--text)]">
              Match Report
            </span>
            <span className="rounded-[2px] border border-[var(--rule-strong)] px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)]">
              Match
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] truncate">
              {report.scoutName || report.authorName} · {fmtDateShort(report.observationDate || report.createdAt)}
              {report.matchFixture ? ` · ${report.matchFixture}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {matchIdRef && (
              <Link
                href={`/matches/${encodeURIComponent(matchIdRef)}/report`}
                className="inline-flex items-center gap-1 rounded-[2px] bg-[var(--paper)] px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-white transition-colors"
              >
                Open Match Report →
              </Link>
            )}
            <button
              type="button"
              onClick={onDelete}
              disabled={isDeleting}
              className="inline-flex items-center gap-1 rounded-[2px] border border-[#D21F12]/50 bg-transparent px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.04em] text-[#D21F12] hover:bg-[#D21F12]/10 transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="pn p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {photoUrl ? (
              <img src={photoUrl} alt={displayName} className="w-12 h-12 rounded-full object-cover object-top mono-photo border border-[var(--rule-strong)]" />
            ) : (
              <PlayerSilhouette className="w-12 h-12 rounded-full border border-[var(--rule-strong)]" />
            )}
            <div className="min-w-0">
              <div className="text-[18px] font-bold text-white truncate">{displayName}</div>
              <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                {teamName} · {bestPosCode} {age != null ? `· ${age} yrs` : ""}
              </div>
            </div>
          </div>
          {report.playerId && (
            <Link
              href={`/players/${report.playerId}`}
              className="px-3 py-1.5 border border-[var(--rule-strong)] font-mono text-[10.5px] uppercase text-[var(--text)] hover:border-white shrink-0"
            >
              Player Profile →
            </Link>
          )}
        </div>

        <div className="pn p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--rule)] pb-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Match observed</div>
              <div className="text-[18px] font-bold text-white mt-0.5">{report.matchFixture || "Match observation"}</div>
              <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
                {report.competition || "—"} · {fmtDateShort(report.observationDate || report.createdAt)}
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">Match rating</div>
              <div
                className="font-num text-[36px] font-extrabold leading-none mt-1"
                style={{ color: matchRating10 != null ? scoreColor(matchRating10, 10) : "var(--text-muted)" }}
              >
                {matchRating10 != null ? `${matchRating10.toFixed(1)} /10` : "—"}
              </div>
            </div>
          </div>

          {(sp.scoutOpinion || report.freeTextNotes) && (
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-1.5">Scout note</div>
              <div className="border-l-2 border-[var(--paper)] pl-3 py-1 text-[16px] text-white leading-relaxed">
                &ldquo;{sp.scoutOpinion || report.freeTextNotes}&rdquo;
              </div>
            </div>
          )}

          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-2">Tags seen in match</div>
            {selectedTags.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[11px] text-white"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-[12px] text-[var(--text-muted)]">No tags logged.</div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4 text-[var(--text)] print:hidden pb-8">
      {/* 1. TOP BAR (Mono v3.6) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule-strong)] pb-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <Link
            href={report.playerId ? `/players/${report.playerId}` : "/reports"}
            className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] hover:text-[var(--text)] underline underline-offset-4 transition-colors"
          >
            <ArrowLeft className="w-3 h-3" /> Profile
          </Link>
          <span className="font-display text-[32px] font-extrabold uppercase leading-none tracking-[0.01em] text-[var(--text)]">
            Scout Report
          </span>
          <span className="rounded-[2px] border border-[var(--rule-strong)] px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)]">
            {(report.reportType || "full_scouting").replace(/_/g, " ")}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] truncate">
            {report.scoutName || report.authorName} · {fmtDateShort(report.createdAt)}
            {report.matchFixture ? ` · ${report.matchFixture}` : ""}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {sortedHistory.length > 1 && (
            <div className="relative">
              <select
                value={report.id}
                onChange={(e) => router.push(`/reports/${e.target.value}`)}
                className="appearance-none h-[32px] rounded-[2px] border border-[var(--rule-strong)] bg-transparent pl-2.5 pr-6 font-mono text-[11px] uppercase text-[var(--text)] cursor-pointer focus:outline-none"
              >
                {sortedHistory.map((r, idx) => (
                  <option key={r.id} value={r.id} className="bg-[#131312]">
                    Report {idx + 1} of {sortedHistory.length}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          )}

          {prevReport && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={`h-[32px] rounded-[2px] border px-2.5 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                compareMode
                  ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                  : "border-[var(--rule-strong)] bg-transparent hover:border-[var(--text-dim)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              Compare with previous ⇄
            </button>
          )}

          <button
            type="button"
            onClick={onEdit}
            className="h-[32px] inline-flex items-center gap-1 rounded-[2px] border border-[var(--rule-strong)] bg-transparent hover:border-[var(--text-dim)] px-2.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)] transition-colors"
          >
            <Pencil className="w-3 h-3" /> Edit
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="h-[32px] inline-flex items-center gap-1 rounded-[2px] border border-[var(--rule-strong)] bg-transparent hover:border-[var(--text-dim)] px-2.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)] transition-colors"
          >
            <Download className="w-3 h-3" /> PDF
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="h-[32px] inline-flex items-center gap-1 rounded-[2px] border border-[var(--paper)] bg-[var(--paper)] hover:bg-white px-3 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ink)] transition-colors"
          >
            {copied ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
            {copied ? "Copied" : "Share"}
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onDelete}
            title="Delete report"
            className="h-[32px] w-[32px] inline-flex items-center justify-center rounded-[2px] border border-[var(--alert)]/40 bg-transparent hover:bg-[var(--alert)]/10 text-[var(--alert)] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2. SHARED IDENTITY HEADER (same as Player Profile, per DESIGN_MONO §8) */}
      <PlayerHeaderBlock
        player={{
          id: report.playerId,
          name: fullName || displayName,
          matchName: displayName,
          photoUrl,
          shirtNumber: p.shirtNumber,
          country,
          citizenship: p.citizenship,
          birthDate,
          contractUntil,
          marketValue,
          height,
          preferredFoot,
          teamId,
          teamName,
          badgeUrl,
          leagueName,
          primaryPosition: p.primaryPosition || (Array.isArray(sp.bestPosition) ? sp.bestPosition[0] : sp.bestPosition) || bestPosCode,
          otherPositions: secondaryPositions,
          perfiles: p.perfiles,
        }}
        overallScore={overallScore ?? null}
        worldScore={overallScore === notaGlobalAvg ? worldAvg : null}
        matchesCount={totalMatches}
        minutesCount={totalMinutes}
        goalsCount={totalGoals}
        assistsCount={totalAssists}
        avgRating={avgRating}
        internationalCaps={intlCaps ?? null}
        internationalGoals={intlGoals ?? null}
        isInWatchlist={false}
        onEdit={onEdit}
        onToggleWatchlist={() => {}}
        onCreateReport={onEdit}
      />

      {/* ============================================================ */}
      {/* 01 ─── COVER: DECISION, SCORE RING & NOW / IN 2 YEARS TABLE  */}
      {/* ============================================================ */}
      <div className="flex items-center gap-3 pt-1">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
          01 <span className="mx-1 text-[var(--text-dim)]">───</span> COVER
        </span>
        <div className="h-px flex-1 bg-[var(--rule)]" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_280px_1fr] gap-3.5">
        {/* Scout Decision */}
        <div className="pn px-4 py-4 flex flex-col justify-between">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">Scout Decision</div>
          <div className="font-display text-[48px] font-extrabold uppercase leading-[0.9] text-[var(--text)] my-2">
            {decisionUpper}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {SPONDA_SCOUTING_STATUS.filter((st) => st.toLowerCase() === currentStatus).map((st) => (
              <span key={st} className="bg-[var(--paper)] text-[var(--ink)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                {st}
              </span>
            ))}
            {sp.transferRisk && (
              <span className="border border-[var(--rule-strong)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                Risk · <strong className="text-[var(--text)]">{sp.transferRisk}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Scout Score Ring + Stars */}
        <div className="pn px-4 py-4 flex items-center gap-4">
          <div className="relative w-[84px] h-[84px] shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
              <circle cx="36" cy="36" r="30" fill="none" stroke="#2A2A28" strokeWidth="4.5" />
              <circle
                cx="36"
                cy="36"
                r="30"
                fill="none"
                stroke={scoreColor(scoutScore, 100)}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={`${(Math.min(100, Math.max(0, scoutScore)) / 100) * 188.5} 188.5`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
              <span className="font-score text-[24px] font-bold tabular-nums" style={{ color: scoreColor(scoutScore, 100) }}>
                {scoutScore}
              </span>
            </div>
          </div>
          <div className="space-y-2 min-w-0">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)] mb-0.5">Scout Score</div>
              <div className="text-[12px] text-[var(--text-muted)]">Weighted by {bestPosCode}</div>
            </div>
            {compareMode && prevScoutScore != null && (
              <div className="font-mono text-[11px] text-[var(--text-muted)]">
                Δ {scoutScore - prevScoutScore >= 0 ? "+" : ""}
                {scoutScore - prevScoutScore} vs prev
              </div>
            )}
          </div>
        </div>

        {/* Now / In 2 Years Table + Static Attributes */}
        <div className="pn px-5 py-4 grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-5">
          <div>
            <div className="grid grid-cols-[100px_1fr_1fr] pb-1.5 border-b border-[var(--rule)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
              <span />
              <span>NOW</span>
              <span>IN 2 YEARS</span>
            </div>
            <div className="divide-y divide-[var(--rule)] text-[15px]">
              <div className="grid grid-cols-[100px_1fr_1fr] items-center py-2">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Rating</span>
                <div>{renderStars(ratingNow, "text-[var(--text)]", "text-[#3A3A38]")}</div>
                <div>{renderStars(ratingPot, "text-[var(--text)]", "text-[#3A3A38]")}</div>
              </div>
              <div className="grid grid-cols-[100px_1fr_1fr] items-center py-2">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Club level</span>
                <span className="font-semibold text-[var(--text)]">
                  {sp.tierNow || "—"} {sp.tierNow ? `· ${SPONDA_CLUB_TIERS.find((t) => t.id === sp.tierNow)?.name || ""}` : ""}
                </span>
                <span className="font-semibold text-[var(--text)]">
                  {sp.tierPotential || "—"} {sp.tierPotential ? `· ${SPONDA_CLUB_TIERS.find((t) => t.id === sp.tierPotential)?.name || ""}` : ""}
                </span>
              </div>
              <div className="grid grid-cols-[100px_1fr_1fr] items-center py-2">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Role</span>
                <span className="font-semibold text-[var(--text)]">{sp.role || "—"}</span>
                <span className="font-semibold text-[var(--text)]">{(sp as any).rolePotential || sp.role || "—"}</span>
              </div>
              <div className="grid grid-cols-[100px_1fr_1fr] items-center py-2">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Reputation</span>
                <span className="font-semibold text-[var(--text)]">{sp.reputation || "—"}</span>
                <span className="font-semibold text-[var(--text)]">{sp.reputationPotential || "—"}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 content-start">
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">Type of player</div>
              <div className="text-[16px] font-semibold text-[var(--text)] mt-0.5">{sp.typeOfPlayer || "—"}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">Development</div>
              <div className="text-[16px] font-semibold text-[var(--text)] mt-0.5">{sp.developmentPotential || "—"}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">Transfer risk</div>
              <div className="text-[16px] font-semibold text-[var(--text)] mt-0.5">{sp.transferRisk || "Low"}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">Speciality</div>
              <div className="text-[16px] font-semibold text-[var(--text)] mt-0.5">{sp.specialities?.[0] || "—"}</div>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 02 ─── SCORING                                               */}
      {/* ============================================================ */}
      <div className="flex items-center gap-3 pt-3">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
          02 <span className="mx-1 text-[var(--text-dim)]">───</span> SCORING
        </span>
        <div className="h-px flex-1 bg-[var(--rule)]" />
      </div>

      <div className="w-full space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-3.5 items-stretch">
          {/* Left panel: Scoring by Pillar (no Consistency with data) */}
          <div className="pn p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="s1-title">Scoring by Pillar</span>
              <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                Weights for {bestPosCode} · x/10 → 0–100
              </span>
            </div>

            <div className="divide-y divide-[var(--rule)]">
              {SPONDA_PILLARS.map((pName) => {
                const entry = pillars.find((x) => x.pillar === pName);
                const val = entry ? Math.max(1, Math.min(10, Math.round(entry.value))) : null;
                const score = entry ? (entry.score ?? (val != null ? PILLAR_BLOCKS_TO_SCORE[val] : null)) : null;
                const w = weights[pName] ?? 20;
                const barColor = score != null ? scoreColor(score, 100) : "var(--text-dim)";
              return (
                  <div key={pName} className="grid grid-cols-[52px_140px_1fr_minmax(0,1.2fr)] items-center gap-3.5 py-3.5">
                    <span className="font-score text-[24px] font-bold leading-none tabular-nums" style={{ color: barColor }}>
                      {score ?? "—"}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[var(--text)] truncate">{pName}</div>
                      <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)] mt-0.5">
                        {val != null ? `${val}/10 · ` : ""}Weight {w}%
                      </div>
                    </div>
                    <div className="grid grid-cols-10 gap-[3px] min-w-[120px]">
                      {Array.from({ length: 10 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="h-[8px]"
                          style={{ backgroundColor: val != null && idx < val ? barColor : "#2A2A28" }}
                        />
                      ))}
                    </div>
                    <div className="text-[13.5px] text-[var(--text-muted)] leading-snug">
                      {entry?.comment || "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column: Scout Score History */}
          <div className="pn p-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="s1-title">Scout score history</span>
              {sortedHistory.length > 1 && (
                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                  ▲{" "}
                  {scoutScore -
                    (sortedHistory[0].spondaData?.scoutScore ??
                      (sortedHistory[0].overallRating != null ? sortedHistory[0].overallRating * 10 : scoutScore)) >=
                  0
                    ? "+"
                    : ""}
                  {scoutScore -
                    (sortedHistory[0].spondaData?.scoutScore ??
                      (sortedHistory[0].overallRating != null ? sortedHistory[0].overallRating * 10 : scoutScore))}{" "}
                  since {fmtDateShort(sortedHistory[0].createdAt)}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              {sortedHistory.slice(-5).map((r) => {
                  const s = r.spondaData?.scoutScore ?? (r.overallRating != null ? r.overallRating * 10 : scoutScore);
                  const isCur = r.id === report.id;
                return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => router.push(`/reports/${r.id}`)}
                      className={`flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-[2px] border transition-colors ${
                        isCur ? "border-[var(--rule-strong)] bg-[var(--hi)]" : "border-transparent hover:border-[var(--rule)]"
                      }`}
                    >
                      <span className="font-num text-[16px] font-medium" style={{ color: scoreColor(s, 100) }}>
                        {s}
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--text-muted)]">{fmtDateShort(r.createdAt)}</span>
                      <span className="font-mono text-[10px] text-[var(--text-dim)] truncate max-w-[72px]">
                        {r.scoutName || r.authorName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 03 ─── PROFILE & TAGS                                        */}
        {/* ============================================================ */}
        <div className="flex items-center gap-3 pt-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
            03 <span className="mx-1 text-[var(--text-dim)]">───</span> PROFILE &amp; TAGS
          </span>
          <div className="h-px flex-1 bg-[var(--rule)]" />
        </div>

        <div className="flex flex-col gap-3.5">
          {/* Profile & Specialities */}
          <div className="pn p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white">Profile &amp; Specialities</div>
            <div className="grid grid-cols-1 sm:grid-cols-[96px_1fr_1fr] gap-3 items-center">
              {/* Vertical Campograma with Semicircles */}
              <div
                className="relative w-[92px] h-[128px] mx-auto rounded-[6px] border border-white/20 overflow-hidden shrink-0"
                style={{ background: "repeating-linear-gradient(180deg, #14532d 0 14px, #166534 14px 28px)" }}
              >
                <svg viewBox="0 0 92 128" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
                  <line x1="0" y1="64" x2="92" y2="64" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                  <circle cx="46" cy="64" r="12" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                  <circle cx="46" cy="64" r="1.2" fill="rgba(255,255,255,0.35)" />
                  {/* Top penalty box + semicircle */}
                  <rect x="20" y="0" width="52" height="19" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                  <rect x="33" y="0" width="26" height="7" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
                  <path d="M 37.5 19 A 10 10 0 0 0 54.5 19" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                  {/* Bottom penalty box + semicircle */}
                  <rect x="20" y="109" width="52" height="19" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                  <rect x="33" y="121" width="26" height="7" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
                  <path d="M 37.5 109 A 10 10 0 0 1 54.5 109" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
                </svg>

                {secondaryPositions.slice(0, 2).map((s, idx) => {
                  const sc = getVerticalCoords(s);
                return (
                    <div
                      key={`${s}-${idx}`}
                      style={{ left: `${sc.x}%`, top: `${sc.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#55B862] border border-white text-[8px] font-black text-[#0A0A14] flex items-center justify-center"
                    >
                      {idx + 2}
                    </div>
                  );
                })}
                {(() => {
                  const pc = getVerticalCoords(bestPosCode);
                return (
                    <div
                      style={{ left: `${pc.x}%`, top: `${pc.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#7166F2] border-2 border-white text-[9px] font-black text-white flex items-center justify-center shadow"
                    >
                      1
                    </div>
                  );
                })()}
              </div>

              {/* Role & Pos details */}
              <div className="space-y-1.5 text-[10.5px]">
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Best Pos.</span>
                  <span className="font-bold text-white text-right truncate">{bestPosCode} · {bestPosLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Secondary</span>
                  <span className="font-semibold text-[#c8d3e6] text-right truncate">
                    {secondaryPositions.length ? secondaryPositions.map((s) => normalizePositionCode(s)).join(", ") : "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Pos. Profile</span>
                  <span className="rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-1.5 py-[1px] font-mono text-[10.5px] text-[var(--text)]">
                    {sp.positionalProfiles?.[0] || sp.positionalProfile || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Type</span>
                  <span className="rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-1.5 py-[1px] font-mono text-[10.5px] text-[var(--text)]">
                    {sp.typeOfPlayer || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Role</span>
                  <span className="rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-1.5 py-[1px] font-mono text-[10.5px] text-[var(--text)]">
                    {sp.role || "—"}
                  </span>
                </div>
              </div>

              {/* Specialities */}
              <div className="space-y-1.5">
                {(sp.specialities && sp.specialities.length > 0 ? sp.specialities.slice(0, 3) : ["No specialities"]).map((spec, idx) => (
                  <div key={spec} className="flex items-center gap-2.5 rounded-[2px] border border-[var(--rule-strong)] bg-transparent px-2.5 py-2">
                    <div className="w-9 h-9 rounded-full bg-[var(--hi)] border border-[var(--rule-strong)] flex items-center justify-center text-white shrink-0">
                      {idx === 0 ? <Target className="w-4 h-4" /> : idx === 1 ? <Zap className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase text-white truncate">{spec}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* TEC-TAC Profile */}
          <div className="pn p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Tec-Tac Profile</span>
              <span className="text-[9.5px] text-[#8796b3]">signature traits on top · bars = weight</span>
            </div>

            {/* Signature traits (level 3 = paper chips) */}
            {signatureTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {signatureTags.map((item) => (
                  <span
                    key={item.tag}
                    className="rounded-[2px] bg-[var(--paper)] text-[var(--ink)] px-3 py-1.5 font-mono text-[11.5px] font-bold uppercase tracking-[0.04em]"
                  >
                    ★ {item.tag}
                  </span>
                ))}
              </div>
            )}

            {/* 4 columns by category */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              {SPONDA_TEC_TAC_TAGS.filter((g) => !g.gkOnly).map((group) => {
                const items = group.tags.filter((t) => selectedTags.includes(t)).slice(0, 5);
              return (
                  <div key={group.category} className="space-y-1.5">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[#8796b3] border-b border-[#1c2a45] pb-1 truncate">
                      {group.category}
                    </div>
                    {items.length > 0 ? (
                      items.map((tag) => {
                        const lvl = tagLevels[tag] || 2;
                        const lvlColor = lvl >= 3 ? "var(--s-90)" : lvl === 2 ? "var(--s-80)" : "var(--s-72)";
                      return (
                          <div key={tag} className="flex items-center justify-between gap-1 text-[11px]">
                            <span className="text-[var(--text)] truncate" title={tag}>{tag}</span>
                            <LevelBars level={lvl} activeColor={lvlColor} />
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-[9.5px] text-[#5a6884]">—</div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Weaknesses bottom bar (Mono: monochrome chip + #D21F12 level bars) */}
            <div className="rounded-[4px] border border-[var(--rule-strong)] bg-[var(--panel)] px-2.5 py-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <span className="con-s">−</span> Weaknesses
              </span>
              {weaknessList.length > 0 ? (
                weaknessList.map((w) => (
                  <span
                    key={w}
                    className="inline-flex items-center gap-1.5 rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-2 py-0.5 text-[11px] text-[var(--text)]"
                  >
                    <span className="con-s">−</span> {w}
                    <LevelBars level={weaknessLevels[w] || 2} activeColor="#D21F12" />
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-[var(--text-muted)]">None noted</span>
              )}
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 04 ─── SIMILAR PLAYERS                                       */}
        {/* ============================================================ */}
        <div className="flex items-center gap-3 pt-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
            04 <span className="mx-1 text-[var(--text-dim)]">───</span> SIMILAR PLAYERS
          </span>
          <div className="h-px flex-1 bg-[var(--rule)]" />
        </div>

        <div className="pn p-4">
          {Array.isArray((sp as any).similarPlayers) && (sp as any).similarPlayers.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(sp as any).similarPlayers.map((sim: any) => (
                <Link
                  key={sim.playerId || sim.id || sim.name}
                  href={sim.playerId ? `/players/${sim.playerId}` : "#"}
                  className="flex items-center justify-between gap-2.5 rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-3 py-2 hover:border-[var(--text)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-white truncate">{sim.name}</div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                      {sim.club || "—"} {sim.position ? `· ${sim.position}` : ""}
                    </div>
                    {sim.reason && (
                      <div className="text-[11px] text-[var(--text)] italic mt-0.5 line-clamp-1">&ldquo;{sim.reason}&rdquo;</div>
                    )}
                  </div>
                  <span className="rounded-[2px] border border-[var(--rule-strong)] px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-[var(--text-muted)] shrink-0">
                    By scout
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-[11px] font-mono text-[var(--text-muted)]">
              No similar players tagged in this report.
            </div>
          )}
        </div>

        {/* ============================================================ */}
        {/* 05 ─── CLUB FIT                                              */}
        {/* ============================================================ */}
        <div className="flex items-center gap-3 pt-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
            05 <span className="mx-1 text-[var(--text-dim)]">───</span> CLUB FIT
          </span>
          <div className="h-px flex-1 bg-[var(--rule)]" />
        </div>

        <div className="pn p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Suitable For · Club Tier</span>
            <span className="rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Now &amp; In 2 Years
            </span>
          </div>
          <div className="space-y-1">
            {SPONDA_CLUB_TIERS.map((tier) => {
              const isNow = sp.tierNow === tier.id;
              const isPot = sp.tierPotential === tier.id;
              const isAlso = sp.tierAlso?.includes(tier.id as ClubTierId);
              const active = isNow || isPot || isAlso;
            return (
                <div key={tier.id} className="grid grid-cols-[135px_1fr] items-center gap-2 text-[10.5px]">
                  <div className={`truncate ${active ? "font-bold text-white" : "text-[var(--text-muted)]"}`}>
                    <span className="font-mono text-[var(--text-muted)] mr-1">{tier.id}</span>
                    {tier.name.toUpperCase()}
                  </div>
                  <div
                    className={`rounded-[2px] px-2.5 py-[4px] truncate border text-[11px] ${
                      isNow
                        ? "bg-[var(--paper)] border-[var(--paper)] text-[var(--ink)] font-semibold"
                        : isPot
                          ? "bg-transparent border-dashed border-[var(--text)] text-[var(--text)] font-semibold"
                          : isAlso
                            ? "bg-[#232321] border-[#2E2E2C] text-[var(--text)]"
                            : "bg-transparent border-[var(--rule)] text-[var(--text-dim)]"
                    }`}
                  >
                    {isNow && isPot ? "★ NOW + IN 2 YRS · " : isNow ? "NOW · " : isPot ? "IN 2 YRS · " : ""}
                    {tier.examples}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ============================================================ */}
        {/* 06 ─── SCOUT'S VERDICT                                       */}
        {/* ============================================================ */}
        <div className="flex items-center gap-3 pt-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
            06 <span className="mx-1 text-[var(--text-dim)]">───</span> SCOUT&apos;S VERDICT
          </span>
          <div className="h-px flex-1 bg-[var(--rule)]" />
        </div>

        <div className="pn p-5 space-y-4">
          {(sp.scoutOpinion || report.freeTextNotes) && (
            <div className="border-l-2 border-[var(--paper)] pl-4 py-1 text-[22px] sm:text-[28px] font-medium text-white leading-snug">
              &ldquo;{sp.scoutOpinion || report.freeTextNotes}&rdquo;
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--rule)]">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Pros ({prosList.length})
              </div>
              <ul className="space-y-1.5 text-[19px] leading-snug">
                {prosList.length ? (
                  prosList.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-white">
                      <span className="font-mono font-bold text-white shrink-0">+</span>
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[13px] text-[var(--text-muted)]">No pros listed</li>
                )}
              </ul>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)] mb-2">
                Cons ({consList.length})
              </div>
              <ul className="space-y-1.5 text-[19px] leading-snug">
                {consList.length ? (
                  consList.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-[var(--text)]">
                      <span className="font-mono font-bold text-[#D21F12] shrink-0">−</span>
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[13px] text-[var(--text-muted)]">No cons listed</li>
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 07 ─── VIDEO & MATCHES OBSERVED                              */}
        {/* ============================================================ */}
        <div className="flex items-center gap-3 pt-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-muted)] shrink-0">
            07 <span className="mx-1 text-[var(--text-dim)]">───</span> VIDEO &amp; MATCHES OBSERVED
          </span>
          <div className="h-px flex-1 bg-[var(--rule)]" />
        </div>

        <div className="pn p-4 flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-2">
            {mainVideo ? (
              <button
                type="button"
                onClick={() =>
                  setPlayingVideo({
                    url: mainVideo.url,
                    title: videoMeta?.title || mainVideo.title || "Main Highlights",
                    embedUrl: videoMeta?.embedUrl || mainVideo.url,
                    isDirectVideo: videoMeta?.isDirectVideo,
                  })
                }
                className="group relative rounded-[4px] border border-[var(--rule-strong)] bg-[var(--bg)] h-[112px] p-2.5 flex flex-col justify-between hover:border-[var(--text)] transition-colors overflow-hidden text-left"
              >
                {videoMeta?.thumbnailUrl ? (
                  <img
                    src={videoMeta.thumbnailUrl}
                    alt={videoMeta.title || "Video thumbnail"}
                    className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-65 transition-opacity"
                  />
                ) : videoMeta?.isDirectVideo ? (
                  <video
                    src={`${mainVideo.url}#t=2`}
                    muted
                    playsInline
                    preload="metadata"
                    className="absolute inset-0 w-full h-full object-cover opacity-50 group-hover:opacity-65 transition-opacity pointer-events-none"
                  />
                ) : null}
                <span className="relative z-10 text-[10px] font-bold uppercase text-white bg-black/60 px-1.5 py-0.5 rounded-[2px] truncate max-w-full">
                  {videoMeta?.title || mainVideo.title || "Main Highlights"}
                </span>
                <div className="relative z-10 flex items-center justify-center">
                  <span className="w-9 h-9 rounded-full bg-[var(--paper)] text-[var(--ink)] flex items-center justify-center group-hover:scale-105 transition-transform shadow">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </div>
              </button>
            ) : (
              <div className="rounded-[2px] border border-[var(--rule)] bg-[var(--bg)] h-[112px] flex items-center justify-center gap-1.5 font-mono text-[11px] text-[var(--text-dim)]">
                <Video className="w-3.5 h-3.5" /> No video attached
              </div>
            )}

            <div className="space-y-1">
              {videos.slice(1, 3).map((v, i) => (
                <a
                  key={i}
                  href={v.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-1 rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-2 py-1 text-[10px] text-[var(--text)] hover:border-[var(--text)]"
                >
                  <span className="truncate">{v.title || "Clip"}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0 text-[var(--text-muted)]" />
                </a>
              ))}
              <button
                type="button"
                onClick={onEdit}
                className="w-full rounded-[2px] border border-dashed border-[var(--rule-strong)] hover:border-[var(--text)] py-1.5 text-[10px] font-mono font-semibold text-[var(--text-muted)] hover:text-white transition-colors"
              >
                + Add video
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {report.matchFixture && (
              <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] py-1.5 text-[12px]">
                <span className="text-[var(--text-muted)] font-mono shrink-0">{report.observationDate ? fmtDateShort(report.observationDate) : "Match"}</span>
                <span className="font-semibold text-white truncate flex-1">{report.matchFixture}</span>
                <span className="text-[9.5px] font-mono text-[var(--text-muted)] uppercase">Observed</span>
              </div>
            )}
            {recentMatches.map((m: any, i: number) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-[var(--rule)] last:border-b-0 py-1.5 text-[12px]">
                <span className="text-[var(--text-muted)] font-mono shrink-0">{m.date ? fmtDateShort(m.date) : "—"}</span>
                <span className="font-semibold text-[var(--text)] truncate flex-1">
                  {m.homeTeam} – {m.awayTeam}
                </span>
                <span className="text-[9.5px] text-[var(--text-muted)] truncate max-w-[90px]">{m.competition || ""}</span>
                {m.rating != null && (
                  <span
                    className="rounded px-1.5 py-[1px] font-mono text-[10px] font-extrabold"
                    style={{ color: scoreColor(Number(m.rating), 10), backgroundColor: "transparent" }}
                  >
                    {Number(m.rating).toFixed(1)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

      {/* Full-screen Mono Video Player Modal (§1.5) */}
      {playingVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPlayingVideo(null)}
        >
          <div
            className="w-full max-w-5xl bg-[#0C0C0C] border border-[var(--rule-strong)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--rule)] pb-2.5">
              <span className="font-mono text-[12px] font-bold uppercase tracking-wider text-white truncate">
                {playingVideo.title}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={playingVideo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1 border border-[var(--rule-strong)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white"
                >
                  Open link ↗
                </a>
                <button
                  type="button"
                  onClick={() => setPlayingVideo(null)}
                  className="px-2.5 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase"
                >
                  Close ✕
                </button>
              </div>
            </div>
            <div className="aspect-video w-full bg-black">
              {playingVideo.isDirectVideo ? (
                <video src={playingVideo.url} controls autoPlay className="w-full h-full" />
              ) : (
                <iframe
                  src={playingVideo.embedUrl || playingVideo.url}
                  className="w-full h-full"
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
