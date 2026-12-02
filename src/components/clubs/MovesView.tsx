"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";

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

type Scope = "all" | "within" | "between";
type PosFilter = "ALL" | "GK" | "DEF" | "MID" | "FWD";

const LEAGUE_MATRIX = [
  { from: "L1", cells: [{ pct: 64, n: 42 }, { pct: 55, n: 11 }, { pct: 40, n: 5 }, { pct: 50, n: 2 }, null] },
  { from: "L2", cells: [{ pct: 71, n: 24 }, { pct: 66, n: 58 }, { pct: 56, n: 9 }, { pct: 50, n: 4 }, null] },
  { from: "L3", cells: [{ pct: 38, n: 13 }, { pct: 61, n: 28 }, { pct: 68, n: 47 }, { pct: 57, n: 7 }, { pct: 100, n: 2 }] },
  { from: "L4", cells: [null, { pct: 44, n: 9 }, { pct: 64, n: 22 }, { pct: 71, n: 31 }, { pct: 60, n: 6 }] },
  { from: "L5", cells: [null, null, { pct: 33, n: 3 }, { pct: 58, n: 12 }, { pct: 72, n: 18 }] },
];

const CLUB_TIER_MATRIX = [
  { from: "T1", cells: [{ pct: 72, n: 18 }, { pct: 100, n: 2 }, { pct: 100, n: 1 }, null, null] },
  { from: "T2", cells: [{ pct: 46, n: 13 }, { pct: 64, n: 11 }, { pct: 71, n: 7 }, { pct: 50, n: 2 }, null] },
  { from: "T3", cells: [{ pct: 33, n: 6 }, { pct: 58, n: 12 }, { pct: 60, n: 5 }, { pct: 75, n: 4 }, null] },
  { from: "T4", cells: [{ pct: 50, n: 2 }, { pct: 40, n: 6 }, { pct: 57, n: 7 }, { pct: 67, n: 3 }, { pct: 100, n: 1 }] },
  { from: "T5", cells: [null, { pct: 0, n: 1 }, { pct: 50, n: 4 }, { pct: 60, n: 5 }, { pct: 67, n: 3 }] },
];

const TIER_JUMPS = [
  { label: "Down 2+ tiers", moves: 70, success: 79 },
  { label: "Down 1 tier", moves: 88, success: 74 },
  { label: "Same tier", moves: 96, success: 67 },
  { label: "Up 1 tier", moves: 121, success: 58 },
  { label: "Up 2+ tiers", moves: 37, success: 35 },
];

const LEAGUE_PAIRS = [
  { from: "Liga F", fromCountry: "Spain", fromTier: "L1", to: "NWSL", toCountry: "United States", toTier: "L1", moves: 4, success: 75, ok: 3, total: 4, avgMin: 1310, before: 7.0, after: 6.8 },
  { from: "WSL", fromCountry: "England", fromTier: "L1", to: "Serie A", toCountry: "Italy", toTier: "L2", moves: 11, success: 73, ok: 8, total: 11, avgMin: 1650, before: 6.8, after: 7.0 },
  { from: "Damallsvenskan", fromCountry: "Sweden", fromTier: "L2", to: "WSL", toCountry: "England", toTier: "L1", moves: 9, success: 67, ok: 6, total: 9, avgMin: 1420, before: 7.1, after: 6.9 },
  { from: "Toppserien", fromCountry: "Norway", fromTier: "L3", to: "Damallsvenskan", toCountry: "Sweden", toTier: "L2", moves: 8, success: 63, ok: 5, total: 8, avgMin: 1280, before: 7.0, after: 6.7 },
  { from: "Serie A", fromCountry: "Italy", fromTier: "L2", to: "Liga F", toCountry: "Spain", toTier: "L1", moves: 7, success: 57, ok: 4, total: 7, avgMin: 1050, before: 6.9, after: 6.6 },
  { from: "Vrouwen Eredivisie", fromCountry: "Netherlands", fromTier: "L2", to: "Frauen-Bundesliga", toCountry: "Germany", toTier: "L1", moves: 10, success: 50, ok: 5, total: 10, avgMin: 1010, before: 7.0, after: 6.5 },
  { from: "Première Ligue", fromCountry: "France", fromTier: "L1", to: "WSL", toCountry: "England", toTier: "L1", moves: 6, success: 50, ok: 3, total: 6, avgMin: 990, before: 6.8, after: 6.6 },
  { from: "Liga BPI", fromCountry: "Portugal", fromTier: "L2", to: "Liga F", toCountry: "Spain", toTier: "L1", moves: 5, success: 40, ok: 2, total: 5, avgMin: 840, before: 6.9, after: 6.4 },
  { from: "Liga F", fromCountry: "Spain", fromTier: "L1", to: "WSL", toCountry: "England", toTier: "L1", moves: 2, success: 50, ok: 1, total: 2, avgMin: null, before: null, after: null },
];

const CLUB_PAIRS = [
  { from: "Real Madrid", fromTier: "T2", to: "Real Sociedad", toTier: "T3", jump: "DOWN 1", moves: 3, success: 100, ok: 3, total: 3, avgMin: 1560, before: 6.6, after: 7.0 },
  { from: "Levante UD", fromTier: "T4", to: "Real Sociedad", toTier: "T3", jump: "UP 1", moves: 4, success: 75, ok: 3, total: 4, avgMin: 1410, before: 6.7, after: 7.0 },
  { from: "Atlético de Madrid", fromTier: "T2", to: "FC Barcelona", toTier: "T1", jump: "UP 1", moves: 3, success: 67, ok: 2, total: 3, avgMin: 1020, before: 7.1, after: 6.9 },
  { from: "Real Sociedad", fromTier: "T3", to: "Real Madrid", toTier: "T2", jump: "UP 1", moves: 5, success: 60, ok: 3, total: 5, avgMin: 1280, before: 6.9, after: 6.8 },
  { from: "Sevilla FC", fromTier: "T5", to: "Atlético de Madrid", toTier: "T2", jump: "UP 3", moves: 3, success: 33, ok: 1, total: 3, avgMin: 610, before: 6.8, after: 6.4 },
  { from: "Athletic Club", fromTier: "T3", to: "Real Madrid", toTier: "T2", jump: "UP 1", moves: 2, success: 50, ok: 1, total: 2, avgMin: null, before: null, after: null },
  { from: "Madrid CFF", fromTier: "T4", to: "FC Barcelona", toTier: "T1", jump: "UP 3", moves: 1, success: 0, ok: 0, total: 1, avgMin: null, before: null, after: null },
];

const DEST_CLUBS = [
  { name: "FC Barcelona", tier: "T1", signings: 9, success: 78, before: 7.1, after: 7.0 },
  { name: "Levante UD", tier: "T4", signings: 4, success: 75, before: 6.6, after: 6.9 },
  { name: "Real Sociedad", tier: "T3", signings: 6, success: 67, before: 6.8, after: 6.9 },
  { name: "Atlético de Madrid", tier: "T2", signings: 7, success: 57, before: 6.9, after: 6.7 },
  { name: "Real Madrid", tier: "T2", signings: 8, success: 50, before: 7.0, after: 6.6 },
];

export function MovesView({ leagues, clubs }: { leagues: LeagueLite[]; clubs: ClubLite[] }) {
  const [scope, setScope] = useState<Scope>("between");
  const [selectedLeague, setSelectedLeague] = useState<string>(leagues[0]?.name || "Primera División Femenina");
  const [seasons, setSeasons] = useState<string[]>(["25/26", "26/27"]);
  const [pos, setPos] = useState<PosFilter>("ALL");
  const [includeLoans, setIncludeLoans] = useState(false);
  const [search, setSearch] = useState("");

  const chip = (active: boolean) =>
    `px-3 py-1.5 border font-mono text-[10px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
      active
        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
        : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
    }`;

  const toggleSeason = (s: string) =>
    setSeasons((prev) => (prev.includes(s) ? (prev.length > 1 ? prev.filter((x) => x !== s) : prev) : [...prev, s]));

  const filteredLeaguePairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return LEAGUE_PAIRS;
    return LEAGUE_PAIRS.filter((p) => p.from.toLowerCase().includes(q) || p.to.toLowerCase().includes(q));
  }, [search]);

  const filteredClubPairs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CLUB_PAIRS;
    return CLUB_PAIRS.filter((p) => p.from.toLowerCase().includes(q) || p.to.toLowerCase().includes(q));
  }, [search]);

  const findClub = (name: string) => clubs.find((c) => c.name.toLowerCase() === name.toLowerCase());

  return (
    <div className="space-y-4">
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
              value={selectedLeague}
              onChange={(e) => setSelectedLeague(e.target.value)}
              className="border border-[var(--panel-border)] bg-[#0C0C0C] px-3 py-1.5 font-mono text-[10.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
            >
              {(leagues.length ? leagues : [{ id: "1", name: "Primera División Femenina", country: "Spain", tier: "L1" }]).map(
                (l) => (
                  <option key={l.id} value={l.name}>
                    {l.name} {l.tier ? `· ${l.tier}` : ""}
                  </option>
                )
              )}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">SEASONS</div>
          <div className="inline-flex">
            {["25/26", "26/27"].map((s) => (
              <button key={s} type="button" onClick={() => toggleSeason(s)} className={chip(seasons.includes(s))}>
                {s}
              </button>
            ))}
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
                {LEAGUE_MATRIX.map((row) => (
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
                {TIER_JUMPS.map((j) => (
                  <div key={j.label} className="grid grid-cols-[1fr_70px_70px] items-center py-2 text-[12.5px]">
                    <span className="text-[var(--text)]">{j.label}</span>
                    <span className="text-right font-mono text-[var(--text-muted)]">{j.moves}</span>
                    <span
                      className="text-right font-mono font-bold"
                      style={{ color: scoreColor(j.success, 100) }}
                    >
                      {j.success}%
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
                  {filteredLeaguePairs.map((p, idx) => (
                    <tr key={idx} className={`hover:bg-[var(--hi)]/50 ${p.moves < 3 ? "opacity-45" : ""}`}>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Bandera country={p.fromCountry} size="xs" />
                          <span className="text-[var(--text)]">{p.from}</span>
                          <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                            {p.fromTier}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2">
                          <Bandera country={p.toCountry} size="xs" />
                          <span className="text-[var(--text)]">{p.to}</span>
                          <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                            {p.toTier}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[var(--text)]">{p.moves}</td>
                      <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                        <span className="font-bold" style={{ color: scoreColor(p.success, 100) }}>
                          {p.success}%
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
                BY CLUB TIER · {selectedLeague.toUpperCase()}
              </div>
              <div className="grid grid-cols-[42px_repeat(5,1fr)] gap-1.5 text-center font-mono text-[9.5px] text-[var(--text-dim)]">
                <div />
                {["→ T1", "→ T2", "→ T3", "→ T4", "→ T5"].map((h) => (
                  <div key={h}>{h}</div>
                ))}
                {CLUB_TIER_MATRIX.map((row) => (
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
                BY DESTINATION CLUB · SIGNINGS FROM {selectedLeague.toUpperCase()}
              </div>
              <div className="grid grid-cols-[1fr_65px_65px_85px] font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)] py-1">
                <span>CLUB</span>
                <span className="text-right">SIGNINGS</span>
                <span className="text-right">SUCCESS</span>
                <span className="text-right">BEFORE → AFTER</span>
              </div>
              <div className="divide-y divide-[var(--rule)]">
                {DEST_CLUBS.map((dc) => {
                  const found = findClub(dc.name);
                  return (
                    <div key={dc.name} className="grid grid-cols-[1fr_65px_65px_85px] items-center py-2 text-[12px]">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <EscudoEquipo teamId={found?.id} badgeUrl={found?.badgeUrl} name={dc.name} size={18} />
                        <span className="truncate text-[var(--text)]">{dc.name}</span>
                        <span className="border border-[var(--panel-border)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">
                          {dc.tier}
                        </span>
                      </span>
                      <span className="text-right font-mono text-[var(--text-muted)]">{dc.signings}</span>
                      <span
                        className="text-right font-mono font-bold"
                        style={{ color: scoreColor(dc.success, 100) }}
                      >
                        {dc.success}%
                      </span>
                      <span className="text-right font-mono text-[11px]">
                        <span style={{ color: scoreColor(dc.before, 10) }}>{dc.before.toFixed(1)}</span>
                        <span className="text-[var(--text-dim)] mx-1">→</span>
                        <span style={{ color: scoreColor(dc.after, 10) }}>{dc.after.toFixed(1)}</span>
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
                BY CLUB PAIR · {selectedLeague.toUpperCase()}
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
                  {filteredClubPairs.map((p, idx) => {
                    const cf = findClub(p.from);
                    const ct = findClub(p.to);
                    return (
                      <tr key={idx} className={`hover:bg-[var(--hi)]/50 ${p.moves < 3 ? "opacity-45" : ""}`}>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <EscudoEquipo teamId={cf?.id} badgeUrl={cf?.badgeUrl} name={p.from} size={18} />
                            <span className="text-[var(--text)]">{p.from}</span>
                            <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                              {p.fromTier}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <EscudoEquipo teamId={ct?.id} badgeUrl={ct?.badgeUrl} name={p.to} size={18} />
                            <span className="text-[var(--text)]">{p.to}</span>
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
                          <span className="font-bold" style={{ color: scoreColor(p.success, 100) }}>
                            {p.success}%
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
