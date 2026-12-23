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
import { FullReportView } from "./FullReportView";
import { PlayerHeaderBlock } from "./profile/PlayerHeaderBlock";
import {
  ClubTierId,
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
  SPONDA_SPECIALITY_DESCRIPTIONS,
  SPONDA_TEC_TAC_TAGS,
} from "@/lib/spondaReportOptions";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { getPositionBadge } from "@/lib/positions";
import { isRated, seasonRatingRow } from "@/lib/currentSeason";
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
  const [slidesOpen, setSlidesOpen] = useState(false);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);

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
  const ratedRows = seasonStats.filter((r) => !r.esTotal && !r.sinNotas && isRated(r, "nota_global"));
  const scoreRow: any = seasonRatingRow(ratedRows);
  const notaGlobalAvg = scoreRow?.nota_global != null ? Math.round(Number(scoreRow.nota_global)) : null;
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
    : "linear-gradient(160deg, #2A2A28, #131312)";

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
    <FullReportView
      report={report}
      playerData={playerData}
      playerReports={playerReports}
      isDeleting={isDeleting}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
};
