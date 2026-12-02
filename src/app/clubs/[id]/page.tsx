"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Pencil } from "lucide-react";
import { useThemeContext } from "@/context/ThemeContext";
import { LoadingState, ErrorState } from "@/components/ui/StatusStates";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { TierSelector } from "@/components/clubs/TierSelector";
import {
  CLUB_TIERS,
  CLUB_TIER_MAP,
  LEAGUE_TIERS,
  POSITION_GROUP_ORDER,
  type ClubTier,
  type PositionGroupKey,
} from "@/lib/clubTiers";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";

type TabKey = "squad" | "matches" | "recommended";
type SquadSortKey = "player" | "age" | "ovr" | "value" | "contract" | "mp" | "min" | "gls";
type RecSortKey = "player" | "age" | "ovr" | "value" | "contract";

const fmtValue = (v: number | null | undefined) =>
  !v || v <= 0 ? "—" : v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(2)}m` : `€${Math.round(v / 1000)}k`;

const fmtDate = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d.getTime()) ? v : d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const fmtShortDate = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d.getTime()) ? v : d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
};

const REC_POS_CODES = ["ALL", "GK", "CB", "FB", "DMF", "CM", "AM", "W", "ST"] as const;

function matchesRecPos(pos: string, filterCode: string): boolean {
  if (filterCode === "ALL") return true;
  const c = getPositionBadge(pos).code;
  if (filterCode === "FB") return c === "RB" || c === "LB" || c === "RWB" || c === "LWB";
  if (filterCode === "CB") return c === "CB" || c === "RCB" || c === "LCB";
  if (filterCode === "DMF") return c === "CDM" || c === "DMF";
  if (filterCode === "CM") return c === "CM" || c === "RM" || c === "LM";
  if (filterCode === "AM") return c === "CAM" || c === "OMF";
  if (filterCode === "W") return c === "RW" || c === "LW" || c === "WIN";
  if (filterCode === "ST") return c === "ST" || c === "CF";
  return c === filterCode;
}

export default function ClubDetailPage() {
  const params = useParams();
  const router = useRouter();
  const clubId = params?.id as string;
  const { isPlatformAdmin } = useThemeContext();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("squad");
  const [editMode, setEditMode] = useState(false);
  const [savingTier, setSavingTier] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Squad sort (default Value DESC)
  const [squadSort, setSquadSort] = useState<{ key: SquadSortKey; dir: "asc" | "desc" }>({
    key: "value",
    dir: "desc",
  });

  // Recommended filters & sort
  const [fitFilter, setFitFilter] = useState<string[]>(["Now", "Can also play"]);
  const [recPos, setRecPos] = useState<string>("ALL");
  const [minAge, setMinAge] = useState<string>("");
  const [maxAge, setMaxAge] = useState<string>("");
  const [maxValK, setMaxValK] = useState<string>("");
  const [contractBefore, setContractBefore] = useState<string>("");
  const [fromLeagueTiers, setFromLeagueTiers] = useState<string[]>([]);
  const [reportDecisionFilter, setReportDecisionFilter] = useState<"sign_follow" | "all">("sign_follow");
  const [recSort, setRecSort] = useState<{ key: RecSortKey; dir: "asc" | "desc" }>({ key: "value", dir: "desc" });
  const [filterSavedToast, setFilterSavedToast] = useState(false);

  const load = useCallback(async () => {
    if (!clubId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to load club");
      setData(j);
    } catch (e: any) {
      setError(e.message || "Failed to load club");
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    load();
  }, [load]);

  // Restore saved recommended filter
  useEffect(() => {
    if (!clubId) return;
    try {
      const raw = localStorage.getItem(`herscout:club-rec-filter:${clubId}`);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (Array.isArray(saved.fitFilter)) setFitFilter(saved.fitFilter);
      if (typeof saved.recPos === "string") setRecPos(saved.recPos);
      if (typeof saved.minAge === "string") setMinAge(saved.minAge);
      if (typeof saved.maxAge === "string") setMaxAge(saved.maxAge);
      if (typeof saved.maxValK === "string") setMaxValK(saved.maxValK);
      if (typeof saved.contractBefore === "string") setContractBefore(saved.contractBefore);
      if (Array.isArray(saved.fromLeagueTiers)) setFromLeagueTiers(saved.fromLeagueTiers);
      if (saved.reportDecisionFilter) setReportDecisionFilter(saved.reportDecisionFilter);
    } catch {
      // ignore invalid saved filter
    }
  }, [clubId]);

  const isAdmin = isPlatformAdmin && !!data?.canEdit;
  const canEditNow = isAdmin && editMode;

  const handleSetTier = async (tier: string | null) => {
    setSavingTier(true);
    try {
      const res = await fetch("/api/clubs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "club", id: clubId, tier }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to update tier");
      await load();
    } catch (e: any) {
      alert(e.message || "Failed to update tier");
    } finally {
      setSavingTier(false);
    }
  };

  const toggleSquadSort = (key: SquadSortKey) => {
    setSquadSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  };

  const toggleRecSort = (key: RecSortKey) => {
    setRecSort((cur) => (cur.key === key ? { key, dir: cur.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
  };

  const squadGrouped = useMemo(() => {
    const squad: any[] = data?.squad || [];
    const byGroup = new Map<PositionGroupKey, any[]>();
    for (const g of POSITION_GROUP_ORDER) byGroup.set(g, []);
    for (const p of squad) {
      const g = (p.positionGroup as PositionGroupKey) || "MIDFIELDERS";
      (byGroup.get(g) || byGroup.get("MIDFIELDERS")!).push(p);
    }
    const dir = squadSort.dir === "asc" ? 1 : -1;
    const cmp = (a: any, b: any) => {
      switch (squadSort.key) {
        case "player":
          return a.matchName.localeCompare(b.matchName) * dir;
        case "age":
          return ((a.age ?? -1) - (b.age ?? -1)) * dir;
        case "ovr":
          return ((a.ovr ?? -1) - (b.ovr ?? -1)) * dir;
        case "value":
          return ((a.marketValue ?? -1) - (b.marketValue ?? -1)) * dir;
        case "contract":
          return ((a.monthsLeft ?? 9999) - (b.monthsLeft ?? 9999)) * dir;
        case "mp":
          return ((a.matchesPlayed ?? -1) - (b.matchesPlayed ?? -1)) * dir;
        case "min":
          return ((a.minutesPlayed ?? -1) - (b.minutesPlayed ?? -1)) * dir;
        case "gls":
          return ((a.goals ?? -1) - (b.goals ?? -1)) * dir;
      }
    };
    return POSITION_GROUP_ORDER.map((g) => ({
      group: g,
      rows: (byGroup.get(g) || []).sort(cmp),
    })).filter((x) => x.rows.length > 0);
  }, [data?.squad, squadSort]);

  const squadNeeds = useMemo(() => {
    const squad: any[] = data?.squad || [];
    const counts = new Map<string, number>();
    for (const p of squad) {
      if (p.monthsLeft == null || p.monthsLeft >= 12) continue;
      const code = getPositionBadge(p.position).code;
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({ code, count }));
  }, [data?.squad]);

  const filteredRecommended = useMemo(() => {
    const list: any[] = data?.recommended || [];
    return list.filter((p) => {
      if (fitFilter.length > 0 && !fitFilter.includes(p.fit)) return false;
      if (!matchesRecPos(p.position, recPos)) return false;
      if (minAge && (p.age == null || p.age < Number(minAge))) return false;
      if (maxAge && (p.age == null || p.age > Number(maxAge))) return false;
      if (maxValK && (p.marketValue == null || p.marketValue > Number(maxValK) * 1000)) return false;
      if (contractBefore && (!p.contractUntil || p.contractUntil > contractBefore)) return false;
      if (fromLeagueTiers.length > 0 && (!p.fromLeagueTier || !fromLeagueTiers.includes(p.fromLeagueTier))) return false;
      if (reportDecisionFilter === "sign_follow") {
        const d = (p.lastReport?.decision || "").toLowerCase();
        if (!d.includes("sign") && !d.includes("monitor") && !d.includes("follow")) return false;
      }
      return true;
    });
  }, [data?.recommended, fitFilter, recPos, minAge, maxAge, maxValK, contractBefore, fromLeagueTiers, reportDecisionFilter]);

  const recommendedGrouped = useMemo(() => {
    const byGroup = new Map<PositionGroupKey, any[]>();
    for (const g of POSITION_GROUP_ORDER) byGroup.set(g, []);
    for (const p of filteredRecommended) {
      const g = (p.positionGroup as PositionGroupKey) || "MIDFIELDERS";
      (byGroup.get(g) || byGroup.get("MIDFIELDERS")!).push(p);
    }
    const dir = recSort.dir === "asc" ? 1 : -1;
    const cmp = (a: any, b: any) => {
      switch (recSort.key) {
        case "player":
          return a.matchName.localeCompare(b.matchName) * dir;
        case "age":
          return ((a.age ?? -1) - (b.age ?? -1)) * dir;
        case "ovr":
          return ((a.ovr ?? -1) - (b.ovr ?? -1)) * dir;
        case "value":
          return ((a.marketValue ?? -1) - (b.marketValue ?? -1)) * dir;
        case "contract":
          return ((a.monthsLeft ?? 9999) - (b.monthsLeft ?? 9999)) * dir;
      }
    };
    return POSITION_GROUP_ORDER.map((g) => ({
      group: g,
      rows: (byGroup.get(g) || []).sort(cmp),
    })).filter((x) => x.rows.length > 0);
  }, [filteredRecommended, recSort]);

  if (loading) return <LoadingState message="Loading club profile..." />;
  if (error || !data?.club) return <ErrorState title="Club Unavailable" message={error || "Not found"} onRetry={load} />;

  const { club, kpis, tierHistory, matches } = data;
  const flag = getFlagUrl(club.country, 40);
  const tierMeta = club.tier ? CLUB_TIER_MAP.get(club.tier as ClubTier) : null;

  const SortIndicator = ({ active, dir }: { active: boolean; dir: "asc" | "desc" }) =>
    active ? (
      dir === "desc" ? <ArrowDown className="w-3 h-3 inline ml-0.5" /> : <ArrowUp className="w-3 h-3 inline ml-0.5" />
    ) : null;

  return (
    <div className="space-y-4 text-[var(--text)]">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
        <Link
          href="/clubs"
          className="inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          CLUBS &amp; LEAGUES {club.leagueName ? `/ ${club.leagueName}` : ""}
        </Link>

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
            {editMode ? "DONE" : "EDIT TIER"}
          </button>
        )}
      </div>

      {/* Club Header */}
      <div className="flex flex-wrap items-center justify-between gap-6 border-b border-[var(--rule)] pb-4">
        <div className="flex flex-wrap items-center gap-6">
          {/* Crest & Identity */}
          <div className="flex items-center gap-4">
            <EscudoEquipo teamId={club.id} badgeUrl={club.badgeUrl} name={club.name} size={56} />
            <div>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                {club.name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                {flag && <img src={flag} alt={club.country || ""} className="w-4 h-3 object-cover" />}
                <span>{club.leagueName || "—"}</span>
                {club.leagueTier && (
                  <span className="border border-[var(--panel-border)] bg-[#0C0C0C] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text)]">
                    {club.leagueTier}
                  </span>
                )}
                {club.leaguePosition && <span>· {club.leaguePosition}</span>}
                {club.stadium && <span>· {club.stadium}</span>}
                {club.optaRating != null && <span>· OPTA {club.optaRating.toFixed(1)}</span>}
              </div>
            </div>
          </div>

          {/* Club Tier Selector */}
          <div className="space-y-1.5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]">CLUB TIER</div>
            <TierSelector
              options={CLUB_TIERS.map((t) => t.id)}
              value={club.tier}
              editable={canEditNow}
              busy={savingTier}
              onSelect={handleSetTier}
            />
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
              {tierMeta ? tierMeta.name : "No tier"}
              {club.tierUpdatedBy ? ` · SET BY ${club.tierUpdatedBy}` : ""}
              {club.tierUpdatedAt ? ` · ${fmtDate(club.tierUpdatedAt)}` : ""}
              {tierHistory.length > 0 && (
                <>
                  {" · "}
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    className="underline hover:text-[var(--text)]"
                  >
                    HISTORY
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* KPIs */}
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SQUAD</div>
            <div className="font-score text-[22px] font-bold text-[var(--text)] tabular-nums mt-0.5">{kpis.squadCount}</div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">AVG AGE</div>
            <div className="font-score text-[22px] font-bold text-[var(--text)] tabular-nums mt-0.5">{kpis.avgAge ?? "—"}</div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">AVG OVR</div>
            <div
              className="font-score text-[22px] font-bold tabular-nums mt-0.5"
              style={{ color: kpis.avgOvr != null ? scoreColor(kpis.avgOvr, 100) : "var(--text-dim)" }}
            >
              {kpis.avgOvr ?? "—"}
            </div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SQUAD VALUE</div>
            <div className="font-score text-[22px] font-bold text-[var(--text)] tabular-nums mt-0.5">{fmtValue(kpis.squadValue)}</div>
          </div>
          <div>
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">CONTRACTS &lt; 12 MO</div>
            <div
              className="font-score text-[22px] font-bold tabular-nums mt-0.5"
              style={{ color: kpis.contractsExpiring12m > 0 ? "#D21F12" : "var(--text)" }}
            >
              {kpis.contractsExpiring12m}
            </div>
          </div>
        </div>
      </div>

      {/* Optional Tier History Drawer */}
      {showHistory && tierHistory.length > 0 && (
        <div className="pn p-3.5 text-[11px] space-y-1.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mb-1">CLUB TIER HISTORY</div>
          {tierHistory.map((h: any) => (
            <div key={h.id} className="flex items-center justify-between text-[var(--text-muted)]">
              <span>
                {h.old_tier || "None"} → <strong className="text-[var(--text)]">{h.new_tier || "None"}</strong> · by {h.changed_by}
              </span>
              <span className="font-mono text-[var(--text-dim)]">{fmtDate(h.changed_at)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-[var(--rule)]">
        <div className="flex items-center gap-6">
          {(
            [
              ["squad", "SQUAD"],
              ["matches", "MATCHES"],
              ["recommended", `RECOMMENDED FOR ${club.tier || "CLUB"}`],
            ] as [TabKey, string][]
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`pb-2.5 font-mono text-[10.5px] uppercase tracking-[0.12em] border-b-2 -mb-px transition-colors cursor-pointer ${
                  active ? "border-[var(--text)] text-[var(--text)] font-bold" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <span className="hidden sm:inline font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)] pb-2">
          {tab === "squad"
            ? "GROUPED BY POSITION · CLICK A COLUMN HEADER TO SORT"
            : tab === "recommended"
              ? "PLAYERS WHOSE LATEST FULL REPORT FITS THIS CLUB'S TIER"
              : `${matches.length} MATCHES`}
        </span>
      </div>

      {/* TAB 1: SQUAD */}
      {tab === "squad" && (
        <div className="pn overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--rule)] font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] bg-[#0E0E0D]">
                <th className="px-3.5 py-2.5 cursor-pointer hover:text-white" onClick={() => toggleSquadSort("player")}>
                  Player <SortIndicator active={squadSort.key === "player"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5">Nat</th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("age")}>
                  Age <SortIndicator active={squadSort.key === "age"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5">Position</th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("ovr")}>
                  OVR <SortIndicator active={squadSort.key === "ovr"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("value")}>
                  Value <SortIndicator active={squadSort.key === "value"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5 cursor-pointer hover:text-white" onClick={() => toggleSquadSort("contract")}>
                  Contract <SortIndicator active={squadSort.key === "contract"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("mp")}>
                  MP <SortIndicator active={squadSort.key === "mp"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("min")}>
                  Min <SortIndicator active={squadSort.key === "min"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleSquadSort("gls")}>
                  Gls <SortIndicator active={squadSort.key === "gls"} dir={squadSort.dir} />
                </th>
                <th className="px-2 py-2.5">Form</th>
                <th className="px-2 py-2.5 w-6" />
              </tr>
            </thead>
            <tbody className="text-[12px]">
              {squadGrouped.map(({ group, rows }) => (
                <React.Fragment key={group}>
                  <tr className="bg-[#0E0E0D] border-y border-[var(--rule)]">
                    <td colSpan={12} className="px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                      {group} · {rows.length}
                    </td>
                  </tr>
                  {rows.map((p: any) => {
                    const pFlag = getFlagUrl(p.country, 40);
                    const badge = getPositionBadge(p.position);
                    const expiring = p.monthsLeft != null && p.monthsLeft < 12;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => router.push(`/players/${p.id}`)}
                        className="border-b border-[var(--rule)] hover:bg-white/[0.025] cursor-pointer transition-colors"
                      >
                        <td className="px-3.5 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full border border-white/15 bg-[#1B1B1A] overflow-hidden shrink-0">
                              {p.photoUrl && <img src={p.photoUrl} alt={p.matchName} className="w-full h-full object-cover object-top" />}
                            </div>
                            <span className="font-semibold text-[var(--text)]">{p.matchName}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2">
                          {pFlag ? <img src={pFlag} alt={p.country || ""} className="w-4 h-3 rounded-[2px] object-cover" /> : "—"}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-[var(--text)]">{p.age ?? "—"}</td>
                        <td className="px-2 py-2 leading-tight">
                          <div className="font-bold text-[var(--text)]">{badge.code}</div>
                          {p.positionalProfile && <div className="text-[10px] text-[var(--text-muted)]">{p.positionalProfile}</div>}
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-extrabold tabular-nums">
                          {p.ovr != null ? <span style={{ color: scoreColor(p.ovr, 100) }}>{p.ovr}</span> : <span className="text-[var(--text-dim)]">—</span>}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--text)]">{fmtValue(p.marketValue)}</td>
                        <td className="px-2 py-2 leading-tight whitespace-nowrap">
                          <div className={expiring ? "text-[#F05252] font-semibold" : "text-[var(--text)]"}>
                            {expiring && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#F05252] mr-1.5 align-middle" />}
                            {fmtDate(p.contractUntil)}
                          </div>
                          {p.monthsLeft != null && (
                            <div className={`text-[10px] ${expiring ? "text-[#F05252]" : "text-[var(--text-muted)]"}`}>
                              {p.monthsLeft < 0 ? "expired" : `${p.monthsLeft} months left`}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--text)]">{p.matchesPlayed ?? "—"}</td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--text)]">
                          {p.minutesPlayed != null ? `${p.minutesPlayed}'` : "—"}
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--text)]">{p.goals}</td>
                        <td className="px-2 py-2">
                          <div className="flex items-end gap-[2px] h-3.5">
                            {(p.form.length ? p.form : [0, 0, 0, 0, 0]).map((r: number, idx: number) => (
                              <span
                                key={idx}
                                className="w-1 rounded-[1px] bg-[#8796b3]/70"
                                style={{ height: r > 0 ? `${Math.max(25, Math.min(100, r * 10))}%` : "20%", opacity: r > 0 ? 1 : 0.25 }}
                              />
                            ))}
                          </div>
                        </td>
                        <td className="px-2 py-2 w-6" />
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
              {squadGrouped.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-10 text-center text-[var(--text-muted)]">
                    No squad players found for this club.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: MATCHES */}
      {tab === "matches" && (
        <div className="pn divide-y divide-[var(--rule)]">
          {matches.map((m: any) => (
            <Link
              key={m.id}
              href={`/matches/${m.id}/report`}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--hi)]/50 transition-colors text-[12px]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-[11px] text-[var(--text-muted)] w-20 shrink-0">{fmtDate(m.date)}</span>
                <span className="font-mono text-[10.5px] uppercase text-[var(--text-dim)] w-40 truncate">{m.competition || "—"}</span>
                <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                  <span>{m.home?.name || "Home"}</span>
                  <span className="font-score px-2 py-0.5 bg-[#0C0C0C] border border-[var(--panel-border)]">
                    {m.homeScore != null && m.awayScore != null ? `${m.homeScore} – ${m.awayScore}` : "vs"}
                  </span>
                  <span>{m.away?.name || "Away"}</span>
                </div>
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">OPEN MATCH REPORT →</span>
            </Link>
          ))}
          {matches.length === 0 && <div className="px-4 py-10 text-center font-mono text-[11px] text-[var(--text-dim)]">No matches recorded.</div>}
        </div>
      )}

      {/* TAB 3: RECOMMENDED FOR <TIER> (7c) */}
      {tab === "recommended" && (
        <div className="space-y-3">
          {!club.tier ? (
            <div className="pn px-4 py-8 text-center text-[12px] text-[var(--text-muted)]">
              Set a Club Tier (T1–T7) in the header to see recommended players for this club.
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <div className="pn p-3 flex flex-wrap items-end justify-between gap-3 text-[11px]">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Fit</div>
                    <div className="flex items-center gap-1">
                      {["Now", "Can also play", "Potential"].map((f) => {
                        const active = fitFilter.includes(f);
                        return (
                          <button
                            key={f}
                            type="button"
                            onClick={() =>
                              setFitFilter((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]))
                            }
                            className={`rounded-[4px] px-2 py-1 text-[10.5px] font-semibold border ${
                              active ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                            }`}
                          >
                            {f}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Position</div>
                    <div className="flex flex-wrap items-center gap-1">
                      {REC_POS_CODES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setRecPos(c)}
                          className={`rounded-[4px] px-2 py-1 text-[10.5px] font-semibold border ${
                            recPos === c ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                          }`}
                        >
                          {c === "ALL" ? "All" : c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Age</div>
                    <div className="flex items-center gap-1">
                      <input
                        value={minAge}
                        onChange={(e) => setMinAge(e.target.value)}
                        placeholder="18"
                        className="w-10 rounded-[4px] border border-[var(--panel-border)] bg-[#0C0C0C] px-1.5 py-1 text-center text-[11px]"
                      />
                      <span className="text-[var(--text-muted)]">–</span>
                      <input
                        value={maxAge}
                        onChange={(e) => setMaxAge(e.target.value)}
                        placeholder="28"
                        className="w-10 rounded-[4px] border border-[var(--panel-border)] bg-[#0C0C0C] px-1.5 py-1 text-center text-[11px]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Max Value (€k)</div>
                    <input
                      value={maxValK}
                      onChange={(e) => setMaxValK(e.target.value)}
                      placeholder="600"
                      className="w-16 rounded-[4px] border border-[var(--panel-border)] bg-[#0C0C0C] px-2 py-1 text-[11px]"
                    />
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Contract Ends Before</div>
                    <input
                      type="date"
                      value={contractBefore}
                      onChange={(e) => setContractBefore(e.target.value)}
                      className="rounded-[4px] border border-[var(--panel-border)] bg-[#0C0C0C] px-2 py-1 text-[11px]"
                    />
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">From League Tier</div>
                    <div className="flex items-center gap-1">
                      {LEAGUE_TIERS.map((lt) => {
                        const active = fromLeagueTiers.includes(lt.id);
                        return (
                          <button
                            key={lt.id}
                            type="button"
                            onClick={() =>
                              setFromLeagueTiers((cur) =>
                                cur.includes(lt.id) ? cur.filter((x) => x !== lt.id) : [...cur, lt.id]
                              )
                            }
                            className={`rounded-[4px] px-2 py-1 font-mono text-[10px] border ${
                              active ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                            }`}
                          >
                            {lt.id}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">Report</div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setReportDecisionFilter("sign_follow")}
                        className={`rounded-[4px] px-2 py-1 text-[10.5px] font-semibold border ${
                          reportDecisionFilter === "sign_follow"
                            ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                            : "border-[var(--panel-border)] text-[var(--text-muted)]"
                        }`}
                      >
                        Sign / Follow
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportDecisionFilter("all")}
                        className={`rounded-[4px] px-2 py-1 text-[10.5px] font-semibold border ${
                          reportDecisionFilter === "all"
                            ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                            : "border-[var(--panel-border)] text-[var(--text-muted)]"
                        }`}
                      >
                        All
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <span>{filteredRecommended.length} players</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFitFilter(["Now", "Can also play"]);
                      setRecPos("ALL");
                      setMinAge("");
                      setMaxAge("");
                      setMaxValK("");
                      setContractBefore("");
                      setFromLeagueTiers([]);
                      setReportDecisionFilter("sign_follow");
                    }}
                    className="underline hover:text-white"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem(
                          `herscout:club-rec-filter:${clubId}`,
                          JSON.stringify({
                            fitFilter,
                            recPos,
                            minAge,
                            maxAge,
                            maxValK,
                            contractBefore,
                            fromLeagueTiers,
                            reportDecisionFilter,
                          })
                        );
                        setFilterSavedToast(true);
                        setTimeout(() => setFilterSavedToast(false), 2000);
                      } catch {}
                    }}
                    className="underline hover:text-white"
                  >
                    {filterSavedToast ? "Saved!" : "Save filter"}
                  </button>
                </div>
              </div>

              {/* Squad needs */}
              {squadNeeds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                  <span>Squad needs (contracts &lt; 12 mo):</span>
                  {squadNeeds.map((n) => (
                    <button
                      key={n.code}
                      type="button"
                      onClick={() => setRecPos((cur) => (cur === n.code ? "ALL" : n.code))}
                      className={`rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] ${
                        recPos === n.code
                          ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                          : "border-[var(--panel-border)] text-[var(--text)] hover:border-[#e6edf7]/60"
                      }`}
                    >
                      {n.code} · {n.count}
                    </button>
                  ))}
                  <span className="text-[var(--text-dim)]">click to filter</span>
                </div>
              )}

              {/* Recommended table */}
              <div className="pn overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--panel-border)] text-[9.5px] font-bold uppercase tracking-wider text-[var(--text-dim)] bg-[#0C0C0C]">
                      <th className="px-3.5 py-2.5 cursor-pointer hover:text-white" onClick={() => toggleRecSort("player")}>
                        Player <SortIndicator active={recSort.key === "player"} dir={recSort.dir} />
                      </th>
                      <th className="px-2 py-2.5">Nat</th>
                      <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleRecSort("age")}>
                        Age <SortIndicator active={recSort.key === "age"} dir={recSort.dir} />
                      </th>
                      <th className="px-2 py-2.5">Club</th>
                      <th className="px-2 py-2.5">Position</th>
                      <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleRecSort("ovr")}>
                        OVR <SortIndicator active={recSort.key === "ovr"} dir={recSort.dir} />
                      </th>
                      <th className="px-2 py-2.5">Fit {club.tier}</th>
                      <th className="px-2 py-2.5">League Move</th>
                      <th className="px-2 py-2.5 text-right cursor-pointer hover:text-white" onClick={() => toggleRecSort("value")}>
                        Value <SortIndicator active={recSort.key === "value"} dir={recSort.dir} />
                      </th>
                      <th className="px-2 py-2.5 cursor-pointer hover:text-white" onClick={() => toggleRecSort("contract")}>
                        Contract <SortIndicator active={recSort.key === "contract"} dir={recSort.dir} />
                      </th>
                      <th className="px-3 py-2.5">Last Report</th>
                    </tr>
                  </thead>
                  <tbody className="text-[12px]">
                    {recommendedGrouped.map(({ group, rows }) => (
                      <React.Fragment key={group}>
                        <tr className="bg-[#0E0E0D] border-y border-[var(--panel-border)]">
                          <td colSpan={11} className="px-3.5 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                            {group} · {rows.length}
                          </td>
                        </tr>
                        {rows.map((p: any) => {
                          const pFlag = getFlagUrl(p.country, 40);
                          const badge = getPositionBadge(p.position);
                          const expiring = p.monthsLeft != null && p.monthsLeft < 12;
                          return (
                            <tr
                              key={p.id}
                              onClick={() => router.push(`/players/${p.id}`)}
                              className="border-b border-[var(--rule)] hover:bg-white/[0.025] cursor-pointer transition-colors"
                            >
                              <td className="px-3.5 py-2 whitespace-nowrap">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-7 h-7 rounded-full border border-white/15 bg-[#1B1B1A] overflow-hidden shrink-0">
                                    {p.photoUrl && <img src={p.photoUrl} alt={p.matchName} className="w-full h-full object-cover object-top" />}
                                  </div>
                                  <span className="font-semibold text-[var(--text)]">{p.matchName}</span>
                                </div>
                              </td>
                              <td className="px-2 py-2">
                                {pFlag ? <img src={pFlag} alt={p.country || ""} className="w-4 h-3 rounded-[2px] object-cover" /> : "—"}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums text-[var(--text)]">{p.age ?? "—"}</td>
                              <td className="px-2 py-2 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <EscudoEquipo teamId={p.clubId} badgeUrl={p.clubBadgeUrl} name={p.clubName} size={18} />
                                  <span className="text-[var(--text)]">{p.clubName}</span>
                                  {p.fromLeagueTier && (
                                    <span className="rounded border border-[var(--panel-border)] px-1 py-[1px] font-mono text-[9.5px] text-[var(--text-muted)]">
                                      {p.fromLeagueTier}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-2 py-2 leading-tight">
                                <div className="font-bold text-[var(--text)]">{badge.code}</div>
                                {p.positionalProfile && <div className="text-[10px] text-[var(--text-muted)]">{p.positionalProfile}</div>}
                              </td>
                              <td className="px-2 py-2 text-right font-mono font-extrabold tabular-nums">
                                {p.ovr != null ? <span style={{ color: scoreColor(p.ovr, 100) }}>{p.ovr}</span> : <span className="text-[var(--text-dim)]">—</span>}
                              </td>
                              <td className="px-2 py-2 text-[var(--text)] whitespace-nowrap">{p.fit}</td>
                              <td className="px-2 py-2 font-mono text-[11px] text-[var(--text)] whitespace-nowrap">
                                {p.fromLeagueTier || "?"} → {p.toLeagueTier || "?"}
                              </td>
                              <td className="px-2 py-2 text-right font-mono tabular-nums text-[var(--text)]">{fmtValue(p.marketValue)}</td>
                              <td className="px-2 py-2 leading-tight whitespace-nowrap">
                                <div className={expiring ? "text-[#F05252] font-semibold" : "text-[var(--text)]"}>
                                  {expiring && <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#F05252] mr-1.5 align-middle" />}
                                  {fmtDate(p.contractUntil)}
                                </div>
                                {p.monthsLeft != null && (
                                  <div className={`text-[10px] ${expiring ? "text-[#F05252]" : "text-[var(--text-muted)]"}`}>
                                    {p.monthsLeft < 0 ? "expired" : `${p.monthsLeft} months left`}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-[11px] text-[var(--text)]">
                                <Link
                                  href={`/reports/${p.lastReport.id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="hover:underline"
                                >
                                  {p.lastReport.decision} · {fmtShortDate(p.lastReport.date)} · {p.lastReport.scoutName}
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    ))}
                    {recommendedGrouped.length === 0 && (
                      <tr>
                        <td colSpan={11} className="px-4 py-10 text-center text-[var(--text-muted)]">
                          No recommended players match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
