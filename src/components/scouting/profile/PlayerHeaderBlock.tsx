"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Award,
  Compass,
  Crosshair,
  Flame,
  Pencil,
  Plus,
  Radio,
  Rocket,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Wind,
  Zap,
} from "lucide-react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { AddToWatchlistButton } from "@/components/watchlist/AddToWatchlist";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { getPositionBadge } from "@/lib/positions";
import { getContractStatus, scoreColor, SCORE_ON_TEXT } from "@/lib/scorePalette";
import { getTeamColors } from "@/lib/teamColors";
import { useScoreMode } from "@/context/ScoreModeContext";
import { scoreTooltip } from "@/lib/worldScoring";
import { LOW_SAMPLE_LABEL } from "@/lib/sampleSize";
import { RepresentationLine } from "@/components/agencies/RepresentationLine";
import { ScoreBreakdownDrawer } from "./ScoreBreakdownDrawer";
import type { ScoreBreakdown } from "@/lib/scoringV2/breakdown";
import { ValueLine } from "@/components/value/ValueLine";
import { RequestModal } from "@/components/scouting/RequestModal";
import { isRisingPlayer } from "@/lib/rising";

interface PlayerHeaderBlockProps {
  player: any;
  overallScore: number | null;
  /** v3.9 §1: World score and the league strength coefficient used for it */
  worldScore?: number | null;
  leagueCoef?: number | null;
  scoreLeagueName?: string | null;
  /** RATING_SPEC: reliability of the score (●○○ < 450′), Low sample (lib/sampleSize), goal bonus, custom test weights */
  reliability?: 1 | 2 | 3 | null;
  lowSample?: boolean;
  scoreBonus?: number | null;
  customWeights?: boolean;
  /** RATING_SPEC tags: "Above her team", "Clinical finisher" (they never change the score) */
  ratingTags?: { id: string; label: string; detail: string }[];
  /** "25/26" when the score is last season's */
  scoreSeason?: string | null;
  /** Scoring v2: labels of the stored score, and its breakdown (the score opens it) */
  scoreV2?: { few: boolean; low: boolean; incomplete: boolean; rank: number | null; total: number; minutes: number; from: string | null } | null;
  breakdown?: ScoreBreakdown | null;
  absenceLine?: React.ReactNode;
  matchesCount: number | null;
  minutesCount: number | null;
  goalsCount: number;
  assistsCount: number;
  avgRating: number | null;
  internationalCaps: number | null;
  internationalGoals: number | null;
  isInWatchlist: boolean;
  watchlistBusy?: boolean;
  onEdit: () => void;
  onToggleWatchlist: () => void;
  onCreateReport: () => void;
}

const getPitchCoords = (pos?: string | null): { x: number; y: number } => {
  if (!pos) return { x: 50, y: 50 };
  const p = pos.toLowerCase();
  if (p.includes("porter") || p.includes("goalkeeper") || p === "gk") return { x: 10, y: 50 };
  if (p.includes("lateral derecho") || p.includes("right-back") || p === "rb" || p === "rwb") return { x: 26, y: 82 };
  if (p.includes("central derecho") || p === "rcb") return { x: 23, y: 62 };
  if (p.includes("central izquierdo") || p === "lcb") return { x: 23, y: 38 };
  if (p.includes("central") || p.includes("centre-back") || p === "cb") return { x: 23, y: 50 };
  if (p.includes("lateral izquierdo") || p.includes("left-back") || p === "lb" || p === "lwb") return { x: 26, y: 18 };
  if (p.includes("defensivo") || p.includes("defensive") || p === "cdm" || p === "dmf") return { x: 38, y: 50 };
  if (p.includes("mediocentro") || p.includes("central midfield") || p === "cm" || p === "cmf") return { x: 50, y: 50 };
  if (p.includes("mediapunta") || p.includes("attacking") || p === "cam" || p === "amf") return { x: 64, y: 50 };
  if (p.includes("extremo derecho") || p.includes("right winger") || p === "rw") return { x: 75, y: 82 };
  if (p.includes("extremo izquierdo") || p.includes("left winger") || p === "lw") return { x: 75, y: 18 };
  if (p.includes("delanter") || p.includes("striker") || p.includes("forward") || p === "st" || p === "cf") return { x: 86, y: 50 };
  return { x: 50, y: 50 };
};

const isLightColor = (hex: string): boolean => {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.55;
};

const getProfileIcon = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes("creative") || n.includes("classic 10")) return Sparkles;
  if (n.includes("complete") || n.includes("balance")) return Compass;
  if (n.includes("box to box") || n.includes("box-to-box")) return Activity;
  if (n.includes("stopper") || n.includes("defensive") || n.includes("classic cb")) return Shield;
  if (n.includes("control")) return Radio;
  if (n.includes("offensive") || n.includes("attacking")) return Flame;
  if (n.includes("arrival") || n.includes("second striker")) return TrendingUp;
  if (n.includes("inverted")) return Zap;
  if (n.includes("winger")) return Wind;
  if (n.includes("false 9") || n.includes("number 9")) return Target;
  if (n.includes("gk")) return Crosshair;
  return Award;
};

export const PlayerHeaderBlock: React.FC<PlayerHeaderBlockProps> = ({
  player,
  overallScore,
  worldScore = null,
  leagueCoef = null,
  scoreLeagueName = null,
  reliability = null,
  lowSample = false,
  scoreBonus = null,
  customWeights = false,
  ratingTags = [],
  scoreSeason = null,
  scoreV2 = null,
  breakdown = null,
  absenceLine = null,
  matchesCount,
  minutesCount,
  goalsCount,
  assistsCount,
  avgRating,
  internationalCaps,
  internationalGoals,
  isInWatchlist,
  watchlistBusy = false,
  onEdit,
  onToggleWatchlist,
  onCreateReport,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [player.photoUrl]);

  const primaryBadge = getPositionBadge(player.primaryPosition);
  const secondaryList: string[] = (player.otherPositions || [])
    .filter((x: string) => x && x !== "-" && x !== player.primaryPosition)
    .slice(0, 2);

  const age = player.birthDate
    ? Math.floor((Date.now() - new Date(player.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))
    : null;
  const dobFmt = player.birthDate ? new Date(player.birthDate).toLocaleDateString("en-GB") : null;
  const contractFmt = player.contractUntil ? new Date(player.contractUntil).toLocaleDateString("en-GB") : "—";
  const contractInfo = getContractStatus(player.contractUntil);

  const flagUrl = getFlagUrl(player.country, 80);
  const secondNat = (player.citizenship || []).find(
    (c: string) => c && c.toLowerCase() !== (player.country || "").toLowerCase()
  );

  const primaryCoords = getPitchCoords(player.primaryPosition);
  const secondaryCoords = secondaryList.map((pos) => ({ pos, ...getPitchCoords(pos) }));
  const clubColors = getTeamColors(player.teamName);
  const hasCustomClub = !(clubColors.primary === "#FFFFFF" && clubColors.secondary === "#0F172A");
  const photoBg = hasCustomClub
    ? `linear-gradient(160deg, ${clubColors.primary}, ${clubColors.secondary})`
    : "linear-gradient(160deg, #2A2A28, #131312)";
  const lightBg = hasCustomClub && isLightColor(clubColors.primary);
  const ovrColor = lightBg ? "#0A0A14" : "#FFFFFF";
  const posColor = lightBg ? "#3b2f9e" : "#b9b3ff"; // primary position = purple (SPEC §1.6)
  const sortedProfiles = player.perfiles
    ? Object.entries<number>(player.perfiles)
        .filter(([, val]) => Number.isFinite(Number(val)))
        .sort((a, b) => Number(b[1]) - Number(a[1]))
    : [];
  const shownProfiles = sortedProfiles.slice(0, 3);
  const contractShort = player.contractUntil
    ? new Date(player.contractUntil).toLocaleDateString("en-GB", { month: "2-digit", year: "numeric" })
    : "—";

  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [rocketInfo, setRocketInfo] = useState<{ given_by_name: string; given_at: string } | null>(null);

  useEffect(() => {
    if (!player.id) return;
    fetch(`/api/requests?playerId=${encodeURIComponent(player.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.rockets?.length) setRocketInfo(d.rockets[0]);
      })
      .catch(() => {});
  }, [player.id]);
  const excludedByCheck = (breakdown?.metrics || []).filter((m) => m.excluded === "check" || m.excluded === "not_available");

  const tagChips = (
    <div className="flex flex-wrap gap-1">
      {ratingTags.map((t) => (
        <span
          key={t.id}
          title={t.detail}
          className="font-mono text-[10px] uppercase tracking-[0.06em] border border-[var(--paper)] text-[var(--text)] px-1.5 py-px"
        >
          {t.id === "above_team" ? "▲ " : "◎ "}
          {t.label}
        </span>
      ))}
    </div>
  );

  return (
    <div className="hero -mx-3 md:-mx-10 px-4 md:px-10 py-6 flex flex-wrap items-center justify-between gap-6 border-b border-[#3A3A38]">
      {/* Left: Photo + Identity */}
      <div className="flex items-center gap-6 min-w-0 flex-1">
        {/* Clean rectangular photo 168x206 */}
        <div className="relative w-[136px] h-[168px] xl:w-[168px] xl:h-[206px] rounded-[2px] bg-[#161615] overflow-hidden shrink-0">
          {player.photoUrl && !imgError ? (
            <img
              src={player.photoUrl}
              alt={player.matchName || player.name}
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-top mono-photo"
            />
          ) : (
            <div className="w-full h-full flex items-end justify-center p-3 text-[#3A3A38]">
              <PlayerSilhouette className="w-full h-[82%]" />
            </div>
          )}
        </div>

        {/* Identity Block */}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)] truncate">
              {player.name}
            </span>
            {player.shirtNumber != null && (
              <span className="font-num text-[19px] font-medium text-[var(--text)] leading-none shrink-0">
                #{player.shirtNumber}
              </span>
            )}
          </div>

          <h1
            className="relative z-10 font-display font-extrabold text-[var(--text)] leading-[1.05] tracking-[-0.01em] mt-1.5 pb-[0.2em] truncate flex items-center gap-2.5"
            style={{ fontSize: "clamp(46px, 4.8vw, 84px)" }}
            title={player.matchName || player.name}
          >
            <span className="truncate">{player.matchName || player.name}</span>
            {rocketInfo && (
              <span
                title={`Rocket by ${rocketInfo.given_by_name} · ${new Date(rocketInfo.given_at).toLocaleDateString()}`}
                className="inline-flex items-center shrink-0"
              >
                <Rocket className="w-6 h-6 text-white" strokeWidth={1.75} />
              </span>
            )}
            {isRisingPlayer({ age, minutes: player.recentMinutes, score: player.notaGlobal, trend: player.trend }) && (
              <span className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text)] shrink-0">
                RISING
              </span>
            )}
          </h1>

          {/* Identity line: Flag · Nat · Age · Pos · Crest · Club · League */}
          <div className="relative z-0 mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[var(--text)]">
            {flagUrl && (
              <img
                src={flagUrl}
                alt={player.country || "Country"}
                className="w-[36px] h-[24px] object-cover border border-white/20 shrink-0"
              />
            )}
            <span>{player.country || "—"}</span>
            {age != null && (
              <>
                <span className="text-[var(--text-dim)]">·</span>
                <span className="text-[var(--text-muted)]">{age} yrs</span>
              </>
            )}
            <span className="text-[var(--text-dim)]">·</span>
            <span className="font-mono text-[12px] font-bold">{primaryBadge.code}</span>
            <span className="text-[var(--text-muted)]">{primaryBadge.fullEn}</span>
            {player.positionPending && (
              <span
                className="font-mono text-[10.5px] uppercase tracking-wide text-amber-300 border border-amber-400/40 rounded px-1.5 py-0.5"
                title="Position changed by hand: her rating is recalculated in the next automatic data update"
              >
                Position change pending
              </span>
            )}
            <span className="text-[var(--text-dim)]">·</span>
            <EscudoEquipo teamId={player.teamId} badgeUrl={player.badgeUrl} name={player.teamName} size={54} />
            <span className="font-semibold">{player.teamName || "Unattached"}</span>
            {player.leagueName && (
              <span className="text-[var(--text-muted)]">{player.leagueName}</span>
            )}
            {player.leagueName && leagueCoef != null && (
              <span
                className="font-mono text-[10.5px] px-1 border border-[var(--border)] text-[var(--text-muted)] rounded-[2px]"
                title="League strength used by the World score"
              >
                ×{leagueCoef.toFixed(2)}
              </span>
            )}
          </div>

          {/* Contract & quick meta line */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-[var(--text-muted)]">
            <span>
              Contract {contractShort}
              {contractInfo.label && (
                <span className="ml-1.5 font-mono text-[12px] font-bold" style={{ color: contractInfo.color }}>
                  {contractInfo.label.replace(/^·\s*/, "· ")}
                </span>
              )}
            </span>
            {player.height ? (
              <>
                <span className="text-[var(--text-dim)]">·</span>
                <span>{player.height} cm</span>
              </>
            ) : null}
            {internationalCaps != null && internationalCaps > 0 ? (
              <>
                <span className="text-[var(--text-dim)]">·</span>
                <span>{internationalCaps} caps ({internationalGoals ?? 0}G)</span>
              </>
            ) : null}
          </div>
          {absenceLine}
          {player.id && (
            <div className="flex flex-wrap items-center gap-x-4">
              <RepresentationLine playerId={player.id} />
              <ValueLine playerId={player.id} marketValue={player.marketValue} />
            </div>
          )}
        </div>
      </div>

      {/* Right: Mini-pitch + Tactical Profile + Chrome Overall + Actions */}
      <div className="flex flex-wrap items-center gap-6 shrink-0">
        {/* Monochrome Mini Pitch */}
        <div className="flex flex-col gap-1.5 shrink-0">
          <div
            className="relative w-[136px] h-[84px] rounded-[2px] border border-[var(--rule-strong)] bg-[#0C0C0C] overflow-hidden"
            title="Positions played"
          >
            <svg viewBox="0 0 150 94" className="absolute inset-0 w-full h-full pointer-events-none" fill="none">
              <line x1="75" y1="0" x2="75" y2="94" stroke="#2E2E2C" strokeWidth="1" />
              <circle cx="75" cy="47" r="13" stroke="#2E2E2C" strokeWidth="1" />
              <rect x="0" y="20" width="22" height="54" stroke="#2E2E2C" strokeWidth="1" />
              <rect x="128" y="20" width="22" height="54" stroke="#2E2E2C" strokeWidth="1" />
            </svg>
            {secondaryCoords.map((sc, i) => (
              <div
                key={`${sc.pos}-${i}`}
                style={{ left: `${sc.x}%`, top: `${sc.y}%` }}
                title={`Secondary: ${getPositionBadge(sc.pos).fullEn}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-[8px] h-[8px] rounded-full bg-transparent border-[1.5px] border-[#EDEBE6]"
              />
            ))}
            <div
              style={{ left: `${primaryCoords.x}%`, top: `${primaryCoords.y}%` }}
              title={`Primary: ${primaryBadge.fullEn}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-[10px] h-[10px] rounded-full bg-[#EDEBE6] shadow-[0_0_0_3px_rgba(237,235,230,0.22)]"
            />
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] uppercase text-[var(--text-muted)]">
            <span className="text-[var(--text)]">● {primaryBadge.code}</span>
            {secondaryList.length > 0 && (
              <span>○ {secondaryList.map((s) => getPositionBadge(s).code).join(" · ")}</span>
            )}
          </div>
        </div>

        {/* Tactical Profile list */}
        {shownProfiles.length > 0 && (
          <div className="w-[175px] shrink-0">
            <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1.5">
              Tactical profile · {primaryBadge.code}
            </div>
            <div className="space-y-1">
              {shownProfiles.map(([profName, rawScore], idx) => {
                const val = Math.round(Math.max(0, Math.min(100, Number(rawScore))));
                const col = scoreColor(val, 100);
                return (
                  <div key={profName} className="flex items-center justify-between gap-2 text-[13.5px]">
                    <span className={`truncate ${idx === 0 ? "font-semibold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                      {profName}
                    </span>
                    <span className="font-num text-[12.5px] font-medium shrink-0" style={{ color: col }}>
                      {val}%
                    </span>
                  </div>
                );
              })}
            </div>
            {/* RATING_SPEC: tags join her player type (they never change the score) */}
            {ratingTags.length > 0 && <div className="mt-2">{tagChips}</div>}
          </div>
        )}

        {/* Chrome Overall · League | World | Both (v3.9 §1C) */}
        <div className="flex flex-col items-center gap-1 shrink-0">
          <OverallScore
            league={overallScore}
            world={worldScore}
            code={primaryBadge.code}
            onOpen={breakdown ? () => setBreakdownOpen(true) : undefined}
            grey={!!scoreV2 && (scoreV2.incomplete || !!breakdown?.recalculating)}
            tooltip={(breakdown ? "How this score is built · " : "") + scoreTooltip({ leagueScore: overallScore, worldScore, leagueName: scoreLeagueName || player.leagueName, coef: leagueCoef })}
          />
          {breakdown && breakdownOpen && (
            <ScoreBreakdownDrawer playerName={player.matchName || player.name} b={breakdown} onClose={() => setBreakdownOpen(false)} />
          )}
          {scoreV2 && (
            <div className="flex flex-col items-center gap-1 font-mono text-[10px] uppercase tracking-[0.05em] text-[var(--text-muted)] text-center">
              {breakdown?.recalculating && <span>Recalculating…</span>}
              {scoreV2.few ? (
                <span title={`${scoreV2.minutes}′ played`}>Not enough minutes</span>
              ) : (
                scoreV2.rank != null && !customWeights && (
                  <span>
                    #{scoreV2.rank} / {scoreV2.total}
                    {scoreV2.low ? " · low sample" : ""}
                  </span>
                )
              )}
              {scoreV2.incomplete && <span className="border border-[var(--rule-strong)] px-1">Incomplete data</span>}
              {excludedByCheck.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBreakdownOpen(true)}
                  title={excludedByCheck.map((m) => `${m.label}: ${m.reason}`).join(" · ")}
                  className="border border-[var(--alert)] text-[var(--alert)] px-1 uppercase"
                >
                  {excludedByCheck.length} metric{excludedByCheck.length > 1 ? "s" : ""} excluded · data check
                </button>
              )}
              {scoreV2.from && <span className="normal-case tracking-normal max-w-[190px] text-[var(--text)]">Score from {scoreV2.from}</span>}
            </div>
          )}
          {scoreSeason && !scoreV2 && (
            <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)]" title="Last season's score: under 350 minutes this season">
              Season {scoreSeason}
            </div>
          )}
          {overallScore == null && !customWeights && !scoreV2 && (
            <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">No recent data</div>
          )}
          {/* RATING_SPEC: reliability dots, Low sample, goal bonus, custom weights */}
          {(reliability || customWeights) && overallScore != null && (
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
              {reliability && (
                <span
                  title={
                    reliability === 1
                      ? "Small sample: under 450′, the score leans toward the league average"
                      : reliability === 2
                        ? "Medium sample: 450–899′"
                        : "Reliable sample: 900′ or more"
                  }
                  className="tracking-[0.1em]"
                >
                  {"●".repeat(reliability)}
                  {"○".repeat(3 - reliability)}
                </span>
              )}
              {lowSample && <span title={scoreV2 ? "Under the minimum of her group: she is scored but does not set the scale" : LOW_SAMPLE_LABEL} className="border border-[var(--rule-strong)] px-1 text-[var(--text)]">Low sample{scoreV2 ? ` · ${scoreV2.minutes}′` : ""}</span>}
              {scoreBonus ? <span title="Goal bonus: top 25 % in NP goals and NP xG /90">+{scoreBonus.toFixed(1)} goals</span> : null}
              {customWeights && <span className="bg-[var(--paper)] text-[var(--ink)] px-1">Custom weights</span>}
            </div>
          )}
          {ratingTags.length > 0 && shownProfiles.length === 0 && tagChips}
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2 shrink-0 w-[112px]">
          <button
            type="button"
            onClick={onCreateReport}
            className="h-[34px] w-full bg-[var(--paper)] hover:bg-white text-[var(--ink)] font-mono text-[11.5px] font-bold uppercase tracking-[0.04em] rounded-[2px] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Report
          </button>
          <button
            type="button"
            onClick={() => setRequestOpen(true)}
            className="h-[30px] w-full border border-[var(--rule-strong)] hover:border-white text-[var(--text)] font-mono text-[10.5px] uppercase tracking-[0.04em] rounded-[2px] flex items-center justify-center transition-colors cursor-pointer"
          >
            Request
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <AddToWatchlistButton
              playerId={player.id}
              playerName={player.matchName || player.name}
              initialIn={isInWatchlist}
              dimClass="h-[30px] w-full rounded-[2px]"
            />
            <button
              type="button"
              onClick={onEdit}
              title="Edit player"
              className="h-[30px] border border-[var(--rule-strong)] rounded-[2px] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--text-dim)] flex items-center justify-center transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
      <RequestModal
        isOpen={requestOpen}
        onClose={() => setRequestOpen(false)}
        playerIds={[player.id]}
        playerName={player.matchName || player.name}
        source="profile"
      />
    </div>
  );
};

/** Profile hero score: one big number (League or World) with the other below, or both side by side. */
function OverallScore({ league, world, code, tooltip, onOpen, grey = false }: { league: number | null; world: number | null; code: string; tooltip: string; onOpen?: () => void; grey?: boolean }) {
  const { scoreMode, setScoreMode } = useScoreMode();
  const big = (v: number | null, label: string) => (
    <div className="flex flex-col items-center px-1">
      {onOpen ? (
        <button type="button" onClick={onOpen} aria-label={`How the ${label} score is built`} className={`font-num font-black text-[56px] leading-none tabular-nums cursor-pointer ${grey ? "text-[var(--text-dim)]" : "chrome-text"}`}>
          {v != null ? Math.round(v) : "—"}
        </button>
      ) : (
        <div className="font-num font-black text-[56px] leading-none chrome-text tabular-nums">{v != null ? Math.round(v) : "—"}</div>
      )}
      <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mt-1">
        {label} · {code}
      </div>
    </div>
  );
  if (scoreMode === "both") {
    return (
      <div className="flex items-stretch shrink-0" title={tooltip}>
        {big(league, "League")}
        <div className="w-px bg-[var(--border)] mx-2" />
        {big(world, "World")}
      </div>
    );
  }
  const isWorld = scoreMode === "world";
  const other = isWorld ? league : world;
  return (
    <div className="flex flex-col items-center shrink-0 px-1" title={tooltip}>
      {big(isWorld ? world : league, isWorld ? "World" : "League")}
      <button
        type="button"
        onClick={() => setScoreMode(isWorld ? "league" : "world")}
        className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-dim)] hover:text-[var(--text)] mt-1"
        title={`Show the ${isWorld ? "League" : "World"} score`}
      >
        {isWorld ? "League" : "World"} {other != null ? Math.round(other) : "—"}
      </button>
    </div>
  );
}
