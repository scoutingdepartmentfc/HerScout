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
  const ratedRows = seasonStats.filter((r) => !r.sinNotas && Number(r.nota_global) > 0);
  const notaGlobalAvg =
    ratedRows.length > 0
      ? Math.round(
          ratedRows.reduce((s, r) => s + Number(r.nota_global) * (Number(r.minutes_played) || 1), 0) /
            ratedRows.reduce((s, r) => s + (Number(r.minutes_played) || 1), 0)
        )
      : null;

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
    <div className="w-full space-y-2.5 text-[#e6edf7] print:hidden pb-6">
      {/* 1. TOP BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#1c2a45] bg-[#0a1224]/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Link
            href={report.playerId ? `/players/${report.playerId}` : "/reports"}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#253759] bg-[#0f1a33] hover:bg-[#16264a] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#c8d3e6] transition-colors"
          >
            <ArrowLeft className="w-3 h-3" /> Profile
          </Link>
          <span className="text-[13px] font-extrabold uppercase tracking-wider text-white">Scout Report</span>
          <span className="rounded bg-[#7166F2]/20 border border-[#7166F2]/50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[#c9c4ff]">
            {(report.reportType || "full_scouting").replace(/_/g, " ")} · Database
          </span>
          <span className="text-[11px] text-[#8796b3] truncate">
            Scout: <strong className="text-[#c8d3e6] font-semibold">{report.scoutName || report.authorName}</strong> ·{" "}
            {fmtDateShort(report.createdAt)}
            {report.matchFixture ? ` · Watched: ${report.matchFixture}` : ""}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {sortedHistory.length > 1 && (
            <div className="relative">
              <select
                value={report.id}
                onChange={(e) => router.push(`/reports/${e.target.value}`)}
                className="appearance-none rounded-[6px] border border-[#253759] bg-[#0f1a33] pl-2.5 pr-6 py-1 text-[10.5px] font-semibold text-[#e6edf7] cursor-pointer focus:outline-none"
              >
                {sortedHistory.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    Report {idx + 1} of {sortedHistory.length}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-[#8796b3] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>
          )}

          {prevReport && (
            <button
              type="button"
              onClick={() => setCompareMode((v) => !v)}
              className={`rounded-[6px] border px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                compareMode
                  ? "border-[#7166F2] bg-[#7166F2]/20 text-[#c9c4ff]"
                  : "border-[#253759] bg-[#0f1a33] hover:bg-[#16264a] text-[#c8d3e6]"
              }`}
            >
              Compare with previous
            </button>
          )}

          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#253759] bg-[#0f1a33] hover:bg-[#16264a] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#e6edf7] transition-colors"
          >
            <Pencil className="w-3 h-3" /> Edit
          </button>
          <button
            type="button"
            onClick={onPrint}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#253759] bg-[#0f1a33] hover:bg-[#16264a] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#e6edf7] transition-colors"
          >
            <Download className="w-3 h-3" /> PDF
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1 rounded-[6px] border border-[#3B6FF5] bg-[#3B6FF5] hover:bg-[#5B8CFF] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-white transition-colors"
          >
            {copied ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
            {copied ? "Copied" : "Share"}
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onDelete}
            title="Delete report"
            className="inline-flex items-center justify-center rounded-[6px] border border-rose-500/30 bg-[#0f1a33] hover:bg-rose-500/15 p-1.5 text-rose-400 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 2. PLAYER HEADER BANNER */}
      <div
        className="rounded-[12px] border border-[#1c2a45] px-4 py-2.5 flex flex-wrap xl:grid xl:grid-cols-[88px_minmax(0,1.2fr)_minmax(0,1.5fr)_230px] items-center gap-4"
        style={{ background: "linear-gradient(100deg, #3a1030 0%, #151f3d 40%, #0d172a 100%)" }}
      >
        {/* Photo + OVR */}
        <div
          className="relative w-[88px] h-[100px] rounded-[10px] border border-white/15 overflow-hidden shrink-0 shadow-lg"
          style={{ background: photoBg }}
        >
          <div className="relative z-10 px-1.5 pt-1 leading-none">
            <div className="text-[20px] font-extrabold text-white drop-shadow">{overallScore ?? "—"}</div>
            <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#c9c4ff]">{primaryBadge.code}</div>
          </div>
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              className="absolute inset-0 w-full h-full object-cover object-top"
              style={{ maskImage: "linear-gradient(to top, black 70%, rgba(0,0,0,0.4) 100%)" }}
            />
          ) : (
            <div className="absolute inset-x-2 -bottom-1 h-[74px] text-white/25 pointer-events-none">
              <PlayerSilhouette className="w-full h-full" />
            </div>
          )}
        </div>

        {/* Identity */}
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-[22px] font-extrabold uppercase tracking-tight text-white leading-none truncate">
              {displayName}
            </h1>
            {p.shirtNumber != null && (
              <span className="text-[11px] font-extrabold bg-[#8a1d4b] border border-white/20 rounded-[5px] px-1.5 py-0.5 text-white leading-none shrink-0">
                #{p.shirtNumber}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#8796b3] truncate">{fullName}</div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <div className="flex items-center gap-1.5 rounded-[6px] bg-[#0b1426]/80 border border-[#1c2a45] px-2 py-1">
              <EscudoEquipo teamId={teamId} badgeUrl={badgeUrl} name={teamName} size={18} />
              <div className="leading-tight">
                <div className="text-[11px] font-bold text-white">{teamName}</div>
                <div className="text-[9px] text-[#8796b3]">{leagueName}</div>
              </div>
            </div>
            {country && (
              <div className="flex items-center gap-1.5 rounded-[6px] bg-[#0b1426]/80 border border-[#1c2a45] px-2 py-1">
                {flagUrl && <img src={flagUrl} alt={country} className="w-4 h-3 rounded-[2px] object-cover" />}
                <div className="leading-tight">
                  <div className="text-[11px] font-bold text-white">{country}</div>
                  <div className="text-[9px] text-[#8796b3]">Nationality</div>
                </div>
              </div>
            )}
            <span className="rounded-full border border-[#7166F2]/60 bg-[#7166F2]/15 px-2 py-0.5 text-[10px] font-bold text-[#c9c4ff]">
              {bestPosCode}
            </span>
            {secondaryPositions.slice(0, 2).map((s) => (
              <span
                key={s}
                className="rounded-full border border-[#253759] bg-[#0b1426]/70 px-2 py-0.5 text-[10px] font-semibold text-[#8796b3]"
              >
                {normalizePositionCode(s)}
              </span>
            ))}
          </div>
        </div>

        {/* 4x2 Facts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1.5 text-[11px]">
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Age</div>
            <div className="font-bold text-white tabular-nums">
              {age ?? "—"} {dobFmt && <span className="text-[10px] font-normal text-[#8796b3]">({dobFmt})</span>}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Contract Until</div>
            <div className="font-bold tabular-nums" style={{ color: contractStatus.color }}>
              {contractFmt}
              {contractStatus.monthsLeft != null && (
                <span className="text-[10px] font-medium ml-1">{contractStatus.monthsLeft}m</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Market Value</div>
            <div className="font-bold text-[#f5b942] tabular-nums">{fmtMoney(marketValue)}</div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Height · Foot</div>
            <div className="font-bold text-white">
              {height ? `${height} cm` : "—"} · {preferredFoot || "—"}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Matches</div>
            <div className="font-bold text-white tabular-nums">
              {totalMatches ?? "—"}{" "}
              {totalMinutes ? <span className="text-[10px] font-normal text-[#8796b3]">· {totalMinutes}&apos;</span> : ""}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Goals · Assists</div>
            <div className="font-bold text-white tabular-nums">
              {totalMatches != null ? `${totalGoals} · ${totalAssists}` : "—"}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">Avg Rating</div>
            <div>
              {avgRating != null ? (
                <span
                  className="inline-block rounded-[4px] px-1.5 py-[1px] text-[11px] font-extrabold font-mono"
                  style={{ backgroundColor: scoreColor(avgRating, 10), color: SCORE_ON_TEXT }}
                >
                  {avgRating.toFixed(2)}
                </span>
              ) : (
                <span className="text-[#8796b3]">—</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[9px] uppercase tracking-wider text-[#8796b3]">International</div>
            <div className="font-bold text-white tabular-nums">
              {intlCaps ? `${intlCaps} caps · ${intlGoals ?? 0} g` : "—"}
            </div>
          </div>
        </div>

        {/* Market Value Forecast */}
        <div className="hidden xl:flex flex-col justify-between rounded-[8px] border border-[#1c2a45] bg-[#081022]/85 px-3 py-2 h-[90px]">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[8.5px] font-bold uppercase tracking-wider text-[#8796b3]">Market Value Forecast</span>
            <span className="rounded bg-[#3B6FF5]/20 border border-[#3B6FF5]/40 px-1 py-[1px] text-[8px] font-bold text-[#93c5fd]">
              ML · BETA
            </span>
          </div>
          <svg viewBox="0 0 180 42" className="w-full h-9">
            <path d="M 8 34 Q 55 24, 95 20 T 172 12" fill="none" stroke="#f5b942" strokeWidth="1.8" />
            <path d="M 95 20 Q 135 16, 172 10" fill="none" stroke="#7166F2" strokeWidth="1.8" strokeDasharray="3 2" />
            <circle cx="95" cy="20" r="2.5" fill="#f5b942" />
            <circle cx="172" cy="11" r="2.5" fill="#7166F2" />
          </svg>
          <div className="flex items-center justify-between text-[9px] text-[#8796b3]">
            <span>Now: <strong className="text-[#f5b942]">{fmtMoney(marketValue)}</strong></span>
            <span>+24m: <strong className="text-[#c9c4ff]">{marketValue ? fmtMoney(marketValue * 1.15) : "—"}</strong></span>
          </div>
        </div>
      </div>

      {/* 3. DECISION, SCOUT SCORE & PIPELINE ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_240px_1fr] gap-2.5">
        {/* Scout Decision */}
        <div className={`rounded-[10px] border ${decisionTheme.border} bg-gradient-to-br ${decisionTheme.bg} px-4 py-2.5 flex flex-col justify-between`}>
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#8796b3]">Scout Decision</div>
          <div className={`text-[24px] font-black tracking-tight leading-tight ${decisionTheme.text} flex items-center gap-1.5`}>
            {decisionUpper}
            {isSign && <Check className="w-5 h-5 stroke-[3]" />}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {sp.role && (
              <span className="rounded-[5px] border border-white/15 bg-[#081022]/70 px-2 py-0.5 text-[10px] text-[#e6edf7]">
                Role: <strong>{sp.role}</strong>
              </span>
            )}
            {sp.transferRisk && (
              <span className="rounded-[5px] border border-white/15 bg-[#081022]/70 px-2 py-0.5 text-[10px] text-[#e6edf7]">
                Risk: <strong className={sp.transferRisk === "Low" ? "text-emerald-400" : sp.transferRisk === "High" ? "text-rose-400" : "text-amber-400"}>{sp.transferRisk}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Scout Score Ring + Stars */}
        <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 px-3.5 py-2.5 flex items-center gap-3.5">
          <div className="relative w-[68px] h-[68px] shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
              <circle cx="36" cy="36" r="30" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
              <circle
                cx="36"
                cy="36"
                r="30"
                fill="none"
                stroke="#7166F2"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={`${(Math.min(100, Math.max(0, scoutScore)) / 100) * 188.5} 188.5`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
              <span className="text-[22px] font-black text-white tabular-nums">{scoutScore}</span>
              <span className="text-[7.5px] font-bold uppercase tracking-wider text-[#8796b3] mt-0.5">Scout Score</span>
            </div>
          </div>
          <div className="space-y-1.5 min-w-0">
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#8796b3] mb-0.5">Rating Now</div>
              {renderStars(ratingNow, "text-[#f5b942]", "text-[#253759]")}
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#8796b3] mb-0.5">Potential</div>
              {renderStars(ratingPot, "text-[#818cf8]", "text-[#253759]")}
            </div>
            {compareMode && prevScoutScore != null && (
              <div className="text-[10px] font-bold text-emerald-400">
                Δ {scoutScore - prevScoutScore >= 0 ? "+" : ""}
                {scoutScore - prevScoutScore} vs prev
              </div>
            )}
          </div>
        </div>

        {/* Scouting Status Pipeline */}
        <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 px-3.5 py-2.5 flex flex-col justify-between gap-2">
          <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#8796b3]">Scouting Status · Pipeline</div>
          <div className="grid grid-cols-5 gap-1">
            {SPONDA_SCOUTING_STATUS.map((st) => {
              const active = st.toLowerCase() === currentStatus;
              return (
                <div
                  key={st}
                  className={`rounded-[4px] py-1 px-1.5 text-center text-[10px] font-bold uppercase tracking-wider truncate border ${
                    active
                      ? "bg-[#7166F2] border-[#9b93ff] text-white shadow-[0_0_12px_rgba(113,102,242,0.45)]"
                      : "bg-[#111c36] border-[#1c2a45] text-[#8796b3]"
                  }`}
                >
                  {st}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[6px] border border-[#1c2a45] bg-[#081022]/80 px-2.5 py-1.5">
              <div className="text-[8.5px] uppercase tracking-wider text-[#8796b3]">Reputation</div>
              <div className="text-[11px] font-bold text-white truncate">
                {sp.reputation || "—"} {sp.reputationPotential ? `→ ${sp.reputationPotential}` : ""}
              </div>
            </div>
            <div className="rounded-[6px] border border-[#1c2a45] bg-[#081022]/80 px-2.5 py-1.5">
              <div className="text-[8.5px] uppercase tracking-wider text-[#8796b3]">Development Potential</div>
              <div className="text-[11px] font-bold text-white truncate">{sp.developmentPotential || "—"}</div>
            </div>
            <div className="rounded-[6px] border border-[#1c2a45] bg-[#081022]/80 px-2.5 py-1.5">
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

      {/* 4. MAIN 3-COLUMN BODY */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.02fr_1.15fr_1.13fr] gap-2.5 items-stretch">
        {/* LEFT COLUMN: SCORING BY PILLAR + CONSISTENCY + HISTORY */}
        <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Scoring by Pillar</span>
                <span className="rounded bg-[#132145] border border-[#253759] px-1.5 py-0.5 text-[9px] font-mono text-[#93c5fd]">
                  X / 10 → 0-100
                </span>
              </div>
              <span className="text-[9.5px] text-[#8796b3]">weights by position ({bestPosCode})</span>
            </div>

            <div className="space-y-2.5">
              {SPONDA_PILLARS.map((pName) => {
                const entry = pillars.find((x) => x.pillar === pName) || { pillar: pName, value: 7, score: 78 };
                const val = Math.max(1, Math.min(10, Math.round(entry.value)));
                const score = entry.score ?? PILLAR_BLOCKS_TO_SCORE[val] ?? 70;
                const w = weights[pName] ?? 20;
                const barColor = scoreColor(score, 100);
                return (
                  <div key={pName} className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-8 h-8 rounded-[6px] flex items-center justify-center font-mono text-[13px] font-black shrink-0"
                        style={{ backgroundColor: barColor, color: SCORE_ON_TEXT }}
                      >
                        {score}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold uppercase tracking-wide text-white">{pName}</span>
                            <span className="font-mono text-[10px] text-[#93c5fd]">{val}/10</span>
                          </div>
                          <span className="text-[9.5px] text-[#8796b3]">weight {w}%</span>
                        </div>
                        <div className="grid grid-cols-10 gap-1 mt-1">
                          {Array.from({ length: 10 }).map((_, idx) => (
                            <div
                              key={idx}
                              className="h-1.5 rounded-[1px]"
                              style={{ backgroundColor: idx < val ? barColor : "rgba(255,255,255,0.08)" }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    {entry.comment && (
                      <p className="text-[10px] text-[#8796b3] pl-[42px] leading-snug">{entry.comment}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Consistency: Scout vs Data */}
          <div className="border-t border-[#1c2a45] pt-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-bold uppercase tracking-wider text-[#8796b3]">
                Consistency · <span className="text-[#c9c4ff]">Scout</span> vs <span className="text-[#60a5fa]">Data</span>
              </span>
              <span className="text-[#8796b3]">
                Data score <strong className="text-white">{computedDataScore ?? "—"}</strong> ·{" "}
                <strong className="text-emerald-400">{consistencyLabel}</strong>
                {dataDelta != null && ` (Δ ${Math.abs(dataDelta)})`}
              </span>
            </div>
            <div className="space-y-1">
              {SPONDA_PILLARS.map((pName) => {
                const sc = pillars.find((x) => x.pillar === pName)?.score ?? 70;
                const dt = dataPillars[pName] ?? computedDataScore ?? sc;
                const diff = sc - dt;
                return (
                  <div key={pName} className="grid grid-cols-[95px_1fr_36px] items-center gap-2 text-[9.5px]">
                    <span className="text-[#8796b3] truncate">{pName}</span>
                    <div className="space-y-[2px]">
                      <div className="h-[3px] rounded-full bg-white/5 overflow-hidden">
                        <div className="h-full bg-[#7166F2] rounded-full" style={{ width: `${sc}%` }} />
                      </div>
                      <div className="h-[3px] rounded-full bg-white/5 overflow-hidden">
                        <div className="h-full bg-[#3B6FF5] rounded-full" style={{ width: `${dt}%` }} />
                      </div>
                    </div>
                    <span className="text-right font-mono text-emerald-400">
                      {diff >= 0 ? `Δ${diff}` : `Δ${Math.abs(diff)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scout Score History */}
          <div className="border-t border-[#1c2a45] pt-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-bold uppercase tracking-wider text-[#8796b3]">
                Scout Score History · {sortedHistory.length} {sortedHistory.length === 1 ? "Report" : "Reports"}
              </span>
              {sortedHistory.length > 1 && (
                <span className="text-emerald-400 font-bold">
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
            <div className="flex items-center justify-between gap-2 rounded-[6px] bg-[#081022]/80 border border-[#1c2a45] px-3 py-2">
              {sortedHistory.slice(-4).map((r) => {
                const s = r.spondaData?.scoutScore ?? (r.overallRating != null ? r.overallRating * 10 : scoutScore);
                const isCur = r.id === report.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => router.push(`/reports/${r.id}`)}
                    className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded transition-colors ${
                      isCur ? "bg-[#7166F2]/20 border border-[#7166F2]/50" : "hover:bg-white/5"
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center font-mono text-[10px] font-black"
                      style={{ backgroundColor: scoreColor(s, 100), color: SCORE_ON_TEXT }}
                    >
                      {s}
                    </span>
                    <span className="text-[8.5px] text-[#8796b3]">{fmtDateShort(r.createdAt)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: PROFILE & SPECIALITIES + TEC-TAC PROFILE */}
        <div className="flex flex-col gap-2.5">
          {/* Profile & Specialities */}
          <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 space-y-2.5">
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
                  <span className="rounded bg-[#132145] border border-[#253759] px-1.5 py-[1px] text-[9.5px] font-semibold text-[#c9c4ff]">
                    {sp.positionalProfiles?.[0] || sp.positionalProfile || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Type</span>
                  <span className="rounded bg-[#081022] border border-[#1c2a45] px-1.5 py-[1px] text-[9.5px] text-[#e6edf7]">
                    {sp.typeOfPlayer || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8796b3] uppercase text-[9px]">Role</span>
                  <span className="rounded bg-[#081022] border border-[#1c2a45] px-1.5 py-[1px] text-[9.5px] text-[#e6edf7]">
                    {sp.role || "—"}
                  </span>
                </div>
              </div>

              {/* Specialities */}
              <div className="space-y-1.5">
                {(sp.specialities && sp.specialities.length > 0 ? sp.specialities.slice(0, 3) : ["No specialities"]).map((spec, idx) => (
                  <div key={spec} className="flex items-center gap-2 rounded-[6px] border border-[#1c2a45] bg-[#081022]/80 px-2 py-1.5">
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
          <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 flex-1 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Tec-Tac Profile</span>
              <span className="text-[9.5px] text-[#8796b3]">signature traits on top · bars = weight</span>
            </div>

            {/* Top 4 signature trait cards */}
            {signatureTags.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {signatureTags.map((item) => (
                  <div
                    key={item.tag}
                    className="rounded-[8px] border border-[#2d406b] bg-gradient-to-b from-[#16254a] to-[#0b1426] p-2 flex flex-col justify-between min-h-[64px]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#7166F2]" />
                    <div>
                      <div className="text-[10.5px] font-bold text-white leading-tight line-clamp-2">{item.tag}</div>
                      <div className="text-[8.5px] text-[#8796b3] mt-0.5">{item.cat}</div>
                    </div>
                  </div>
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
                      items.map((tag) => (
                        <div key={tag} className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-[#c8d3e6] truncate" title={tag}>{tag}</span>
                          <LevelBars level={tagLevels[tag] || 2} activeColor="#6BE88F" />
                        </div>
                      ))
                    ) : (
                      <div className="text-[9.5px] text-[#5a6884]">—</div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Weaknesses bottom bar */}
            <div className="rounded-[6px] border border-rose-500/30 bg-rose-950/25 px-2.5 py-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-rose-400">
                <AlertTriangle className="w-3 h-3" /> Weaknesses
              </span>
              {weaknessList.length > 0 ? (
                weaknessList.map((w) => (
                  <span
                    key={w}
                    className="inline-flex items-center gap-1.5 rounded bg-[#0a1326] border border-rose-500/30 px-2 py-0.5 text-[10px] text-[#e6edf7]"
                  >
                    {w}
                    <LevelBars level={weaknessLevels[w] || 2} activeColor="#F05252" />
                  </span>
                ))
              ) : (
                <span className="text-[10px] text-[#8796b3]">None noted</span>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: SUITABLE FOR CLUB TIER + PROS & CONS + VIDEO & MATCHES */}
        <div className="flex flex-col gap-2.5">
          {/* Suitable For · Club Tier */}
          <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">Suitable For · Club Tier</span>
              <span className="rounded bg-[#132145] border border-[#253759] px-1.5 py-0.5 text-[9px] font-bold text-[#93c5fd]">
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
                      <span className="font-mono text-[#60a5fa] mr-1">{tier.id}</span>
                      {tier.name.toUpperCase()}
                    </div>
                    <div
                      className={`rounded-[4px] px-2 py-[3px] truncate border text-[9.5px] ${
                        isNow && isPot
                          ? "bg-[#7166F2]/30 border-[#7166F2] text-white font-semibold"
                          : isNow
                            ? "bg-[#7166F2]/25 border-[#7166F2]/80 text-[#c9c4ff] font-semibold"
                            : isPot
                              ? "bg-[#3B6FF5]/20 border-[#3B6FF5]/70 text-[#93c5fd] font-semibold"
                              : isAlso
                                ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                                : "bg-[#081022]/60 border-[#1c2a45] text-[#5a6884]"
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
          <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 space-y-2.5">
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
              <div className="rounded-[6px] border border-[#1c2a45] bg-[#081022]/85 px-3 py-2 text-[10.5px] italic text-[#c8d3e6] leading-relaxed">
                &ldquo;{sp.scoutOpinion || report.freeTextNotes}&rdquo;
              </div>
            )}
          </div>

          {/* Video & Matches Observed */}
          <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/95 p-3.5 flex-1 flex flex-col justify-between gap-2.5">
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
                <div className="rounded-[8px] border border-[#1c2a45] bg-[#081022]/70 h-[72px] flex items-center justify-center gap-1.5 text-[10px] text-[#5a6884]">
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
                <div className="flex items-center justify-between gap-2 rounded-[5px] bg-[#081022]/80 border border-[#1c2a45] px-2.5 py-1 text-[10px]">
                  <span className="text-[#8796b3] font-mono shrink-0">{report.observationDate ? fmtDateShort(report.observationDate) : "Match"}</span>
                  <span className="font-semibold text-white truncate flex-1">{report.matchFixture}</span>
                  <span className="text-[9px] text-[#8796b3] uppercase">Observed</span>
                </div>
              )}
              {recentMatches.map((m: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-2 rounded-[5px] bg-[#081022]/60 border border-[#1c2a45] px-2.5 py-1 text-[10px]">
                  <span className="text-[#8796b3] font-mono shrink-0">{m.date ? fmtDateShort(m.date) : "—"}</span>
                  <span className="font-semibold text-[#e6edf7] truncate flex-1">
                    {m.homeTeam} – {m.awayTeam}
                  </span>
                  <span className="text-[9px] text-[#8796b3] truncate max-w-[70px]">{m.competition || ""}</span>
                  {m.rating != null && (
                    <span
                      className="rounded px-1.5 py-[1px] font-mono text-[9.5px] font-extrabold"
                      style={{ backgroundColor: scoreColor(Number(m.rating), 10), color: SCORE_ON_TEXT }}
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
