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
import { CLUB_TIERS, LEAGUE_TIERS } from "@/lib/clubTiers";
import { scoreColor } from "@/lib/scorePalette";

interface LeagueRow {
  id: string;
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
  const [tierChip, setTierChip] = useState<TierFilterChip>("ALL");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: ClubSortKey; dir: "asc" | "desc" }>({ key: "opta", dir: "desc" });

  const toggleSort = (key: ClubSortKey) => {
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/clubs", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to load clubs");
      setLeagues(j.leagues || []);
      setClubs(j.clubs || []);
      setStats(j.stats || { totalLeagues: 0, totalClubs: 0, leaguesWithoutTier: 0, clubsWithoutTier: 0 });
      setServerCanEdit(!!j.canEdit);
    } catch (e: any) {
      setError(e.message || "Failed to load clubs");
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
    try {
      const res = await fetch("/api/clubs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, id, tier }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to update tier");

      if (kind === "league") {
        setLeagues((prev) => {
          const next = prev.map((l) => (l.id === id ? { ...l, tier } : l));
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
    <div className="space-y-3 text-[#e6edf7]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-[22px] font-extrabold uppercase tracking-tight text-white">Clubs &amp; Leagues</h1>
          <span className="text-[12px] text-[#8796b3]">
            {stats.totalLeagues} leagues · {stats.totalClubs} clubs
            {(stats.leaguesWithoutTier > 0 || stats.clubsWithoutTier > 0) && (
              <>
                {" · "}
                <span className="text-[#c8d3e6]">
                  {stats.leaguesWithoutTier} leagues and {stats.clubsWithoutTier} clubs without tier
                </span>
              </>
            )}
          </span>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
              editMode
                ? "bg-[#e6edf7] text-[#0A0A14] border-[#e6edf7]"
                : "border-[#253759] bg-[#0b1426] text-[#e6edf7] hover:border-[#e6edf7]/60"
            }`}
          >
            <Pencil className="w-3 h-3" />
            {editMode ? "Done" : "Edit"}
          </button>
        )}
      </div>

      {/* Main 2-column split (7a) */}
      <div className="grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] gap-4 items-start">
        {/* LEFT: Leagues table */}
        <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/90 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#1c2a45]">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8796b3]">Leagues · League Tier</span>
            <span className="text-[10px] text-[#8796b3]">L1 top → L5 lower</span>
          </div>

          <div className="max-h-[calc(100vh-210px)] overflow-y-auto divide-y divide-[#131d33]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-2 px-3.5 py-2 text-[9.5px] font-bold uppercase tracking-wider text-[#5a6884] bg-[#081022]/60">
              <span>League</span>
              <span>{canEditNow ? "Tier · Click" : "Tier"}</span>
              <span className="text-right">Clubs</span>
            </div>

            {leagues.map((l) => {
              const selected = l.id === selectedLeagueId;
              const flag = getFlagUrl(l.country, 40);
              return (
                <div
                  key={l.id}
                  onClick={() => setSelectedLeagueId((cur) => (cur === l.id ? null : l.id))}
                  className={`grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-2 px-3.5 py-2 cursor-pointer transition-colors ${
                    selected ? "bg-[#132145]/90" : "hover:bg-white/[0.025]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-3.5 rounded-[2px] overflow-hidden bg-[#132145] shrink-0 flex items-center justify-center">
                      {flag ? (
                        <img src={flag} alt={l.country || ""} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[8px] text-[#8796b3]">🌐</span>
                      )}
                    </span>
                    <span className={`text-[12px] truncate ${selected ? "font-bold text-white" : "font-medium text-[#e6edf7]"}`}>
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

                  <span className="text-right font-mono text-[11.5px] text-[#8796b3] tabular-nums">{l.clubCount}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Clubs table */}
        <div className="rounded-[10px] border border-[#1c2a45] bg-[#0a1326]/90 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#1c2a45]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#8796b3] mr-1">
                {selectedLeague ? `${selectedLeague.name} · ` : ""}Clubs · Club Tier
              </span>
              {(
                [
                  ["ALL", "All"],
                  ["T1", "T1"],
                  ["T2", "T2"],
                  ["T3", "T3"],
                  ["T4", "T4"],
                  ["T5_T7", "T5–T7"],
                  ["NONE", `No tier · ${noTierCount}`],
                ] as [TierFilterChip, string][]
              ).map(([key, label]) => {
                const active = tierChip === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTierChip(key)}
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold border transition-colors ${
                      active
                        ? "bg-[#e6edf7] text-[#0A0A14] border-[#e6edf7]"
                        : "border-[#253759] text-[#8796b3] hover:text-[#e6edf7]"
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
                  className="ml-1 text-[10px] text-[#8796b3] underline hover:text-white"
                >
                  Clear league
                </button>
              )}
            </div>

            <div className="relative w-full sm:w-[210px]">
              <Search className="w-3.5 h-3.5 text-[#8796b3] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search club..."
                className="w-full rounded-[6px] border border-[#1c2a45] bg-[#081022] pl-8 pr-2.5 py-1 text-[11.5px] text-[#e6edf7] placeholder:text-[#5a6884] focus:outline-none focus:border-[#8796b3]"
              />
            </div>
          </div>

          <div className="max-h-[calc(100vh-210px)] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[#081022] z-10 border-b border-[#1c2a45]">
                <tr className="text-[9.5px] font-bold uppercase tracking-wider text-[#5a6884]">
                  <th className="px-3.5 py-2 cursor-pointer hover:text-white select-none" onClick={() => toggleSort("name")}>
                    Club
                    {sort.key === "name" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2 cursor-pointer hover:text-white select-none" onClick={() => toggleSort("tier")}>
                    {canEditNow ? "Club Tier · Click to set" : "Club Tier"}
                    {sort.key === "tier" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2 text-right cursor-pointer hover:text-white select-none" onClick={() => toggleSort("opta")}>
                    Opta
                    {sort.key === "opta" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2 text-right cursor-pointer hover:text-white select-none" onClick={() => toggleSort("squad")}>
                    Squad
                    {sort.key === "squad" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2 text-right cursor-pointer hover:text-white select-none" onClick={() => toggleSort("ovr")}>
                    Avg OVR
                    {sort.key === "ovr" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-2 py-2 text-right cursor-pointer hover:text-white select-none" onClick={() => toggleSort("value")}>
                    Squad Value
                    {sort.key === "value" && (sort.dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />)}
                  </th>
                  <th className="px-3 py-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#131d33] text-[12px]">
                {visibleClubs.map((c) => {
                  const cFlag = getFlagUrl(c.country, 40);
                  return (
                  <tr
                    key={c.id}
                    onClick={() => router.push(`/clubs/${c.id}`)}
                    className="hover:bg-white/[0.025] cursor-pointer transition-colors"
                  >
                    <td className="px-3.5 py-2 whitespace-nowrap">
                      <Link
                        href={`/clubs/${c.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-2.5 text-[#e6edf7] hover:underline"
                      >
                        <EscudoEquipo teamId={c.id} badgeUrl={c.badgeUrl} name={c.name} size={22} />
                        <span className="font-semibold">{c.name}</span>
                        {(cFlag || c.leagueName) && (
                          <span className="inline-flex items-center gap-1.5 text-[10.5px] font-normal text-[#8796b3]">
                            {cFlag && <img src={cFlag} alt={c.country || ""} className="w-3.5 h-2.5 rounded-[2px] object-cover shrink-0" />}
                            {c.leagueName && <span className="truncate max-w-[180px]">{c.leagueName}</span>}
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <TierSelector
                        options={clubTierIds}
                        value={c.tier}
                        editable={canEditNow}
                        showUnsetHint={canEditNow}
                        busy={savingKey === `club:${c.id}`}
                        onSelect={(t) => updateTier("club", c.id, t)}
                      />
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[11.5px] text-[#c8d3e6] tabular-nums">
                      {c.optaRating != null ? c.optaRating.toFixed(1) : "—"}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[11.5px] text-[#c8d3e6] tabular-nums">
                      {c.squadCount}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[12px] font-extrabold tabular-nums">
                      {c.avgOvr != null ? (
                        <span style={{ color: scoreColor(c.avgOvr, 100) }}>{c.avgOvr}</span>
                      ) : (
                        <span className="text-[#5a6884]">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right font-mono text-[11.5px] text-[#e6edf7] tabular-nums">
                      {fmtValue(c.squadValue)}
                    </td>
                    <td className="px-3 py-2 text-right text-[#8796b3]">
                      <ArrowRight className="w-3.5 h-3.5 inline" />
                    </td>
                  </tr>
                  );
                })}
                {visibleClubs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[12px] text-[#8796b3]">
                      No clubs match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="text-[11px] text-[#5a6884]">
        {isAdmin
          ? "Click Edit to set League (L1–L5) or Club (T1–T7) tiers · click a club name to open its page."
          : "Read-only tier view (Administrator login required to edit) · click a club name to open its page."}
      </div>
    </div>
  );
}
