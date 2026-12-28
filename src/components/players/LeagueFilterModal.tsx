"use client";

/** Leagues filter (15g): quick picks, region tabs and a compact grid by country. */
import React, { useEffect, useMemo, useState } from "react";
import { Bandera } from "@/components/scouting/Bandera";
import { REGIONS, regionOf, type Region } from "@/lib/regions";
import { parseLeagueId } from "@/lib/leagueId";
import { FilterChip, FilterModal, FilterRow, FilterTick, PickButton, SegmentButtons } from "./FilterModal";
import { searchMatcher } from "@/lib/textNormalize";

export interface LeagueOption {
  id: string;
  name: string;
  country?: string | null;
  logoUrl?: string | null;
  level?: string | null;
  /** Provider of its stats: Opta or Wyscout. */
  source?: "OP" | "WY" | null;
}

const LEVELS = ["L1", "L2", "L3", "L4", "L5"];
const RECENT_KEY = "herscout:recent-leagues";
const isIntl = (l: LeagueOption) => regionOf(l.country) === "International";
const countryName = (c: string) => (c === "Internacional" ? "International" : c);

export function LeagueFilterModal({
  leagues,
  value,
  onChange,
  onClose,
  countOf,
  total,
}: {
  leagues: LeagueOption[];
  value: string[];
  onChange: (v: string[]) => void;
  onClose: () => void;
  /** Players per league id. */
  countOf: Map<string, number>;
  /** Players in the current selection. */
  total: number;
}) {
  const [q, setQ] = useState("");
  const [region, setRegion] = useState<"All" | Region>("All");
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    try {
      const r = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
      if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "string"));
    } catch {}
  }, []);

  const byId = useMemo(() => new Map(leagues.map((l) => [l.id, l])), [leagues]);
  const selected = useMemo(() => new Set(value), [value]);
  const toggle = (ids: string[]) =>
    onChange(ids.every((id) => selected.has(id)) ? value.filter((id) => !ids.includes(id)) : Array.from(new Set([...value, ...ids])));
  const close = () => {
    if (value.length) {
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(Array.from(new Set([...value.slice(-4), ...recent])).slice(0, 4)));
      } catch {}
    }
    onClose();
  };

  const picks = useMemo(() => {
    const ids = (f: (l: LeagueOption) => boolean) => leagues.filter(f).map((l) => l.id);
    return {
      levels: LEVELS.map((lv) => ({ label: lv === "L1" || lv === "L2" ? `All ${lv}` : lv, ids: ids((l) => l.level === lv && !isIntl(l)) })),
      providers: [
        { label: "Opta leagues", ids: ids((l) => l.source === "OP" && !isIntl(l)) },
        { label: "Wyscout leagues", ids: ids((l) => l.source === "WY" && !isIntl(l)) },
      ],
      cups: [{ label: "International cups", ids: ids(isIntl) }],
    };
  }, [leagues]);

  const groups = useMemo(() => {
    const matches = searchMatcher(q);
    const m = new Map<string, LeagueOption[]>();
    for (const l of leagues) {
      if (region !== "All" && regionOf(l.country) !== region) continue;
      const c = l.country || "Other";
      if (!matches(l.name, countryName(c))) continue;
      (m.get(c) || m.set(c, []).get(c)!).push(l);
    }
    return Array.from(m.entries())
      .sort((a, b) => countryName(a[0]).localeCompare(countryName(b[0])))
      .map(([country, items]) => ({ country, items: items.slice().sort((a, b) => (a.level || "L9").localeCompare(b.level || "L9")) }));
  }, [leagues, q, region]);

  const recentShown = recent.filter((id) => byId.has(id) && !selected.has(id)).slice(0, 3);
  const pickRow = (list: { label: string; ids: string[] }[]) =>
    list.filter((p) => p.ids.length > 0).map((p) => (
      <PickButton key={p.label} on={p.ids.every((id) => selected.has(id))} onClick={() => toggle(p.ids)} title={`${p.ids.length} leagues`}>
        {p.label}
      </PickButton>
    ));
  const divider = <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[var(--rule-strong)]" />;

  return (
    <FilterModal
      title="Leagues / Competitions"
      subtitle={`${value.length} selected · ${leagues.length} leagues`}
      search={q}
      onSearch={setQ}
      placeholder="Search league or country…"
      onClear={value.length ? () => onChange([]) : undefined}
      onClose={close}
      maxWidth={1180}
      note={
        <>
          Level · Source (OP = Opta, WY = Wyscout)
        </>
      }
      summary={value.length ? `≈ ${total.toLocaleString("en-GB")} players in selection` : `${total.toLocaleString("en-GB")} players`}
      top={
        <>
          {value.length > 0 && (
            <FilterRow label="Selected">
              <div className="flex max-h-[72px] flex-wrap gap-1.5 overflow-y-auto">
                {value.map((id) => {
                  const l = byId.get(id);
                  const country = l?.country || parseLeagueId(id).country;
                  return (
                    <FilterChip key={id} onRemove={() => onChange(value.filter((x) => x !== id))} label={l?.name || parseLeagueId(id).name}>
                      {country && regionOf(country) !== "International" && <Bandera country={country} size="xs" className="shrink-0" />}
                    </FilterChip>
                  );
                })}
              </div>
            </FilterRow>
          )}
          <FilterRow label="Quick pick">
            <div className="flex flex-wrap items-center gap-1.5">
              {pickRow(picks.levels)}
              {divider}
              {pickRow(picks.providers)}
              {divider}
              {pickRow(picks.cups)}
              {recentShown.length > 0 && (
                <>
                  {divider}
                  <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">Recent</span>
                  {recentShown.map((id) => (
                    <PickButton key={id} on={false} onClick={() => toggle([id])}>
                      {byId.get(id)!.name}
                    </PickButton>
                  ))}
                </>
              )}
            </div>
          </FilterRow>
          <FilterRow label="Region">
            <SegmentButtons value={region} onChange={setRegion} options={(["All", ...REGIONS] as const).map((r) => ({ id: r, label: r }))} />
          </FilterRow>
        </>
      }
    >
      {groups.length === 0 ? (
        <div className="py-3 text-[12px] text-[var(--text-muted)]">No league matches.</div>
      ) : (
        <div className="gap-x-8 sm:columns-2 lg:columns-3">
          {groups.map(({ country, items }) => {
            const ids = items.map((i) => i.id);
            const all = ids.every((id) => selected.has(id));
            return (
              <section key={country} className="mb-3 break-inside-avoid border-b border-[var(--rule)] pb-2">
                <div className="flex items-center gap-2 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text)]">
                  {country !== "Other" && regionOf(country) !== "International" && <Bandera country={country} size="xs" />}
                  <span className="truncate">{countryName(country)}</span>
                  <button type="button" onClick={() => toggle(ids)} className="ml-auto font-normal uppercase text-[var(--text-muted)] hover:text-[var(--text)]">
                    {all ? "Deselect" : "All"}
                  </button>
                </div>
                {items.map((l) => {
                  const on = selected.has(l.id);
                  const n = countOf.get(l.id) || 0;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle([l.id])}
                      title={`${l.name} · ${n.toLocaleString("en-GB")} players`}
                      className={`flex h-[30px] w-full items-center gap-2.5 text-left text-[13px] hover:bg-white/[0.04] ${on ? "font-semibold text-[var(--text)]" : "text-[var(--text)]"}`}
                    >
                      <FilterTick on={on} />
                      <span className="min-w-0 flex-1 truncate">{l.name}</span>
                      {l.level && <span className="shrink-0 rounded-[2px] border border-[#5A5A57] px-[5px] py-px font-mono text-[9.5px] font-bold">{l.level}</span>}
                      <span className="w-5 shrink-0 font-mono text-[10px] text-[var(--text-dim)]">{l.source || ""}</span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </FilterModal>
  );
}
