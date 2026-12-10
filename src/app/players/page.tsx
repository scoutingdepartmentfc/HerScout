"use client";

import { AddToWatchlistButton } from "@/components/watchlist/AddToWatchlist";
import React, { useEffect, useState, useMemo, useDeferredValue, Suspense } from "react";
import Link from "next/link";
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
import { SCORE_BANDS, scoreColor } from "@/lib/scorePalette";
import { ScoreModeSwitch } from "@/components/scouting/ScoreModeSwitch";
import { useScoreMode } from "@/context/ScoreModeContext";
import { scoreTooltip } from "@/lib/worldScoring";
import { getPositionBadge } from "@/lib/positions";
import { OptaLogo } from "@/components/scouting/OptaLogo";
import { guessLeagueCountry, sortLeaguesByCountryAndTier } from "@/lib/leagueCountry";
import { leagueId, leagueMatches, normLeague, parseLeagueId, playerInLeagues } from "@/lib/leagueId";
import { LOW_SAMPLE_LABEL, lowSampleLast } from "@/lib/sampleSize";
import { FilterPill, RangePopover, rangeLabel } from "@/components/players/FilterBar";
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

interface PlayerRow {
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
  notaAtaque?: number | null;
  notaConstruccion?: number | null;
  notaDefensa?: number | null;
  notaBalonParado?: number | null;
  notaDisponibilidad?: number | null;
  notaFisico?: number | null;
  marketValue?: number | null;
  contractUntil?: string | null;
  recentSeason?: string | null;
  recentMatches?: number | null;
  recentMinutes?: number | null;
  recentGoals?: number | null;
  trend?: "up" | "neutral" | "down" | null;
  last5Ratings?: number[];
}

function FormBars({ ratings }: { ratings?: number[] }) {
  if (!ratings || ratings.length === 0) return <span className="text-[var(--text-dim)] font-mono text-xs">—</span>;
  return (
    <div
      className="inline-flex items-end justify-center gap-[3px] h-[22px] px-1"
      title={`Last ${ratings.length} matches: ${ratings.map((r) => r.toFixed(1)).join(" · ")}`}
    >
      {ratings.map((r, i) => {
        const h = Math.max(4, Math.min(22, Math.round(((r - 3) / 7) * 18 + 4)));
        return (
          <span
            key={i}
            style={{ height: `${h}px`, backgroundColor: scoreColor(r, 10) }}
            className="w-[5px] transition-all"
            title={r.toFixed(1)}
          />
        );
      })}
    </div>
  );
}

function fmtMarketValue(v?: number | null) {
  if (!v) return "—";
  return v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(2)}m` : `€${Math.round(v / 1000)}k`;
}

/** Contract expiry per DESIGN_MONO §5: red #D21F12 ONLY when <= 12 months or expired. */
function ContractCell({ until }: { until?: string | null }) {
  if (!until) return <span className="text-[var(--text-dim)]">—</span>;
  const end = new Date(until);
  if (isNaN(end.getTime())) return <span className="text-[var(--text-dim)]">—</span>;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((end.getTime() - today.getTime()) / 86_400_000);
  const isAlert = days <= 365;
  const color = isAlert ? "text-[#D21F12] font-bold" : "text-[var(--text-muted)]";
  return (
    <div className="leading-tight">
      <div className="font-mono text-xs text-[var(--text)]">{end.toLocaleDateString("en-GB")}</div>
      <div className={`font-mono text-[10px] uppercase ${color}`} title={days >= 0 ? `${days.toLocaleString("en-GB")} days left` : undefined}>
        {days < 0 ? "Expired" : days < 31 ? `${days} d left` : `${Math.floor(days / 30.44)} m left`}
      </div>
    </div>
  );
}

function MultiSelectDropdown<T extends { id: string; name: string; badgeUrl?: string | null; country?: string | null; teamId?: string | null }>({
  label,
  options,
  selectedIds,
  onChange,
  placeholder = "Select...",
  renderIcon,
}: {
  label: string;
  options: T[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  renderIcon?: (item: T) => React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = React.useMemo(() => {
    if (!search.trim()) return options;
    const s = search.toLowerCase();
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(s) ||
        (o.country && o.country.toLowerCase().includes(s))
    );
  }, [options, search]);

  // Si las opciones tienen país definido (como las ligas), agruparlas ordenadas por país
  const groupedByCountry = React.useMemo(() => {
    const hasAnyCountry = options.some((o) => !!o.country);
    if (!hasAnyCountry) return null;

    const groups: { country: string; items: T[] }[] = [];
    const map = new Map<string, T[]>();

    for (const opt of filteredOptions) {
      const c = opt.country || "Other Competitions";
      if (!map.has(c)) {
        const list: T[] = [];
        map.set(c, list);
        groups.push({ country: c, items: list });
      }
      map.get(c)!.push(opt);
    }
    return groups;
  }, [options, filteredOptions]);

  const toggleOption = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const toggleCountryGroup = (items: T[]) => {
    const ids = items.map((x) => x.id);
    const allSelected = ids.every((id) => selectedIds.includes(id));
    if (allSelected) {
      onChange(selectedIds.filter((id) => !ids.includes(id)));
    } else {
      const next = new Set([...selectedIds, ...ids]);
      onChange(Array.from(next));
    }
  };

  const clearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange([]);
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider block mb-1">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full h-9 px-3 rounded-lg border border-white/10 bg-navy-950/90 text-xs flex items-center justify-between gap-2 hover:border-emerald-500/50 hover:bg-navy-900 transition-all text-left shadow-sm"
      >
        <div className="flex items-center gap-1.5 truncate">
          {selectedIds.length === 0 ? (
            <span className="text-muted-foreground">{placeholder}</span>
          ) : (
            <span className="font-semibold text-emerald-400">
              {selectedIds.length === 1 ? (options.find((o) => o.id === selectedIds[0])?.name ?? parseLeagueId(selectedIds[0]).name) : `${selectedIds.length} selected`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {selectedIds.length > 0 && (
            <span
              role="button"
              tabIndex={0}
              onClick={clearAll}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") clearAll(e as any);
              }}
              className="p-1 rounded-full hover:bg-white/20 text-muted-foreground hover:text-white transition-colors"
              title="Clear filter"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
        </div>
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-72 rounded-xl border border-white/15 bg-[#0a1224]/95 backdrop-blur-xl shadow-2xl z-50 flex flex-col overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150">
          <div className="p-2.5 border-b border-white/10 bg-navy-950/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-navy-900/90 text-xs text-white border border-white/10 focus:outline-none focus:border-emerald-500 placeholder:text-muted-foreground/60 transition-colors"
                autoFocus
              />
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
            {filteredOptions.length === 0 ? (
              <div className="py-5 text-center text-xs text-muted-foreground">
                No results found
              </div>
            ) : groupedByCountry ? (
              groupedByCountry.map((grp) => {
                const groupIds = grp.items.map((x) => x.id);
                const countSelected = groupIds.filter((id) => selectedIds.includes(id)).length;
                const isAllSelected = countSelected === groupIds.length;
                const isPartiallySelected = countSelected > 0 && !isAllSelected;

                return (
                  <div key={grp.country} className="rounded-lg bg-white/[0.02] border border-white/5 overflow-hidden">
                    {/* Cabecera del país con bandera y selección rápida */}
                    <div className="flex items-center justify-between px-2.5 py-1.5 bg-white/[0.04] border-b border-white/5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {grp.country === "International" ? (
                          <span className="text-[11px] leading-none">🌍</span>
                        ) : (
                          grp.country !== "Other Competitions" && <Bandera country={grp.country} size="xs" />
                        )}
                        <span className="text-[11px] font-bold text-slate-200 tracking-wide uppercase truncate">
                          {grp.country}
                        </span>
                        <span className="text-[10px] text-slate-500 tabular-nums">({grp.items.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCountryGroup(grp.items)}
                        className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 transition-colors px-1"
                        title={isAllSelected ? "Deselect country" : "Select all in country"}
                      >
                        {isAllSelected ? "Deselect" : isPartiallySelected ? `${countSelected}/${groupIds.length}` : "All"}
                      </button>
                    </div>

                    {/* Ligas de este país (ordenadas por importancia) */}
                    <div className="p-1 space-y-0.5">
                      {grp.items.map((opt) => {
                        const isSelected = selectedIds.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleOption(opt.id)}
                            className={`w-full py-1.5 px-2 rounded-md flex items-center justify-between text-left text-xs transition-colors ${isSelected
                              ? "bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/30"
                              : "text-slate-300 hover:bg-white/5 border border-transparent"
                              }`}
                          >
                            <span className="truncate pr-2">{opt.name}</span>
                            <div
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${isSelected
                                ? "bg-emerald-500 border-emerald-400 text-gray-950 font-black"
                                : "border-white/20 bg-navy-950"
                                }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selectedIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleOption(opt.id)}
                    className={`w-full py-2 px-2.5 rounded-lg flex items-center justify-between text-left text-xs transition-colors ${isSelected
                      ? "bg-emerald-500/15 text-emerald-300 font-semibold border border-emerald-500/30"
                      : "text-slate-300 hover:bg-white/5 border border-transparent"
                      }`}
                  >
                    <div className="flex items-center gap-2.5 truncate pr-2">
                      {renderIcon && renderIcon(opt)}
                      <span className="truncate">{opt.name}</span>
                    </div>
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${isSelected
                        ? "bg-emerald-500 border-emerald-400 text-gray-950 font-black"
                        : "border-white/20 bg-navy-950"
                        }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {selectedIds.length > 0 && (
            <div className="p-2 border-t border-white/10 bg-navy-950/90 flex justify-between items-center text-[11px] px-3">
              <span className="text-muted-foreground">{selectedIds.length} selected</span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors"
              >
                Deselect all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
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
  const [teamModalSearch, setTeamModalSearch] = useState("");
  const [leaguesModalOpen, setLeaguesModalOpen] = useState(false);
  const [leagueModalSearch, setLeagueModalSearch] = useState("");
  const [selectedLeagues, setSelectedLeagues] = useState<string[]>([]);
  // v3.9 §2: Level (replaces Division / Tier), Nationality, Contract, and the "+ Filter" extras
  const [selectedLevels, setSelectedLevels] = useState<string[]>([]);
  const [selectedNationalities, setSelectedNationalities] = useState<string[]>([]);
  const [contractFilter, setContractFilter] = useState<ContractFilter>(EMPTY_CONTRACT);
  const [assistsRange, setAssistsRange] = useState<[number, number]>(EMPTY_MORE.assists);
  const [heightRange, setHeightRange] = useState<[number, number]>(EMPTY_MORE.height);
  const [footFilter, setFootFilter] = useState<string[]>([]);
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
  const [availableLeagues, setAvailableLeagues] = useState<{ id: string; name: string; logoUrl?: string | null; country?: string | null }[]>([]);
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
    setContractFilter(contractFromParam(searchParams.get("contract") ?? getSaved("contract")));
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
    window.history.replaceState(null, "", newPath);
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
        sortBy,
        order: sortOrder,
      });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, selectedPositions, selectedTeams, selectedLeagues, seasonFilter, minRatingFilter, minScope, minAge, maxAge, selectedLevels, selectedNationalities, contractFilter, sortBy, sortOrder]);

  const deferredSearch = useDeferredValue(searchTerm);

  // Client-side filtering + sorting (same semantics as the API)
  const players = useMemo(() => {
    const now = Date.now();
    let list = allPlayers;

    const s = deferredSearch.trim().toLowerCase();
    if (s) {
      // v3.9 §2: player, club or league
      list = list.filter(
        (p) =>
          (p.name && p.name.toLowerCase().includes(s)) ||
          (p.matchName && p.matchName.toLowerCase().includes(s)) ||
          (p.teamName && p.teamName.toLowerCase().includes(s)) ||
          (p.leagueName && p.leagueName.toLowerCase().includes(s))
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
      if (!isNaN(minR)) list = list.filter((p) => ((minScope === "world" ? p.notaWorld : p.notaGlobal) || 0) >= minR);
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
      market_value: "marketValue",
      recent_matches: "recentMatches",
      recent_minutes: "recentMinutes",
      recent_goals: "recentGoals",
    };
    if (minValue !== "" || maxValue !== "" || minMinutes !== "" || maxMinutes !== "" || minGoals !== "" || maxGoals !== "") {
      list = list.filter((p) => {
        if (minValue !== "" && (p.marketValue || 0) < Number(minValue)) return false;
        if (maxValue !== "" && (p.marketValue || 0) > Number(maxValue)) return false;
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
    } else {
      const field = fieldMap[sortBy] || "notaGlobal";
      const byRating = sortBy.startsWith("nota_") && sortBy !== "nota_fisico";
      sorted.sort((a, b) => {
        if (byRating) {
          const ls = lowSampleLast(a, b);
          if (ls) return ls;
        }
        const va = a[field] as number | null | undefined;
        const vb = b[field] as number | null | undefined;
        if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
        return sortOrder === "asc" ? va - vb : vb - va;
      });
    }
    return sorted;
  }, [allPlayers, deferredSearch, selectedPositions, selectedTeams, selectedLeagues, selectedLevels, selectedNationalities, contractFilter, footFilter, heightRange, assistsRange, minAge, maxAge, minRatingFilter, minScope, minValue, maxValue, minMinutes, maxMinutes, minGoals, maxGoals, sortBy, sortOrder]);

  // Dynamically adapt available teams based on selected leagues, and available leagues based on selected teams
  const filteredAvailableTeams = useMemo(() => {
    const byName = new Map<string, { id: string; name: string; teamId?: string; badgeUrl?: string | null }>();
    allPlayers.forEach((p) => {
      if (!p.teamName || p.teamName === "Without club") return;
      if (selectedLeagues.length > 0 && !selectedLeagues.some((id) => leagueMatches(id, p.leagueName, p.leagueCountry))) return;
      if (!byName.has(p.teamName)) {
        byName.set(p.teamName, {
          id: p.teamName,
          name: p.teamName,
          teamId: p.teamId,
          badgeUrl: p.badgeUrl,
        });
      }
    });
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [selectedLeagues, allPlayers]);

  const filteredAvailableLeagues = useMemo(() => {
    if (selectedTeams.length === 0) return availableLeagues;
    const teamsNorm = selectedTeams.map((t) => t.toLowerCase());

    // Find the primary league belonging to the selected teams
    const leaguesOfSelectedTeams = new Set<string>();

    // Map each team in availableTeams to its league
    const teamToLeague = new Map<string, string>();
    availableTeams.forEach((t) => {
      if ((t as any).leagueName) {
        teamToLeague.set(t.name.toLowerCase(), (t as any).leagueName);
      }
    });

    // Check player distribution for teams without explicit leagueName
    const teamLeagueCounts = new Map<string, Map<string, number>>();
    allPlayers.forEach((p) => {
      if (!p.teamName || !p.leagueName) return;
      const tKey = p.teamName.toLowerCase();
      let m = teamLeagueCounts.get(tKey);
      if (!m) {
        m = new Map<string, number>();
        teamLeagueCounts.set(tKey, m);
      }
      const lKey = leagueId(p.leagueName, p.leagueCountry);
      m.set(lKey, (m.get(lKey) || 0) + 1);
    });

    teamsNorm.forEach((tKey) => {
      let l = teamToLeague.get(tKey);
      if (!l) {
        const m = teamLeagueCounts.get(tKey);
        if (m && m.size > 0) {
          let maxCount = -1;
          m.forEach((count, league) => {
            if (count > maxCount) {
              maxCount = count;
              l = league;
            }
          });
        }
      }
      if (l) leaguesOfSelectedTeams.add(l);
    });

    const keys = Array.from(leaguesOfSelectedTeams);
    return availableLeagues.filter((l) => keys.some((k) => leagueMatches(k, l.name, l.country)));
  }, [availableLeagues, selectedTeams, availableTeams, allPlayers]);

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
  const fmtEuro = (v: number) => (v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(1)}m` : `€${Math.round(v / 1000)}k`);
  const sortLabel: Record<string, string> = {
    nota_global: "League score",
    nota_world: "World score",
    market_value: "Value",
    contract: "Contract",
    age: "Age",
    recent_matches: "Matches",
    recent_minutes: "Minutes",
    recent_goals: "Goals",
  };

  const resetAllFilters = () => {
    try {
      ["search", "position", "teams", "leagues", "season", "minRating", "minAge", "maxAge", "levels", "nat", "contract", "sortBy", "order"].forEach((k) => {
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
    setAssistsRange(EMPTY_MORE.assists);
    setHeightRange(EMPTY_MORE.height);
    setFootFilter([]);
    setMinValue("");
    setMaxValue("");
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
    (seasonFilter !== "all" ? 1 : 0) +
    (minAge > 15 || maxAge < 42 ? 1 : 0) +
    (minValue !== "" || maxValue !== "" ? 1 : 0) +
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

    let colorClasses = "bg-slate-800/80 text-slate-300 border-slate-700/60";
    if (badge.category === "GK") {
      colorClasses = "bg-amber-950/40 text-amber-300 border-amber-800/50";
    } else if (badge.category === "DEF") {
      colorClasses = "bg-blue-950/40 text-blue-300 border-blue-800/50";
    } else if (badge.category === "MID") {
      colorClasses = "bg-emerald-950/40 text-emerald-300 border-emerald-800/50";
    } else if (badge.category === "ATT") {
      colorClasses = "bg-rose-950/40 text-rose-300 border-rose-800/50";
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
                  ? filteredAvailableLeagues.find((l) => l.id === selectedLeagues[0])?.name || selectedLeagues[0]
                  : `${selectedLeagues.length} leagues`
            }
            active={selectedLeagues.length > 0}
            onClick={() => { setLeagueModalSearch(""); setLeaguesModalOpen(true); }}
          />
          <FilterPill
            label="Club"
            value={selectedTeams.length === 0 ? "Any" : selectedTeams.length === 1 ? selectedTeams[0] : `${selectedTeams.length} clubs`}
            active={selectedTeams.length > 0}
            onClick={() => { setTeamModalSearch(""); setTeamsModalOpen(true); }}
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
            value={rangeLabel(Number(minValue || 0), maxValue === "" ? 2_000_000 : Number(maxValue), 0, 2_000_000, fmtEuro, "Any")}
            active={minValue !== "" || maxValue !== ""}
            popoverWidth={300}
            popover={(close) => (
              <RangePopover
                title="Market value"
                min={0}
                max={2_000_000}
                step={50_000}
                lo={Number(minValue || 0)}
                hi={maxValue === "" ? 2_000_000 : Number(maxValue)}
                format={fmtEuro}
                close={close}
                onApply={(lo, hi) => {
                  setMinValue(lo > 0 ? String(lo) : "");
                  setMaxValue(hi < 2_000_000 ? String(hi) : "");
                }}
              />
            )}
          />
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
              <span className="ml-auto font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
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
                      className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-full bg-navy-900 border border-white/15 text-white text-xs shadow-sm hover:border-rose-500/40 transition-colors"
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
                        className="text-slate-400 hover:text-white rounded-full p-0.5 hover:bg-white/10 transition-colors"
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
                      className="inline-flex items-center gap-1.5 pl-2 pr-2 py-1 rounded-full bg-navy-900 border border-white/15 text-white text-xs shadow-sm hover:border-rose-500/40 transition-colors"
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
                        className="text-slate-400 hover:text-white rounded-full p-0.5 hover:bg-white/10 transition-colors"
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
                  className="text-[11px] text-muted-foreground hover:text-rose-400 ml-1 transition-colors underline"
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
                    <TableRow className="border-b border-[var(--rule-strong)] bg-transparent font-mono text-[11px] uppercase tracking-[0.04em]">
                      <TableHead className="font-normal text-[var(--text-muted)]">Player</TableHead>
                      <TableHead className="text-center font-normal text-[var(--text-muted)] select-none whitespace-nowrap px-2" title="Performance trend over the last 3 months">
                        LAST 3M
                      </TableHead>
                      <TableHead
                        onClick={() => handleSort("age")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "age" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Sort by Age"
                      >
                        Age {sortBy === "age" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead className="font-normal text-[var(--text-muted)] text-center">POS</TableHead>
                      <TableHead className="font-normal text-[var(--text-muted)]">Club</TableHead>
                      {(scoreMode === "both" ? (["nota_global", "nota_world"] as const) : ([scoreMode === "world" ? "nota_world" : "nota_global"] as const)).map((k) => (
                        <TableHead
                          key={k}
                          onClick={() => handleSort(k)}
                          className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === k ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                          title={k === "nota_world" ? "World score: same stats, adjusted by league strength" : "League score: positional percentiles inside her league"}
                        >
                          {scoreMode === "both" ? (k === "nota_world" ? "WLD" : "LGE") : `OVR · ${k === "nota_world" ? "World" : "League"}`} {sortBy === k && (sortOrder === "desc" ? "↓" : "↑")}
                        </TableHead>
                      ))}
                      <TableHead
                        onClick={() => handleSort("market_value")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "market_value" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Sort by Market value"
                      >
                        Value {sortBy === "market_value" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead
                        onClick={() => handleSort("contract")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "contract" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Sort by Contract expiry (days left)"
                      >
                        Contract {sortBy === "contract" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead
                        onClick={() => handleSort("recent_matches")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "recent_matches" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Matches played in the most recent season"
                      >
                        MP {sortBy === "recent_matches" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead
                        onClick={() => handleSort("recent_minutes")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "recent_minutes" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Minutes played in the most recent season"
                      >
                        Min {sortBy === "recent_minutes" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead
                        onClick={() => handleSort("recent_goals")}
                        className={`cursor-pointer text-center font-normal select-none whitespace-nowrap ${sortBy === "recent_goals" ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                        title="Goals in the most recent season"
                      >
                        Goals {sortBy === "recent_goals" && (sortOrder === "desc" ? "↓" : "↑")}
                      </TableHead>
                      <TableHead
                        className="text-center font-normal text-[var(--text-muted)] select-none whitespace-nowrap"
                        title="Last 5 match ratings"
                      >
                        Form
                      </TableHead>
                      <TableHead className="text-right font-normal text-[var(--text-muted)]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-[var(--rule)]">
                    {visiblePlayers.map((player) => {
                      const posCode = getPositionBadge(player.position).code;
                      const initial = (player.matchName || player.name || "?").slice(0, 1).toUpperCase();
                      return (
                      <TableRow key={player.id} className="group h-[60px] hover:bg-[var(--hi)]/60 transition-colors">
                        <TableCell className="py-2 pl-2 pr-2">
                          <Link href={`/players/${player.id}`} className="flex items-center gap-3 group">
                            <div className="relative w-[42px] h-[42px] rounded-full bg-[var(--panel)] border border-[#3A3A38] flex items-center justify-center overflow-hidden shrink-0">
                              {player.photoUrl ? (
                                <img
                                  src={player.photoUrl}
                                  alt={player.name}
                                  className="w-full h-full object-cover object-top mono-photo"
                                  loading="lazy"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display = "none";
                                  }}
                                />
                              ) : (
                                <span className="font-mono text-[13px] font-bold text-[var(--text-dim)]">{initial}</span>
                              )}
                            </div>
                            <div className="py-0.5 min-w-0">
                              <span
                                className="block text-[13.5px] font-semibold uppercase tracking-[0.02em] leading-tight text-[var(--text)] group-hover:underline whitespace-nowrap truncate max-w-[155px]"
                                title={player.name !== player.matchName ? player.name : undefined}
                              >
                                {player.matchName || player.name}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1">
                                <Bandera country={player.country} size="xs" className="shrink-0" />
                                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)] whitespace-nowrap truncate max-w-[150px]">
                                  {player.country || "—"}
                                </span>
                              </div>
                            </div>
                          </Link>
                        </TableCell>

                        {/* Last 3M monochrome arrow */}
                        <TableCell className="text-center whitespace-nowrap px-2 font-mono text-[12px]">
                          {player.trend === "up" && <span className="text-[var(--text)]" title="Ascending trend">▲</span>}
                          {player.trend === "neutral" && <span className="text-[var(--text-muted)]" title="Steady">→</span>}
                          {player.trend === "down" && <span className="text-[var(--text-muted)]" title="Descending">▼</span>}
                          {player.trend == null && <span className="text-[var(--text-dim)]">—</span>}
                        </TableCell>

                        {/* Age Column */}
                        <TableCell className="text-center whitespace-nowrap">
                          {player.birthDate ? (
                            <span className="font-mono text-[13px] text-[var(--text)]">
                              {Math.floor((Date.now() - new Date(player.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))}
                            </span>
                          ) : (
                            <span className="text-[var(--text-dim)] font-mono text-xs">—</span>
                          )}
                        </TableCell>

                        {/* Position + Tactical Profile (click to edit) */}
                        <TableCell className="text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const matched =
                                EDITABLE_POSITIONS.find(
                                  (o) =>
                                    o.value.toLowerCase() === (player.position || "").toLowerCase() ||
                                    o.code === posCode
                                )?.value || player.position || "Mediocentro";
                              setPosEditModal({
                                player,
                                currentPos: matched,
                                selectedPos: matched,
                                confirmStep: false,
                                saving: false,
                                error: null,
                              });
                            }}
                            title="Click to change position"
                            className="inline-flex flex-col items-center gap-0.5 px-2 py-1 rounded border border-transparent hover:border-[var(--rule-strong)] hover:bg-white/[0.04] transition-colors cursor-pointer"
                          >
                            <span className="font-mono text-[12px] font-bold text-[var(--text)] uppercase">{posCode}</span>
                            {player.positionPending && (
                              <span
                                className="font-mono text-[9.5px] uppercase tracking-wide text-amber-300"
                                title="Position changed by hand: her rating is recalculated in the next automatic data update"
                              >
                                Pending
                              </span>
                            )}
                            {player.perfil && (
                              <span className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                                {player.perfil}
                              </span>
                            )}
                          </button>
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <EscudoEquipo
                              teamId={player.teamId}
                              badgeUrl={player.badgeUrl}
                              name={player.teamName}
                              size={34}
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] text-[var(--text)] font-medium whitespace-nowrap truncate max-w-[150px]">
                                {player.teamName}
                              </div>
                              {player.leagueName && (
                                <div className="flex items-center gap-1 font-mono text-[10.5px] uppercase text-[var(--text-muted)] mt-0.5">
                                  <span className="whitespace-nowrap truncate max-w-[120px]">{player.leagueName}</span>
                                  {player.leagueLevel && (
                                    <span
                                      className="shrink-0 px-[5px] py-px border border-[#5A5A57] rounded-[2px] text-[9.5px] font-bold text-[var(--text)]"
                                      title={`League level ${player.leagueLevel}`}
                                    >
                                      {player.leagueLevel}
                                    </span>
                                  )}
                                  {(player.leagueCountry || guessLeagueCountry(player.leagueName)) && (
                                    <Bandera country={player.leagueCountry || guessLeagueCountry(player.leagueName)} size="xs" className="shrink-0 ml-0.5" />
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>

                        {/* OVR in Unbounded scale colour (no box) · League | World | Both (v3.9 §1C) */}
                        {(scoreMode === "both" ? (["league", "world"] as const) : ([scoreMode] as const)).map((m) => {
                          const v = m === "world" ? player.notaWorld : player.notaGlobal;
                          const other = m === "world" ? player.notaGlobal : player.notaWorld;
                          const tip = scoreTooltip({ leagueScore: player.notaGlobal, worldScore: player.notaWorld, leagueName: player.leagueName, coef: player.leagueCoef });
                          return (
                            <TableCell key={m} className="text-center">
                              <div className="inline-flex flex-col items-center" title={player.lowSample ? `${LOW_SAMPLE_LABEL} · ${tip}` : tip}>
                                <span
                                  className="font-num text-[20px] font-medium leading-none tabular-nums"
                                  style={{ color: v != null ? scoreColor(Math.round(v), 100) : "#5A5A57" }}
                                >
                                  {v != null ? Math.round(v) : "—"}
                                </span>
                                {scoreMode !== "both" && other != null && (
                                  <span className="mt-0.5 font-mono text-[9.5px] uppercase text-[var(--text-dim)] opacity-0 group-hover:opacity-100 transition-opacity">
                                    {m === "world" ? "LGE" : "WLD"} {Math.round(other)}
                                  </span>
                                )}
                                {player.lowSample && v != null && (
                                  <span className="mt-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">Low sample</span>
                                )}
                              </div>
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-center font-mono text-[13px] text-[var(--text)] whitespace-nowrap">
                          {fmtMarketValue(player.marketValue)}
                        </TableCell>
                        <TableCell className="text-center whitespace-nowrap">
                          <ContractCell until={player.contractUntil} />
                        </TableCell>
                        <TableCell className="text-center font-mono text-[13px] text-[var(--text)]" title={player.recentSeason || undefined}>
                          {player.recentMatches ?? "—"}
                        </TableCell>
                        <TableCell className="text-center font-mono text-[13px] text-[var(--text)] whitespace-nowrap" title={player.recentSeason || undefined}>
                          {player.recentMinutes != null ? `${player.recentMinutes}'` : "—"}
                        </TableCell>
                        <TableCell className="text-center font-mono text-[13px] text-[var(--text)]" title={player.recentSeason || undefined}>
                          {player.recentGoals ?? "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          <FormBars ratings={player.last5Ratings} />
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <AddToWatchlistButton
                              playerId={player.id}
                              playerName={player.name}
                              dimClass="h-[30px] w-[30px] rounded-[2px]"
                            />
                            <Link
                              href={`/players/${player.id}`}
                              className="h-[30px] px-3 rounded-[2px] border border-[var(--paper)] bg-[var(--paper)] hover:bg-white text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] inline-flex items-center transition-colors"
                            >
                              Profile
                            </Link>
                          </div>
                        </TableCell>
                      </TableRow>
                      );
                    })}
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
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-24 pb-4 px-4"
          onClick={() => setLeaguesModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[calc(100vh-7rem)] rounded-2xl border border-border/80 bg-[#0b1222] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Leagues / Competitions</h3>
                <p className="text-xs text-slate-400">
                  {selectedLeagues.length > 0
                    ? `${selectedLeagues.length} selected · ${filteredAvailableLeagues.length} available`
                    : `${filteredAvailableLeagues.length} leagues available`}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-1 max-w-sm">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={leagueModalSearch}
                    onChange={(e) => setLeagueModalSearch(e.target.value)}
                    placeholder="Search league or country..."
                    autoFocus
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-navy-950 border border-border/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                {selectedLeagues.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedLeagues([])}
                    className="text-xs text-slate-300 hover:text-white"
                  >
                    Clear
                  </Button>
                )}
                <Button size="sm" onClick={() => setLeaguesModalOpen(false)}>
                  Done
                </Button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex flex-col gap-4">
              {(() => {
                const q = leagueModalSearch.trim().toLowerCase();
                const filtered = filteredAvailableLeagues.filter(
                  (l) => !q || l.name.toLowerCase().includes(q) || (l.country || "").toLowerCase().includes(q)
                );
                const byCountry = new Map<string, typeof filtered>();
                for (const l of filtered) {
                  const c = l.country || "Other";
                  if (!byCountry.has(c)) byCountry.set(c, []);
                  byCountry.get(c)!.push(l);
                }
                const countries = Array.from(byCountry.keys()).sort((a, b) => a.localeCompare(b));
                return countries.map((country) => {
                  // Preservar el orden por nivel/categoría de sortLeaguesByCountryAndTier
                  const items = byCountry.get(country)!;
                  const allSelected = items.every((i) => selectedLeagues.includes(i.id));
                  return (
                    <div key={country} className="space-y-2">
                      <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                        <div className="flex items-center gap-2">
                          {country !== "Other" && <Bandera country={country} size="sm" />}
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">{country}</span>
                          <span className="text-[11px] text-slate-400">({items.length})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const ids = items.map((i) => i.id);
                            setSelectedLeagues((prev) =>
                              allSelected
                                ? prev.filter((id) => !ids.includes(id))
                                : Array.from(new Set([...prev, ...ids]))
                            );
                          }}
                          className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300"
                        >
                          {allSelected ? "Deselect all" : "All"}
                        </button>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {items.map((opt) => {
                          const selected = selectedLeagues.includes(opt.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setSelectedLeagues((prev) =>
                                  prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                                )
                              }
                              className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left transition-all ${selected
                                  ? "bg-emerald-500/15 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.18)]"
                                  : "bg-navy-950/60 border-border/60 hover:border-slate-500 hover:bg-navy-900/70"
                                }`}
                            >
                              <div className="w-7 h-7 rounded-md bg-white/5 flex items-center justify-center p-0.5 shrink-0">
                                {opt.logoUrl ? (
                                  <img src={opt.logoUrl} alt={opt.name} className="w-6 h-6 object-contain" loading="lazy" />
                                ) : opt.country ? (
                                  <Bandera country={opt.country} size="sm" />
                                ) : (
                                  <span className="text-sm">🏆</span>
                                )}
                              </div>
                              <span className={`text-xs font-semibold leading-tight flex-1 ${selected ? "text-emerald-300" : "text-white"}`}>
                                {opt.name}
                              </span>
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] shrink-0 ${selected
                                    ? "bg-emerald-500 border-emerald-400 text-navy-950 font-black"
                                    : "border-white/20 text-transparent"
                                  }`}
                              >
                                ✓
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {teamsModalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-start justify-center pt-24 pb-4 px-4"
          onClick={() => setTeamsModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[calc(100vh-7rem)] rounded-2xl border border-border/80 bg-[#0b1222] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-border/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Clubs / Teams</h3>
                <p className="text-xs text-slate-400">
                  {selectedTeams.length > 0
                    ? `${selectedTeams.length} selected · ${filteredAvailableTeams.length} available`
                    : `${filteredAvailableTeams.length} clubs available`}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-1 max-w-sm">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={teamModalSearch}
                    onChange={(e) => setTeamModalSearch(e.target.value)}
                    placeholder="Search club..."
                    autoFocus
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-navy-950 border border-border/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                {selectedTeams.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTeams([])}
                    className="text-xs text-slate-300 hover:text-white"
                  >
                    Clear
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => setTeamsModalOpen(false)}
                >
                  Done
                </Button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredAvailableTeams
                .filter((t) => !teamModalSearch.trim() || t.name.toLowerCase().includes(teamModalSearch.trim().toLowerCase()))
                .map((opt) => {
                  const selected = selectedTeams.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSelectedTeams((prev) =>
                          prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                        )
                      }
                      className={`group flex flex-col items-center text-center gap-2.5 p-3.5 rounded-xl border transition-all ${selected
                          ? "bg-emerald-500/15 border-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.2)]"
                          : "bg-navy-950/60 border-border/60 hover:border-slate-500 hover:bg-navy-900/70"
                        }`}
                    >
                      <div className="w-12 h-12 rounded-xl bg-white/5 flex items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
                        <EscudoEquipo
                          teamId={opt.teamId}
                          badgeUrl={opt.badgeUrl}
                          name={opt.name}
                          size={44}
                          className="shrink-0"
                        />
                      </div>
                      <span className={`text-sm font-semibold leading-snug line-clamp-2 ${selected ? "text-emerald-300" : "text-white"}`}>
                        {opt.name}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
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
