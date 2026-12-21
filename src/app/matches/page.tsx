"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StatusStates";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { LogoLiga } from "@/components/scouting/LogoLiga";
import { Bandera } from "@/components/scouting/Bandera";
import { OptaLogo } from "@/components/scouting/OptaLogo";
import { MatchLineupModal } from "@/components/scouting/MatchLineupModal";
import { MatchPlayerPopup } from "@/components/matchReport/MatchPlayerPopup";
import { MatchCalendar, localDayKey } from "@/components/matches/MatchCalendar";
import {
  Trophy, Clock, MapPin, Globe, Calendar as CalendarIcon,
  Bookmark, BookmarkCheck, ChevronLeft, ChevronRight,
  Filter, Search, Trash2, ListChecks, CheckCircle2, Users
} from "lucide-react";

type Tab = "today" | "calendar" | "agenda" | "my_reports" | "upcoming" | "results";

interface TeamSide {
  id?: string;
  name?: string;
  badgeUrl?: string | null;
  score?: number | null;
}

interface MatchRow {
  id: string;
  date: string;
  status: string;
  week?: string | null;
  competition?: string;
  competitionId?: string;
  competitionCountry?: string;
  competitionLogoUrl?: string | null;
  season?: string;
  venue?: string | null;
  venueImage?: string | null;
  hasLineups?: boolean;
  timeConfirmed: boolean;
  home: TeamSide;
  away: TeamSide;
}

interface LeagueView {
  seasons: { id: string; name: string }[];
  season: string | null;
  weeks: { week: string; played: number; total: number }[];
  week: string | null;
  matches: MatchRow[];
}

interface AgendaItem {
  id: string;
  addedAt: string;
  notes?: string;
  watched?: boolean;
}

const STORAGE_AGENDA_KEY = "herscout_scouting_agenda_v1";

// Venue photo cache
const venueImageCache = new Map<string, Promise<string | null>>();

function fetchVenueImage(name: string): Promise<string | null> {
  let p = venueImageCache.get(name);
  if (!p) {
    p = fetch(`/api/venue-image?v=3&name=${encodeURIComponent(name)}`)
      .then(async (r) => {
        const transient = !r.ok || (r.headers.get("cache-control") || "").includes("no-store");
        const url = r.ok ? (((await r.json())?.url as string) || null) : null;
        if (!url && transient) venueImageCache.delete(name);
        return url;
      })
      .catch(() => {
        venueImageCache.delete(name);
        return null;
      });
    venueImageCache.set(name, p);
  }
  return p;
}

function LeagueHeaderBadge({
  competition,
  competitionId,
  competitionCountry,
  competitionLogoUrl,
}: {
  competition?: string;
  competitionId?: string;
  competitionCountry?: string;
  competitionLogoUrl?: string | null;
}) {
  return (
    <div
      className="flex items-center gap-1.5 min-w-0 bg-[#0C0C0C]/85 border border-[var(--panel-border)] px-2 py-1"
      title={`${competition || "Competition"}${competitionCountry ? ` (${competitionCountry})` : ""}`}
    >
      <LogoLiga
        competitionId={competitionId}
        competitionName={competition}
        logoUrl={competitionLogoUrl}
        size={16}
        className="shrink-0"
      />
      {competitionCountry && (
        <Bandera
          country={competitionCountry}
          size="xs"
          className="shrink-0 border border-black/30"
        />
      )}
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text)] truncate">
        {competition}
      </span>
    </div>
  );
}

const DEFAULT_PITCH_IMAGE = "/default-pitch.jpg";

function VenueBackdrop({ venue, known }: { venue?: string | null; known?: string | null }) {
  // If known has a real URL, use it; otherwise immediately use the default pitch image
  const [url, setUrl] = useState<string>(known || DEFAULT_PITCH_IMAGE);

  useEffect(() => {
    let cancelled = false;

    if (known !== undefined) {
      setUrl(known || DEFAULT_PITCH_IMAGE);
      return;
    }

    if (venue) {
      fetchVenueImage(venue).then((u) => {
        if (!cancelled && u) setUrl(u);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [venue, known]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0C0C0C]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url || DEFAULT_PITCH_IMAGE}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={(e) => {
          const target = e.currentTarget;
          if (target.src !== window.location.origin + DEFAULT_PITCH_IMAGE) {
            target.src = DEFAULT_PITCH_IMAGE;
          }
        }}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 opacity-65 group-hover:opacity-80 grayscale"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0C0C0C]/80 via-[#0C0C0C]/45 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0C0C0C]/80 via-transparent to-[#0C0C0C]/25" />
    </div>
  );
}

function MatchdayBar({
  league,
  onSeason,
  onWeek,
}: {
  league: LeagueView;
  onSeason: (id: string) => void;
  onWeek: (week: string) => void;
}) {
  const idx = league.weeks.findIndex((w) => w.week === league.week);
  const current = idx >= 0 ? league.weeks[idx] : null;
  return (
    <div className="pn mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">SEASON</span>
        <select
          value={league.season ?? ""}
          onChange={(e) => onSeason(e.target.value)}
          className="border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1 font-mono text-[11px] text-[var(--text)] focus:border-[var(--text)] focus:outline-none"
        >
          {league.seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {league.weeks.length > 0 ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={idx <= 0}
            onClick={() => idx > 0 && onWeek(league.weeks[idx - 1].week)}
            aria-label="Previous matchday"
            className="p-1.5 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <select
            value={league.week ?? ""}
            onChange={(e) => onWeek(e.target.value)}
            className="min-w-[150px] border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1 text-center font-mono text-[11px] font-bold text-[var(--text)] focus:border-[var(--text)] focus:outline-none"
          >
            {league.weeks.map((w) => (
              <option key={w.week} value={w.week}>
                Matchday {w.week}
                {w.played === w.total ? " ✓" : w.played > 0 ? ` (${w.played}/${w.total})` : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={idx < 0 || idx >= league.weeks.length - 1}
            onClick={() => idx < league.weeks.length - 1 && onWeek(league.weeks[idx + 1].week)}
            aria-label="Next matchday"
            className="p-1.5 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <span className="font-mono text-[10.5px] text-[var(--text-muted)]">All matches of the season</span>
      )}

      {current && (
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
          {current.played}/{current.total} PLAYED · {league.weeks.length} MATCHDAYS
        </span>
      )}
    </div>
  );
}

const MAIN_TABS: { id: Tab; label: string; icon?: React.ReactNode }[] = [
  { id: "today", label: "Today" },
  { id: "calendar", label: "Calendar" },
  { id: "upcoming", label: "Upcoming" },
  { id: "results", label: "Results" },
];

const DEFAULT_COMPETITIONS: Array<{ id: string; name: string; country: string }> = [
  { id: "5k620c7y6dlbmcm88dt3eb7t", name: "Primera División Femenina", country: "Spain" },
  { id: "6v78kbs8d4hspxdgcti23a5n8", name: "Primera Federación Femenina", country: "Spain" },
  { id: "2fhhxvyhwkxd6gpgg9nbb2p2i", name: "Segunda Federación Femenina", country: "Spain" },
  { id: "2kfd1pg7ymajwbxlfy1j2dhio", name: "Copa de la Reina", country: "Spain" },
  { id: "6vq8j5p3av14nr3iuyi4okhjt", name: "Women's Super League", country: "England" },
  { id: "2z7257m7hj58zuxcjrsg4erzc", name: "Frauen Bundesliga", country: "Germany" },
  { id: "2aso72utuctat2ecs6nahjss6", name: "Première Ligue", country: "France" },
  { id: "81txfenlgw75nq3u2nfdkj92o", name: "Serie A Women", country: "Italy" },
  { id: "55hcphd1ccc6eai1ms77460on", name: "UEFA Women's Champions League", country: "Europe" },
  { id: "1nwgd1b2d903fvnwgnsdadkb8", name: "UEFA Women's Europa Cup", country: "Europe" },
  { id: "43029a6fvhou87zehkd5u8fyt", name: "UEFA Women's Championship", country: "Europe" },
  { id: "9mr92dlx7ryaxhi07sgt90ish", name: "UEFA U19 Championship Women", country: "Europe" },
  { id: "7ut48s80k421xixh6ev5i6h62", name: "Liga MX Femenil", country: "Mexico" },
  { id: "9p3nnxhdjahfn8qswpzy8oyc3", name: "A-League Women", country: "Australia" },
  { id: "cydr5rltozch9qnzjurt1r7d9", name: "SWPL 1", country: "Scotland" },
  { id: "9q5tcfz0w9ku2xq49c0df48b8", name: "Northern Super League", country: "Canada" },
  { id: "avrpx5lanaaxagr4h4duxj3vc", name: "CONMEBOL Libertadores Femenina", country: "South America" },
  { id: "xu2nd3dkwdun0j71tnqabfo4", name: "CAF Women's Champions League", country: "Africa" },
  { id: "65oi3upjiu4lcukayuq66fhuc", name: "FIFA Women's Champions Cup", country: "World" },
];

export default function MatchesPage() {
  const [tab, setTab] = useState<Tab>("today");
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Match whose lineups (pitch view) are open
  const [lineupMatch, setLineupMatch] = useState<MatchRow | null>(null);
  const router = useRouter();
  const [urlReady, setUrlReady] = useState(false);
  const [quickPlayer, setQuickPlayer] = useState<string | null>(null);
  const [reportsByMatch, setReportsByMatch] = useState<Record<string, number>>({});
  const [reportMetaByMatch, setReportMetaByMatch] = useState<Record<string, { count: number; scouts: string[] }>>({});
  const [reportedItems, setReportedItems] = useState<any[]>([]);
  const [unifiedSearch, setUnifiedSearch] = useState("");
  const [playerHits, setPlayerHits] = useState<any[]>([]);
  const [calShowFilter, setCalShowFilter] = useState<"all" | "reports" | "agenda">("all");
  const [calScoutFilter, setCalScoutFilter] = useState<string>("ALL");
  const [calHighlight, setCalHighlight] = useState<{ label: string; teams: string[] } | null>(null);

  useEffect(() => {
    fetch("/api/reports")
      .then((r) => (r.ok ? r.json() : { reports: [] }))
      .then((j) => {
        const list = Array.isArray(j.reports) ? j.reports : Array.isArray(j) ? j : [];
        const counts: Record<string, number> = {};
        const meta: Record<string, { count: number; scouts: string[] }> = {};
        const repRows: any[] = [];
        for (const r of list) {
          const mid = r.matchId || r?.spondaData?.matchId;
          const scout = r.scoutName || r.authorName || "Scout";
          if (mid) {
            counts[mid] = (counts[mid] || 0) + 1;
            if (!meta[mid]) meta[mid] = { count: 0, scouts: [] };
            meta[mid].count += 1;
            if (!meta[mid].scouts.includes(scout)) meta[mid].scouts.push(scout);
          }
          if (mid || (r.matchFixture && r.matchFixture !== "Full Player Dossier")) {
            repRows.push(r);
          }
        }
        setReportsByMatch(counts);
        setReportMetaByMatch(meta);
        setReportedItems(repRows);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = unifiedSearch.trim();
    if (q.length < 2) {
      setPlayerHits([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/players?search=${encodeURIComponent(q)}&limit=4`)
        .then((r) => (r.ok ? r.json() : { players: [] }))
        .then((j) => {
          const list = Array.isArray(j.players) ? j.players : Array.isArray(j) ? j : [];
          setPlayerHits(list.slice(0, 4));
        })
        .catch(() => setPlayerHits([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [unifiedSearch]);
  const pendingLeague = useRef<{ season: string | null; week: string | null } | null>(null);
  // Played / live / starting within 2 h: lineups are stored or fetched from Opta on first open
  const canOpen = (m: MatchRow) =>
    !!m.hasLineups ||
    m.status === "Played" ||
    m.status === "Playing" ||
    (m.status === "Fixture" && new Date(m.date).getTime() - Date.now() < 2 * 60 * 60 * 1000);

  // Time zone handling
  const [userTimeZone, setUserTimeZone] = useState<string>("");
  const [tzShort, setTzShort] = useState<string>("");
  const [isClient, setIsClient] = useState(false);

  // Competitions list from Supabase / data
  const [allCompetitions, setAllCompetitions] = useState<Array<{ id: string; name: string; country?: string }>>(DEFAULT_COMPETITIONS);

  useEffect(() => {
    async function loadComps() {
      try {
        const res = await fetch("/api/admin/clubs");
        const json = await res.json();
        if (json.leagues && Array.isArray(json.leagues)) {
          setAllCompetitions(
            json.leagues.map((l: any) => ({
              id: l.competition_id,
              name: l.competition_name,
              country: l.country,
            }))
          );
        }
      } catch (e) {
        console.warn("Could not load leagues list", e);
      }
    }
    loadComps();
  }, []);

  // Calendar state
  const [calCurrentDate, setCalCurrentDate] = useState(() => new Date());
  // Set of selected league names; empty Set means ALL
  const [selectedLeagues, setSelectedLeagues] = useState<Set<string>>(new Set());
  // One league selected in Results/Upcoming → server-side view by season + matchday
  const [league, setLeague] = useState<LeagueView | null>(null);
  const [leagueLoading, setLeagueLoading] = useState(false);
  const [leagueSeason, setLeagueSeason] = useState<string | null>(null);
  const [leagueWeek, setLeagueWeek] = useState<string | null>(null);

  // Scouting Agenda state (persisted in localStorage)
  const [agenda, setAgenda] = useState<Record<string, AgendaItem>>({});
  const [agendaMatches, setAgendaMatches] = useState<MatchRow[]>([]);
  const [agendaLoading, setAgendaLoading] = useState(false);
  const [agendaSearch, setAgendaSearch] = useState("");

  useEffect(() => {
    setIsClient(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setUserTimeZone(tz);
      const short = new Intl.DateTimeFormat(undefined, {
        timeZoneName: "short",
      })
        .formatToParts(new Date())
        .find((p) => p.type === "timeZoneName")?.value;
      if (short) setTzShort(short);
    } catch {
      setUserTimeZone("Local");
    }

    try {
      const saved = localStorage.getItem(STORAGE_AGENDA_KEY);
      if (saved) setAgenda(JSON.parse(saved));
    } catch (e) {
      console.warn("Error loading scouting agenda:", e);
    }
  }, []);

  // Save agenda changes to localStorage
  const updateAgenda = (newAgenda: Record<string, AgendaItem>) => {
    setAgenda(newAgenda);
    try {
      localStorage.setItem(STORAGE_AGENDA_KEY, JSON.stringify(newAgenda));
    } catch (e) {
      console.warn("Error saving agenda:", e);
    }
  };

  const toggleAgendaMatch = (match: MatchRow, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const copy = { ...agenda };
    if (copy[match.id]) {
      delete copy[match.id];
    } else {
      copy[match.id] = {
        id: match.id,
        addedAt: new Date().toISOString(),
        watched: false,
      };
    }
    updateAgenda(copy);
  };

  const toggleWatched = (matchId: string) => {
    const copy = { ...agenda };
    if (copy[matchId]) {
      copy[matchId] = { ...copy[matchId], watched: !copy[matchId].watched };
      updateAgenda(copy);
    }
  };

  const updateNotes = (matchId: string, notes: string) => {
    const copy = { ...agenda };
    if (copy[matchId]) {
      copy[matchId] = { ...copy[matchId], notes };
      updateAgenda(copy);
    }
  };

  // Fetch matches depending on active tab
  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        if (tab === "agenda") {
          setIsLoading(false);
          return;
        }

        let url = `/api/matches?tab=${tab}`;
        if (tab === "calendar") {
          const year = calCurrentDate.getFullYear();
          const month = calCurrentDate.getMonth();
          const start = new Date(year, month, 1).toISOString();
          const end = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
          url = `/api/matches?tab=calendar&start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`;
        }

        const res = await fetch(url);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        if (!cancelled) {
          setMatches(json.matches || []);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || "Failed to load matches");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [tab, calCurrentDate]);

  // Load matches for the Scouting Agenda
  useEffect(() => {
    const ids = Object.keys(agenda);
    if (ids.length === 0) {
      setAgendaMatches([]);
      return;
    }
    let cancelled = false;
    async function loadAgendaMatches() {
      setAgendaLoading(true);
      try {
        const res = await fetch(`/api/matches?ids=${encodeURIComponent(ids.join(","))}`);
        const json = await res.json();
        if (!cancelled && json.matches) {
          setAgendaMatches(json.matches);
        }
      } catch (e) {
        console.error("Failed to load agenda matches", e);
      } finally {
        if (!cancelled) setAgendaLoading(false);
      }
    }
    loadAgendaMatches();
    return () => {
      cancelled = true;
    };
  }, [agenda]);

  const played = (m: MatchRow) => m.status === "Played";

  const formatMatchDateTime = (dateStr: string, timeConfirmed: boolean, isPlayed: boolean) => {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { dateLabel: "—", timeLabel: "" };

    const dateLabel = d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });

    if (isPlayed) {
      return { dateLabel, timeLabel: "" };
    }

    if (!timeConfirmed) {
      return { dateLabel, timeLabel: "Time TBC" };
    }

    const timeFormatted = d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const timeLabel = tzShort ? `${timeFormatted} ${tzShort}` : timeFormatted;
    return { dateLabel, timeLabel };
  };

  // Calendar Helpers
  const { monthName, matchesByDay, availableCompetitions } = useMemo(() => {
    const monthName = calCurrentDate.toLocaleString("en-US", { month: "long", year: "numeric" });

    // Group matches by day "YYYY-MM-DD" applying active selectedLeagues filter if set
    const matchesByDay: Record<string, MatchRow[]> = {};
    const compSet = new Set<string>();

    for (const m of matches) {
      if (m.competition) compSet.add(m.competition);
      // Filter out matches if a league filter is active
      if (selectedLeagues.size > 0 && (!m.competition || !selectedLeagues.has(m.competition))) {
        continue;
      }
      const dayKey = localDayKey(new Date(m.date));
      if (!matchesByDay[dayKey]) matchesByDay[dayKey] = [];
      matchesByDay[dayKey].push(m);
    }

    return {
      monthName,
      matchesByDay,
      availableCompetitions: Array.from(compSet).sort(),
    };
  }, [calCurrentDate, matches, selectedLeagues]);

  // Scouting Agenda Filtered List
  const filteredAgendaMatches = useMemo(() => {
    return agendaMatches.filter((m) => {
      if (selectedLeagues.size > 0 && (!m.competition || !selectedLeagues.has(m.competition))) {
        return false;
      }
      if (!agendaSearch.trim()) return true;
      const q = agendaSearch.toLowerCase();
      return (
        m.home.name?.toLowerCase().includes(q) ||
        m.away.name?.toLowerCase().includes(q) ||
        m.competition?.toLowerCase().includes(q) ||
        m.venue?.toLowerCase().includes(q)
      );
    });
  }, [agendaMatches, agendaSearch, selectedLeagues]);

  // Contextual leagues present in the currently loaded matches (Today / Calendar month / Agenda / etc.)
  const { competitionTree, activeMatchCount } = useMemo(() => {
    const targetMatches = tab === "agenda" ? agendaMatches : matches;
    const countByLeague = new Map<string, number>();
    const compMap = new Map<string, { id?: string; name: string; country: string }>();

    for (const m of targetMatches) {
      if (!m.competition) continue;
      countByLeague.set(m.competition, (countByLeague.get(m.competition) || 0) + 1);

      if (!compMap.has(m.competition)) {
        // Try resolving country from default list or match property
        const found = allCompetitions.find((c) => c.name === m.competition);
        compMap.set(m.competition, {
          id: m.competitionId || found?.id,
          name: m.competition,
          country: m.competitionCountry || found?.country || "International",
        });
      }
    }

    // Results / Upcoming only load the latest matches: list every downloaded league so any can be picked
    if (tab === "results" || tab === "upcoming") {
      for (const c of allCompetitions) {
        if (c.id === "2fhhxvyhwkxd6gpgg9nbb2p2i") {
          for (const [code, label] of [
            ["ES31", "Segunda Federación Grupo I"],
            ["ES32", "Segunda Federación Grupo II"],
            ["ES33", "Segunda Federación Grupo III"],
          ]) {
            if (!compMap.has(label)) compMap.set(label, { id: `${c.id}:${code}`, name: label, country: c.country || "Spain" });
          }
          continue;
        }
        if (!compMap.has(c.name)) compMap.set(c.name, { id: c.id, name: c.name, country: c.country || "International" });
      }
    }

    // Group only countries that have at least one match in this view/period
    const groups: Record<string, Array<{ id?: string; name: string; count: number }>> = {};
    for (const [leagueName, info] of Array.from(compMap.entries())) {
      const country = info.country || "International";
      if (!groups[country]) groups[country] = [];
      groups[country].push({
        id: info.id,
        name: leagueName,
        count: countByLeague.get(leagueName) || 0,
      });
    }

    const priorityOrder = [
      "Spain", "England", "Germany", "France", "Italy", "Europe", "World",
      "Mexico", "Australia", "Canada", "Scotland", "South America", "Africa"
    ];
    const sortedCountries = Object.keys(groups).sort((a, b) => {
      const idxA = priorityOrder.indexOf(a);
      const idxB = priorityOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    const tree = sortedCountries.map((country) => {
      const leagues = groups[country].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      const totalCountryMatches = leagues.reduce((acc, l) => acc + l.count, 0);
      return {
        country,
        totalMatches: totalCountryMatches,
        leagues,
      };
    });

    return { competitionTree: tree, activeMatchCount: targetMatches.length };
  }, [tab, matches, agendaMatches, allCompetitions]);

  // General matches filtered by multi-selection
  const filteredMatches = useMemo(() => {
    if (selectedLeagues.size === 0) return matches;
    return matches.filter((m) => m.competition && selectedLeagues.has(m.competition));
  }, [matches, selectedLeagues]);

  // Single league selected in Results/Upcoming: matches come from the server by matchday
  const leagueMode = (tab === "results" || tab === "upcoming") && selectedLeagues.size === 1;
  const leagueId = useMemo(() => {
    if (!leagueMode) return null;
    const name = Array.from(selectedLeagues)[0];
    for (const g of competitionTree) for (const l of g.leagues) if (l.name === name && l.id) return l.id;
    return allCompetitions.find((c) => c.name === name)?.id ?? matches.find((m) => m.competition === name)?.competitionId ?? null;
  }, [leagueMode, selectedLeagues, competitionTree, allCompetitions, matches]);

  // New league → back to its current season / matchday (or the one saved in the URL when coming back)
  useEffect(() => {
    const pending = pendingLeague.current;
    if (leagueId && pending) {
      pendingLeague.current = null;
      setLeagueSeason(pending.season);
      setLeagueWeek(pending.week);
      setLeague(null);
      return;
    }
    setLeagueSeason(null);
    setLeagueWeek(null);
    setLeague(null);
  }, [leagueId]);

  // ---- View state in the URL (?tab&league&season&week&match) ----
  // Going to a player's profile from the lineup and pressing Back returns to the same view with the lineup open.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("tab") as Tab | null;
    if (t && (MAIN_TABS.some((x) => x.id === t) || t === "agenda")) setTab(t);
    const lg = q.get("league");
    if (lg) {
      setSelectedLeagues(new Set([lg]));
      pendingLeague.current = { season: q.get("season"), week: q.get("week") };
    }
    const mid = q.get("match");
    if (mid) {
      fetch(`/api/matches?ids=${encodeURIComponent(mid)}`)
        .then((r) => r.json())
        .then((j) => j.matches?.[0] && setLineupMatch(j.matches[0]))
        .catch(() => {});
    }
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const q = new URLSearchParams();
    if (tab !== "today") q.set("tab", tab);
    if (selectedLeagues.size === 1) q.set("league", Array.from(selectedLeagues)[0]);
    if (leagueId && league?.season) q.set("season", league.season);
    if (leagueId && league?.week) q.set("week", league.week);
    if (lineupMatch) q.set("match", lineupMatch.id);
    const next = `${window.location.pathname}${q.toString() ? `?${q}` : ""}`;
    if (next !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [urlReady, tab, selectedLeagues, leagueId, league, lineupMatch]);

  useEffect(() => {
    if (!leagueId) return;
    let cancelled = false;
    setLeagueLoading(true);
    const qs = new URLSearchParams({ competition: leagueId });
    if (leagueSeason) qs.set("season", leagueSeason);
    if (leagueWeek) qs.set("week", leagueWeek);
    fetch(`/api/matches/league?${qs}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error);
        if (!cancelled) setLeague(json);
      })
      .catch((e) => !cancelled && setError(e.message || "Failed to load league matches"))
      .finally(() => !cancelled && setLeagueLoading(false));
    return () => {
      cancelled = true;
    };
  }, [leagueId, leagueSeason, leagueWeek]);

  const listMatches = leagueId ? league?.matches ?? [] : filteredMatches;

  // Toggle single league
  const toggleLeagueFilter = (leagueName: string) => {
    const next = new Set(selectedLeagues);
    if (next.has(leagueName)) {
      next.delete(leagueName);
    } else {
      next.add(leagueName);
    }
    setSelectedLeagues(next);
  };

  // Toggle all leagues in a country
  const toggleCountryFilter = (countryLeagues: Array<{ name: string }>) => {
    const names = countryLeagues.map((l) => l.name);
    const allSelected = names.every((n) => selectedLeagues.has(n));
    const next = new Set(selectedLeagues);

    if (allSelected) {
      names.forEach((n) => next.delete(n));
    } else {
      names.forEach((n) => next.add(n));
    }
    setSelectedLeagues(next);
  };

  const clearAllFilters = () => {
    setSelectedLeagues(new Set());
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-end justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-[40px] font-extrabold uppercase leading-none">Matches</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-2">
            <p className="page-subtitle">
              Fixtures, your scouting agenda and every match report.
            </p>
            {isClient && userTimeZone && (
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] inline-flex items-center gap-1">
                <Globe className="w-3 h-3" />
                {userTimeZone} {tzShort && `(${tzShort})`}
              </span>
            )}
          </div>
        </div>

        {/* Tab switch and Scouting Agenda */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-2">
            {MAIN_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`h-[30px] rounded-[2px] border px-3 font-mono text-[11px] uppercase tracking-[0.06em] inline-flex items-center transition-colors cursor-pointer ${
                  tab === t.id
                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                    : "bg-transparent text-[var(--text-muted)] border-[var(--rule-strong)] hover:text-[var(--text)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setTab("agenda")}
            className={`px-3.5 py-2 border font-mono text-[10px] uppercase tracking-[0.12em] inline-flex items-center gap-2 transition-colors cursor-pointer ${
              tab === "agenda"
                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                : "bg-transparent text-[var(--text)] border-[var(--panel-border)] hover:border-[var(--rule-strong)]"
            }`}
            title="Open personal Scouting Agenda"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>SCOUTING AGENDA</span>
            {Object.keys(agenda).length > 0 && (
              <span
                className={`px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                  tab === "agenda" ? "bg-[var(--ink)] text-[var(--paper)]" : "bg-[var(--track)] text-[var(--text)]"
                }`}
              >
                {Object.keys(agenda).length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab("my_reports")}
            className={`px-3.5 py-2 border font-mono text-[10px] uppercase tracking-[0.12em] inline-flex items-center gap-2 transition-colors cursor-pointer ${
              tab === "my_reports"
                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                : "bg-transparent text-[var(--text)] border-[var(--panel-border)] hover:border-[var(--rule-strong)]"
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>MY REPORTS</span>
            <span
              className={`px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                tab === "my_reports" ? "bg-[var(--ink)] text-[var(--paper)]" : "bg-[var(--track)] text-[var(--text)]"
              }`}
            >
              {reportedItems.length}
            </span>
          </button>
        </div>
      </div>

      {/* Main Layout: Sidebar with Country & League Filters + Content Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar: Leagues grouped by Country */}
        <aside className={`pn lg:col-span-3 xl:col-span-2 p-3.5 space-y-3 ${tab === "calendar" ? "hidden" : ""}`}>
          <div className="flex items-center justify-between pb-2.5 border-b border-[var(--rule)]">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                FILTER BY LEAGUE
              </span>
            </div>
            {selectedLeagues.size > 0 && (
              <button
                onClick={clearAllFilters}
                className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text)] hover:underline"
              >
                RESET ({selectedLeagues.size})
              </button>
            )}
          </div>

          {/* All Leagues option */}
          <button
            onClick={clearAllFilters}
            className={`w-full flex items-center justify-between px-3 py-2 border font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
              selectedLeagues.size === 0
                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
            }`}
          >
            <div className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5" />
              <span>ALL COMPETITIONS</span>
            </div>
            <span className="font-mono text-[10px]">{activeMatchCount}</span>
          </button>

          {/* Country Groups */}
          <div className="space-y-3 max-h-[calc(100vh-240px)] overflow-y-auto pr-1">
            {competitionTree.length === 0 ? (
              <div className="p-4 text-center font-mono text-[10.5px] text-[var(--text-dim)] border border-dashed border-[var(--panel-border)]">
                No matches found in this view.
              </div>
            ) : (
              competitionTree.map((grp) => {
                const isAllCountrySelected = grp.leagues.every((l) => selectedLeagues.has(l.name));
                const isSomeCountrySelected = grp.leagues.some((l) => selectedLeagues.has(l.name));

                return (
                  <div key={grp.country} className="space-y-1">
                    <div
                      onClick={() => toggleCountryFilter(grp.leagues)}
                      className={`flex items-center justify-between px-2 py-1.5 cursor-pointer transition-colors select-none ${
                        isAllCountrySelected || isSomeCountrySelected
                          ? "text-[var(--text)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                      title={`Click to select/unselect all ${grp.country} competitions`}
                    >
                      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] min-w-0">
                        <Bandera country={grp.country} size="xs" className="shrink-0" />
                        <span className="truncate">{grp.country}</span>
                      </div>
                      <span className="font-mono text-[10px] text-[var(--text-dim)]">{grp.totalMatches}</span>
                    </div>

                    <div className="space-y-0.5 pl-1.5">
                      {grp.leagues.map((l) => {
                        const isSelected = selectedLeagues.has(l.name);
                        return (
                          <button
                            key={l.name}
                            onClick={() => toggleLeagueFilter(l.name)}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 border text-[11.5px] transition-colors text-left cursor-pointer ${
                              isSelected
                                ? "bg-[var(--hi)] text-[var(--text)] border-[var(--rule-strong)] font-semibold"
                                : "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--hi)]/40 border-transparent"
                            }`}
                            title={l.name}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-3.5 h-3.5 flex items-center justify-center border font-mono text-[9px] font-bold transition-colors ${
                                  isSelected
                                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                                    : "border-[var(--panel-border)] text-transparent"
                                }`}
                              >
                                ✓
                              </span>
                              <LogoLiga competitionId={l.id} competitionName={l.name} size={16} className="shrink-0" />
                              <span className="truncate">{l.name}</span>
                            </div>
                            <span className="font-mono text-[10px] text-[var(--text-dim)] shrink-0">{l.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Content Area: Calendar / Today / Agenda / Fixtures */}
        <div className={`${tab === "calendar" ? "lg:col-span-12" : "lg:col-span-9 xl:col-span-10"} min-w-0 space-y-4`}>
          {/* Unified Search (§3): team, player (club + national team), or report. The calendar has its own (23a) */}
          <div className={`pn p-3 space-y-2.5 ${tab === "calendar" ? "hidden" : ""}`}>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
              <input
                type="text"
                value={unifiedSearch}
                onChange={(e) => setUnifiedSearch(e.target.value)}
                placeholder="Search team, player (club + national team), or match report..."
                className="w-full pl-9 pr-8 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
              />
              {unifiedSearch && (
                <button
                  type="button"
                  onClick={() => setUnifiedSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-[var(--text-muted)] hover:text-white"
                >
                  ✕
                </button>
              )}
            </div>

            {unifiedSearch.trim().length >= 2 && (() => {
              const q = unifiedSearch.trim().toLowerCase();
              const teamMatches = matches.filter(
                (m) =>
                  m.home.name?.toLowerCase().includes(q) ||
                  m.away.name?.toLowerCase().includes(q) ||
                  m.competition?.toLowerCase().includes(q)
              ).slice(0, 4);
              const reportHits = reportedItems.filter(
                (r) =>
                  r.matchFixture?.toLowerCase().includes(q) ||
                  r.playerName?.toLowerCase().includes(q)
              ).slice(0, 3);

              if (teamMatches.length === 0 && playerHits.length === 0 && reportHits.length === 0) {
                return (
                  <div className="font-mono text-[11px] text-[var(--text-muted)] px-1">
                    No teams, players, or reports matching &ldquo;{unifiedSearch}&rdquo;.
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-[var(--rule)] text-[11.5px]">
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Matches ({teamMatches.length})
                    </div>
                    {teamMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => canOpen(m) && setLineupMatch(m)}
                        className="w-full text-left py-1 px-1.5 hover:bg-[var(--hi)] flex items-center justify-between gap-2 truncate"
                      >
                        <span className="truncate text-white">{m.home.name} – {m.away.name}</span>
                        <span className="font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
                          {new Date(m.date).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" })}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Players (Club + National) ({playerHits.length})
                    </div>
                    {playerHits.map((pl: any) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => router.push(`/players/${pl.id}`)}
                        className="w-full text-left py-1 px-1.5 hover:bg-[var(--hi)] flex items-center justify-between gap-2 truncate"
                      >
                        <span className="truncate text-white">{pl.matchName || pl.name}</span>
                        <span className="font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
                          {pl.teamName || "—"} {pl.country ? `· ${pl.country}` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Reports ({reportHits.length})
                    </div>
                    {reportHits.map((r: any) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          router.push(
                            r?.spondaData?.matchId
                              ? `/matches/${encodeURIComponent(r.spondaData.matchId)}/report`
                              : `/reports/${r.id}`
                          )
                        }
                        className="w-full text-left py-1 px-1.5 hover:bg-[var(--hi)] flex items-center justify-between gap-2 truncate"
                      >
                        <span className="truncate text-white">{r.playerName} · {r.matchFixture}</span>
                        <span className="font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
                          {r.overallRating != null ? `${Number(r.overallRating).toFixed(1)}/10` : "—"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

      {/* TAB CONTENT: CALENDAR */}
      {tab === "calendar" ? (() => {
        const allCalMatches = Object.values(matchesByDay).flat();
        const calScouts = Array.from(new Set(reportedItems.map((r) => r.scoutName || r.authorName).filter(Boolean)));
        const activeReportsByMatch =
          calScoutFilter === "ALL"
            ? reportsByMatch
            : Object.fromEntries(
                Object.entries(reportMetaByMatch)
                  .filter(([, m]) => m.scouts.includes(calScoutFilter))
                  .map(([mid, m]) => [mid, m.count])
              );

        const filteredDays: Record<string, MatchRow[]> = {};
        for (const [day, list] of Object.entries(matchesByDay)) {
          const sub = list.filter((m) => {
            if (calShowFilter === "reports") return (activeReportsByMatch[m.id] || 0) > 0;
            if (calShowFilter === "agenda") return !!agenda[m.id];
            return true;
          });
          if (sub.length > 0) filteredDays[day] = sub;
        }

        const q = unifiedSearch.trim().toLowerCase();
        const teamSearchHits = q.length >= 2
          ? Array.from(
              new Map(
                allCalMatches
                  .flatMap((m) => [m.home, m.away])
                  .filter((t) => t?.name && t.name.toLowerCase().includes(q))
                  .map((t) => [t.name!, t])
              ).values()
            ).slice(0, 4)
          : [];
        const reportSearchHits = q.length >= 2
          ? reportedItems
              .filter(
                (r) =>
                  (r.playerName || "").toLowerCase().includes(q) ||
                  (r.matchFixture || "").toLowerCase().includes(q) ||
                  (r.scoutName || "").toLowerCase().includes(q)
              )
              .slice(0, 5)
          : [];

        const highlightedMatches = calHighlight
          ? allCalMatches.filter((m) =>
              calHighlight.teams.some(
                (t) =>
                  (m.home.name || "").toLowerCase().includes(t.toLowerCase()) ||
                  (m.away.name || "").toLowerCase().includes(t.toLowerCase())
              )
            )
          : [];

        const nextTeamMatches = calHighlight
          ? highlightedMatches.filter((m) => m.status !== "Played").slice(0, 5)
          : [];

        return (
        <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 items-start">
          {/* Left Panel: Unified Search, Show, Scout, Leagues, Next Matches (23a & 23c) */}
          <div className="pn p-4 space-y-4">
            <div className="space-y-2">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                FIND A REPORT
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
                <input
                  value={unifiedSearch}
                  onChange={(e) => setUnifiedSearch(e.target.value)}
                  placeholder="Team, player or report..."
                  className="w-full pl-8 pr-7 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
                />
                {unifiedSearch && (
                  <button
                    type="button"
                    onClick={() => setUnifiedSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-dim)] hover:text-white text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Grouped Search Results */}
              {q.length >= 2 && (teamSearchHits.length > 0 || playerHits.length > 0 || reportSearchHits.length > 0) && (
                <div className="border border-[var(--panel-border)] bg-[#0C0C0C] divide-y divide-[var(--rule)] max-h-[300px] overflow-y-auto">
                  {teamSearchHits.length > 0 && (
                    <div className="p-2 space-y-1">
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">TEAM</div>
                      {teamSearchHits.map((t) => (
                        <button
                          key={t.name}
                          type="button"
                          onClick={() => setCalHighlight({ label: t.name!, teams: [t.name!] })}
                          className="w-full flex items-center gap-2 py-1 px-1.5 text-left hover:bg-[var(--hi)] cursor-pointer"
                        >
                          <EscudoEquipo teamId={t.id} badgeUrl={t.badgeUrl} name={t.name} size={18} />
                          <span className="text-[12px] font-bold text-white truncate">{t.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {playerHits.length > 0 && (
                    <div className="p-2 space-y-1">
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">PLAYERS · CLUB + NT</div>
                      {playerHits.map((pl: any) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() =>
                            setCalHighlight({
                              label: pl.matchName || pl.name,
                              teams: [pl.teamName, pl.country].filter(Boolean),
                            })
                          }
                          className="w-full flex items-center justify-between gap-2 py-1 px-1.5 text-left hover:bg-[var(--hi)] cursor-pointer"
                        >
                          <span className="text-[12px] font-bold text-white truncate">{pl.matchName || pl.name}</span>
                          <span className="font-mono text-[9px] text-[var(--text-muted)] truncate">{pl.teamName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {reportSearchHits.length > 0 && (
                    <div className="p-2 space-y-1">
                      <div className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">REPORTS</div>
                      {reportSearchHits.map((r: any) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() =>
                            router.push(
                              r.matchId || r?.spondaData?.matchId
                                ? `/matches/${encodeURIComponent(r.matchId || r.spondaData.matchId)}/report?view=summary`
                                : `/reports/${r.id}`
                            )
                          }
                          className="w-full flex items-center justify-between gap-2 py-1 px-1.5 text-left hover:bg-[var(--hi)] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-bold text-white truncate">{r.playerName}</div>
                            <div className="font-mono text-[9px] text-[var(--text-dim)] truncate">{r.matchFixture}</div>
                          </div>
                          {r.overallRating != null && (
                            <span className="font-mono text-[11px] font-bold text-white shrink-0">
                              {Number(r.overallRating).toFixed(1)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Next Matches when Team/Player highlighted */}
            {calHighlight && nextTeamMatches.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[var(--rule)]">
                <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  NEXT MATCHES · {calHighlight.label}
                </div>
                <div className="space-y-1.5">
                  {nextTeamMatches.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1.5">
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-bold text-white truncate">
                          {m.home.name} – {m.away.name}
                        </div>
                        <div className="font-mono text-[9px] text-[var(--text-dim)]">
                          {new Date(m.date).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · {m.competition}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => toggleAgendaMatch(m, e)}
                        className={`px-2 py-1 border font-mono text-[9px] uppercase shrink-0 cursor-pointer ${
                          agenda[m.id] ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                        }`}
                      >
                        ◇ AGENDA
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Show Checkboxes */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--rule)]">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SHOW</div>
              {(
                [
                  ["reports", "Days with reports"],
                  ["agenda", "My agenda"],
                  ["all", "All fixtures"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCalShowFilter(k)}
                  className="w-full flex items-center gap-2 py-1 text-left text-[12px] text-[var(--text)] hover:text-white cursor-pointer"
                >
                  <span
                    className={`w-3.5 h-3.5 border flex items-center justify-center font-mono text-[9px] ${
                      calShowFilter === k ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)]"
                    }`}
                  >
                    {calShowFilter === k ? "✓" : ""}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Scout Filter */}
            {calScouts.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--rule)]">
                <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SCOUT</div>
                <div className="flex flex-wrap gap-1">
                  {["ALL", ...calScouts].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setCalScoutFilter(s)}
                      className={`px-2 py-1 border font-mono text-[9.5px] uppercase cursor-pointer ${
                        calScoutFilter === s
                          ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                          : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Leagues by country (23a): click a country to show only its matches */}
            <div className="space-y-1 pt-2 border-t border-[var(--rule)]">
              <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                <span>Leagues · {activeMatchCount} matches</span>
                {selectedLeagues.size > 0 && (
                  <button type="button" onClick={clearAllFilters} className="text-[var(--text)] hover:underline">Reset</button>
                )}
              </div>
              {competitionTree.map((grp) => {
                const on = grp.leagues.some((l) => selectedLeagues.has(l.name));
                return (
                  <button
                    key={grp.country}
                    type="button"
                    onClick={() => toggleCountryFilter(grp.leagues)}
                    title={grp.leagues.map((l) => l.name).join(" · ")}
                    className={`w-full flex items-center justify-between gap-2 border-b border-[var(--rule)] py-2 text-left text-[14px] ${on ? "text-[var(--text)] font-semibold" : "text-[var(--text)] hover:text-white"}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Bandera country={grp.country} size="xs" className="shrink-0" />
                      <span className="truncate">{grp.country}</span>
                      {on && <span className="font-mono text-[9px] text-[var(--text-muted)]">✓</span>}
                    </span>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)]">{grp.totalMatches}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Month Header + Highlight Chip + Calendar Grid */}
          <div className="space-y-4">
            <div className="pn px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button type="button" aria-label="Previous month" className="h-9 min-w-9 rounded-[2px] border border-[var(--rule-strong)] px-2.5 font-mono text-[11.5px] uppercase text-[var(--text)] hover:border-[var(--text-muted)]" onClick={() => setCalCurrentDate(new Date(calCurrentDate.getFullYear(), calCurrentDate.getMonth() - 1, 1))}>‹</button>
                <h2 className="min-w-[180px] text-center text-[22px] font-semibold text-white">{monthName}</h2>
                <button type="button" aria-label="Next month" className="h-9 min-w-9 rounded-[2px] border border-[var(--rule-strong)] px-2.5 font-mono text-[11.5px] uppercase text-[var(--text)] hover:border-[var(--text-muted)]" onClick={() => setCalCurrentDate(new Date(calCurrentDate.getFullYear(), calCurrentDate.getMonth() + 1, 1))}>›</button>
                <button type="button" className="h-9 min-w-9 rounded-[2px] border border-[var(--rule-strong)] px-2.5 font-mono text-[11.5px] uppercase text-[var(--text)] hover:border-[var(--text-muted)]" onClick={() => { const t = new Date(); setCalCurrentDate(new Date(t.getFullYear(), t.getMonth(), 1)); }}>Today</button>
              </div>

              {calHighlight && (
                <button
                  type="button"
                  onClick={() => setCalHighlight(null)}
                  className="px-2.5 py-1 border border-[var(--paper)] bg-[#1A1A18] font-mono text-[10px] uppercase text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{calHighlight.label} · {highlightedMatches.length} matches</span>
                  <span className="text-[var(--text-muted)]">✕</span>
                </button>
              )}

              {selectedLeagues.size > 0 && (
                <div className="flex items-center gap-1.5 text-xs border border-[var(--rule-strong)] px-2.5 py-1">
                  <span className="font-mono text-[10px] uppercase">Filtering: {selectedLeagues.size} league{selectedLeagues.size > 1 ? "s" : ""}</span>
                  <button onClick={clearAllFilters} className="hover:text-white underline text-[10px] ml-1">
                    Clear
                  </button>
                </div>
              )}
            </div>

            {isLoading ? (
              <LoadingState message="Loading monthly calendar fixtures..." />
            ) : (
              <MatchCalendar
                year={calCurrentDate.getFullYear()}
                month={calCurrentDate.getMonth()}
                matchesByDay={filteredDays}
                reportsByMatch={activeReportsByMatch}
                reportMetaByMatch={reportMetaByMatch}
                highlightedTeamNames={calHighlight?.teams || []}
                tzShort={tzShort}
                agenda={agenda}
                canOpen={(m) => canOpen(m as MatchRow)}
                onOpenMatch={(m) => setLineupMatch(m as MatchRow)}
                onOpenReport={(m) => router.push(`/matches/${encodeURIComponent(m.id)}/report?view=summary`)}
                onToggleAgenda={(m, e) => toggleAgendaMatch(m as MatchRow, e)}
              />
            )}
          </div>
        </div>
        );
      })() : tab === "my_reports" ? (
        <div className="pn p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase text-white">My Match Reports</h2>
              <p className="font-mono text-[10.5px] text-[var(--text-muted)] mt-0.5">
                {reportedItems.length} match observations logged
              </p>
            </div>
          </div>
          {reportedItems.length === 0 ? (
            <EmptyState
              title="No match reports yet"
              description="Open any played match and click Match report to rate players."
            />
          ) : (
            <div className="divide-y divide-[var(--rule)]">
              {reportedItems.map((r: any) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    router.push(
                      r?.spondaData?.matchId
                        ? `/matches/${encodeURIComponent(r.spondaData.matchId)}/report`
                        : `/reports/${r.id}`
                    )
                  }
                  className="w-full py-3 px-2 flex items-center justify-between gap-4 text-left hover:bg-[var(--hi)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-white truncate">
                      {r.playerName} <span className="text-[var(--text-muted)] font-normal">· {r.matchFixture}</span>
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)] mt-0.5">
                      {r.scoutName || "Scout"} · {r.observationDate || (r.createdAt || "").slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-[12px] font-bold text-white">
                      {r.overallRating != null ? `${Number(r.overallRating).toFixed(1)} /10` : "—"}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">Open →</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : tab === "agenda" ? (
        /* TAB CONTENT: SCOUTING AGENDA */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-navy-900/70 p-4 rounded-2xl border border-white/10 backdrop-blur-md">
            <div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-amber-400 fill-amber-400" />
                <span>My Scouting Agenda</span>
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Curate your personal watchlist of games to scout, track viewed matches and record scouting notes.
              </p>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter agenda matches..."
                  value={agendaSearch}
                  onChange={(e) => setAgendaSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-navy-950 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-primary"
                />
              </div>

              {Object.keys(agenda).length > 0 && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    if (window.confirm("Are you sure you want to clear your scouting agenda?")) {
                      updateAgenda({});
                    }
                  }}
                  className="text-red-400 hover:text-red-300 hover:bg-red-500/10 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Clear All
                </Button>
              )}
            </div>
          </div>

          {agendaLoading ? (
            <LoadingState message="Loading your scouting agenda..." />
          ) : Object.keys(agenda).length === 0 ? (
            <EmptyState
              title="Your Scouting Agenda is empty"
              description="Click the bookmark icon on any match in 'Today's Matches', 'Calendar', or 'Upcoming' to add fixtures you plan to scout."
            />
          ) : filteredAgendaMatches.length === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-white/15 bg-navy-950/40 text-xs text-muted-foreground">
              No matches found matching your search.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAgendaMatches.map((m) => {
                const item = agenda[m.id] || { id: m.id, addedAt: "" };
                const isWatched = !!item.watched;
                const { dateLabel, timeLabel } = formatMatchDateTime(m.date, m.timeConfirmed, played(m));

                return (
                  <Card
                    key={m.id}
                    className={`group relative overflow-hidden transition-all duration-200 ${
                      isWatched ? "border-emerald-500/40 bg-emerald-950/10" : "border-white/15 hover:border-white/30"
                    }`}
                  >
                    <VenueBackdrop venue={m.venue} known={m.venueImage} />
                    <CardContent className="relative p-4 flex flex-col justify-between h-full">
                      <div>
                        {/* Header bar */}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground mb-3">
                          <LeagueHeaderBadge
                            competition={m.competition}
                            competitionId={m.competitionId}
                            competitionCountry={m.competitionCountry}
                            competitionLogoUrl={m.competitionLogoUrl}
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => toggleWatched(m.id)}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 transition-colors ${
                                isWatched
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                  : "bg-white/10 text-slate-300 hover:bg-emerald-500/20 hover:text-emerald-300"
                              }`}
                              title={isWatched ? "Mark as pending" : "Mark as scouted / watched"}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{isWatched ? "Scouted" : "To Scout"}</span>
                            </button>
                            <button
                              onClick={(e) => toggleAgendaMatch(m, e)}
                              className="text-slate-400 hover:text-red-400 p-1 rounded transition-colors"
                              title="Remove from agenda"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Teams */}
                        <div className="space-y-2 py-2">
                          {[m.home, m.away].map((side, i) => (
                            <div key={i} className="flex items-center justify-between font-bold text-sm text-white drop-shadow-sm">
                              <span className="flex items-center gap-2 min-w-0">
                                <EscudoEquipo teamId={side.id} badgeUrl={side.badgeUrl} name={side.name} size={20} />
                                <span className="truncate">{side.name}</span>
                              </span>
                              <span className={played(m) ? "font-mono font-black text-white text-base" : "text-slate-400 font-mono"}>
                                {played(m) ? side.score ?? 0 : "-"}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Date & Location */}
                        <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-slate-200">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Clock className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                            <span className="truncate font-medium text-slate-200">
                              {dateLabel}
                              {timeLabel && (
                                <span className="text-white font-bold ml-1.5">· {timeLabel}</span>
                              )}
                            </span>
                          </div>
                          {played(m) ? (
                            <Badge variant="secondary" size="sm" className="font-bold text-white bg-white/15 border-white/20">Final</Badge>
                          ) : (
                            <Badge variant="outline" size="sm" className="font-semibold text-slate-200 border-white/20 bg-black/40">{m.status === "Fixture" ? "Scheduled" : m.status}</Badge>
                          )}
                        </div>

                        {m.venue && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                            <span className="truncate font-medium">{m.venue}</span>
                          </div>
                        )}
                      </div>

                      {/* Scouting Notes input */}
                      <div className="mt-4 pt-3 border-t border-white/10">
                        <textarea
                          placeholder="Add scouting notes (e.g. key players to watch, tactical focus)..."
                          value={item.notes || ""}
                          onChange={(e) => updateNotes(m.id, e.target.value)}
                          className="w-full h-16 p-2 rounded-xl bg-black/40 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400/60 resize-none"
                        />
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAB CONTENT: TODAY / UPCOMING / RESULTS LIST VIEW */
        <>
          {leagueId && league && (
            <MatchdayBar
              league={league}
              onSeason={(id) => {
                setLeagueSeason(id);
                setLeagueWeek(null);
              }}
              onWeek={setLeagueWeek}
            />
          )}
          {isLoading || (leagueId && (leagueLoading || !league)) ? (
            <LoadingState message="Loading matches..." />
          ) : error ? (
            <ErrorState title="Matches unavailable" message={error} onRetry={() => window.location.reload()} />
          ) : (leagueId ? listMatches.length === 0 : matches.length === 0) ? (
            <EmptyState
              title={tab === "today" ? "No matches scheduled for today" : "No matches found"}
              description={
                tab === "today"
                  ? "Check the 'Calendar' tab or 'Upcoming' fixtures to see all scheduled matches."
                  : "Matches appear after the next Opta data download of the selected leagues."
              }
            />
          ) : listMatches.length === 0 ? (
            <div className="p-12 text-center rounded-2xl border border-dashed border-white/15 bg-navy-950/40 text-xs text-muted-foreground">
              No matches found for the selected leagues. Try selecting &quot;All Competitions&quot;.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {listMatches.map((m) => {
                const { dateLabel, timeLabel } = formatMatchDateTime(m.date, m.timeConfirmed, played(m));
                const isBookmarked = !!agenda[m.id];
                return (
                  <Card
                    key={m.id}
                    onClick={canOpen(m) ? () => setLineupMatch(m) : undefined}
                    className={`group relative overflow-hidden transition-all duration-200 hover:border-white/30 ${
                      canOpen(m) ? "cursor-pointer" : ""
                    }`}
                  >
                    <VenueBackdrop venue={m.venue} known={m.venueImage} />
                    <CardContent className="relative p-4">
                      <div className="flex items-center justify-between gap-2 text-[11px] mb-3">
                        <LeagueHeaderBadge
                          competition={m.competition}
                          competitionId={m.competitionId}
                          competitionCountry={m.competitionCountry}
                          competitionLogoUrl={m.competitionLogoUrl}
                        />
                        <div className="flex items-center gap-2">
                          {m.week && <span className="shrink-0 font-semibold text-slate-200 bg-black/40 border border-white/10 px-2 py-0.5 rounded-md">Matchday {m.week}</span>}
                          <button
                            onClick={(e) => toggleAgendaMatch(m, e)}
                            className={`p-1 rounded-md transition-colors ${
                              isBookmarked
                                ? "text-amber-400 bg-amber-400/20"
                                : "text-slate-300 hover:text-amber-400 hover:bg-white/15 bg-black/40 border border-white/10"
                            }`}
                            title={isBookmarked ? "Remove from Scouting Agenda" : "Add to Scouting Agenda"}
                          >
                            {isBookmarked ? (
                              <BookmarkCheck className="w-4 h-4 fill-amber-400" />
                            ) : (
                              <Bookmark className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2 py-2">
                        {[m.home, m.away].map((side, i) => (
                          <div key={i} className="flex items-center justify-between font-bold text-sm text-[var(--text)]">
                            <span className="flex items-center gap-2 min-w-0">
                              <EscudoEquipo teamId={side.id} badgeUrl={side.badgeUrl} name={side.name} size={20} />
                              <span className="truncate">{side.name}</span>
                            </span>
                            <span className={played(m) ? "font-score font-bold text-[var(--text)] text-base" : "text-[var(--text-dim)] font-mono"}>
                              {played(m) ? side.score ?? 0 : "—"}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 pt-3 border-t border-[var(--rule)] flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Clock className="w-3.5 h-3.5 shrink-0 text-[var(--text-dim)]" />
                          <span className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                            {dateLabel}
                            {timeLabel && (
                              <span className="text-[var(--text)] font-bold ml-1.5">· {timeLabel}</span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {canOpen(m) && (
                            <span className="inline-flex items-center gap-1 border border-[#6EE891]/50 bg-[#6EE891]/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#6EE891]">
                              <Users className="h-3 w-3" /> LINEUPS
                            </span>
                          )}
                          {played(m) ? (
                            <span className="border border-[var(--panel-border)] bg-[#0C0C0C] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text)]">
                              FINAL
                            </span>
                          ) : (
                            <span className="border border-[var(--panel-border)] bg-[#0C0C0C] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                              {m.status === "Fixture" ? "SCHEDULED" : m.status}
                            </span>
                          )}
                        </div>
                      </div>
                      {m.venue && (
                        <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-200 truncate">
                          <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" />
                          <span className="truncate font-medium drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">{m.venue}</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
        </div>
      </div>
      <MatchLineupModal
        match={lineupMatch}
        onClose={() => setLineupMatch(null)}
        onPlayerClick={setQuickPlayer}
      />
      <MatchPlayerPopup
        playerId={quickPlayer}
        matchId={lineupMatch?.id ?? null}
        matchLabel={
          lineupMatch
            ? `${lineupMatch.home.name ?? "Home"} ${lineupMatch.home.score ?? "–"}–${lineupMatch.away.score ?? "–"} ${lineupMatch.away.name ?? "Away"}`
            : undefined
        }
        onClose={() => setQuickPlayer(null)}
        // The URL already holds ?match=…: Back on the profile reopens this lineup
        onOpenProfile={(id) => router.push(`/players/${encodeURIComponent(id)}?from=lineup`)}
      />
    </div>
  );
}