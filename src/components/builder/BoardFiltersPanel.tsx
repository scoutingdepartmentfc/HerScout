"use client";

import React, { useMemo, useState } from "react";
import {
  type BoardFilters,
  EMPTY_BOARD_FILTERS,
  countActiveBoardFilters,
  playerMatchesBoardFilters,
} from "@/lib/builderBoard";
import { normalizeSearchText } from "@/lib/textNormalize";
import { Bandera } from "@/components/scouting/Bandera";
import { guessLeagueCountry } from "@/lib/leagueCountry";

interface BoardFiltersPanelProps {
  filters: BoardFilters;
  onChange: (next: BoardFilters) => void;
  matchCount: number;
  allPlayers: any[];
  boardPlayers?: any[];
  leagues: { id: string; name: string; country?: string | null }[];
  clubs: { id: string; name: string }[];
}

export function BoardFiltersPanel({
  filters,
  onChange,
  matchCount,
  allPlayers,
  boardPlayers,
  leagues,
  clubs,
}: BoardFiltersPanelProps) {
  const [natQuery, setNatQuery] = useState("");
  const [natOpen, setNatOpen] = useState(false);
  const [leagueQuery, setLeagueQuery] = useState("");
  const [leagueOpen, setLeagueOpen] = useState(false);
  const [clubQuery, setClubQuery] = useState("");
  const [clubOpen, setClubOpen] = useState(false);

  const groupedLeagues = useMemo(() => {
    const q = normalizeSearchText(leagueQuery);
    const withCountry = leagues
      .map((l) => {
        const rawC = l.country && l.country !== "intl" ? l.country : guessLeagueCountry(l.name);
        const country = rawC && rawC !== "intl" ? rawC : "International";
        return { ...l, resolvedCountry: country };
      })
      .filter((l) => !q || normalizeSearchText(l.name).includes(q) || normalizeSearchText(l.resolvedCountry).includes(q));

    // Order by country alphabetically, keeping International at the end
    withCountry.sort((a, b) => {
      const aIntl = a.resolvedCountry === "International";
      const bIntl = b.resolvedCountry === "International";
      if (aIntl !== bIntl) return aIntl ? 1 : -1;
      const cCmp = a.resolvedCountry.localeCompare(b.resolvedCountry);
      if (cCmp !== 0) return cCmp;
      return a.name.localeCompare(b.name);
    });

    const groups: { country: string; items: typeof withCountry }[] = [];
    for (const item of withCountry) {
      const last = groups[groups.length - 1];
      if (!last || last.country !== item.resolvedCountry) {
        groups.push({ country: item.resolvedCountry, items: [item] });
      } else {
        last.items.push(item);
      }
    }
    return groups;
  }, [leagues, leagueQuery]);

  const nationalities = useMemo(() => {
    const set = new Set<string>();
    for (const p of allPlayers) if (p.country) set.add(p.country);
    return Array.from(set).sort();
  }, [allPlayers]);

  const availableClubs = useMemo(() => {
    const source = boardPlayers && boardPlayers.length > 0 ? boardPlayers : [];
    const filtersWithoutClubs: BoardFilters = { ...filters, clubs: [] };
    const names = new Set<string>();
    for (const p of source) {
      if (!p?.teamName) continue;
      if (playerMatchesBoardFilters(p, filtersWithoutClubs)) names.add(p.teamName);
    }
    for (const c of filters.clubs) names.add(c);
    const byName = new Map(clubs.map((c) => [c.name, c]));
    return Array.from(names)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => byName.get(name) || { id: name, name });
  }, [boardPlayers, filters, clubs]);

  const activeCount = countActiveBoardFilters(filters);
  const boxCls = (active: boolean) =>
    `w-full px-2.5 py-1.5 bg-[#0C0C0C] border text-[11px] font-mono text-left flex items-center justify-between cursor-pointer ${
      active ? "border-[var(--paper)] text-[var(--text)]" : "border-[var(--panel-border)] text-[var(--text-dim)]"
    }`;

  return (
    <div className="space-y-3 text-[11px]">
      {/* AGE */}
      <div className="space-y-1">
        <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
          <span>AGE</span>
          <span className="text-[var(--text)]">
            {filters.ageMin ?? 16} – {filters.ageMax ?? 40}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="number"
            min={15}
            max={42}
            placeholder="Min"
            value={filters.ageMin ?? ""}
            onChange={(e) => onChange({ ...filters, ageMin: e.target.value ? Number(e.target.value) : null })}
            className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text)] outline-none focus:border-[var(--paper)]"
          />
          <input
            type="number"
            min={15}
            max={42}
            placeholder="Max"
            value={filters.ageMax ?? ""}
            onChange={(e) => onChange({ ...filters, ageMax: e.target.value ? Number(e.target.value) : null })}
            className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text)] outline-none focus:border-[var(--paper)]"
          />
        </div>
      </div>

      {/* NATIONALITY */}
      <div className="space-y-1 relative">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">NATIONALITY</div>
        <button type="button" onClick={() => setNatOpen((v) => !v)} className={boxCls(filters.nationalities.length > 0)}>
          <span className="truncate">
            {filters.nationalities.length ? filters.nationalities.join(", ") : "Any"}
          </span>
          <span>▾</span>
        </button>
        {natOpen && (
          <div className="border border-[var(--rule-strong)] bg-[#0E0E0D] p-1.5 space-y-1 max-h-40 overflow-y-auto">
            <input
              value={natQuery}
              onChange={(e) => setNatQuery(e.target.value)}
              placeholder="Search nationality..."
              className="w-full px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11px] text-white outline-none"
            />
            {nationalities
              .filter((n) => !natQuery || normalizeSearchText(n).includes(normalizeSearchText(natQuery)))
              .slice(0, 25)
              .map((n) => {
                const on = filters.nationalities.includes(n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...filters,
                        nationalities: on ? filters.nationalities.filter((x) => x !== n) : [...filters.nationalities, n],
                      })
                    }
                    className={`w-full text-left px-2 py-1 flex items-center justify-between text-[11px] ${
                      on ? "bg-white/10 text-white font-bold" : "text-[var(--text-muted)] hover:text-white"
                    }`}
                  >
                    <span className="truncate">{n}</span>
                    <span>{on ? "✓" : ""}</span>
                  </button>
                );
              })}
          </div>
        )}
      </div>

      {/* LEAGUE */}
      <div className="space-y-1 relative">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">LEAGUE</div>
        <button type="button" onClick={() => setLeagueOpen((v) => !v)} className={boxCls(filters.leagues.length > 0)}>
          <span className="truncate">
            {filters.leagues.length ? filters.leagues.join(", ") : "Any"}
          </span>
          <span>▾</span>
        </button>
        {leagueOpen && (
          <div className="border border-[var(--rule-strong)] bg-[#0E0E0D] p-1.5 space-y-1 max-h-56 overflow-y-auto">
            <input
              value={leagueQuery}
              onChange={(e) => setLeagueQuery(e.target.value)}
              placeholder="Search league or country..."
              className="w-full px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11px] text-white outline-none"
            />
            {groupedLeagues.length === 0 ? (
              <div className="px-2 py-1.5 text-[10px] font-mono text-[var(--text-dim)]">No leagues found</div>
            ) : (
              groupedLeagues.map((g) => (
                <div key={g.country} className="pt-1">
                  <div className="px-1.5 py-0.5 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-[var(--text-dim)] border-b border-[var(--rule)]/60">
                    {g.country !== "International" && <Bandera country={g.country} size="xs" className="shrink-0" />}
                    <span className="truncate">{g.country}</span>
                  </div>
                  {g.items.map((l) => {
                    const on = filters.leagues.includes(l.name);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...filters,
                            leagues: on ? filters.leagues.filter((x) => x !== l.name) : [...filters.leagues, l.name],
                          })
                        }
                        className={`w-full text-left px-2 py-1 flex items-center justify-between gap-2 text-[11px] ${
                          on ? "bg-white/10 text-white font-bold" : "text-[var(--text-muted)] hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {g.country !== "International" && <Bandera country={g.country} size="xs" className="shrink-0" />}
                          <span className="truncate">{l.name}</span>
                        </span>
                        <span className="shrink-0">{on ? "✓" : ""}</span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* CLUB */}
      <div className="space-y-1 relative">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">CLUB</div>
        <button type="button" onClick={() => setClubOpen((v) => !v)} className={boxCls(filters.clubs.length > 0)}>
          <span className="truncate">
            {filters.clubs.length ? filters.clubs.join(", ") : "Any"}
          </span>
          <span>▾</span>
        </button>
        {clubOpen && (
          <div className="border border-[var(--rule-strong)] bg-[#0E0E0D] p-1.5 space-y-1 max-h-40 overflow-y-auto">
            <input
              value={clubQuery}
              onChange={(e) => setClubQuery(e.target.value)}
              placeholder="Search club..."
              className="w-full px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11px] text-white outline-none"
            />
            {availableClubs
              .filter((c) => !clubQuery || normalizeSearchText(c.name).includes(normalizeSearchText(clubQuery)))
              .slice(0, 50)
              .map((c) => {
                const on = filters.clubs.includes(c.name);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...filters,
                        clubs: on ? filters.clubs.filter((x) => x !== c.name) : [...filters.clubs, c.name],
                      })
                    }
                    className={`w-full text-left px-2 py-1 flex items-center justify-between text-[11px] ${
                      on ? "bg-white/10 text-white font-bold" : "text-[var(--text-muted)] hover:text-white"
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    <span>{on ? "✓" : ""}</span>
                  </button>
                );
              })}
            {availableClubs.length === 0 && (
              <div className="px-2 py-1.5 text-[10px] font-mono text-[var(--text-dim)]">No clubs in current folder match filters</div>
            )}
          </div>
        )}
      </div>

      {/* MARKET VALUE */}
      <div className="space-y-1">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">MARKET VALUE (€K)</div>
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="number"
            min={0}
            placeholder="Min k"
            value={filters.valueMin != null ? Math.round(filters.valueMin / 1000) : ""}
            onChange={(e) => onChange({ ...filters, valueMin: e.target.value ? Number(e.target.value) * 1000 : null })}
            className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text)] outline-none focus:border-[var(--paper)]"
          />
          <input
            type="number"
            min={0}
            placeholder="Max k"
            value={filters.valueMax != null ? Math.round(filters.valueMax / 1000) : ""}
            onChange={(e) => onChange({ ...filters, valueMax: e.target.value ? Number(e.target.value) * 1000 : null })}
            className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text)] outline-none focus:border-[var(--paper)]"
          />
        </div>
        <label className="flex items-center gap-1.5 font-mono text-[9.5px] text-[var(--text-muted)] cursor-pointer pt-0.5">
          <input
            type="checkbox"
            checked={filters.includeEstValue}
            onChange={(e) => onChange({ ...filters, includeEstValue: e.target.checked })}
            className="accent-white"
          />
          Include estimated values
        </label>
      </div>

      {/* CONTRACT */}
      <div className="space-y-1">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">CONTRACT</div>
        <select
          value={filters.contractMaxMonths ?? ""}
          onChange={(e) => onChange({ ...filters, contractMaxMonths: e.target.value ? Number(e.target.value) : null })}
          className={boxCls(filters.contractMaxMonths != null)}
        >
          <option value="">Any</option>
          <option value="6">≤ 6 months</option>
          <option value="12">≤ 12 months</option>
          <option value="24">≤ 24 months</option>
        </select>
      </div>

      {/* FOOT & MINUTES */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">FOOT</div>
          <select
            value={filters.foot}
            onChange={(e) => onChange({ ...filters, foot: e.target.value as any })}
            className={boxCls(filters.foot !== "any")}
          >
            <option value="any">Any</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="both">Both</option>
          </select>
        </div>
        <div className="space-y-1">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">MINUTES ≥</div>
          <input
            type="number"
            min={0}
            step={90}
            placeholder="0"
            value={filters.minMinutes ?? ""}
            onChange={(e) => onChange({ ...filters, minMinutes: e.target.value ? Number(e.target.value) : null })}
            className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text)] outline-none focus:border-[var(--paper)]"
          />
        </div>
      </div>

      {/* POSITION GROUP */}
      <div className="space-y-1">
        <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">POSITION GROUP</div>
        <select
          value={filters.positionGroup}
          onChange={(e) => onChange({ ...filters, positionGroup: e.target.value as any })}
          className={boxCls(filters.positionGroup !== "all")}
        >
          <option value="all">All</option>
          <option value="GK">GK</option>
          <option value="DEF">DEF</option>
          <option value="MID">MID</option>
          <option value="ATT">ATT</option>
        </select>
      </div>

      {/* BARGAINS ONLY */}
      <label className="flex items-center gap-2 font-mono text-[10px] uppercase text-[var(--text)] cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={filters.bargainsOnly}
          onChange={(e) => onChange({ ...filters, bargainsOnly: e.target.checked })}
          className="accent-white"
        />
        Bargains only
      </label>

      {/* AUTO-FILL EMPTY SLOTS */}
      <label className="flex items-start gap-2 font-mono text-[10px] uppercase text-[var(--text)] cursor-pointer pt-0.5">
        <input
          type="checkbox"
          checked={!!filters.autoFillFiltered}
          onChange={(e) => onChange({ ...filters, autoFillFiltered: e.target.checked })}
          className="accent-white mt-0.5"
        />
        <span>
          Auto-fill empty slots
          <span className="block text-[8.5px] normal-case text-[var(--text-dim)]">
            Add best matching players if a position has none
          </span>
        </span>
      </label>

      {/* Footer: Clear all + N players match */}
      <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between font-mono text-[10px] uppercase">
        <button
          type="button"
          onClick={() => onChange(EMPTY_BOARD_FILTERS)}
          disabled={activeCount === 0}
          className="underline text-[var(--text-muted)] hover:text-white disabled:opacity-35 cursor-pointer"
        >
          CLEAR ALL
        </button>
        <span className="text-[var(--text)]">{matchCount} PLAYERS MATCH</span>
      </div>
      <div className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
        SAVED WITH THE BOARD
      </div>
    </div>
  );
}
