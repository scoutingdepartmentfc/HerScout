"use client";

/** Clubs filter (15h): clubs of the chosen leagues by default, A–Z or by league. */
import React, { useMemo, useRef, useState } from "react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { FilterChip, FilterModal, FilterRow, FilterTick, SegmentButtons } from "./FilterModal";
import { searchMatcher } from "@/lib/textNormalize";

export interface ClubOption {
  id: string;
  name: string;
  teamId?: string | null;
  badgeUrl?: string | null;
  leagueName?: string | null;
  leagueLevel?: string | null;
  /** In one of the leagues picked in the League filter. */
  inLeagues: boolean;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("");
const letterOf = (name: string) => {
  const c = name.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : "#";
};
/** Cards drawn at once: every club (about a thousand crests) makes the window slow to open. */
const STEP = 120;

export function ClubFilterModal({
  clubs,
  leagueCount,
  value,
  onChange,
  onClose,
}: {
  clubs: ClubOption[];
  /** Leagues picked in the League filter. */
  leagueCount: number;
  value: string[];
  onChange: (v: string[]) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"leagues" | "all">(leagueCount ? "leagues" : "all");
  const [group, setGroup] = useState<"az" | "league">("az");
  const [limit, setLimit] = useState(STEP);
  const grid = useRef<HTMLDivElement>(null);
  const selected = useMemo(() => new Set(value), [value]);
  const byId = useMemo(() => new Map(clubs.map((c) => [c.id, c])), [clubs]);
  const inLeagues = useMemo(() => clubs.filter((c) => c.inLeagues).length, [clubs]);

  const shown = useMemo(() => {
    const matches = searchMatcher(q);
    const rank = (c: ClubOption) => `${c.leagueName ? c.leagueLevel || "L8" : "L9"}|${c.leagueName || ""}`;
    return clubs
      .filter((c) => (scope === "all" || c.inLeagues) && matches(c.name))
      .sort((a, b) =>
        group === "league"
          ? rank(a).localeCompare(rank(b)) || a.name.localeCompare(b.name)
          : Number(letterOf(a.name) === "#") - Number(letterOf(b.name) === "#") || letterOf(a.name).localeCompare(letterOf(b.name)) || a.name.localeCompare(b.name)
      );
  }, [clubs, q, scope, group]);
  const letters = useMemo(() => new Set(shown.map((c) => letterOf(c.name))), [shown]);

  const jump = (letter: string) => {
    const at = shown.findIndex((c) => letterOf(c.name) === letter);
    if (at < 0) return;
    setLimit((n) => Math.max(n, at + STEP));
    requestAnimationFrame(() => requestAnimationFrame(() => grid.current?.querySelector(`[data-letter="${letter}"]`)?.scrollIntoView({ block: "start" })));
  };
  const reset = () => setLimit(STEP);

  const card = (c: ClubOption) => {
    const on = selected.has(c.id);
    return (
      <button
        key={c.id}
        type="button"
        data-letter={letterOf(c.name)}
        aria-pressed={on}
        onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
        className={`relative flex min-w-0 flex-col items-center rounded-[2px] border px-2.5 pb-2.5 pt-3.5 text-center transition-colors ${
          on ? "border-[var(--paper)] bg-[var(--hi)]" : "border-[var(--rule-strong)] hover:border-[#5A5A57]"
        }`}
      >
        {on && (
          <span className="absolute right-2 top-2">
            <FilterTick on />
          </span>
        )}
        {/* Inside the filter the crest selects too, it does not open the club page */}
        <EscudoEquipo teamId={c.teamId || undefined} badgeUrl={c.badgeUrl || undefined} name={c.name} size={40} className="pointer-events-none shrink-0" />
        <span className="mt-2 line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text)]">{c.name}</span>
        <span className="mt-1 max-w-full truncate font-mono text-[10px] uppercase text-[var(--text-muted)]" title={c.leagueName || undefined}>
          {[c.leagueName, c.leagueLevel].filter(Boolean).join(" · ") || "—"}
        </span>
      </button>
    );
  };
  const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";
  const visible = shown.slice(0, limit);
  const sections: { title: string; items: ClubOption[] }[] = [];
  if (group === "league")
    for (const c of visible) {
      const title = [c.leagueName || "Other clubs", c.leagueLevel].filter(Boolean).join(" · ");
      if (sections[sections.length - 1]?.title !== title) sections.push({ title, items: [] });
      sections[sections.length - 1].items.push(c);
    }

  return (
    <FilterModal
      title="Clubs / Teams"
      subtitle={[`${value.length} selected`, leagueCount ? `${inLeagues} clubs in your ${leagueCount === 1 ? "league" : `${leagueCount} leagues`}` : null, `${clubs.length} in total`].filter(Boolean).join(" · ")}
      search={q}
      onSearch={(v) => {
        setQ(v);
        reset();
      }}
      placeholder="Search club…"
      onClear={value.length ? () => onChange([]) : undefined}
      onClose={onClose}
      maxWidth={1180}
      note="Click to select · Several allowed"
      onScrollEnd={() => limit < shown.length && setLimit((n) => n + STEP)}
      top={
        <>
          {value.length > 0 && (
            <FilterRow label="Selected">
              <div className="flex max-h-[72px] flex-wrap gap-1.5 overflow-y-auto">
                {value.map((id) => (
                  <FilterChip key={id} label={byId.get(id)?.name || id} onRemove={() => onChange(value.filter((x) => x !== id))}>
                    <EscudoEquipo teamId={byId.get(id)?.teamId || undefined} badgeUrl={byId.get(id)?.badgeUrl || undefined} name={id} size={16} className="pointer-events-none shrink-0" />
                  </FilterChip>
                ))}
              </div>
            </FilterRow>
          )}
          <FilterRow label="Show">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {leagueCount > 0 && (
                <SegmentButtons
                  value={scope}
                  onChange={(v) => {
                    setScope(v);
                    reset();
                  }}
                  options={[
                    { id: "leagues", label: `Clubs in selected leagues (${inLeagues})` },
                    { id: "all", label: `All clubs (${clubs.length})` },
                  ]}
                />
              )}
              <span className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">Group</span>
                <SegmentButtons
                  value={group}
                  onChange={(v) => {
                    setGroup(v);
                    reset();
                  }}
                  options={[
                    { id: "az", label: "A–Z" },
                    { id: "league", label: "By league" },
                  ]}
                />
              </span>
            </div>
          </FilterRow>
          {group === "az" && (
            <FilterRow label="Jump to">
              <div className="flex flex-wrap">
                {LETTERS.filter((l) => l !== "#" || letters.has("#")).map((l) => (
                  <button
                    key={l}
                    type="button"
                    disabled={!letters.has(l)}
                    onClick={() => jump(l)}
                    aria-label={`Clubs starting with ${l}`}
                    className="h-[26px] w-[26px] rounded-[2px] font-mono text-[12px] text-[var(--text-muted)] hover:bg-[var(--paper)] hover:text-[var(--ink)] disabled:pointer-events-none disabled:opacity-30"
                  >
                    {l}
                  </button>
                ))}
              </div>
            </FilterRow>
          )}
        </>
      }
    >
      <div ref={grid}>
        {shown.length === 0 ? (
          <div className="py-3 text-[12px] text-[var(--text-muted)]">No club matches.</div>
        ) : group === "league" ? (
          <div className="space-y-5">
            {sections.map((s) => (
              <section key={s.title}>
                <div className="mb-2 font-mono text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--text)]">{s.title}</div>
                <div className={GRID}>{s.items.map(card)}</div>
              </section>
            ))}
          </div>
        ) : (
          <div className={GRID}>{visible.map(card)}</div>
        )}
      </div>
    </FilterModal>
  );
}
