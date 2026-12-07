"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";
import { DetectedMovesReview } from "./DetectedMovesReview";
import {
  MoveRow,
  PosFilter,
  Scope,
  destinations,
  filterMoves,
  pairs,
  seasonLabel,
  tierJumps,
  tierMatrix,
} from "@/lib/movesStats";

interface LeagueLite {
  id: string;
  name: string;
  country: string | null;
  tier: string | null;
}

interface ClubLite {
  id: string;
  name: string;
  country: string | null;
  badgeUrl: string | null;
  leagueId: string | null;
  leagueName: string | null;
  tier: string | null;
}

interface MovesPayload {
  moves: MoveRow[];
  teams: Record<string, { name: string; badgeUrl: string | null; country: string | null }>;
  leagues: Record<string, { name: string; country: string | null }>;
  pendingMigration?: boolean;
}

export function MovesView({ leagues, clubs, isAdmin = false }: { leagues: LeagueLite[]; clubs: ClubLite[]; isAdmin?: boolean }) {
  const [panel, setPanel] = useState<"stats" | "review">("stats");
  const [scope, setScope] = useState<Scope>("between");
  const [selectedLeague, setSelectedLeague] = useState<string | null>(null);
  const [seasons, setSeasons] = useState<number[]>([]);
  const [pos, setPos] = useState<PosFilter>("ALL");
  const [includeLoans, setIncludeLoans] = useState(false);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<MovesPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/moves")
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.error) setLoadError(j.error);
        else setData(j);
      })
      .catch((e) => alive && setLoadError(String(e)));
    return () => {
      alive = false;
    };
  }, []);

  const allMoves = useMemo(() => data?.moves || [], [data]);
  const seasonOptions = useMemo(() => Array.from(new Set(allMoves.map((m) => m.season_to))).sort((a, b) => a - b), [allMoves]);
  useEffect(() => setSeasons(seasonOptions.slice(-2)), [seasonOptions]);

  // Leagues that have moves inside them (for "Within a league"), busiest first
  const withinLeagues = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of allMoves)
      if (m.from_competition_id && m.from_competition_id === m.to_competition_id)
        count.set(m.to_competition_id!, (count.get(m.to_competition_id!) || 0) + 1);
    return Array.from(count.entries()).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [allMoves]);
  const leagueId = selectedLeague ?? withinLeagues[0] ?? null;
  const leagueName = (id: string | null) =>
    (id && (data?.leagues[id]?.name || leagues.find((l) => l.id === id)?.name)) || "—";
  const leagueCountry = (id: string | null) =>
    (id && (data?.leagues[id]?.country || leagues.find((l) => l.id === id)?.country)) || null;
  const teamName = (id: string | null) => (id && (data?.teams[id]?.name || clubs.find((c) => c.id === id)?.name)) || "—";

  const filtered = useMemo(
    () => filterMoves(allMoves, { scope, leagueId, seasons, pos, includeLoans, search }),
    [allMoves, scope, leagueId, seasons, pos, includeLoans, search]
  );
  const leagueMatrix = useMemo(() => tierMatrix(filtered, "league"), [filtered]);
  const clubMatrix = useMemo(() => tierMatrix(filtered, "club"), [filtered]);
  const jumps = useMemo(() => tierJumps(filtered), [filtered]);
  const destClubs = useMemo(() => destinations(filtered), [filtered]);

  const filteredLeaguePairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = pairs(filtered, "league");
    if (!q) return rows;
    return rows.filter((p) => leagueName(p.fromId).toLowerCase().includes(q) || leagueName(p.toId).toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, search, data]);

  const filteredClubPairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = pairs(filtered, "club");
    if (!q) return rows;
    return rows.filter((p) => teamName(p.fromId).toLowerCase().includes(q) || teamName(p.toId).toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, search, data]);

  const findClub = (id: string | null) => {
    const c = id ? clubs.find((x) => x.id === id) : undefined;
    return { id: id || undefined, badgeUrl: c?.badgeUrl ?? (id ? data?.teams[id]?.badgeUrl : null) ?? null };
  };

  const chip = (active: boolean) =>
    `px-3 py-1.5 border font-mono text-[10px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
      active
        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
        : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
    }`;

  const toggleSeason = (s: number) =>
    setSeasons((prev) => (prev.includes(s) ? (prev.length > 1 ? prev.filter((x) => x !== s) : prev) : [...prev, s]));

  const emptyNote = loadError
    ? `Could not load moves: ${loadError}`
    : data?.pendingMigration
    ? "Moves are not set up yet: the database migration of v3.8 has to be applied."
    : data && !allMoves.length
    ? "No moves detected yet. They are created automatically from each player's club history after every data import."
    : null;

  const panelSwitch = isAdmin && (
    <div className="inline-flex">
      <button type="button" onClick={() => setPanel("stats")} className={chip(panel === "stats")}>
        MOVES
      </button>
      <button type="button" onClick={() => setPanel("review")} className={chip(panel === "review")}>
        DETECTED MOVES · REVIEW
      </button>
    </div>
  );

  if (panel === "review") {
    return (
      <div className="space-y-4">
        {panelSwitch}
        <DetectedMovesReview />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {panelSwitch}
      {emptyNote && (
        <div className="pn px-4 py-3 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">{emptyNote}</div>
      )}
      {/* Filter Strip */}
      <div className="flex flex-wrap items-end gap-4 pt-1">
        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SCOPE</div>
          <div className="inline-flex">
            <button type="button" onClick={() => setScope("all")} className={chip(scope === "all")}>
              ALL
            </button>
            <button type="button" onClick={() => setScope("within")} className={chip(scope === "within")}>
              WITHIN A LEAGUE
            </button>
            <button type="button" onClick={() => setScope("between")} className={chip(scope === "between")}>
              BETWEEN LEAGUES
            </button>
          </div>
        </div>

        {scope === "within" && (
          <div className="space-y-1.5">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">LEAGUE</div>
            <select
              value={leagueId ?? ""}
              onChange={(e) => setSelectedLeague(e.target.value)}
              className="border border-[var(--panel-border)] bg-[#0C0C0C] px-3 py-1.5 font-mono text-[10.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
            >
              {!withinLeagues.length && <option value="">No moves within a league yet</option>}
              {withinLeagues.map((id) => {
                const tier = leagues.find((l) => l.id === id)?.tier;
                return (
                  <option key={id} value={id}>
                    {leagueName(id)} {tier ? `· ${tier}` : ""}
                  </option>
                );
              })}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SEASONS</div>
          <div className="inline-flex">
            {seasonOptions.map((s) => (
              <button key={s} type="button" onClick={() => toggleSeason(s)} className={chip(seasons.includes(s))}>
                {seasonLabel(s)}
              </button>
            ))}
            {!seasonOptions.length && <span className={chip(false)}>—</span>}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">POSITION</div>
          <div className="inline-flex">
            {(["ALL", "GK", "DEF", "MID", "FWD"] as PosFilter[]).map((p) => (
              <button key={p} type="button" onClick={() => setPos(p)} className={chip(pos === p)}>
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">MOVE TYPE</div>
          <div className="inline-flex">
            <button type="button" onClick={() => setIncludeLoans(false)} className={chip(!includeLoans)}>
              PERMANENT + FREE
            </button>
            <button type="button" onClick={() => setIncludeLoans(true)} className={chip(includeLoans)}>
              INCLUDE LOANS
            </button>
          </div>
        </div>
      </div>

      {scope !== "within" ? (
        /* BETWEEN LEAGUES / ALL */
        <div className="grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-4">
            {/* 5x5 League Tier Matrix */}
            <div className="pn p-4 space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                BY LEAGUE TIER · FROM (ROWS) → TO (COLUMNS)
              </div>
              <div className="grid grid-cols-[42px_repeat(5,1fr)] gap-1.5 text-center font-mono text-[9.5px] text-[var(--text-dim)]">
                <div />
                {["→ L1", "→ L2", "→ L3", "→ L4", "→ L5"].map((h) => (
                  <div key={h}>{h}</div>
                ))}
                {leagueMatrix.map((row) => (
                  <React.Fragment key={row.from}>
                    <div className="flex items-center font-mono text-[10px] text-[var(--text-muted)]">{row.from} →</div>
                    {row.cells.map((cell, i) => (
                      <div
                        key={i}
                        className={`border border-[var(--panel-border)] bg-[#0C0C0C] py-2.5 px-1 ${
                          cell && cell.n < 3 ? "opacity-45" : ""
                        }`}
                      >
                        {cell ? (
                          <>
                            <div
                              className="font-score text-[14px] font-bold leading-none"
                              style={{ color: scoreColor(cell.pct, 100) }}
                            >
                              {cell.pct}%
                            </div>
                            <div className="font-mono text-[8.5px] text-[var(--text-dim)] mt-1">
                              {cell.n} {cell.n === 1 ? "MOVE" : "MOVES"}
                            </div>
                          </>
                        ) : (
                          <span className="text-[var(--text-dim)]">—</span>
                        )}
                      </div>
                    ))}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* By Club Tier Jump */}
            <div className="pn p-4 space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] pb-2 border-b border-[var(--rule)]">
                BY CLUB TIER JUMP
              </div>
              <div className="grid grid-cols-[1fr_70px_70px] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)] py-1">
                <span>JUMP</span>
                <span className="text-right">MOVES</span>
                <span className="text-right">SUCCESS ↓</span>
              </div>
              <div className="divide-y divide-[var(--rule)]">
                {jumps.map((j) => (
                  <div key={j.label} className="grid grid-cols-[1fr_70px_70px] items-center py-2 text-[12.5px]">
                    <span className="text-[var(--text)]">{j.label}</span>
                    <span className="text-right font-mono text-[var(--text-muted)]">{j.moves}</span>
                    <span
                      className="text-right font-mono font-bold"
                      style={{ color: j.success == null ? "var(--text-dim)" : scoreColor(j.success, 100) }}
                    >
                      {j.success == null ? "—" : `${j.success}%`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: By League Pair */}
          <div className="pn overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--rule)]">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                BY LEAGUE PAIR
              </span>
              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search league.."
                  className="w-full border border-[var(--panel-border)] bg-[#0C0C0C] pl-8 pr-2.5 py-1 text-[11px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--rule)] font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] bg-[#0E0E0D]">
                    <th className="px-4 py-2.5 font-normal">FROM</th>
                    <th className="px-3 py-2.5 font-normal">TO</th>
                    <th className="px-3 py-2.5 text-right font-normal">MOVES</th>
                    <th className="px-3 py-2.5 text-right font-normal">SUCCESS ↓</th>
                    <th className="px-3 py-2.5 text-right font-normal">AVG MIN</th>
                    <th className="px-4 py-2.5 text-right font-normal">RATING BEFORE → AFTER</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)] text-[12.5px]">
                  {filteredLeaguePairs.map((p) => (
                    <tr key={p.key} className={`hover:bg-[var(--hi)]/50 ${p.moves < 3 ? "opacity-45" : ""}`}>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Bandera country={leagueCountry(p.fromId) || undefined} size="xs" />
                          <span className="text-[var(--text)]">{leagueName(p.fromId)}</span>
                          <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                            {p.fromTier}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Bandera country={leagueCountry(p.toId) || undefined} size="xs" />
                          <span className="text-[var(--text)]">{leagueName(p.toId)}</span>
                          <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                            {p.toTier}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[var(--text)]">{p.moves}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        <span className="font-bold" style={{ color: p.success == null ? "var(--text-dim)" : scoreColor(p.success, 100) }}>
                          {p.success == null ? "—" : `${p.success}%`}
                        </span>{" "}
                        <span className="text-[10.5px] text-[var(--text-dim)]">
                          ({p.ok}/{p.total})
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[var(--text-muted)]">
                        {p.avgMin != null ? `${p.avgMin.toLocaleString()}'` : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                        {p.before != null && p.after != null ? (
                          <span>
                            <span style={{ color: scoreColor(p.before, 10) }}>{p.before.toFixed(1)}</span>
                            <span className="text-[var(--text-dim)] mx-1.5">→</span>
                            <span style={{ color: scoreColor(p.after, 10) }}>{p.after.toFixed(1)}</span>
                          </span>
                        ) : (
                          <span className="text-[var(--text-dim)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* WITHIN A LEAGUE */
        <div className="grid grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-4">
            {/* 5x5 Club Tier Matrix */}
            <div className="pn p-4 space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                BY CLUB TIER · {leagueName(leagueId).toUpperCase()}
              </div>
              <div className="grid grid-cols-[42px_repeat(5,1fr)] gap-1.5 text-center font-mono text-[9.5px] text-[var(--text-dim)]">
                <div />
                {["→ T1", "→ T2", "→ T3", "→ T4", "→ T5"].map((h) => (
                  <div key={h}>{h}</div>
                ))}
                {clubMatrix.map((row) => (
                  <React.Fragment key={row.from}>
                    <div className="flex items-center font-mono text-[10px] text-[var(--text-muted)]">{row.from} →</div>
                    {row.cells.map((cell, i) => (
                      <div
                        key={i}
                        className={`border border-[var(--panel-border)] bg-[#0C0C0C] py-2.5 px-1 ${
                          cell && cell.n < 3 ? "opacity-45" : ""
                        }`}
                      >
                        {cell ? (
                          <>
                            <div
                              className="font-score text-[14px] font-bold leading-none"
                              style={{ color: scoreColor(cell.pct, 100) }}
                            >
                              {cell.pct}%
                            </div>
                            <div className="font-mono text-[8.5px] text-[var(--text-dim)] mt-1">
                              {cell.n} {cell.n === 1 ? "MOVE" : "MOVES"}
                            </div>
                          </>
                        ) : (
                          <span className="text-[var(--text-dim)]">—</span>
                        )}
                      </div>
                    ))}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* By Destination Club */}
            <div className="pn p-4 space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] pb-2 border-b border-[var(--rule)]">
                BY DESTINATION CLUB · SIGNINGS FROM {leagueName(leagueId).toUpperCase()}
              </div>
              <div className="grid grid-cols-[1fr_65px_65px_85px] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)] py-1">
                <span>CLUB</span>
                <span className="text-right">SIGNINGS</span>
                <span className="text-right">SUCCESS</span>
                <span className="text-right">BEFORE → AFTER</span>
              </div>
              <div className="divide-y divide-[var(--rule)]">
                {!destClubs.length && <p className="py-3 text-[12px] text-[var(--text-dim)]">No signings with these filters.</p>}
                {destClubs.map((dc) => {
                  const found = findClub(dc.teamId);
                  const name = teamName(dc.teamId);
                  return (
                    <div key={dc.teamId} className="grid grid-cols-[1fr_65px_65px_85px] items-center py-2 text-[12px]">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <EscudoEquipo teamId={found.id} badgeUrl={found.badgeUrl} name={name} size={18} />
                        <span className="truncate text-[var(--text)]">{name}</span>
                        <span className="border border-[var(--panel-border)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">
                          {dc.tier}
                        </span>
                      </span>
                      <span className="text-right font-mono text-[var(--text-muted)]">{dc.signings}</span>
                      <span
                        className="text-right font-mono font-bold"
                        style={{ color: dc.success == null ? "var(--text-dim)" : scoreColor(dc.success, 100) }}
                      >
                        {dc.success == null ? "—" : `${dc.success}%`}
                      </span>
                      <span className="text-right font-mono text-[11px]">
                        {dc.before != null && dc.after != null ? (
                          <>
                            <span style={{ color: scoreColor(dc.before, 10) }}>{dc.before.toFixed(1)}</span>
                            <span className="text-[var(--text-dim)] mx-1">→</span>
                            <span style={{ color: scoreColor(dc.after, 10) }}>{dc.after.toFixed(1)}</span>
                          </>
                        ) : (
                          <span className="text-[var(--text-dim)]">—</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: By Club Pair */}
          <div className="pn overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--rule)]">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                BY CLUB PAIR · {leagueName(leagueId).toUpperCase()}
              </span>
              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search club.."
                  className="w-full border border-[var(--panel-border)] bg-[#0C0C0C] pl-8 pr-2.5 py-1 text-[11px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--rule)] font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] bg-[#0E0E0D]">
                    <th className="px-4 py-2.5 font-normal">FROM</th>
                    <th className="px-3 py-2.5 font-normal">TO</th>
                    <th className="px-3 py-2.5 font-normal">JUMP</th>
                    <th className="px-3 py-2.5 text-right font-normal">MOVES</th>
                    <th className="px-3 py-2.5 text-right font-normal">SUCCESS ↓</th>
                    <th className="px-3 py-2.5 text-right font-normal">AVG MIN</th>
                    <th className="px-4 py-2.5 text-right font-normal">BEFORE → AFTER</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule)] text-[12.5px]">
                  {filteredClubPairs.map((p) => {
                    const cf = findClub(p.fromId);
                    const ct = findClub(p.toId);
                    return (
                      <tr key={p.key} className={`hover:bg-[var(--hi)]/50 ${p.moves < 3 ? "opacity-45" : ""}`}>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <EscudoEquipo teamId={cf.id} badgeUrl={cf.badgeUrl} name={teamName(p.fromId)} size={18} />
                            <span className="text-[var(--text)]">{teamName(p.fromId)}</span>
                            <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                              {p.fromTier}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <EscudoEquipo teamId={ct.id} badgeUrl={ct.badgeUrl} name={teamName(p.toId)} size={18} />
                            <span className="text-[var(--text)]">{teamName(p.toId)}</span>
                            <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                              {p.toTier}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                          {p.jump}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[var(--text)]">{p.moves}</td>
                        <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                          <span className="font-bold" style={{ color: p.success == null ? "var(--text-dim)" : scoreColor(p.success, 100) }}>
                            {p.success == null ? "—" : `${p.success}%`}
                          </span>{" "}
                          <span className="text-[10.5px] text-[var(--text-dim)]">
                            ({p.ok}/{p.total})
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[var(--text-muted)]">
                          {p.avgMin != null ? `${p.avgMin.toLocaleString()}'` : "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap">
                          {p.before != null && p.after != null ? (
                            <span>
                              <span style={{ color: scoreColor(p.before, 10) }}>{p.before.toFixed(1)}</span>
                              <span className="text-[var(--text-dim)] mx-1.5">→</span>
                              <span style={{ color: scoreColor(p.after, 10) }}>{p.after.toFixed(1)}</span>
                            </span>
                          ) : (
                            <span className="text-[var(--text-dim)]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
