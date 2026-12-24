"use client";

import { scoreTie } from "@/lib/playerSort";
import React, { useEffect, useState, useMemo, useDeferredValue, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { EmptyState, LoadingState } from "@/components/ui/StatusStates";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Bandera } from "@/components/scouting/Bandera";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { Search, X, Check, ChevronDown } from "lucide-react";
import { notaClases } from "@/lib/notaColor";
import { SCORE_BANDS } from "@/lib/scorePalette";
import { ScoreModeSwitch } from "@/components/scouting/ScoreModeSwitch";
import { useScoreMode } from "@/context/ScoreModeContext";
import { normalizeSearchText } from "@/lib/textNormalize";
import { getPositionBadge } from "@/lib/positions";
import { OptaLogo } from "@/components/scouting/OptaLogo";
import { guessLeagueCountry, sortLeaguesByCountryAndTier } from "@/lib/leagueCountry";
import { leagueId, leagueMatches, normLeague, parseLeagueId, playerInLeagues } from "@/lib/leagueId";
import { fewMinutesLast } from "@/lib/sampleSize";
import { PlayerListHeader, PlayerListRow } from "@/components/players/PlayerListRow";
import { FilterPill, RangePopover, rangeLabel } from "@/components/players/FilterBar";
import Link from "next/link";
import { useAgencies } from "@/lib/agencies/useAgencies";
import { AgencyFilterPopover } from "@/components/agencies/AgencyFilterPopover";
import { FilterTick } from "@/components/players/FilterModal";
import { LeagueFilterModal, type LeagueOption } from "@/components/players/LeagueFilterModal";
import { ClubFilterModal, type ClubOption } from "@/components/players/ClubFilterModal";
import { ValuePopover, valueLabel } from "@/components/players/ValuePopover";
import { VALUE_LEGEND } from "@/components/value/ValueTags";
import { shownValue, type ValueFields } from "@/lib/valueDisplay";
import { PositionPopover, positionsLabel } from "@/components/players/PitchPositionPicker";
import {
  ContractPopover,
  EMPTY_MORE,
  LevelPopover,
  MorePopover,
  NationalityPopover,
  moreActiveCount,
  type MoreFilters,
} from "@/components/players/FilterPopovers";
import {
  EMPTY_CONTRACT,
  contractActive,
  contractFromParam,
  contractLabel,
  contractToParam,
  levelsLabel,
  matchesContract,
  matchesLevel,
  matchesNationality,
  type ContractFilter,
} from "@/lib/playerFilters";
import {
  PlayersResponse as PlayersResponseOf,
  PlayersWire,
  bumpPlayersVersion,
  fromWire,
  memoryPlayersCache,
  playersUrl,
  playersVersion,
  readPlayersCache,
  writePlayersCache,
} from "@/lib/playersList";

// Normaliza nombres de liga: minúsculas, apóstrofos tipográficos → rectos, espacios.
function dedupeLeagues<T extends { name: string; country?: string | null }>(arr: T[]): T[] {
  const seen = new Set<string>();
  return arr.filter((l) => { const k = `${normLeague(l.name)}|${(l.country || "").toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

interface PlayerRow extends ValueFields {
  id: string;
  name: string;
  matchName?: string;
  country?: string;
  photoUrl?: string;
  birthDate?: string | null;
  position: string;
  grupoDemarcacion: string;
  positionPending?: boolean;
  perfil?: string | null;
  shirtNumber?: number | string | null;
  height?: number;
  weight?: number;
  teamId?: string;
  teamName: string;
  badgeUrl?: string;
  leagueName?: string;
  leagueLogoUrl?: string;
  leagueCountry?: string | null;
  leagueTier?: string | null;
  /** v3.9 §2: league level L1–L5 (Administration › League tiers) */
  leagueLevel?: string | null;
  preferredFoot?: string | null;
  recentAssists?: number | null;
  /** International club competitions she played (Champions League...) */
  competitions?: string[];
  seasonName?: string | null;
  isCurrentSeason?: boolean;
  isAccumulated?: boolean;
  minutesPlayed?: number;
  goals?: number;
  matchesPlayed?: number;
  notaGlobal?: number | null;
  notaWorld?: number | null;
  leagueCoef?: number | null;
  /** Too few minutes/matches: per-90 rating shown with a warning and sorted after the rest */
  lowSample?: boolean;
  fewMinutes?: boolean;
  notaAtaque?: number | null;
  notaConstruccion?: number | null;
  notaDefensa?: number | null;
  notaBalonParado?: number | null;
  notaDisponibilidad?: number | null;
  notaFisico?: number | null;
  contractUntil?: string | null;
  recentSeason?: string | null;
  scoreSeason?: string | null;
  currentSeasonMinutes?: number | null;
  recentMatches?: number | null;
  recentMinutes?: number | null;
  recentGoals?: number | null;
  trend?: "up" | "neutral" | "down" | null;
  last5Ratings?: number[];
}

// Players list cache shared with Watchlists and The Lab (memory + IndexedDB): see lib/playersList
type PlayersResponse = PlayersResponseOf<PlayerRow>;

const PAGE_SIZE = 60;

function PlayersDirectoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Read initial states from URL search parameters, fallback to sessionStorage to remember filters across page visits
  const getSaved = (key: string) => {
    if (typeof window === "undefined") return null;
    // Opened from Insights › Bargains: the whole list of bargains, without the filters of the last visit
    if (searchParams.get("sortBy") === "bargain") return null;
    try {
      return sessionStorage.getItem(`players_filter_${key}`);
    } catch {
      return null;
    }
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedPositions, setSelectedPositions] = useState<string[]>([]);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [teamsModalOpen, setTeamsModalOpen] = useState(false);
  const [leaguesModalOpen, setLeaguesModalOpen] = useState(false);
  const [selectedLeagues, setSelectedLeagues] = useState<string[]>([]);
  // v3.9 §2: Level (replaces Division / Tier), Nationality, Contract, and the "+ Filter" extras
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [selectedNationalities, setSelectedNationalities] = useState<string[]>([]);
  const [contractFilter, setContractFilter] = useState<ContractFilter>(EMPTY_CONTRACT);
  const [assistsRange, setAssistsRange] = useState<[number, number]>(EMPTY_MORE.assists);
  const [heightRange, setHeightRange] = useState<[number, number]>(EMPTY_MORE.height);
  const [footFilter, setFootFilter] = useState<string[]>([]);
  // Agencies: who represents each player (organisation data, loaded apart from the players list)
  const { agencies, reps, repByPlayer, loading: agenciesLoading } = useAgencies();
  const [selectedAgencies, setSelectedAgencies] = useState<string[]>([]);
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [showAgency, setShowAgency] = useState(false);
  useEffect(() => {
    try {
      setShowAgency(localStorage.getItem("herscout:players-col-agency") === "1");
    } catch { }
  }, []);
  const toggleAgencyColumn = () => {
    const on = !showAgency;
    setShowAgency(on);
    try { localStorage.setItem("herscout:players-col-agency", on ? "1" : "0"); } catch { }
  };
  const [seasonFilter, setSeasonFilter] = useState("all");
  const [minRatingFilter, setMinRatingFilter] = useState<string>("all");
  // v3.9 §1C: League | World | Both (app-wide). The Min score filter works on the visible score; in Both, on the
  // one picked inside the filter.
  const { scoreMode } = useScoreMode();
  const [minRatingScope, setMinRatingScope] = useState<"league" | "world">("league");
  const minScope: "league" | "world" = scoreMode === "both" ? minRatingScope : scoreMode;
  const [minAge, setMinAge] = useState<number>(15);
  const [minValue, setMinValue] = useState<string>("");
  const [maxValue, setMaxValue] = useState<string>("");
  const [includeEst, setIncludeEst] = useState(true);
  const [bargainsOnly, setBargainsOnly] = useState(false);
  const [currentSeasonOnly, setCurrentSeasonOnly] = useState(false);
  const [minMinutes, setMinMinutes] = useState<string>("");
  const [maxMinutes, setMaxMinutes] = useState<string>("");
  const [minGoals, setMinGoals] = useState<string>("");
  const [maxGoals, setMaxGoals] = useState<string>("");
  const [maxAge, setMaxAge] = useState<number>(42);
  const [sortBy, setSortBy] = useState<string>("nota_global");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [allPlayers, setAllPlayers] = useState<PlayerRow[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const loadMoreRef = React.useRef<HTMLDivElement>(null);
  const [evaluatedPeriod, setEvaluatedPeriod] = useState<string>("TREND (LAST 3M)");
  const [availableTeams, setAvailableTeams] = useState<{ id: string; name: string; teamId?: string | null; badgeUrl?: string | null }[]>([]);
  const [availableLeagues, setAvailableLeagues] = useState<LeagueOption[]>([]);
  const [availableSeasons, setAvailableSeasons] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
const EDITABLE_POSITIONS = [
  { code: "GK", value: "Portero", label: "Goalkeeper" },
  { code: "RB", value: "Lateral Derecho", label: "Right-Back" },
  { code: "LB", value: "Lateral Izquierdo", label: "Left-Back" },
  { code: "RCB", value: "Central Derecho", label: "Right Centre-Back" },
  { code: "LCB", value: "Central Izquierdo", label: "Left Centre-Back" },
  { code: "CDM", value: "Mediocentro Defensivo", label: "Defensive Midfielder" },
  { code: "CM", value: "Mediocentro", label: "Central Midfielder" },
  { code: "CAM", value: "Mediapunta", label: "Attacking Midfielder" },
  { code: "RW", value: "Extremo Derecho", label: "Right Winger" },
  { code: "LW", value: "Extremo Izquierdo", label: "Left Winger" },
  { code: "ST", value: "Delantero", label: "Centre-Forward" },
] as const;

  const [posEditModal, setPosEditModal] = useState<{
    player: PlayerRow;
    currentPos: string;
    selectedPos: string;
    confirmStep: boolean;
    saving: boolean;
    error: string | null;
  } | null>(null);

  // Synchronize filter states whenever URL searchParams change
  useEffect(() => {
    const sTerm = searchParams.get("search") ?? getSaved("search") ?? "";
    setSearchTerm(sTerm);
    const pos = searchParams.get("position") ?? getSaved("position") ?? "all";
    setSelectedPositions(pos && pos !== "all" ? pos.split(",").map((x) => x.trim()).filter(Boolean) : []);
    const teams = searchParams.get("teams") || searchParams.get("team") || getSaved("teams");
    setSelectedTeams(teams && teams !== "all" ? teams.split(",").map((t) => t.trim()).filter(Boolean) : []);
    const leagues = searchParams.get("leagues") || searchParams.get("league") || getSaved("leagues");
    setSelectedLeagues(leagues && leagues !== "all" ? leagues.split(",").map((l) => l.trim()).filter(Boolean) : []);
    const sSeason = searchParams.get("season") ?? getSaved("season") ?? "all";
    setSeasonFilter(sSeason);
    const sMinR = searchParams.get("minRating") ?? getSaved("minRating") ?? "all";
    setMinRatingFilter(sMinR);
    const splitList = (v: string | null) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
    setSelectedLevels(splitList(searchParams.get("levels") ?? getSaved("levels")));
    setSelectedNationalities(splitList(searchParams.get("nat") ?? getSaved("nat")));
    setSelectedAgencies(splitList(searchParams.get("agency") ?? getSaved("agency")));
    setSelectedAgents(splitList(searchParams.get("agent") ?? getSaved("agent")));
    setContractFilter(contractFromParam(searchParams.get("contract") ?? getSaved("contract")));
    setMinValue(searchParams.get("minValue") ?? getSaved("minValue") ?? "");
    setMaxValue(searchParams.get("maxValue") ?? getSaved("maxValue") ?? "");
    setIncludeEst((searchParams.get("est") ?? getSaved("est")) !== "0");
    setBargainsOnly((searchParams.get("bargain") ?? getSaved("bargain")) === "1");
    const pMinAge = searchParams.get("minAge") || getSaved("minAge");
    const pMaxAge = searchParams.get("maxAge") || getSaved("maxAge");
    setMinAge(pMinAge ? Number(pMinAge) : 15);
    setMaxAge(pMaxAge ? Number(pMaxAge) : 42);
    setSortBy(searchParams.get("sortBy") ?? getSaved("sortBy") ?? "nota_global");
    setSortOrder((searchParams.get("order") as "asc" | "desc") ?? (getSaved("order") as "asc" | "desc") ?? "desc");
  }, [searchParams]);

  // Update browser URL query string and persist in sessionStorage
  const updateUrlParams = (newParams: Record<string, string>) => {
    const params = new URLSearchParams(window.location.search);
    Object.entries(newParams).forEach(([k, v]) => {
      if (!v || v === "all" || (k === "sortBy" && v === "nota_global") || (k === "order" && v === "desc")) {
        params.delete(k);
        try { sessionStorage.removeItem(`players_filter_${k}`); } catch { }
      } else {
        params.set(k, v);
        try { sessionStorage.setItem(`players_filter_${k}`, v); } catch { }
      }
    });
    const qs = params.toString();
    const newPath = qs ? `/players?${qs}` : "/players";
    // Only when it changes: Next.js drops a navigation in progress when the URL is rewritten
    if (newPath !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, "", newPath);
    }
  };

  const applyResponse = (json: PlayersResponse) => {
    setAllPlayers(json.players || []);
    if (json.evaluatedPeriod) {
      setEvaluatedPeriod(json.evaluatedPeriod);
    }
    if (json.filters) {
      if (json.filters.teamsDetailed?.length) {
        setAvailableTeams(
          json.filters.teamsDetailed.map((t: any) => ({
            id: t.name,
            name: t.name,
            teamId: t.teamId,
            badgeUrl: t.badgeUrl,
            leagueName: t.leagueName || null,
          }))
        );
      } else if (json.filters.teams?.length) {
        setAvailableTeams(json.filters.teams.map((t: string) => ({ id: t, name: t, leagueName: null })));
      }

      if (json.filters.leaguesDetailed?.length) {
        const mapped = json.filters.leaguesDetailed.map((l: any) => ({
          id: l.id || l.name,
          name: l.name,
          logoUrl: l.logoUrl,
          country: l.country || guessLeagueCountry(l.name),
          level: l.level || null,
          source: l.source || null,
        }));
        setAvailableLeagues(sortLeaguesByCountryAndTier(dedupeLeagues(mapped)));
      } else if (json.filters.leagues?.length) {
        const mapped = json.filters.leagues.map((l: string) => ({
          id: l,
          name: l,
          country: guessLeagueCountry(l),
        }));
        setAvailableLeagues(sortLeaguesByCountryAndTier(dedupeLeagues(mapped)));
      }

      if (json.filters.seasons?.length) setAvailableSeasons(json.filters.seasons);
    }
  };

  // Fetch the full dataset once per season. Every other filter/sort runs client-side.
  // Cached data (memory/IndexedDB) is shown instantly and refreshed in the background.
  useEffect(() => {
    let cancelled = false;
    const rawMem = memoryPlayersCache.get(seasonFilter);
    const mem = rawMem && rawMem.v === playersVersion() ? rawMem.data : null;
    if (mem) {
      applyResponse(mem);
      setIsLoading(false);
    } else {
      setAllPlayers([]);
      setIsLoading(true);
    }

    (async () => {
      try {
        const cached = mem || (await readPlayersCache(seasonFilter));
        if (cancelled) return;
        if (cached && !mem) {
          applyResponse(cached);
          setIsLoading(false);
        }
        // Without a cached list, ask first for 60 profiles to paint the table right away
        const fullP = fetch(playersUrl(seasonFilter));
        if (!cached) {
          const quickRes = await fetch(playersUrl(seasonFilter, "&limit=60"));
          if (quickRes.ok) {
            const quick = fromWire((await quickRes.json()) as PlayersWire);
            if (!cancelled) {
              applyResponse(quick);
              setIsLoading(false);
            }
          }
        }
        const res = await fullP;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const wire = (await res.json()) as PlayersWire;
        if (cancelled) return;
        const decoded = fromWire(wire);
        writePlayersCache(seasonFilter, wire, decoded);
        applyResponse(decoded);
      } catch (err) {
        console.error("Failed to fetch players:", err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonFilter]);

  // Keep URL + sessionStorage in sync with filters (debounced, no network)
  useEffect(() => {
    const timer = setTimeout(() => {
      updateUrlParams({
        search: searchTerm,
        position: selectedPositions.length > 0 ? selectedPositions.join(",") : "all",
        teams: selectedTeams.join(","),
        leagues: selectedLeagues.join(","),
        season: seasonFilter,
        minRating: minScope === "league" ? minRatingFilter : "all",
        minAge: minAge > 15 ? String(minAge) : "",
        maxAge: maxAge < 42 ? String(maxAge) : "",
        levels: selectedLevels.join(","),
        nat: selectedNationalities.join(","),
        contract: contractToParam(contractFilter),
        agency: selectedAgencies.join(","),
        agent: selectedAgents.join(","),
        minValue,
        maxValue,
        est: includeEst ? "" : "0",
        bargain: bargainsOnly ? "1" : "",
        sortBy,
        order: sortOrder,
      });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, selectedPositions, selectedTeams, selectedLeagues, seasonFilter, minRatingFilter, minScope, minAge, maxAge, selectedLevels, selectedNationalities, contractFilter, selectedAgencies, selectedAgents, minValue, maxValue, includeEst, bargainsOnly, sortBy, sortOrder]);

  const deferredSearch = useDeferredValue(searchTerm);

  // Client-side filtering + sorting (same semantics as the API)
  const players = useMemo(() => {
    const now = Date.now();
    let list = allPlayers;

    const s = normalizeSearchText(deferredSearch);
    if (s) {
      // v3.9 §2: player, club or league (accent- and special-character-insensitive)
      list = list.filter(
        (p) =>
          (p.name && normalizeSearchText(p.name).includes(s)) ||
          (p.matchName && normalizeSearchText(p.matchName).includes(s)) ||
          (p.teamName && normalizeSearchText(p.teamName).includes(s)) ||
          (p.leagueName && normalizeSearchText(p.leagueName).includes(s))
      );
    }

    if (selectedPositions.length > 0) {
      const wanted = selectedPositions.map((x) => x.toLowerCase());
      list = list.filter((p) => {
        const pos = (p.position || "").toLowerCase();
        const grp = (p.grupoDemarcacion || "").toLowerCase();
        return wanted.some((w) => pos === w || pos.includes(w) || grp.includes(w));
      });
    }

    if (selectedTeams.length > 0) {
      const teams = selectedTeams.map((t) => t.toLowerCase());
      list = list.filter((p) => teams.includes((p.teamName || "").toLowerCase()));
    }

    if (selectedLeagues.length > 0) {
      // Current league (name + country) or an international competition she played (Champions League...)
      list = list.filter((p) => playerInLeagues(selectedLeagues, p.leagueName, p.leagueCountry, p.competitions));
    }

    if (selectedLevels.length > 0) list = list.filter((p) => matchesLevel(p.leagueLevel, selectedLevels));
    if (selectedNationalities.length > 0) list = list.filter((p) => matchesNationality(p.country, selectedNationalities));
    if (contractActive(contractFilter)) list = list.filter((p) => matchesContract(p.contractUntil, contractFilter, now));
    // Agency or agent: a player of any of the chosen ones (none while the agencies are loading)
    if (selectedAgencies.length > 0 || selectedAgents.length > 0) {
      list = list.filter((p) => {
        const r = repByPlayer.get(p.id);
        return !!r && (selectedAgencies.includes(r.agency.id) || (!!r.agent && selectedAgents.includes(r.agent.id)));
      });
    }
    if (footFilter.length > 0) list = list.filter((p) => !!p.preferredFoot && footFilter.includes(p.preferredFoot.toLowerCase()));
    const [hLo, hHi] = heightRange;
    if (hLo > EMPTY_MORE.height[0] || hHi < EMPTY_MORE.height[1]) {
      list = list.filter((p) => {
        if (!p.height) return false;
        return (hLo <= EMPTY_MORE.height[0] || p.height >= hLo) && (hHi >= EMPTY_MORE.height[1] || p.height <= hHi);
      });
    }
    const [aLo, aHi] = assistsRange;
    if (aLo > EMPTY_MORE.assists[0] || aHi < EMPTY_MORE.assists[1]) {
      list = list.filter((p) => {
        const a = p.recentAssists ?? 0;
        return a >= aLo && (aHi >= EMPTY_MORE.assists[1] || a <= aHi);
      });
    }

    const minA = minAge > 15 ? minAge : null;
    const maxA = maxAge < 42 ? maxAge : null;
    if (minA != null || maxA != null) {
      list = list.filter((p) => {
        if (!p.birthDate) return false;
        const age = Math.floor((now - new Date(p.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000));
        if (minA != null && age < minA) return false;
        if (maxA != null && age > maxA) return false;
        return true;
      });
    }

    if (minRatingFilter !== "all") {
      const minR = Number(minRatingFilter);
      if (!isNaN(minR)) list = list.filter((p) => ((minScope === "world" ? p.notaWorld : p.notaGlobal) ?? -1) >= minR);
    }
    if (currentSeasonOnly) {
      list = list.filter((p) => !p.scoreSeason && p.notaGlobal != null);
    }

    const fieldMap: Record<string, keyof PlayerRow> = {
      nota_global: "notaGlobal",
      nota_world: "notaWorld",
      nota_ataque: "notaAtaque",
      nota_construccion: "notaConstruccion",
      nota_defensa: "notaDefensa",
      nota_balon_parado: "notaBalonParado",
      nota_disponibilidad: "notaDisponibilidad",
      nota_fisico: "notaFisico",
      recent_matches: "recentMatches",
      recent_minutes: "recentMinutes",
      recent_goals: "recentGoals",
    };
    if (bargainsOnly) list = list.filter((p) => !!p.bargain);
    // On the value shown (Soccerdonna, or the estimate if included); without one she is not in any range
    if (minValue !== "" || maxValue !== "" || !includeEst) {
      list = list.filter((p) => {
        const { value, source } = shownValue(p);
        if (!value || (!includeEst && source === "EST")) return false;
        return (minValue === "" || value >= Number(minValue)) && (maxValue === "" || value <= Number(maxValue));
      });
    }
    if (minMinutes !== "" || maxMinutes !== "" || minGoals !== "" || maxGoals !== "") {
      list = list.filter((p) => {
        if (minMinutes !== "" && (p.recentMinutes ?? p.minutesPlayed ?? 0) < Number(minMinutes)) return false;
        if (maxMinutes !== "" && (p.recentMinutes ?? p.minutesPlayed ?? 0) > Number(maxMinutes)) return false;
        if (minGoals !== "" && (p.recentGoals ?? p.goals ?? 0) < Number(minGoals)) return false;
        if (maxGoals !== "" && (p.recentGoals ?? p.goals ?? 0) > Number(maxGoals)) return false;
        return true;
      });
    }
    const sorted = list === allPlayers ? list.slice() : list;
    if (sortBy === "contract") {
      // desc = longest contract first; players without a contract date always last
      sorted.sort((a, b) => {
        const va = a.contractUntil ? Date.parse(a.contractUntil) : null;
        const vb = b.contractUntil ? Date.parse(b.contractUntil) : null;
        if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
        return sortOrder === "asc" ? va - vb : vb - va;
      });
    } else if (sortBy === "age") {
      sorted.sort((a, b) => {
        const va = a.birthDate ? new Date(a.birthDate).getTime() : null;
        const vb = b.birthDate ? new Date(b.birthDate).getTime() : null;
        if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
        return sortOrder === "desc" ? va - vb : vb - va;
      });
    } else if (sortBy === "market_value" || sortBy === "bargain") {
      // "bargain" = performance ÷ market value (Insights › Bargains)
      const of = (p: PlayerRow) => (sortBy === "bargain" ? p.bargain ?? null : shownValue(p).value);
      sorted.sort((a, b) => {
        const va = of(a);
        const vb = of(b);
        if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
        return sortOrder === "asc" ? va - vb : vb - va;
      });
    } else {
      const field = fieldMap[sortBy] || "notaGlobal";
      const byRating = sortBy.startsWith("nota_") && sortBy !== "nota_fisico";
      sorted.sort((a, b) => {
        if (byRating) {
          const ls = fewMinutesLast(a, b);
          if (ls) return ls;
        }
        const va = a[field] as number | null | undefined;
        const vb = b[field] as number | null | undefined;
        if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
        if (va === vb) return scoreTie(a, b, sortBy, sortOrder);
        return sortOrder === "asc" ? va - vb : vb - va;
      });
    }
    return sorted;
  }, [allPlayers, deferredSearch, selectedPositions, selectedTeams, selectedLeagues, selectedLevels, selectedNationalities, contractFilter, selectedAgencies, selectedAgents, repByPlayer, footFilter, heightRange, assistsRange, minAge, maxAge, minRatingFilter, minScope, minValue, maxValue, includeEst, bargainsOnly, minMinutes, maxMinutes, minGoals, maxGoals, sortBy, sortOrder]);

  // Clubs of the Club filter, each with the league most of its players are in
  const clubOptions = useMemo<ClubOption[]>(() => {
    const clubs = new Map<string, { row: PlayerRow; leagues: Map<string, { n: number; row: PlayerRow }> }>();
    for (const p of allPlayers) {
      if (!p.teamName || p.teamName === "Without club") continue;
      const c = clubs.get(p.teamName) || clubs.set(p.teamName, { row: p, leagues: new Map() }).get(p.teamName)!;
      if (!c.row.badgeUrl && p.badgeUrl) c.row = p;
      if (!p.leagueName) continue;
      const k = leagueId(p.leagueName, p.leagueCountry);
      const l = c.leagues.get(k) || c.leagues.set(k, { n: 0, row: p }).get(k)!;
      l.n++;
    }
    return Array.from(clubs.entries()).map(([name, { row, leagues }]) => {
      const main = Array.from(leagues.values()).sort((a, b) => b.n - a.n)[0]?.row;
      return {
        id: name,
        name,
        teamId: row.teamId,
        badgeUrl: row.badgeUrl,
        leagueName: main?.leagueName || null,
        leagueLevel: main?.leagueLevel || null,
        inLeagues: selectedLeagues.some((id) => Array.from(leagues.values()).some((l) => leagueMatches(id, l.row.leagueName, l.row.leagueCountry))),
      };
    });
  }, [selectedLeagues, allPlayers]);

  // Players per league (its tooltip) and in the chosen ones (footer of the League filter)
  const leagueCounts = useMemo(() => {
    const raw = new Map<string, number>();
    const add = (k: string) => raw.set(k, (raw.get(k) || 0) + 1);
    for (const p of allPlayers) {
      if (p.leagueName) add(leagueId(p.leagueName, p.leagueCountry));
      p.competitions?.forEach(add);
    }
    return raw;
  }, [allPlayers]);
  const inSelectedLeagues = useMemo(
    () => (selectedLeagues.length ? allPlayers.filter((p) => playerInLeagues(selectedLeagues, p.leagueName, p.leagueCountry, p.competitions)).length : allPlayers.length),
    [allPlayers, selectedLeagues]
  );

  // Progressive rendering: reset window on filter change, grow on scroll
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [players]);

  const visiblePlayers = useMemo(() => players.slice(0, visibleCount), [players, visibleCount]);
  const hasMore = visibleCount < players.length;

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setVisibleCount((c) => c + PAGE_SIZE * 2);
      },
      { rootMargin: "800px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, visiblePlayers.length]);

  const handleSort = (colKey: string) => {
    if (sortBy === colKey) {
      setSortOrder(sortOrder === "desc" ? "asc" : "desc");
    } else {
      setSortBy(colKey);
      setSortOrder("desc");
    }
  };

  // v3.9 §2: "+ Filter" popover value (min score, goals, assists, height, foot) and its Apply
  const moreValue: MoreFilters = {
    minScore: minRatingFilter,
    goals: [minGoals === "" ? 0 : Number(minGoals), maxGoals === "" ? EMPTY_MORE.goals[1] : Number(maxGoals)],
    assists: assistsRange,
    height: heightRange,
    foot: footFilter,
  };
  const applyMore = (m: MoreFilters) => {
    setMinRatingFilter(m.minScore);
    setMinGoals(m.goals[0] > 0 ? String(m.goals[0]) : "");
    setMaxGoals(m.goals[1] < EMPTY_MORE.goals[1] ? String(m.goals[1]) : "");
    setAssistsRange(m.assists);
    setHeightRange(m.height);
    setFootFilter(m.foot);
  };
  const nationalityOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of allPlayers) if (p.country) counts.set(p.country, (counts.get(p.country) || 0) + 1);
    return Array.from(counts, ([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
  }, [allPlayers]);
  const agencyOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of reps) for (const k of [r.agencyId, r.agentId]) if (k) n.set(k, (n.get(k) || 0) + 1);
    return {
      agencies: agencies.map((a) => ({ id: a.id, name: a.name, count: n.get(a.id) || 0 })),
      agents: agencies.flatMap((a) => a.agents.map((g) => ({ id: g.id, name: g.name, note: a.name === g.name ? undefined : a.name, count: n.get(g.id) || 0 }))),
    };
  }, [agencies, reps]);
  const pickedLabel = (ids: string[], options: { id: string; name: string }[], many: string) =>
    !ids.length ? "Any" : ids.length === 1 ? options.find((o) => o.id === ids[0])?.name || (agenciesLoading ? "…" : "1 selected") : `${ids.length} ${many}`;
  const sortLabel: Record<string, string> = {
    nota_global: "League score",
    nota_world: "World score",
    market_value: "Value",
    bargain: "Bargain ratio",
    contract: "Contract",
    age: "Age",
    recent_matches: "Matches",
    recent_minutes: "Minutes",
    recent_goals: "Goals",
  };

  const resetAllFilters = () => {
    try {
      ["search", "position", "teams", "leagues", "season", "minRating", "minAge", "maxAge", "levels", "nat", "contract", "agency", "agent", "minValue", "maxValue", "est", "bargain", "sortBy", "order"].forEach((k) => {
        sessionStorage.removeItem(`players_filter_${k}`);
      });
    } catch { }
    setSearchTerm("");
    setSelectedPositions([]);
    setSelectedTeams([]);
    setSelectedLeagues([]);
    setSelectedLevels([]);
    setSelectedNationalities([]);
    setContractFilter(EMPTY_CONTRACT);
    setSelectedAgencies([]);
    setSelectedAgents([]);
    setAssistsRange(EMPTY_MORE.assists);
    setHeightRange(EMPTY_MORE.height);
    setFootFilter([]);
    setMinValue("");
    setMaxValue("");
    setIncludeEst(true);
    setBargainsOnly(false);
    setMinMinutes("");
    setMaxMinutes("");
    setMinGoals("");
    setMaxGoals("");
    setSeasonFilter("all");
    setMinRatingFilter("all");
    setMinAge(15);
    setMaxAge(42);
    setSortBy("nota_global");
    setSortOrder("desc");
    updateUrlParams({
      search: "",
      position: "all",
      teams: "",
      leagues: "",
      season: "all",
      minRating: "all",
      minAge: "",
      maxAge: "",
      levels: "",
      nat: "",
      contract: "",
      agency: "",
      agent: "",
      minValue: "",
      maxValue: "",
      est: "",
      bargain: "",
      sortBy: "nota_global",
      order: "desc",
    });
  };

  const activeFiltersCount =
    (selectedPositions.length > 0 ? 1 : 0) +
    (selectedTeams.length > 0 ? 1 : 0) +
    (selectedLeagues.length > 0 ? 1 : 0) +
    (selectedLevels.length > 0 ? 1 : 0) +
    (selectedNationalities.length > 0 ? 1 : 0) +
    (contractActive(contractFilter) ? 1 : 0) +
    (selectedAgencies.length > 0 ? 1 : 0) +
    (selectedAgents.length > 0 ? 1 : 0) +
    (seasonFilter !== "all" ? 1 : 0) +
    (minAge > 15 || maxAge < 42 ? 1 : 0) +
    (minValue !== "" || maxValue !== "" || !includeEst ? 1 : 0) +
    (bargainsOnly ? 1 : 0) +
    (minMinutes !== "" || maxMinutes !== "" ? 1 : 0) +
    moreActiveCount(moreValue) +
    (searchTerm.trim() ? 1 : 0);

  const getScoreBadge = (score: number | null | undefined, isGeneral: boolean = false) => {
    if (score === null || score === undefined) {
      return <span className="text-muted-foreground/40 font-mono text-xs">—</span>;
    }
    const val = Math.round(score);
    const colorClass = `${notaClases(val).badge} ${isGeneral ? "font-black" : "font-bold"}`;

    return (
      <span className={`inline-flex items-center justify-center min-w-[32px] px-2 py-0.5 rounded-md text-xs border tabular-nums font-mono ${colorClass}`}>
        {val}
      </span>
    );
  };

  const getPositionPill = (posName: string) => {
    const badge = getPositionBadge(posName);

    let colorClasses = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
    if (badge.category === "GK") {
      colorClasses = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
    } else if (badge.category === "DEF") {
      colorClasses = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
    } else if (badge.category === "MID") {
      colorClasses = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
    } else if (badge.category === "ATT") {
      colorClasses = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
    }

    return (
      <span
        title={badge.fullEn}
        className={`inline-flex items-center justify-center min-w-[46px] px-2 py-0.5 rounded text-[11px] font-bold font-mono tracking-wider border uppercase shadow-sm cursor-help ${colorClasses}`}
      >
        {badge.code}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-3 border-b border-[var(--rule-strong)] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">
              Player Database
            </h1>
            <span className="font-mono text-[11px] uppercase tracking-[0.06em] px-2 py-0.5 border border-[var(--rule-strong)] text-[var(--text-muted)]">
              OPTA · VERIFIED
            </span>
          </div>
          <p className="page-subtitle mt-2">
            Searchable registry of professional women&apos;s football profiles ranked by advanced performance ratings.
          </p>
        </div>
        <div className="flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.04em]">
          <ScoreModeSwitch className="mr-3" />
          <span className="text-[var(--text-muted)]">Scoring</span>
          {SCORE_BANDS.map((b) => (
            <span key={b.label} style={{ color: b.color }} className="font-bold">
              {b.label}
            </span>
          ))}
          <Link href="/players/agencies" className="ml-3 inline-flex h-[34px] items-center rounded-[2px] border border-[var(--rule-strong)] px-3 text-[var(--text)] hover:border-[#5A5A57]">
            Agencies →
          </Link>
        </div>
      </div>

      <div className="space-y-4">
        {/* v3.9 §2: filter bar above the list (the left panel is gone) */}
        <div className="relative z-30 flex flex-wrap items-center gap-2 px-3 py-2.5 min-h-[58px] border border-[var(--rule)] bg-[var(--panel)]">
          <div className="flex items-center gap-2 h-[36px] w-[300px] max-w-full px-2.5 border border-[var(--rule-strong)] rounded-[2px] focus-within:border-[#5A5A57]">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search player, club or league…"
              aria-label="Search player, club or league"
              className="w-full bg-transparent text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {searchTerm && (
              <button type="button" onClick={() => setSearchTerm("")} aria-label="Clear search" className="text-[var(--text-muted)] hover:text-[var(--text)]">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <FilterPill
            label="Position"
            value={positionsLabel(selectedPositions)}
            active={selectedPositions.length > 0}
            popoverWidth={360}
            popover={(close) => <PositionPopover value={selectedPositions} onApply={setSelectedPositions} close={close} />}
          />
          <FilterPill
            label="Level"
            value={levelsLabel(selectedLevels)}
            active={selectedLevels.length > 0}
            popoverWidth={260}
            popover={(close) => <LevelPopover value={selectedLevels} onApply={setSelectedLevels} close={close} />}
          />
          <FilterPill
            label="League"
            value={
              selectedLeagues.length === 0
                ? "All"
                : selectedLeagues.length === 1
                  ? availableLeagues.find((l) => l.id === selectedLeagues[0])?.name || parseLeagueId(selectedLeagues[0]).name
                  : `${selectedLeagues.length} leagues`
            }
            active={selectedLeagues.length > 0}
            onClick={() => setLeaguesModalOpen(true)}
          />
          <FilterPill
            label="Club"
            value={selectedTeams.length === 0 ? "Any" : selectedTeams.length === 1 ? selectedTeams[0] : `${selectedTeams.length} clubs`}
            active={selectedTeams.length > 0}
            onClick={() => setTeamsModalOpen(true)}
          />
          <FilterPill
            label="Nationality"
            value={
              selectedNationalities.length === 0 ? (
                "Any"
              ) : selectedNationalities.length === 1 ? (
                <>
                  <Bandera country={selectedNationalities[0]} size="xs" className="shrink-0" />
                  {selectedNationalities[0]}
                </>
              ) : (
                `${selectedNationalities.length} countries`
              )
            }
            active={selectedNationalities.length > 0}
            popoverWidth={300}
            popover={(close) => (
              <NationalityPopover options={nationalityOptions} value={selectedNationalities} onApply={setSelectedNationalities} close={close} />
            )}
          />
          <FilterPill
            label="Contract"
            value={contractLabel(contractFilter)}
            active={contractActive(contractFilter)}
            popoverWidth={330}
            popover={(close) => <ContractPopover value={contractFilter} onApply={setContractFilter} close={close} />}
          />
          <FilterPill
            label="Agency"
            value={pickedLabel(selectedAgencies, agencyOptions.agencies, "agencies")}
            active={selectedAgencies.length > 0}
            popoverWidth={320}
            popover={(close) => (
              <AgencyFilterPopover options={agencyOptions.agencies} value={selectedAgencies} placeholder="Search agency…" empty="No agencies yet. Add them from a player's profile." onApply={setSelectedAgencies} close={close} />
            )}
          />
          <FilterPill
            label="Agent"
            value={pickedLabel(selectedAgents, agencyOptions.agents, "agents")}
            active={selectedAgents.length > 0}
            popoverWidth={320}
            popover={(close) => (
              <AgencyFilterPopover options={agencyOptions.agents} value={selectedAgents} placeholder="Search agent or agency…" empty="No agents yet." onApply={setSelectedAgents} close={close} />
            )}
          />
          <FilterPill
            label="Age"
            value={rangeLabel(minAge, maxAge, 15, 42)}
            active={minAge > 15 || maxAge < 42}
            popoverWidth={300}
            popover={(close) => (
              <RangePopover
                title="Age"
                min={15}
                max={42}
                lo={minAge}
                hi={maxAge}
                close={close}
                onApply={(lo, hi) => {
                  setMinAge(lo);
                  setMaxAge(hi);
                }}
              />
            )}
          />
          <FilterPill
            label="Value"
            value={valueLabel(minValue, maxValue, includeEst)}
            active={minValue !== "" || maxValue !== "" || !includeEst}
            popoverWidth={320}
            popover={(close) => (
              <ValuePopover
                min={minValue}
                max={maxValue}
                includeEst={includeEst}
                close={close}
                onApply={(lo, hi, est) => {
                  setMinValue(lo);
                  setMaxValue(hi);
                  setIncludeEst(est);
                }}
              />
            )}
          />
          <button
            type="button"
            aria-pressed={bargainsOnly}
            onClick={() => setBargainsOnly(!bargainsOnly)}
            title="Players who perform like others worth much more"
            className={`inline-flex h-[34px] items-center gap-2 whitespace-nowrap rounded-full border px-3 text-[13px] text-[var(--text)] ${bargainsOnly ? "border-[var(--paper)]" : "border-[var(--rule-strong)] hover:border-[#5A5A57]"}`}
          >
            <FilterTick on={bargainsOnly} />
            Bargains only
          </button>
          <button
            type="button"
            aria-pressed={currentSeasonOnly}
            onClick={() => setCurrentSeasonOnly(!currentSeasonOnly)}
            title="Hide players whose score is last season's (under 350 minutes this season)"
            className={`inline-flex h-[34px] items-center gap-2 whitespace-nowrap rounded-full border px-3 text-[13px] text-[var(--text)] cursor-pointer ${currentSeasonOnly ? "border-[var(--paper)]" : "border-[var(--rule-strong)] hover:border-[#5A5A57]"}`}
          >
            <FilterTick on={currentSeasonOnly} />
            Current season only
          </button>
          <FilterPill
            label="Min."
            value={rangeLabel(Number(minMinutes || 0), maxMinutes === "" ? 3500 : Number(maxMinutes), 0, 3500, (v) => `${v}'`, "Any")}
            active={minMinutes !== "" || maxMinutes !== ""}
            popoverWidth={300}
            popover={(close) => (
              <RangePopover
                title="Minutes played · last season"
                min={0}
                max={3500}
                step={90}
                lo={Number(minMinutes || 0)}
                hi={maxMinutes === "" ? 3500 : Number(maxMinutes)}
                format={(v) => `${v}'`}
                close={close}
                onApply={(lo, hi) => {
                  setMinMinutes(lo > 0 ? String(lo) : "");
                  setMaxMinutes(hi < 3500 ? String(hi) : "");
                }}
              />
            )}
          />
          <FilterPill
            dashed={moreActiveCount(moreValue) === 0}
            value={moreActiveCount(moreValue) === 0 ? "+ Filter" : `+ Filter · ${moreActiveCount(moreValue)}`}
            active={moreActiveCount(moreValue) > 0}
            popoverWidth={340}
            popover={(close) => (
              <MorePopover
                value={moreValue}
                onApply={applyMore}
                close={close}
                scoreScope={{ value: minScope, fixed: scoreMode !== "both" }}
                onScoreScope={setMinRatingScope}
              />
            )}
          />
          <button
            type="button"
            onClick={resetAllFilters}
            disabled={activeFiltersCount === 0}
            className="ml-auto font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 disabled:hover:text-[var(--text-muted)]"
          >
            Reset{activeFiltersCount > 0 ? ` · ${activeFiltersCount}` : ""}
          </button>
        </div>

        {/* Data Table */}
        <div className="min-w-0">
          <Card className="bg-[var(--panel)] border border-[var(--rule)] rounded-none shadow-none overflow-hidden relative z-10">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--rule)]">
              <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text)]">Results</span>
              <span className="font-mono text-[11px] uppercase px-2 py-0.5 border border-[var(--rule-strong)] text-[var(--text-muted)] tabular-nums">
                {players.length.toLocaleString("en-GB")} of {allPlayers.length.toLocaleString("en-GB")}
              </span>
              <span className="hidden font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)] lg:inline">{VALUE_LEGEND}</span>
              <button
                type="button"
                aria-pressed={showAgency}
                onClick={toggleAgencyColumn}
                className="ml-auto inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <FilterTick on={showAgency} />
                Agency column
              </button>
              <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Sorted by {sortLabel[sortBy] || "score"} {sortOrder === "desc" ? "↓" : "↑"}
              </span>
            </div>

            {/* Selected Assigned Filters Bar (Badges con Escudos y Banderas) */}
            {(selectedTeams.length > 0 || selectedLeagues.length > 0) && (
              <div className="px-4 py-2 border-b border-[var(--rule)] flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] font-semibold text-muted-foreground">Active filters:</span>

                {/* Assigned Teams Pills */}
                {selectedTeams.map((teamName) => {
                  const teamInfo = availableTeams.find((t) => t.name.toLowerCase() === teamName.toLowerCase());
                  return (
                    <span
                      key={teamName}
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full border border-[var(--rule-strong)] bg-[var(--ink)] text-[var(--text)] text-xs hover:border-[#5A5A57] transition-colors"
                    >
                      <EscudoEquipo
                        teamId={teamInfo?.teamId}
                        badgeUrl={teamInfo?.badgeUrl}
                        name={teamName}
                        size={16}
                        className="shrink-0"
                      />
                      <span className="font-medium truncate max-w-[150px]">{teamName}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedTeams(selectedTeams.filter((t) => t.toLowerCase() !== teamName.toLowerCase()))}
                        className="text-[var(--text-muted)] hover:text-[var(--text)] rounded-full p-0.5 hover:bg-white/10 transition-colors"
                        title={`Remove ${teamName}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}

                {/* Assigned Leagues Pills */}
                {selectedLeagues.map((leagueKey) => {
                  const leagueInfo = availableLeagues.find((l) => l.id === leagueKey);
                  const leagueName = leagueInfo?.name || parseLeagueId(leagueKey).name;
                  const country = leagueInfo?.country || parseLeagueId(leagueKey).country || guessLeagueCountry(leagueName);
                  return (
                    <span
                      key={leagueKey}
                      className="inline-flex items-center gap-1.5 pl-2 pr-2 py-1 rounded-full border border-[var(--rule-strong)] bg-[var(--ink)] text-[var(--text)] text-xs hover:border-[#5A5A57] transition-colors"
                    >
                      {country ? (
                        <Bandera country={country} size="xs" className="shrink-0" />
                      ) : (
                        <span className="text-[10px]">🏆</span>
                      )}
                      <span className="font-medium truncate max-w-[160px]">{leagueName}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLeagues(selectedLeagues.filter((l) => l !== leagueKey))}
                        className="text-[var(--text-muted)] hover:text-[var(--text)] rounded-full p-0.5 hover:bg-white/10 transition-colors"
                        title={`Remove ${leagueName}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedTeams([]);
                    setSelectedLeagues([]);
                  }}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] ml-1 transition-colors underline"
                >
                  Clear all
                </button>
              </div>
            )}
            <CardContent className="p-0 overflow-x-auto">
              {isLoading && allPlayers.length === 0 ? (
                <LoadingState message="Loading player database and metrics..." />
              ) : players.length === 0 ? (
                <EmptyState
                  title="No players found"
                  description="Try adjusting your search criteria, club, position, or rating filter."
                  actionLabel="Clear all filters"
                  onAction={resetAllFilters}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <PlayerListHeader showAgency={showAgency} scoreMode={scoreMode} sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
                  </TableHeader>
                  <TableBody className="divide-y divide-[var(--rule)]">
                    {visiblePlayers.map((player) => (
                      <PlayerListRow
                        key={player.id}
                        player={player}
                        agency={showAgency ? repByPlayer.get(player.id)?.agency ?? null : undefined}
                        scoreMode={scoreMode}
                        onEditPosition={(pl) => {
                          const posCode = getPositionBadge(pl.position).code;
                          const matched =
                            EDITABLE_POSITIONS.find(
                              (o) => o.value.toLowerCase() === (pl.position || "").toLowerCase() || o.code === posCode
                            )?.value || pl.position || "Mediocentro";
                          setPosEditModal({ player: pl, currentPos: matched, selectedPos: matched, confirmStep: false, saving: false, error: null });
                        }}
                      />
                    ))}
                  </TableBody>
                </Table>
              )}
              {!isLoading && hasMore && (
                <div ref={loadMoreRef} className="py-4 text-center text-[11px] text-muted-foreground">
                  Showing {visiblePlayers.length} of {players.length}…
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      {leaguesModalOpen && (
        <LeagueFilterModal
          leagues={availableLeagues}
          value={selectedLeagues}
          onChange={setSelectedLeagues}
          onClose={() => setLeaguesModalOpen(false)}
          countOf={leagueCounts}
          total={inSelectedLeagues}
        />
      )}
      {teamsModalOpen && (
        <ClubFilterModal clubs={clubOptions} leagueCount={selectedLeagues.length} value={selectedTeams} onChange={setSelectedTeams} onClose={() => setTeamsModalOpen(false)} />
      )}

      {/* Custom Modal: Edit Player Position + Confirmation */}
      {posEditModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !posEditModal.saving && setPosEditModal(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#121211] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Change Position</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {posEditModal.player.matchName || posEditModal.player.name}
                </p>
              </div>
              <button
                type="button"
                disabled={posEditModal.saving}
                onClick={() => setPosEditModal(null)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!posEditModal.confirmStep ? (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {EDITABLE_POSITIONS.map((opt) => {
                    const active = posEditModal.selectedPos === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setPosEditModal((prev) =>
                            prev ? { ...prev, selectedPos: opt.value, error: null } : null
                          )
                        }
                        className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                          active
                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                            : "bg-black/30 border-white/10 text-slate-300 hover:border-white/30 hover:text-white"
                        }`}
                      >
                        <div className="font-mono text-xs font-bold">{opt.code}</div>
                        <div className="text-[10px] text-slate-400 truncate">{opt.label}</div>
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="ghost" size="sm" onClick={() => setPosEditModal(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={posEditModal.selectedPos === posEditModal.currentPos}
                    onClick={() =>
                      setPosEditModal((prev) => (prev ? { ...prev, confirmStep: true } : null))
                    }
                  >
                    Continue
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-3.5 text-xs text-slate-200 leading-relaxed">
                  Are you sure you want to change{" "}
                  <span className="font-bold text-white">
                    {posEditModal.player.matchName || posEditModal.player.name}
                  </span>
                  &apos;s position from{" "}
                  <span className="font-mono font-bold text-slate-300">
                    {getPositionBadge(posEditModal.currentPos).code}
                  </span>{" "}
                  to{" "}
                  <span className="font-mono font-bold text-emerald-300">
                    {getPositionBadge(posEditModal.selectedPos).code}
                  </span>
                  ? The position is saved now and kept on future data updates. Her rating is recalculated against players in that position in the next automatic data update (daily); until then she is marked as pending.
                </div>
                {posEditModal.error && (
                  <p className="text-xs text-red-400">{posEditModal.error}</p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={posEditModal.saving}
                    onClick={() =>
                      setPosEditModal((prev) => (prev ? { ...prev, confirmStep: false } : null))
                    }
                  >
                    Back
                  </Button>
                  <Button
                    size="sm"
                    disabled={posEditModal.saving}
                    onClick={async () => {
                      setPosEditModal((prev) => (prev ? { ...prev, saving: true, error: null } : null));
                      try {
                        const res = await fetch(`/api/players/${posEditModal.player.id}/position`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ position: posEditModal.selectedPos }),
                        });
                        const j = await res.json();
                        if (!res.ok || j.error) throw new Error(j.error || "Failed to update position");
                        bumpPlayersVersion();
                        setAllPlayers((prev) =>
                          prev.map((p) =>
                            p.id === posEditModal.player.id
                              ? {
                                  ...p,
                                  position: j.position,
                                  grupoDemarcacion: j.grupoDemarcacion,
                                  positionPending: true,
                                }
                              : p
                          )
                        );
                        setPosEditModal(null);
                      } catch (err: any) {
                        setPosEditModal((prev) =>
                          prev ? { ...prev, saving: false, error: err?.message || "Failed to save" } : null
                        );
                      }
                    }}
                  >
                    {posEditModal.saving ? "Saving..." : "Confirm change"}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlayersDirectoryPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading player database..." />}>
      <PlayersDirectoryContent />
    </Suspense>
  );
}
