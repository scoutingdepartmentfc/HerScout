"use client";

import { useScoreMode } from "@/context/ScoreModeContext";
import { orderMetrics, useMetricOrder } from "@/lib/metricOrder";
import { useCustomWeights, useWeightsVersion } from "@/lib/customWeights";
import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useThemeContext } from "@/context/ThemeContext";
import { LoadingState, ErrorState } from "@/components/ui/StatusStates";
import { EditPlayerModal } from "@/components/scouting/EditPlayerModal";
import { SpondaReportEditorModal } from "@/components/scouting/SpondaReportEditorModal";
import { PlayerHeaderBlock } from "@/components/scouting/profile/PlayerHeaderBlock";
import { GlobalFiltersBar, FilterCompetition } from "@/components/scouting/profile/GlobalFiltersBar";
import { PositionalStatsBlock, PositionalStatItem } from "@/components/scouting/profile/PositionalStatsBlock";
import { SimilarPlayersBlock, SimilarPlayerItem } from "@/components/scouting/profile/SimilarPlayersBlock";
import { PositionalRadarBlock } from "@/components/scouting/profile/PositionalRadarBlock";
import { ScoutReportSummaryBlock } from "@/components/scouting/profile/ScoutReportSummaryBlock";
import { SeasonStatsBlock, SeasonCompRow } from "@/components/scouting/profile/SeasonStatsBlock";
import { AbsenceLine } from "@/components/scouting/profile/AbsenceLine";
import { CareerStatsBlock } from "@/components/scouting/profile/CareerStatsBlock";
import { RatingEvolutionBlock } from "@/components/scouting/profile/RatingEvolutionBlock";
import { NationalTeamBlock } from "@/components/scouting/profile/NationalTeamBlock";
import { InjuryMedicalBlock } from "@/components/scouting/profile/InjuryMedicalBlock";
import { UpcomingMatchesBlock } from "@/components/scouting/profile/UpcomingMatchesBlock";
import { MarketValueBlock } from "@/components/scouting/profile/MarketValueBlock";
import { StrengthsWeaknessesBlock } from "@/components/scouting/profile/StrengthsWeaknessesBlock";
import { ScoutingHistoryBlock } from "@/components/scouting/profile/ScoutingHistoryBlock";
import { FitToScreenCanvas, FitMode } from "@/components/scouting/profile/FitToScreenCanvas";
import type { ScoreBreakdown } from "@/lib/scoringV2/breakdown";
import { absenceStatus } from "@/lib/absence";
import { competitionWeighted, isCurrentSeason, isRated as hasScore, pickScoreSeason, seasonRatingRow, shortSeason } from "@/lib/currentSeason";
import { ratingRow } from "@/lib/internationalCompetitions";
import { INTERNATIONAL_IDS, INTERNATIONAL_REGIONS } from "@/lib/internationalCompetitions";

const translatePosition = (pos?: string | null) => {
  if (!pos) return "—";
  const pLower = pos.toLowerCase();
  if (pLower.includes("porter") || pLower.includes("goalkeeper") || pLower === "gk") return "Goalkeeper";
  if (pLower.includes("central derecho") || pLower === "rcb") return "Right Centre-Back";
  if (pLower.includes("central izquierdo") || pLower === "lcb") return "Left Centre-Back";
  if (pLower.includes("central") || pLower.includes("centre-back") || pLower === "cb") return "Centre-Back";
  if (pLower.includes("lateral derecho") || pLower.includes("right-back") || pLower === "rb") return "Right-Back";
  if (pLower.includes("lateral izquierdo") || pLower.includes("left-back") || pLower === "lb") return "Left-Back";
  if (pLower.includes("defensivo") || pLower.includes("defensive midfield") || pLower === "cdm" || pLower === "dmf")
    return "Defensive Midfielder";
  if (pLower.includes("mediocentro") || pLower.includes("central midfield") || pLower === "cm") return "Central Midfielder";
  if (pLower.includes("mediapunta") || pLower.includes("attacking midfield") || pLower === "cam")
    return "Attacking Midfielder";
  if (pLower.includes("extremo derecho") || pLower.includes("right winger") || pLower === "rw") return "Right Winger";
  if (pLower.includes("extremo izquierdo") || pLower.includes("left winger") || pLower === "lw") return "Left Winger";
  if (pLower.includes("delanter") || pLower.includes("striker") || pLower.includes("forward") || pLower === "st" || pLower === "cf")
    return "Centre-Forward";
  return pos;
};

interface PositionalApiResponse {
  available: boolean;
  template?: { id: string; shortCode: string; name: string; grupo: string };
  season?: string | null;
  competition?: { id: string; name: string | null; coef?: number };
  ovrLeague?: number | null;
  ovrWorld?: number | null;
  customWeights?: boolean;
  tags?: { id: string; label: string; detail: string }[];
  bonusLeague?: number;
  bonusWorld?: number;
  lowSample?: boolean;
  reliability?: 1 | 2 | 3;
  minMinutes?: number;
  earlySeason?: boolean;
  scaleSourceLabel?: string | null;
  poolWidened?: boolean;
  poolLabel?: string | null;
  stats?: PositionalStatItem[];
  similarPlayers?: SimilarPlayerItem[];
  comparePlayer?: { id: string; name: string; percentiles: (number | null)[]; worldPercentiles?: (number | null)[] } | null;
  breakdown?: ScoreBreakdown;
  compareCandidates?: { id: string; name: string; teamName: string }[];
}

/** Waits between attempts of the positional query: a busy database (score recompute, import) needs a few seconds. */
const POS_RETRY_MS = [2_000, 5_000, 10_000];

export default function PlayerProfilePage() {
  const params = useParams();
  const { currentClub, user, userRole } = useThemeContext();
  const playerId = params?.id as string;

  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Global filters (Block 2) & Profile Tabs (SPEC v3.1 / DESIGN_MONO §7a)
  const [activeTab, setActiveTab] = useState<"overview" | "stats" | "scouting" | "career" | "matches">("overview");
  const [selectedSeasonName, setSelectedSeasonName] = useState<string>("");
  const [selectedCompetition, setSelectedCompetition] = useState<string>("all");
  const [metricMode, setMetricMode] = useState<"per90" | "totals">("per90");

  // Positional / Similar / Radar state (Blocks 3, 4, 5)
  const [posRaw, setPosData] = useState<PositionalApiResponse | null>(null);
  // RATING_SPEC: display order per user and position (By weight | Custom); stats and the compare overlay move together
  const { order: metricOrder } = useMetricOrder();
  const customWeights = useCustomWeights();
  // Official weights version in the URL: after a change the CDN never serves the old scores
  const weightsVersion = useWeightsVersion();
  const posData = useMemo(() => {
    if (!posRaw?.stats?.length || !posRaw.template) return posRaw;
    const ordered = orderMetrics(posRaw.stats as (PositionalStatItem & { weight?: number })[], metricOrder, posRaw.template.id);
    const idx = ordered.map((st) => posRaw.stats!.indexOf(st));
    return {
      ...posRaw,
      stats: ordered,
      comparePlayer: posRaw.comparePlayer
        ? { ...posRaw.comparePlayer, percentiles: idx.map((i) => posRaw.comparePlayer!.percentiles[i] ?? null), worldPercentiles: posRaw.comparePlayer.worldPercentiles && idx.map((i) => posRaw.comparePlayer!.worldPercentiles![i] ?? null) }
        : posRaw.comparePlayer,
    };
  }, [posRaw, metricOrder]);
  const [posLoading, setPosLoading] = useState(false);
  const [posFailed, setPosFailed] = useState(false);
  const [posReload, setPosReload] = useState(0);
  const retryPos = posFailed ? () => setPosReload((k) => k + 1) : undefined;
  const [comparePlayerId, setComparePlayerId] = useState<string>("");
  const [posCompareMode, setPosCompareMode] = useState<"median" | "lastSeason">("median");
  const [prevPosRaw, setPrevPosRaw] = useState<any>(null);

  const prevSeasonInfo = useMemo(() => {
    const rows: any[] = data?.seasonStats || [];
    const curSeason = posData?.season || data?.player?.recentSeason || "";
    const candidates = rows
      .filter((r) => (Number(r.minutes_played) || 0) >= 90 && r.season_name && r.season_name !== curSeason)
      .sort((a, b) => String(b.season_name).localeCompare(String(a.season_name)));
    const prev = candidates[0];
    if (!prev) return null;
    const club = prev.team_name || data?.player?.teamName || "";
    return {
      seasonName: prev.season_name as string,
      competitionId: prev.competition_id as string,
      competitionName: prev.competition_name as string | null,
      clubName: club,
      label: club ? `${prev.season_name} · ${club}` : prev.season_name,
      leagueChanged: Boolean(prev.competition_id && posData?.competition?.id && prev.competition_id !== posData.competition.id),
    };
  }, [data?.seasonStats, data?.player?.recentSeason, data?.player?.teamName, posData?.season, posData?.competition?.id]);

  useEffect(() => {
    if (posCompareMode !== "lastSeason" || !prevSeasonInfo || !playerId) return;
    let cancel = false;
    const qs = new URLSearchParams({
      seasonName: prevSeasonInfo.seasonName,
      competition: prevSeasonInfo.competitionId || "",
    });
    fetch(`/api/players/${playerId}/radar?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !cancel && j?.available && setPrevPosRaw(j))
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [posCompareMode, prevSeasonInfo, playerId]);

  const prevStatsMap = useMemo(() => {
    const out: Record<string, { value: number | null; score: number | null }> = {};
    for (const s of prevPosRaw?.stats || []) {
      out[s.key] = { value: s.value ?? null, score: s.leaguePercentile ?? null };
    }
    return out;
  }, [prevPosRaw]);

  const prevScoresMap = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const s of prevPosRaw?.stats || []) {
      out[s.key] = s.leaguePercentile ?? null;
    }
    return out;
  }, [prevPosRaw]);

  // Scouting history, match reports & stars consensus (Blocks 6 & 13)
  const [scouting, setScouting] = useState<any>(null);
  useEffect(() => {
    if (!playerId) return;
    let cancel = false;
    fetch(`/api/players/${playerId}/scouting`, { headers: { "x-user-org-id": currentClub.id }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => !cancel && setScouting(j || { matchReports: [], stars: null, history: null }))
      .catch(() => !cancel && setScouting({ matchReports: [], stars: null, history: null }));
    return () => {
      cancel = true;
    };
  }, [playerId, reloadKey, currentClub.id]);

  // Modals & Watchlist state
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [isInWatchlist, setIsInWatchlist] = useState(false);

  // 1. Load main player dossier from Supabase
  useEffect(() => {
    async function loadPlayer() {
      if (!playerId) return;
      if (reloadKey === 0) setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/players/${playerId}`, {
          headers: { "x-user-org-id": currentClub.id },
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || json.error) {
          throw new Error(json.error || `HTTP error ${res.status}`);
        }
        setData(json);
        setIsInWatchlist(Boolean(json.isInWatchlist));

        // Set default season name on initial load: prefer current domestic league season (e.g. 2026/2027 or 2026),
        // never defaulting to a national-team tournament like "2026 Poland" when a domestic league exists.
        if (!selectedSeasonName) {
          const seasonsList: any[] = json.seasonStats || [];
          const isIntlRow = (s: any) =>
            Boolean(
              (s.competition_id && INTERNATIONAL_IDS.has(s.competition_id)) ||
              (s.competitions?.country && INTERNATIONAL_REGIONS.has(s.competitions.country)) ||
              /world cup|friendlies|africa cup|qualifiers|champions league|libertadores|europa cup/i.test(
                s.competitions?.name || ""
              )
            );
          // The season her rating comes from (same row as Player Database), else the current domestic one
          const preferred =
            seasonRatingRow(seasonsList.filter((s) => !s.sinNotas && hasScore(s, "nota_global"))) ||
            seasonsList.find((s) => isCurrentSeason(s.seasons) && !isIntlRow(s)) ||
            seasonsList.find((s) => !isIntlRow(s)) ||
            seasonsList.find((s) => isCurrentSeason(s.seasons)) ||
            seasonsList[0];
          if (preferred?.seasons?.name) {
            setSelectedSeasonName(preferred.seasons.name);
          } else {
            setSelectedSeasonName("all");
          }
        }
      } catch (err: any) {
        setError(err.message || "Failed to load player dossier");
      } finally {
        setIsLoading(false);
      }
    }
    loadPlayer();
  }, [playerId, reloadKey, currentClub.id]);

  const seasonStats: any[] = data?.seasonStats || [];

  // Available season names (sorted newest first)
  const availableSeasons = useMemo(() => {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const s of seasonStats) {
      const nm = s.seasons?.name;
      if (nm && !seen.has(nm)) {
        seen.add(nm);
        names.push(nm);
      }
    }
    return names;
  }, [seasonStats]);

  // Available competitions for the selected season (or across all seasons if "all")
  const availableCompetitions: FilterCompetition[] = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of seasonStats) {
      if (selectedSeasonName && selectedSeasonName !== "all" && s.seasons?.name !== selectedSeasonName) {
        continue;
      }
      if (s.competition_id && s.competitions?.name && !map.has(s.competition_id)) {
        map.set(s.competition_id, s.competitions.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [seasonStats, selectedSeasonName]);

  // Ensure selectedCompetition remains valid when switching season
  useEffect(() => {
    if (
      selectedCompetition !== "all" &&
      availableCompetitions.length > 0 &&
      !availableCompetitions.some((c) => c.id === selectedCompetition)
    ) {
      setSelectedCompetition("all");
    }
  }, [availableCompetitions, selectedCompetition]);

  const scoresStamp = useMemo(() => seasonStats.map((r) => r.nota_global ?? "").join("_"), [seasonStats]);

  const radarMemCache = useMemo(() => {
    const g = globalThis as { __herscoutRadarMemCache?: Map<string, PositionalApiResponse> };
    if (!g.__herscoutRadarMemCache) g.__herscoutRadarMemCache = new Map();
    return g.__herscoutRadarMemCache;
  }, []);

  // 2. Load Positional Stats, Similar Players & Positional Radar (Blocks 3, 4, 5)
  useEffect(() => {
    if (!playerId || !data?.player) return;
    const qs = new URLSearchParams();
    if (selectedCompetition && selectedCompetition !== "all") qs.set("competition", selectedCompetition);
    if (selectedSeasonName) qs.set("seasonName", selectedSeasonName);
    if (data.player.primaryPosition) qs.set("position", data.player.primaryPosition);
    if (comparePlayerId) qs.set("comparePlayerId", comparePlayerId);
    if (customWeights) qs.set("tw", "1"); // "Try for me only" weights (RATING_SPEC)
    if (weightsVersion) qs.set("wv", String(weightsVersion));
    qs.set("rv", "3"); // bump when the response changes (2: Low sample rule, 3: scoring v2), never an old CDN copy
    if (scoresStamp) qs.set("sv", scoresStamp); // new stored scores → new URL, never an old CDN copy

    const url = `/api/players/${playerId}/radar?${qs.toString()}`;
    const cached = radarMemCache.get(url);
    let cancel = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    setPosFailed(false);

    if (cached) {
      setPosData(cached);
      setPosLoading(false);
    } else {
      setPosLoading(true);
    }

    const load = (attempt: number) => {
      fetch(url, { cache: "no-store" })
        .then(async (r) => {
          const j = await r.json().catch(() => null);
          if (!r.ok || !j || j.error) throw new Error(j?.error || `HTTP ${r.status}`);
          return j as PositionalApiResponse;
        })
        .then((j) => {
          if (cancel) return;
          radarMemCache.set(url, j);
          setPosData(j);
          setPosLoading(false);
        })
        .catch(() => {
          if (cancel) return;
          if (attempt < POS_RETRY_MS.length) {
            timer = setTimeout(() => !cancel && load(attempt + 1), POS_RETRY_MS[attempt]);
            return;
          }
          setPosLoading(false);
          // Nothing for this filter: say so, and never leave the numbers of the previous season or league
          if (!cached) {
            setPosData(null);
            setPosFailed(true);
          }
        });
    };

    load(0);

    return () => {
      cancel = true;
      if (timer) clearTimeout(timer);
    };
  }, [playerId, data?.player?.primaryPosition, selectedCompetition, selectedSeasonName, comparePlayerId, radarMemCache, customWeights, weightsVersion, scoresStamp, posReload]);

  // Filtered season rows driving Header facts (Block 1) and Season Stats table (Block 7)
  const seasonScopeRows = useMemo(() => {
    if (!seasonStats.length) return [];
    if (!selectedSeasonName || selectedSeasonName === "all") return seasonStats;
    return seasonStats.filter((s) => s.seasons?.name === selectedSeasonName);
  }, [seasonStats, selectedSeasonName]);

  const filteredHeaderRows = useMemo(() => {
    if (selectedCompetition === "all") return seasonScopeRows;
    return seasonScopeRows.filter((s) => s.competition_id === selectedCompetition);
  }, [seasonScopeRows, selectedCompetition]);

  // Header aggregated metrics: Overall Score (nota media) always comes from all competitions of the current season
  const headerAgg = useMemo(() => {
    const rows = filteredHeaderRows;
    const matches = rows.reduce((n, r) => n + (Number(r.matches_played) || 0), 0);
    const minutes = rows.reduce((n, r) => n + (Number(r.minutes_played) || 0), 0);
    const goals = rows.reduce((n, r) => n + (Number(r.goals) || 0), 0);
    const assists = rows.reduce((n, r) => n + (Number(r.assists) || 0), 0);

    const isRated = (r: any) => !r.sinNotas && hasScore(r, "nota_global");
    const currentRated = seasonStats.filter((r) => isCurrentSeason(r.seasons) && isRated(r));
    const rated = currentRated.length ? currentRated : rows.filter(isRated);
    // The stored rating of the same row Player Database shows; with another season or competition chosen, that one's
    const main = pickScoreSeason(seasonStats.filter(isRated));
    const mainRow = main.row;
    const isMainView =
      selectedCompetition === "all" &&
      (!selectedSeasonName || selectedSeasonName === "all" || selectedSeasonName === mainRow?.seasons?.name);
    const scoreRow = isMainView ? mainRow : ratingRow(rows.filter(isRated));
    const overallScore = scoreRow?.nota_global != null ? Number(scoreRow.nota_global) : null;
    const worldScore = scoreRow?.ovr_world != null ? Number(scoreRow.ovr_world) : null;
    const availNote = competitionWeighted(rated, "nota_disponibilidad");

    let ratingSum = 0;
    let ratingMin = 0;
    for (const r of rows) {
      const m = Number(r.minutes_played) || 0;
      if (r.avgMatchRating != null && m > 0) {
        ratingSum += Number(r.avgMatchRating) * m;
        ratingMin += m;
      }
    }
    const avgRating = ratingMin > 0 ? ratingSum / ratingMin : overallScore != null ? overallScore / 10 : null;

    // "SEASON 25/26" under the score when it is last season's (SPEC_REPORTS §4.1)
    const scoreSeason = isMainView && main.lastSeason ? shortSeason(mainRow?.seasons?.name) : null;
    // Scoring v2: labels of the stored score; another season or club than her current one is always named
    const v = scoreRow?.v2;
    const scoreV2 = v
      ? {
          few: !!v.few, low: !!v.low, incomplete: !!v.incomplete, rank: v.rank as number | null, total: v.total as number, minutes: Number(scoreRow.minutes_played) || 0,
          from: v.current ? null : [[scoreRow.competitions?.name, scoreRow.seasons?.name].filter(Boolean).join(" "), scoreRow.teams?.name].filter(Boolean).join(" · "),
        }
      : null;
    return { matches, minutes, goals, assists, overallScore, worldScore, avgRating, availNote, scoreSeason, scoreV2 };
  }, [filteredHeaderRows, seasonStats, selectedCompetition, selectedSeasonName]);

  // This season's minutes, and why she is not playing
  const current = useMemo(() => {
    const rows = seasonStats.filter((r) => isCurrentSeason(r.seasons));
    const now = new Date();
    const y = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    // Her league's own name for it ("2026" in calendar-year leagues), else the European one
    const name = [...rows].sort((a, b) => (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0))
      .map((r) => r.seasons?.name).find((n) => /^\d{4}(\/\d{4})?$/.test(n || "")) || `${y}/${y + 1}`;
    return { name, minutes: rows.reduce((n, r) => n + (Number(r.minutes_played) || 0), 0) };
  }, [seasonStats]);
  const absence = useMemo(() => {
    const played = (data?.matchLog || []).find((m: any) => (Number(m.minutes) || 0) > 0);
    return absenceStatus({
      absence: data?.absence,
      injuries: data?.injuries || [],
      lastPlayed: played?.date || null,
      currentMinutes: current.minutes,
      // No data at all is not "no minutes"
      currentSeason: seasonStats.length ? shortSeason(current.name) : null,
    });
  }, [data, current, seasonStats.length]);

  // Header OVERALL = the STORED score (player_season_stats.ovr_league / ovr_world), the one Player Database lists, never
  // the one the radar works out live: both must always be the same number. Only "Try for me only" weights use the radar.
  const liveScores = !!posData?.customWeights;
  const shownLeague = liveScores ? posData?.ovrLeague ?? null : headerAgg.overallScore;
  const shownWorld = liveScores ? posData?.ovrWorld ?? null : headerAgg.worldScore;
  // Positional radar follows the League | World | Both switch (Both = League, as Positional Stats by default)
  const { scoreMode } = useScoreMode();
  const radarStats = useMemo(
    () =>
      scoreMode === "world"
        ? (posData?.stats || []).map((st) => ({
            ...st,
            leaguePercentile: st.worldPercentile ?? null,
            leagueAvgPercentile: st.worldMedianPercentile ?? 50,
          }))
        : posData?.stats || [],
    [posData, scoreMode]
  );

  // Block 7: Season Stats rows by competition
  const seasonTableRows: SeasonCompRow[] = useMemo(() => {
    const byComp = new Map<string, SeasonCompRow & { passW: number; passM: number; rtW: number; rtM: number }>();
    for (const s of seasonScopeRows) {
      const cid = s.competition_id || s.competitions?.name || s.id;
      const mins = Number(s.minutes_played) || 0;
      const prev = byComp.get(cid) || {
        id: `${cid}-${s.season_id}`,
        competitionId: cid,
        competitionName: s.competitions?.name || "Competition",
        competitionLogoUrl: s.competitions?.logo_url || null,
        apps: 0,
        starts: 0,
        goals: 0,
        assists: 0,
        xg: null,
        xgMinutes: 0,
        yellowCards: 0,
        passPct: null,
        minutes: 0,
        rating: null,
        passW: 0,
        passM: 0,
        rtW: 0,
        rtM: 0,
      };
      prev.apps += Number(s.matches_played) || 0;
      prev.starts += Number(s.starts) || 0;
      prev.goals += Number(s.goals) || 0;
      prev.assists += Number(s.assists) || 0;
      if (s.xg != null) {
        prev.xg = (prev.xg ?? 0) + Number(s.xg);
        prev.xgMinutes += Number(s.xgMinutes ?? mins) || 0;
      }
      prev.yellowCards += Number(s.yellowCards) || 0;
      prev.minutes += mins;
      if (s.passPct != null && mins > 0) {
        prev.passW += Number(s.passPct) * mins;
        prev.passM += mins;
      }
      if (s.avgMatchRating != null && mins > 0) {
        prev.rtW += Number(s.avgMatchRating) * mins;
        prev.rtM += mins;
      }
      byComp.set(cid, prev);
    }
    return Array.from(byComp.values()).map((r) => ({
      id: r.id,
      competitionId: r.competitionId,
      competitionName: r.competitionName,
      competitionLogoUrl: r.competitionLogoUrl,
      apps: r.apps,
      starts: r.starts,
      goals: r.goals,
      assists: r.assists,
      xg: r.xg != null ? Math.round(r.xg * 10) / 10 : null,
      xgMinutes: r.xgMinutes,
      yellowCards: r.yellowCards,
      passPct: r.passM > 0 ? Math.round(r.passW / r.passM) : null,
      minutes: r.minutes,
      rating: r.rtM > 0 ? r.rtW / r.rtM : null,
    }));
  }, [seasonScopeRows]);

  // Block 8: her club, for the career card
  const careerTeam = useMemo(
    () => ({ id: data?.player?.teamId || null, name: data?.player?.teamName || null }),
    [data?.player?.teamId, data?.player?.teamName]
  );

  if (isLoading) return <LoadingState message="Loading player profile and Supabase metrics..." />;
  if (error || !data?.player) {
    return (
      <ErrorState
        title="Player Not Found"
        message={error || "Profile unavailable"}
        onRetry={() => window.location.reload()}
      />
    );
  }

  const p = data.player;
  const nationalTeams = data.nationalTeams || [];
  const seniorNt = nationalTeams.find((nt: any) => !/U-?\d+/i.test(nt.team_name));
  const intlCaps = seniorNt
    ? seniorNt.caps ?? 0
    : nationalTeams.reduce((acc: number, n: any) => acc + (n.caps || 0), 0);
  const intlGoals = seniorNt
    ? seniorNt.goals ?? 0
    : nationalTeams.reduce((acc: number, n: any) => acc + (n.goals || 0), 0);

  const handleToggleWatchlist = async () => {
    setWatchlistBusy(true);
    try {
      const res = await fetch(`/api/players/${playerId}/watchlist`, {
        method: isInWatchlist ? "DELETE" : "POST",
        headers: { "x-user-org-id": currentClub.id },
      });
      if (res.ok) {
        const j = await res.json();
        setIsInWatchlist(Boolean(j.inWatchlist));
      }
    } finally {
      setWatchlistBusy(false);
    }
  };

  const seasonDisplayLabel =
    selectedSeasonName === "all" ? "All seasons" : selectedSeasonName || "Current";

  const renderBody = (mode: FitMode) => {
    const positionalBlock = (
      <PositionalStatsBlock
        playerId={playerId}
        playerName={p.matchName || p.name}
        shortCode={posData?.template?.shortCode || p.primaryPosition || "POS"}
        leagueName={posData?.competition?.name || p.leagueName || null}
        leagueCoef={posData?.competition?.coef ?? null}
        minMinutes={posData?.minMinutes ?? 450}
        earlySeason={posData?.earlySeason ?? false}
        scaleSourceLabel={posData?.scaleSourceLabel ?? null}
        stats={posData?.stats || []}
        metricMode={metricMode}
        loading={posLoading}
        onRetry={retryPos}
        poolWidened={posData?.poolWidened}
        poolLabel={posData?.poolLabel}
        compareMode={posCompareMode}
        onCompareModeChange={setPosCompareMode}
        lastSeasonLabel={prevSeasonInfo?.label ?? null}
        lastSeasonStats={prevStatsMap}
      />
    );
    const strengthsBlock = (
      <StrengthsWeaknessesBlock stats={posData?.stats || []} metricMode={metricMode} loading={posLoading} onRetry={retryPos} />
    );
    const similarBlock = (
      <SimilarPlayersBlock currentPlayerId={playerId} players={posData?.similarPlayers || []} loading={posLoading} onRetry={retryPos} onCompare={setComparePlayerId} />
    );
    const upcomingBlock = (
      <UpcomingMatchesBlock
        playerId={playerId}
        matches={data.upcomingMatches || []}
        defaultScoutName={user.name || "Scout"}
        onUpdated={() => setReloadKey((k) => k + 1)}
      />
    );
    const radarBlock = (
      <PositionalRadarBlock
        playerName={p.matchName || p.name}
        shortCode={posData?.template?.shortCode || p.primaryPosition || "POS"}
        leagueName={posData?.competition?.name || p.leagueName || null}
        stats={radarStats}
        comparePlayer={posData?.comparePlayer ? { ...posData.comparePlayer, percentiles: (scoreMode === "world" && posData.comparePlayer.worldPercentiles) || posData.comparePlayer.percentiles } : null}
        compareCandidates={posData?.compareCandidates || []}
        selectedCompareId={comparePlayerId}
        onSelectCompareId={setComparePlayerId}
        loading={posLoading}
        onRetry={retryPos}
        compareMode={posCompareMode}
        onCompareModeChange={setPosCompareMode}
        lastSeasonLabel={prevSeasonInfo?.label ?? null}
        lastSeasonScores={prevScoresMap}
        lastSeasonLeagueNote={prevSeasonInfo?.leagueChanged && prevSeasonInfo?.competitionName ? `${prevSeasonInfo.competitionName} scale` : null}
      />
    );
    const fullOnlyReports = (data.scoutingReports || []).filter(
      (r: any) => (!r.reportType || r.reportType === "full_scouting") && !r.spondaData?.starsOnly
    );
    const reportBlock = (
      <ScoutReportSummaryBlock
        reports={fullOnlyReports}
        matchReports={scouting?.matchReports || []}
        stars={scouting?.stars || null}
        onCreateReport={() => setReportOpen(true)}
      />
    );
    const historyBlock = <ScoutingHistoryBlock data={scouting?.history || null} loading={!scouting} />;
    const column1 = (
      <div className="flex flex-col gap-2.5 min-h-0">
        {positionalBlock}
        {strengthsBlock}
        {similarBlock}
        {upcomingBlock}
      </div>
    );
    const column2 = (
      <div className="flex flex-col gap-2.5 min-h-0">
        {radarBlock}
        {reportBlock}
        {historyBlock}
      </div>
    );

    const seasonBlock = (
      <SeasonStatsBlock
        seasonLabel={seasonDisplayLabel}
        rows={seasonTableRows}
        selectedCompetition={selectedCompetition}
        globalMetricMode={metricMode}
      />
    );
    const careerBlock = (
      <CareerStatsBlock
        seasonStats={seasonStats}
        history={data.careerHistory || null}
        playerName={p.matchName || p.name}
        currentTeam={careerTeam}
        nationalTeam={seniorNt ? { name: seniorNt.team_name, caps: intlCaps, goals: intlGoals } : null}
      />
    );
    const ratingBlock = <RatingEvolutionBlock matches={data.matchLog || []} selectedCompetition={selectedCompetition} />;
    const ntInjury = (
      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 min-h-0 ${mode === "portrait" ? "min-h-[170px]" : ""} ${mode === "landscape" ? "min-h-[150px]" : ""}`}>
        <NationalTeamBlock nationalTeams={nationalTeams} playerCountry={p.country} />
        <InjuryMedicalBlock
          injuries={data.injuries || []}
          availabilityNote={headerAgg.availNote}
          injured={!!absence?.injured}
          seasonLabel={seasonDisplayLabel}
        />
      </div>
    );

    const noMatchData = !posLoading && !posFailed && !posData?.available && (data.matchLog || []).length === 0;
    const tabs: { id: typeof activeTab; label: string }[] = [
      { id: "overview", label: "Overview" },
      { id: "stats", label: "Stats" },
      { id: "scouting", label: "Scouting" },
      { id: "career", label: "Career & medical" },
      { id: "matches", label: "Matches" },
    ];

    return (
      <>
        {/* BLOCK 1: Header */}
        <PlayerHeaderBlock
          player={p}
          overallScore={customWeights && posLoading ? null : shownLeague}
          worldScore={customWeights && posLoading ? null : shownWorld}
          leagueCoef={posData?.competition?.coef ?? null}
          scoreLeagueName={posData?.competition?.name ?? null}
          reliability={posLoading ? null : posData?.reliability ?? null}
          lowSample={!posLoading && !!posData?.lowSample}
          scoreBonus={posLoading ? null : posData?.bonusLeague || null}
          customWeights={!!posData?.customWeights}
          ratingTags={posLoading ? [] : posData?.tags || []}
          matchesCount={headerAgg.matches || null}
          minutesCount={headerAgg.minutes || null}
          goalsCount={headerAgg.goals}
          assistsCount={headerAgg.assists}
          avgRating={headerAgg.avgRating}
          scoreSeason={headerAgg.scoreSeason}
          scoreV2={headerAgg.scoreV2}
          breakdown={posLoading ? null : posData?.breakdown ?? null}
          absenceLine={
            <AbsenceLine
              playerId={playerId}
              status={absence}
              absence={data.absence || null}
              minutes={current.minutes}
              season={shortSeason(current.name)}
              onSaved={() => setReloadKey((k) => k + 1)}
            />
          }
          internationalCaps={intlCaps}
          internationalGoals={intlGoals}
          isInWatchlist={isInWatchlist}
          watchlistBusy={watchlistBusy}
          onEdit={() => setEditOpen(true)}
          onToggleWatchlist={handleToggleWatchlist}
          onCreateReport={() => setReportOpen(true)}
        />

        {/* Tab bar + Global Filters (SPEC v3.1 / DESIGN_MONO §7a) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule-strong)]">
          <div className="flex items-center gap-5 flex-wrap">
            {tabs.map((t) => {
              const on = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`font-mono text-[11.5px] uppercase tracking-[0.05em] py-2.5 border-b-2 transition-colors ${
                    on
                      ? "border-[var(--text)] text-[var(--text)] font-bold"
                      : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <div className="flex-1 min-w-[280px] pb-1.5">
            <GlobalFiltersBar
              competitions={availableCompetitions}
              selectedCompetition={selectedCompetition}
              onSelectCompetition={setSelectedCompetition}
              seasons={availableSeasons}
              currentSeason={current}
              selectedSeason={selectedSeasonName}
              onSelectSeason={setSelectedSeasonName}
              metricMode={metricMode}
              onChangeMetricMode={setMetricMode}
              updatedAt={data.latestUpdatedAt}
              sdUrl={p.sdUrl}
            />
          </div>
        </div>

        {/* OVERVIEW TAB (SPEC v3.5 ordered rows) */}
        {activeTab === "overview" && (
          <div className="flex flex-col gap-3.5">
            {/* Row 1: Season stats + Career teams */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
              {seasonBlock}
              {careerBlock}
            </div>

            {/* Row 2 & 3: Positional Stats · Radar · Similar + Rating Evolution · Verdict (or slim empty-data strip) */}
            {noMatchData ? (
              <>
                <div className="pn px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono text-[11.5px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    No match data for this player yet <span className="text-[var(--text-dim)]">· source: none</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href="/admin"
                      className="h-[30px] px-3 border border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-dim)] font-mono text-[11px] uppercase tracking-[0.04em] rounded-[2px] inline-flex items-center"
                    >
                      Request data
                    </a>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="h-[30px] px-3 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] rounded-[2px] inline-flex items-center"
                    >
                      + Match report
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
                  {reportBlock}
                  <NationalTeamBlock nationalTeams={nationalTeams} playerCountry={p.country} />
                  <InjuryMedicalBlock
                    injuries={data.injuries || []}
                    availabilityNote={headerAgg.availNote}
          injured={!!absence?.injured}
                    seasonLabel={seasonDisplayLabel}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
                  {positionalBlock}
                  {radarBlock}
                  {similarBlock}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
                  <div className="lg:col-span-2 flex flex-col [&>*]:flex-1">{ratingBlock}</div>
                  {reportBlock}
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
                  {strengthsBlock}
                  <NationalTeamBlock nationalTeams={nationalTeams} playerCountry={p.country} />
                  <InjuryMedicalBlock
                    injuries={data.injuries || []}
                    availabilityNote={headerAgg.availNote}
          injured={!!absence?.injured}
                    seasonLabel={seasonDisplayLabel}
                  />
                </div>
              </>
            )}

            {/* Row 5: Bottom row split (Upcoming matches | Market value) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
              {upcomingBlock}
              <MarketValueBlock
                marketValues={data.marketValues || []}
                valueEst={p.valueEst ?? null}
                currentClubName={p.teamName || null}
                currentClubId={p.teamId || null}
                currentClubBadge={p.badgeUrl || null}
                currentClubTier={p.teams?.tier || null}
                updatedAt={data.marketValueUpdatedAt || data.latestUpdatedAt || null}
              />
            </div>
          </div>
        )}

        {/* STATS TAB */}
        {activeTab === "stats" && (
          <div className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-stretch">
              {positionalBlock}
              {radarBlock}
              {strengthsBlock}
            </div>
            {seasonBlock}
          </div>
        )}

        {/* SCOUTING TAB */}
        {activeTab === "scouting" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
            {reportBlock}
            {historyBlock}
          </div>
        )}

        {/* CAREER & MEDICAL TAB */}
        {activeTab === "career" && (
          <div className="flex flex-col gap-3.5">
            {careerBlock}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
              <NationalTeamBlock nationalTeams={nationalTeams} playerCountry={p.country} />
              <InjuryMedicalBlock
                injuries={data.injuries || []}
                availabilityNote={headerAgg.availNote}
          injured={!!absence?.injured}
                seasonLabel={seasonDisplayLabel}
              />
            </div>
          </div>
        )}

        {/* MATCHES TAB */}
        {activeTab === "matches" && (
          <div className="flex flex-col gap-3.5">
            {ratingBlock}
            {upcomingBlock}
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {/* Modals */}
      <EditPlayerModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        player={p}
        scraped={data.scraped || p}
        translatePosition={translatePosition}
        onSaved={() => setReloadKey((k) => k + 1)}
      />

      <SpondaReportEditorModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        initialPlayer={{
          id: p.id,
          name: p.matchName || p.name,
          club: p.teamName,
          position: p.primaryPosition,
        }}
        currentUser={{
          name: user.name || "Scout",
          role: userRole,
          orgId: currentClub.id,
        }}
        onSave={async (payload) => {
          const res = await fetch("/api/reports", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-user-org-id": currentClub.id,
              "x-user-name": user.name || "Scout",
              "x-user-role": userRole,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            const errJson = await res.json();
            throw new Error(errJson.error || "Failed to save scouting report");
          }
          setReloadKey((k) => k + 1);
        }}
      />


      <div className="flex flex-col gap-4 w-full">
        {renderBody("landscape")}
      </div>
    </>
  );
}
