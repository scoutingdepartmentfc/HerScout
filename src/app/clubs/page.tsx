"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowRight, ArrowUp, Pencil, Search } from "lucide-react";
import { useThemeContext } from "@/context/ThemeContext";
import { LoadingState, ErrorState } from "@/components/ui/StatusStates";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { TierSelector } from "@/components/clubs/TierSelector";
import { MovesView } from "@/components/clubs/MovesView";
import { ClubsExploreView } from "@/components/clubs/ClubsExploreView";
import { CLUB_TIERS, LEAGUE_TIERS } from "@/lib/clubTiers";
import { scoreColor } from "@/lib/scorePalette";
import { bumpClubsVersion, clubsUrl, readClubsCache, writeClubsCache } from "@/lib/clubsCache";

interface LeagueRow {
  id: string;
  /** Competition that holds the tier: shared by the groups of a division (Segunda Federación I, II, III) */
  competitionId?: string;
  name: string;
  country: string | null;
  logoUrl: string | null;
  tier: string | null;
  clubCount: number;
}

interface ClubRow {
  id: string;
  name: string;
  country: string | null;
  badgeUrl: string | null;
  leagueId: string | null;
  leagueName: string | null;
  tier: string | null;
  optaRating: number | null;
  squadCount: number;
  avgOvr: number | null;
  squadValue: number;
}

type TierFilterChip = "ALL" | "T1" | "T2" | "T3" | "T4" | "T5_T7" | "NONE";
type ClubSortKey = "name" | "tier" | "opta" | "squad" | "ovr" | "value";

const fmtValue = (v: number) =>
  v <= 0 ? "—" : v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(1)}m` : `€${Math.round(v / 1000)}k`;

export default function ClubsPage() {
  const router = useRouter();
  const { isPlatformAdmin } = useThemeContext();

  const [leagues, setLeagues] = useState<LeagueRow[]>([]);
  const [clubs, setClubs] = useState<ClubRow[]>([]);
  const [stats, setStats] = useState({ totalLeagues: 0, totalClubs: 0, leaguesWithoutTier: 0, clubsWithoutTier: 0 });
  const [serverCanEdit, setServerCanEdit] = useState(false);
  const [editMode, setEditMode] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(null);
  const [clubsTab, setClubsTab] = useState<"explore" | "leagues_clubs" | "moves">("explore");
  // The Hub › Moves "→" opens /clubs?tab=moves
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "moves") setClubsTab("moves");
  }, []);
  const [tierChip, setTierChip] = useState<TierFilterChip>("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: ClubSortKey; dir: "asc" | "desc" }>({ key: "opta", dir: "desc" });

  const toggleSort = (key: ClubSortKey) => {
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  };

  const load = useCallback(async () => {
    const apply = (j: any) => {
      setLeagues(j.leagues || []);
      setClubs(j.clubs || []);
      setStats(j.stats || { totalLeagues: 0, totalClubs: 0, leaguesWithoutTier: 0, clubsWithoutTier: 0 });
      setServerCanEdit(!!j.canEdit);
    };
    // Lo último que se cargó en esta pestaña se pinta al instante; la petición lo refresca después
    const cached = readClubsCache();
    if (cached) {
      apply(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch(clubsUrl());
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to load clubs");
      apply(j);
      writeClubsCache(j);
    } catch (e: any) {
      if (!cached) setError(e.message || "Failed to load clubs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isAdmin = isPlatformAdmin && serverCanEdit;
  const canEditNow = isAdmin && editMode;

  const updateTier = async (kind: "league" | "club", id: string, tier: string | null) => {
    setSavingKey(`${kind}:${id}`);
    const compOf = (l: LeagueRow) => l.competitionId || l.id;
    const league = kind === "league" ? leagues.find((l) => l.id === id) : undefined;
    const targetId = league ? compOf(league) : id;
    try {
      const res = await fetch("/api/clubs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id: targetId, tier }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to update tier");
      bumpClubsVersion();

      if (kind === "league") {
        setLeagues((prev) => {
          const next = prev.map((l) => (compOf(l) === targetId ? { ...l, tier } : l));
          setStats((s) => ({ ...s, leaguesWithoutTier: next.filter((l) => !l.tier).length }));
          return next;
        });
      } else {
        setClubs((prev) => {
          const next = prev.map((c) => (c.id === id ? { ...c, tier } : c));
          setStats((s) => ({ ...s, clubsWithoutTier: next.filter((c) => !c.tier).length }));
          return next;
        });
      }
    } catch (e: any) {
      alert(e.message || "Failed to update tier");
    } finally {
      setSavingKey(null);
    }
  };

  const selectedLeague = useMemo(
    () => leagues.find((l) => l.id === selectedLeagueId) || null,
    [leagues, selectedLeagueId]
  );

  const clubsInScope = useMemo(() => {
    return clubs.filter((c) => {
      if (selectedLeagueId && c.leagueId !== selectedLeagueId) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!c.name.toLowerCase().includes(q) && !(c.leagueName || "").toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [clubs, selectedLeagueId, search]);

  const noTierCount = useMemo(() => clubsInScope.filter((c) => !c.tier).length, [clubsInScope]);

  const visibleClubs = useMemo(() => {
    const filtered = clubsInScope.filter((c) => {
      if (tierChip === "ALL") return true;
      if (tierChip === "NONE") return !c.tier;
      if (tierChip === "T5_T7") return c.tier === "T5" || c.tier === "T6" || c.tier === "T7";
      return c.tier === tierChip;
    });
    const dir = sort.dir === "asc" ? 1 : -1;
    const tierNum = (t: string | null) => (t ? Number(t.replace(/\D/g, "")) || 99 : 99);
    const numCmp = (a: number | null, b: number | null) => {
      if (a == null && b == null) return 0;
      if (a == null) return 1; // nulls always last
      if (b == null) return -1;
      return (a - b) * dir;
    };
    return [...filtered].sort((a, b) => {
      let res = 0;
      switch (sort.key) {
        case "name":
          res = a.name.localeCompare(b.name) * dir;
          break;
        case "tier":
          res = (tierNum(a.tier) - tierNum(b.tier)) * dir;
          break;
        case "opta":
          res = numCmp(a.optaRating, b.optaRating);
          break;
        case "squad":
          res = (a.squadCount - b.squadCount) * dir;
          break;
        case "ovr":
          res = numCmp(a.avgOvr, b.avgOvr);
          break;
        case "value":
          res = (a.squadValue - b.squadValue) * dir;
          break;
      }
      return res || (b.optaRating ?? -1) - (a.optaRating ?? -1) || a.name.localeCompare(b.name);
    });
  }, [clubsInScope, tierChip, sort]);

  if (loading) return <LoadingState message="Loading clubs and leagues..." />;
  if (error) return <ErrorState title="Clubs Unavailable" message={error} onRetry={load} />;

  const leagueTierIds = LEAGUE_TIERS.map((t) => t.id);
  const clubTierIds = CLUB_TIERS.map((t) => t.id);

  return (
    <div className="space-y-4 text-[var(--text)]">
      {/* Top Meta Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] border-b border-[var(--rule)] pb-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span>{stats.totalLeagues} LEAGUES · {stats.totalClubs} CLUBS</span>
          {(stats.leaguesWithoutTier > 0 || stats.clubsWithoutTier > 0) && (
            <span>
              {stats.leaguesWithoutTier} LEAGUES AND {stats.clubsWithoutTier} CLUBS WITHOUT TIER
            </span>
          )}
          <span className="text-[var(--text-dim)]">TIERS SET BY ADMIN / SPORTING DIRECTOR</span>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
              editMode
                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                : "border-[var(--panel-border)] bg-transparent text-[var(--text)] hover:border-[var(--rule-strong)]"
            }`}
          >
            <Pencil className="w-3 h-3" />
            {editMode ? "DONE" : "EDIT TIERS"}
          </button>
        )}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
          <h1 className="page-title">
            {clubsTab === "moves" ? "MOVES" : "CLUBS & LEAGUES"}
          </h1>
          <p className="page-subtitle">
            {clubsTab === "moves"
              ? "How moves work, by tier and by league. Faded = fewer than 3 moves. Every % shows its number of moves."
              : "Tag every league (L1–L5) and every club (T1–T7) with one click. Used for match context and recommendations."}
          </p>
        </div>

        <div className="font-mono text-[10px] uppercase tracking-[0.1em] flex items-center gap-2.5">
          <span className="text-[var(--text-dim)]">SCORING</span>
          <span className="text-[var(--s-90)]">90–100</span>
          <span className="text-[var(--s-80)]">80–89</span>
          <span className="text-[var(--s-72)]">72–79</span>
          <span className="text-[var(--s-60)]">60–71</span>
          <span className="text-[var(--text)]">0–59</span>
        </div>
      </div>

      {/* Sub-tabs: EXPLORE | TIERS | MOVES */}
      <div className="flex items-center gap-6 border-b border-[var(--rule)]">
        <button
          type="button"
          onClick={() => setClubsTab("explore")}
          className={`pb-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] border-b-2 -mb-px transition-colors cursor-pointer ${
            clubsTab === "explore"
              ? "border-[var(--text)] text-[var(--text)] font-bold"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          EXPLORE
        </button>
        <button
          type="button"
          onClick={() => setClubsTab("leagues_clubs")}
          className={`pb-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] border-b-2 -mb-px transition-colors cursor-pointer ${
            clubsTab === "leagues_clubs"
              ? "border-[var(--text)] text-[var(--text)] font-bold"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          TIERS
        </button>
        <button
          type="button"
          onClick={() => setClubsTab("moves")}
          className={`pb-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] border-b-2 -mb-px transition-colors cursor-pointer ${
            clubsTab === "moves"
              ? "border-[var(--text)] text-[var(--text)] font-bold"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          MOVES
        </button>
      </div>

      {clubsTab === "explore" ? (
        <ClubsExploreView leagues={leagues} clubs={clubs} />
      ) : clubsTab === "moves" ? (
        <MovesView leagues={leagues} clubs={clubs} isAdmin={isAdmin} />
      ) : (
        <>

      {/* Main 2-column split */}
      <div className="grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] gap-4 items-start">
        {/* LEFT: Leagues table */}
        <div className="pn overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--rule)]">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              LEAGUES · L1–L5
            </span>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
              L1 TOP → L5 LOWER
            </span>
          </div>

          <div className="max-h-[calc(100vh-240px)] overflow-y-auto divide-y divide-[var(--rule)]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-2 px-4 py-2 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] bg-[#0E0E0D]">
              <span>LEAGUE</span>
              <span>{canEditNow ? "TIER · CLICK" : "LEAGUE TIER"}</span>
              <span className="text-right">CLUBS</span>
            </div>

            {leagues.map((l) => {
              const selected = l.id === selectedLeagueId;
              const flag = getFlagUrl(l.country, 40);
              return (
                <div
                  key={l.id}
                  onClick={() => setSelectedLeagueId((cur) => (cur === l.id ? null : l.id))}
                  className={`grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-2 px-4 py-2.5 cursor-pointer transition-colors ${
                    selected ? "bg-[var(--hi)]" : "hover:bg-[var(--hi)]/50"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-3.5 overflow-hidden bg-[#1B1B1A] shrink-0 flex items-center justify-center">
                      {flag ? (
                        <img src={flag} alt={l.country || ""} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[8px] text-[var(--text-dim)]">🌐</span>
                      )}
                    </span>
                    <span className={`text-[12.5px] truncate ${selected ? "font-bold text-[var(--text)]" : "font-medium text-[var(--text)]"}`}>
                      {l.name}
                    </span>
                  </div>

                  <TierSelector
                    options={leagueTierIds}
                    value={l.tier}
                    editable={canEditNow}
                    busy={savingKey === `league:${l.id}`}
                    onSelect={(t) => updateTier("league", l.id, t)}
                  />

                  <span className="text-right font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">{l.clubCount}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Clubs table */}
        <div className="pn overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--rule)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mr-1">
                {selectedLeague ? `${selectedLeague.name.toUpperCase()} · ` : ""}CLUBS
              </span>
              {(
                [
                  ["ALL", "ALL"],
                  ["T1", "T1"],
                  ["T2", "T2"],
                  ["T3", "T3"],
                  ["T4", "T4"],
                  ["T5_T7", "T5–T7"],
                  ["NONE", `NO TIER · ${noTierCount}`],
                ] as [TierFilterChip, string][]
              ).map(([key, label]) => {
                const active = tierChip === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTierChip(key)}
                    className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                      active
                        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                        : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
              {selectedLeagueId && (
                <button
                  type="button"
                  onClick={() => setSelectedLeagueId(null)}
                  className="ml-1 font-mono text-[10px] uppercase text-[var(--text-muted)] underline hover:text-[var(--text)]"
                >
                  CLEAR
                </button>
              )}
            </div>

            <div className="relative w-full sm:w-[200px]">
              <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search club..."
                className="w-full border border-[var(--panel-border)] bg-[#0C0C0C] pl-8 pr-2.5 py-1.5 text-[11.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--text)]"
              />
            </div>
          </div>

          <div className="max-h-[calc(100vh-240px)] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#0E0E0D] z-10 border-b border-[var(--rule)]">
                <tr className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  <th className="px-4 py-2.5 cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("name")}>
                    CLUB
                    {sort.key === "name" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2.5 cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("tier")}>
                    {canEditNow ? "CLUB TIER · CLICK" : "CLUB TIER"}
                    {sort.key === "tier" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2.5 text-right cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("opta")}>
                    OPTA
                    {sort.key === "opta" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2.5 text-right cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("squad")}>
                    SQUAD
                    {sort.key === "squad" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2.5 text-right cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("ovr")}>
                    AVG OVR
                    {sort.key === "ovr" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2.5 text-right cursor-pointer hover:text-[var(--text)] select-none font-normal" onClick={() => toggleSort("value")}>
                    SQUAD VALUE
                    {sort.key === "value" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-3 py-2.5 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule)] text-[12.5px]">
                {visibleClubs.map((c) => {
                  const cFlag = getFlagUrl(c.country, 40);
                  return (
                  <tr
                    key={c.id}
                    onClick={() => router.push(`/clubs/${c.id}`)}
                    className="hover:bg-[var(--hi)]/60 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <Link
                        href={`/clubs/${c.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-2.5 text-[var(--text)] hover:underline"
                      >
                        <EscudoEquipo teamId={c.id} badgeUrl={c.badgeUrl} name={c.name} size={36} />
                        <span className="font-semibold">{c.name}</span>
                        {(cFlag || c.leagueName) && (
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[var(--text-dim)]">
                            {cFlag && <img src={cFlag} alt={c.country || ""} className="w-3.5 h-2.5 object-cover shrink-0" />}
                            {c.leagueName && <span className="truncate max-w-[150px]">{c.leagueName}</span>}
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      <TierSelector
                        options={clubTierIds}
                        value={c.tier}
                        editable={canEditNow}
                        showUnsetHint={canEditNow}
                        busy={savingKey === `club:${c.id}`}
                        onSelect={(t) => updateTier("club", c.id, t)}
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {c.optaRating != null ? c.optaRating.toFixed(1) : "—"}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {c.squadCount}
                    </td>
                    <td className="px-2 py-2.5 text-right font-score text-[13px] font-bold tabular-nums">
                      {c.avgOvr != null ? (
                        <span style={{ color: scoreColor(c.avgOvr, 100) }}>{c.avgOvr}</span>
                      ) : (
                        <span className="text-[var(--text-dim)]">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[11.5px] text-[var(--text)] tabular-nums">
                      {fmtValue(c.squadValue)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[var(--text-dim)]">
                      <ArrowRight className="w-3.5 h-3.5 inline" />
                    </td>
                  </tr>
                  );
                })}
                {visibleClubs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center font-mono text-[11px] text-[var(--text-dim)]">
                      No clubs match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
        {isAdmin
          ? "CLICK EDIT TIERS TO SET LEAGUE (L1–L5) OR CLUB (T1–T7) TIERS · CLICK A CLUB TO OPEN ITS PAGE"
          : "ONLY ADMIN AND SPORTING DIRECTOR CAN CHANGE TIERS · CLICK A CLUB TO OPEN ITS PAGE"}
      </div>
        </>
      )}
    </div>
  );
}
