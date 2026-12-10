"use client";

import React, { useMemo, useState } from "react";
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
import { ratingRow } from "@/lib/internationalCompetitions";
import { isCurrentSeason } from "@/lib/currentSeason";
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
  const [activeTab, setActiveTab] = useState<"verdict" | "profile" | "clubfit">("verdict");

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
  const scoreRow = (() => {
    const current = ratedRows.filter((r) => isCurrentSeason(r.seasons));
    if (current.length) return ratingRow(current);
    const sorted = [...ratedRows].sort((a, b) => String(b.seasons?.start_date || "").localeCompare(String(a.seasons?.start_date || "")));
    return ratingRow(sorted.filter((r) => r.seasons?.name === sorted[0]?.seasons?.name));
  })();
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

  // Pillars & Weights
  const weights = PILLAR_WEIGHTS_BY_POSITION[bestPosCode] || PILLAR_WEIGHTS_BY_POSITION.MF;
  const pillars: PillarEntry[] = useMemo(() => {
    if (sp.pillars && sp.pillars.length > 0) return sp.pillars;
    const fallbackVal = (r: number | null | undefined) => Math.max(1, Math.min(10, Math.round(r ?? 7)));
    return [
      { pillar: "Technique", value: fallbackVal(report.ratings?.technical), score: PILLAR_BLOCKS_TO_SCORE[fallbackVal(report.ratings?.technical)] },
      { pillar: "Game Vision", value: fallbackVal(report.ratings?.tactical), score: PILLAR_BLOCKS_TO_SCORE[fallbackVal(report.ratings?.tactical)] },
      { pillar: "Decision Making", value: fallbackVal(report.ratings?.psychological), score: PILLAR_BLOCKS_TO_SCORE[fallbackVal(report.ratings?.psychological)] },
      { pillar: "Pace", value: fallbackVal(report.ratings?.physical), score: PILLAR_BLOCKS_TO_SCORE[fallbackVal(report.ratings?.physical)] },
      { pillar: "Strength", value: fallbackVal(report.ratings?.physical), score: PILLAR_BLOCKS_TO_SCORE[fallbackVal(report.ratings?.physical)] },
    ];
  }, [sp.pillars, report]);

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

      {/* 3. DECISION, SCOUT SCORE & PIPELINE ROW */}
      {/* 3-TAB BAR (2a Verdict & Scoring · 2b Profile & Tags · 2c Club Fit · Notes · Video) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule-strong)]">
        <div className="flex items-center gap-6">
          {(
            [
              ["verdict", "Verdict & scoring"],
              ["profile", "Profile & tags"],
              ["clubfit", "Club fit · notes · video"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`font-mono text-[11.5px] uppercase tracking-[0.05em] py-2.5 border-b-2 transition-colors ${
                activeTab === id
                  ? "border-[var(--text)] text-[var(--text)] font-bold"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase pb-1">
          <span style={{ color: "var(--s-90)" }}>90–100</span>
          <span style={{ color: "var(--s-80)" }}>80–89</span>
          <span style={{ color: "var(--s-72)" }}>72–79</span>
          <span style={{ color: "var(--s-60)" }}>60–71</span>
          <span style={{ color: "var(--s-00)" }}>0–59</span>
        </div>
      </div>

      {/* TAB 1: VERDICT ROW (2a) */}
      {activeTab === "verdict" && (
      <div className="grid grid-cols-1 lg:grid-cols-[260px_280px_1fr] gap-3.5">
        {/* Scout Decision (Mono Big Shoulders) */}
        <div className="pn px-4 py-3.5 flex flex-col justify-between">
          <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">Scout Decision</div>
          <div className="font-display text-[48px] font-extrabold uppercase leading-[0.9] text-[var(--text)] my-2">
            {decisionUpper}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {sp.role && (
              <span className="rounded-[2px] border border-[var(--rule-strong)] px-2 py-0.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                Role · <strong className="text-[var(--text)]">{sp.role}</strong>
              </span>
            )}
            {sp.transferRisk && (
              <span className="rounded-[2px] border border-[var(--rule-strong)] px-2 py-0.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                Risk · <strong className="text-[var(--text)]">{sp.transferRisk}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Scout Score Ring (scale colour) + Chrome Stars */}
        <div className="pn px-4 py-3.5 flex items-center gap-4">
          <div className="relative w-[76px] h-[76px] shrink-0 flex items-center justify-center">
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
              <span className="font-num text-[22px] font-medium tabular-nums" style={{ color: scoreColor(scoutScore, 100) }}>
                {scoutScore}
              </span>
            </div>
          </div>
          <div className="space-y-2 min-w-0">
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] mb-0.5">Rating Now</div>
              {renderStars(ratingNow, "text-[var(--text)]", "text-[#3A3A38]")}
            </div>
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] mb-0.5">Potential</div>
              {renderStars(ratingPot, "text-[var(--text)]", "text-[#3A3A38]")}
            </div>
            {compareMode && prevScoutScore != null && (
              <div className="font-mono text-[11px] text-[var(--text-muted)]">
                Δ {scoutScore - prevScoutScore >= 0 ? "+" : ""}
                {scoutScore - prevScoutScore} vs prev
              </div>
            )}
          </div>
        </div>

        {/* Scouting Status Pipeline */}
        <div className="pn px-4 py-3.5 flex flex-col justify-between gap-2">
          <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">Scouting Status</div>
          <div className="grid grid-cols-5 gap-1">
            {SPONDA_SCOUTING_STATUS.map((st) => {
              const active = st.toLowerCase() === currentStatus;
              return (
                <div
                  key={st}
                  className={`rounded-[2px] py-1 px-1.5 text-center font-mono text-[10.5px] font-bold uppercase tracking-[0.04em] truncate border ${
                    active
                      ? "bg-[var(--paper)] border-[var(--paper)] text-[var(--ink)]"
                      : "bg-transparent border-[var(--rule-strong)] text-[var(--text-muted)]"
                  }`}
                >
                  {st}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[2px] border border-[var(--rule)] bg-transparent px-2.5 py-1.5">
              <div className="text-[8.5px] uppercase tracking-wider text-[#8796b3]">Reputation</div>
              <div className="text-[11px] font-bold text-white truncate">
                {sp.reputation || "—"} {sp.reputationPotential ? `→ ${sp.reputationPotential}` : ""}
              </div>
            </div>
            <div className="rounded-[2px] border border-[var(--rule)] bg-transparent px-2.5 py-1.5">
              <div className="text-[8.5px] uppercase tracking-wider text-[#8796b3]">Development Potential</div>
              <div className="text-[11px] font-bold text-white truncate">{sp.developmentPotential || "—"}</div>
            </div>
            <div className="rounded-[2px] border border-[var(--rule)] bg-transparent px-2.5 py-1.5">
              <div className="text-[8.5px] uppercase tracking-wider text-[#8796b3]">Transfer Risk</div>
              <div className="text-[11px] font-bold text-white truncate flex items-center gap-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    sp.transferRisk === "High" ? "bg-rose-400" : sp.transferRisk === "Medium" ? "bg-amber-400" : "bg-emerald-400"
                  }`}
                />
                {sp.transferRisk || "Low"}
                {sp.transferRiskReasons?.length ? (
                  <span className="text-[9.5px] font-normal text-[#8796b3] truncate">· {sp.transferRiskReasons.join(", ")}</span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* 4. TAB CONTENT */}
      <div className="w-full">
        {/* TAB 1: 2-COLUMN GRID — LEFT: SCORING BY PILLAR · RIGHT: CONSISTENCY + HISTORY (2a) */}
        <div className={activeTab === "verdict" ? "grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch" : "hidden"}>
          {/* Left panel: Scoring by Pillar */}
          <div className="pn p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="s1-title">Scoring by Pillar</span>
              <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                Weights for {bestPosCode} · x/10 → 0–100
              </span>
            </div>

            <div className="divide-y divide-[var(--rule)]">
              {SPONDA_PILLARS.map((pName) => {
                const entry = pillars.find((x) => x.pillar === pName) || { pillar: pName, value: 7, score: 78 };
                const val = Math.max(1, Math.min(10, Math.round(entry.value)));
                const score = entry.score ?? PILLAR_BLOCKS_TO_SCORE[val] ?? 70;
                const w = weights[pName] ?? 20;
                const barColor = scoreColor(score, 100);
                return (
                  <div key={pName} className="grid grid-cols-[44px_125px_1fr_minmax(0,1fr)] items-center gap-3 py-3">
                    <span className="font-num text-[20px] font-medium leading-none tabular-nums" style={{ color: barColor }}>
                      {score}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[var(--text)] truncate">{pName}</div>
                      <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)] mt-0.5">
                        {val}/10 · Weight {w}%
                      </div>
                    </div>
                    <div className="grid grid-cols-10 gap-[3px] min-w-[120px]">
                      {Array.from({ length: 10 }).map((_, idx) => (
                        <div
                          key={idx}
                          className="h-[8px]"
                          style={{ backgroundColor: idx < val ? barColor : "#2A2A28" }}
                        />
                      ))}
                    </div>
                    <div className="text-[12.5px] text-[var(--text-muted)] leading-snug line-clamp-2">
                      {entry.comment || "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column: Consistency with Data + Scout Score History */}
          <div className="flex flex-col gap-3.5">
            <div className="pn p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="s1-title">Consistency with data</span>
                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                  Data score <strong className="text-[var(--text)]">{computedDataScore ?? "—"}</strong>
                  {dataDelta != null && ` · Δ ${Math.abs(dataDelta)} ${Math.abs(dataDelta) > 15 ? "⚠" : "✓"}`}
                </span>
              </div>
              <div className="divide-y divide-[var(--rule)]">
                {SPONDA_PILLARS.map((pName) => {
                  const sc = pillars.find((x) => x.pillar === pName)?.score ?? 70;
                  const dt = dataPillars[pName] ?? computedDataScore ?? sc;
                  const diff = sc - dt;
                  return (
                    <div key={pName} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 py-2 text-[13px]">
                      <span className="text-[var(--text)] truncate">{pName}</span>
                      <div className="space-y-1">
                        <div className="h-[2px] bg-[var(--track)]">
                          <div className="h-full bg-[var(--text)]" style={{ width: `${sc}%` }} />
                        </div>
                        <div className="h-[2px] bg-[var(--track)]">
                          <div className="h-full bg-[var(--text-dim)]" style={{ width: `${dt}%` }} />
                        </div>
                      </div>
                      <span className={`text-right font-mono text-[11px] ${Math.abs(diff) > 15 ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                        {Math.abs(diff) > 15 ? `Δ ${Math.abs(diff)} ⚠ NOTE` : `Δ ${Math.abs(diff)} ✓`}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)] pt-1">
                — Scout &nbsp;&nbsp; <span className="text-[var(--text-dim)]">— Data</span>
              </div>
            </div>

            <div className="pn p-4 flex-1 flex flex-col justify-between gap-3">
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

        {/* TAB 2: PROFILE & SPECIALITIES + TEC-TAC PROFILE */}
        <div className={activeTab === "profile" ? "flex flex-col gap-3.5" : "hidden"}>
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
                  <div key={spec} className="flex items-center gap-2 rounded-[2px] border border-[var(--rule-strong)] bg-transparent px-2.5 py-2">
                    <div className="w-6 h-6 rounded-full bg-[#7166F2]/20 border border-[#7166F2]/50 flex items-center justify-center text-[#c9c4ff] shrink-0">
                      {idx === 0 ? <Target className="w-3 h-3" /> : idx === 1 ? <Zap className="w-3 h-3" /> : <Shield className="w-3 h-3" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-bold uppercase text-white truncate">{spec}</div>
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

            {/* Signature traits (level 3 = paper chips per DESIGN_MONO §8) */}
            {signatureTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {signatureTags.map((item) => (
                  <span
                    key={item.tag}
                    className="rounded-[2px] bg-[var(--paper)] text-[var(--ink)] px-3 py-1.5 font-mono text-[11.5px] font-bold uppercase tracking-[0.04em]"
                  >
                    {item.tag}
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

        {/* TAB 3: SUITABLE FOR CLUB TIER + PROS & CONS + VIDEO & MATCHES */}
        <div className={activeTab === "clubfit" ? "grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start" : "hidden"}>
          {/* Suitable For · Club Tier */}
          <div className="pn p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Suitable For · Club Tier</span>
              <span className="rounded-[2px] bg-transparent border border-[var(--rule-strong)] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                Club Fit
              </span>
            </div>
            <div className="space-y-1">
              {SPONDA_CLUB_TIERS.map((tier) => {
                const isNow = sp.tierNow === tier.id;
                const isPot = sp.tierPotential === tier.id;
                const isAlso = sp.tierAlso?.includes(tier.id as ClubTierId);
                const active = isNow || isPot || isAlso;
                return (
                  <div key={tier.id} className="grid grid-cols-[125px_1fr] items-center gap-2 text-[10px]">
                    <div className={`truncate ${active ? "font-bold text-white" : "text-[#8796b3]"}`}>
                      <span className="font-mono text-[var(--text-muted)] mr-1">{tier.id}</span>
                      {tier.name.toUpperCase()}
                    </div>
                    <div
                      className={`rounded-[2px] px-2 py-[3px] truncate border text-[11px] ${
                        isNow
                          ? "bg-[var(--paper)] border-[var(--paper)] text-[var(--ink)] font-semibold"
                          : isPot
                            ? "bg-transparent border-dashed border-[var(--text)] text-[var(--text)] font-semibold"
                            : isAlso
                              ? "bg-[#232321] border-[#2E2E2C] text-[var(--text)]"
                              : "bg-transparent border-[var(--rule)] text-[var(--text-dim)]"
                      }`}
                    >
                      {isNow && isPot ? "★ NOW + POTENTIAL · " : isNow ? "NOW · " : isPot ? "POTENTIAL · " : ""}
                      {tier.examples}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pros & Cons + Scout Opinion */}
          <div className="pn p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-extrabold uppercase tracking-wider text-white">Pros &amp; Cons</span>
              <span className="text-[9.5px] text-[#8796b3]">
                {prosList.length} pros · {consList.length} cons
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[10.5px]">
              <ul className="space-y-1">
                {prosList.length ? (
                  prosList.map((item, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-[#c8d3e6]">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[#5a6884]">No pros listed</li>
                )}
              </ul>
              <ul className="space-y-1">
                {consList.length ? (
                  consList.map((item, i) => (
                    <li key={i} className="flex items-start gap-1.5 text-[#c8d3e6]">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 mt-1.5 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-[#5a6884]">No cons listed</li>
                )}
              </ul>
            </div>
            {(sp.scoutOpinion || report.freeTextNotes) && (
              <div className="border-l-2 border-[var(--text)] pl-3 py-1 text-[13px] italic text-[var(--text)] leading-relaxed">
                &ldquo;{sp.scoutOpinion || report.freeTextNotes}&rdquo;
              </div>
            )}
          </div>

          {/* Video & Matches Observed */}
          <div className="pn p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-white">Video &amp; Matches Observed</div>
            <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-2">
              {mainVideo ? (
                <a
                  href={mainVideo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group relative rounded-[8px] border border-[#253759] bg-gradient-to-br from-[#14532d]/40 to-[#081022] h-[72px] p-2 flex flex-col justify-between hover:border-[#3B6FF5] transition-colors"
                >
                  <span className="text-[9px] font-bold uppercase text-white/80 truncate">{mainVideo.title || "Main Highlights"}</span>
                  <div className="flex items-center justify-center">
                    <span className="w-7 h-7 rounded-full bg-white/90 text-[#0A0A14] flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                    </span>
                  </div>
                </a>
              ) : (
                <div className="rounded-[2px] border border-[var(--rule)] bg-[var(--bg)] h-[72px] flex items-center justify-center gap-1.5 font-mono text-[11px] text-[var(--text-dim)]">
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
                    className="flex items-center justify-between gap-1 rounded-[5px] border border-[#1c2a45] bg-[#081022]/80 px-2 py-1 text-[9.5px] text-[#c8d3e6] hover:border-[#3B6FF5]"
                  >
                    <span className="truncate">{v.title || "Clip"}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0 text-[#8796b3]" />
                  </a>
                ))}
                <button
                  type="button"
                  onClick={onEdit}
                  className="w-full rounded-[5px] border border-dashed border-[#253759] hover:border-[#3B6FF5] py-1 text-[9.5px] font-semibold text-[#8796b3] hover:text-white transition-colors"
                >
                  + Add video
                </button>
              </div>
            </div>

            <div className="space-y-1">
              {report.matchFixture && (
                <div className="flex items-center justify-between gap-2 border-b border-[var(--rule)] py-1.5 text-[12px]">
                  <span className="text-[#8796b3] font-mono shrink-0">{report.observationDate ? fmtDateShort(report.observationDate) : "Match"}</span>
                  <span className="font-semibold text-white truncate flex-1">{report.matchFixture}</span>
                  <span className="text-[9px] text-[#8796b3] uppercase">Observed</span>
                </div>
              )}
              {recentMatches.map((m: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-2 border-b border-[var(--rule)] last:border-b-0 py-1.5 text-[12px]">
                  <span className="text-[#8796b3] font-mono shrink-0">{m.date ? fmtDateShort(m.date) : "—"}</span>
                  <span className="font-semibold text-[#e6edf7] truncate flex-1">
                    {m.homeTeam} – {m.awayTeam}
                  </span>
                  <span className="text-[9px] text-[#8796b3] truncate max-w-[70px]">{m.competition || ""}</span>
                  {m.rating != null && (
                    <span
                      className="rounded px-1.5 py-[1px] font-mono text-[9.5px] font-extrabold"
                      style={{ color: scoreColor(Number(m.rating), 10), backgroundColor: "transparent" }}
                    >
                      {Number(m.rating).toFixed(1)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
