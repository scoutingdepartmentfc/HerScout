"use client";

/** v3.9 §2 popovers of the Player Database filter bar. Each keeps a draft until Apply. */
import React, { useMemo, useState } from "react";
import { Bandera } from "@/components/scouting/Bandera";
import {
  CONTRACT_OPTIONS,
  EMPTY_CONTRACT,
  LEVELS,
  type ContractFilter,
} from "@/lib/playerFilters";
import { Chip, DualRange, PopFooter, PopLabel } from "./FilterBar";
import { searchMatcher } from "@/lib/textNormalize";

export function LevelPopover({ value, onApply, close }: { value: string[]; onApply: (v: string[]) => void; close: () => void }) {
  const [d, setD] = useState<string[]>(value);
  return (
    <div>
      <PopLabel className="mb-2.5">League level</PopLabel>
      <div className="flex flex-wrap gap-1.5">
        {LEVELS.map((l) => (
          <Chip key={l} on={d.includes(l)} onClick={() => setD(d.includes(l) ? d.filter((x) => x !== l) : [...d, l])}>
            {l}
          </Chip>
        ))}
      </div>
      <p className="mt-3 text-[12px] leading-snug text-[var(--text-muted)]">L1 = top leagues. Levels are set in Administration › League tiers.</p>
      <PopFooter onClear={() => setD([])} onApply={() => (onApply(d), close())} />
    </div>
  );
}

export function NationalityPopover({
  options,
  value,
  onApply,
  close,
}: {
  options: { country: string; count: number }[];
  value: string[];
  onApply: (v: string[]) => void;
  close: () => void;
}) {
  const [d, setD] = useState<string[]>(value);
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const matches = searchMatcher(q);
    const list = options.filter((o) => matches(o.country));
    // Picked ones first, then by number of players
    return [...list].sort((a, b) => Number(d.includes(b.country)) - Number(d.includes(a.country)) || b.count - a.count);
  }, [options, q, d]);
  const toggle = (c: string) => setD(d.includes(c) ? d.filter((x) => x !== c) : [...d, c]);
  return (
    <div>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search country…"
        className="w-full h-[34px] px-2.5 bg-transparent border border-[var(--rule-strong)] rounded-[2px] text-[13px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[#5A5A57]"
      />
      <div className="mt-2 max-h-[260px] overflow-y-auto -mx-1">
        {shown.map((o) => {
          const on = d.includes(o.country);
          return (
            <button
              key={o.country}
              type="button"
              onClick={() => toggle(o.country)}
              className={`w-full flex items-center gap-2.5 px-1 h-[32px] text-left text-[13px] hover:bg-white/[0.04] ${on ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}
            >
              <span className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center text-[9px] ${on ? "bg-[var(--paper)] border-[var(--paper)] text-[var(--ink)]" : "border-[#5A5A57]"}`}>
                {on ? "✓" : ""}
              </span>
              <Bandera country={o.country} size="xs" className="shrink-0" />
              <span className="truncate">{o.country}</span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-dim)]">{o.count}</span>
            </button>
          );
        })}
        {shown.length === 0 && <div className="px-1 py-3 text-[12px] text-[var(--text-muted)]">No country matches.</div>}
      </div>
      <PopFooter onClear={() => setD([])} onApply={() => (onApply(d), close())} />
    </div>
  );
}

export function ContractPopover({ value, onApply, close }: { value: ContractFilter; onApply: (v: ContractFilter) => void; close: () => void }) {
  const [d, setD] = useState<ContractFilter>(value);
  return (
    <div>
      <PopLabel className="mb-2.5">Contract ends</PopLabel>
      <div className="flex flex-wrap gap-1.5">
        {CONTRACT_OPTIONS.map((o) => (
          <Chip key={o.id} on={d.bucket === o.id} onClick={() => setD({ ...d, bucket: d.bucket === o.id ? null : o.id, before: "" })}>
            {o.label}
          </Chip>
        ))}
      </div>
      <PopLabel className="mt-4 mb-2">Or before a date</PopLabel>
      <input
        type="date"
        value={d.before}
        onChange={(e) => setD({ ...d, before: e.target.value, bucket: e.target.value ? null : d.bucket })}
        className="w-full h-[34px] px-2.5 bg-transparent border border-[var(--rule-strong)] rounded-[2px] text-[13px] text-[var(--text)] outline-none focus:border-[#5A5A57] [color-scheme:dark]"
      />
      <PopFooter
        onClear={() => setD(EMPTY_CONTRACT)}
        onApply={() => (onApply(d), close())}
        left={
          <label className="flex items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={d.includeNoData}
              onChange={(e) => setD({ ...d, includeNoData: e.target.checked })}
              className="accent-[#EDEBE6]"
            />
            Include no data
          </label>
        }
      />
    </div>
  );
}

/** "+ Filter": the less used filters. Ranges use the ends as "no limit". */
export type MoreFilters = {
  goals: [number, number];
  assists: [number, number];
  height: [number, number];
  foot: string[];
  minScore: string; // "all" | "60" | "70" …
};
export const MORE_LIMITS = { goals: [0, 40], assists: [0, 30], height: [150, 190] } as const;
export const EMPTY_MORE: MoreFilters = {
  goals: [0, 40],
  assists: [0, 30],
  height: [150, 190],
  foot: [],
  minScore: "all",
};
export const moreActiveCount = (m: MoreFilters) =>
  Number(m.goals[0] > 0 || m.goals[1] < 40) +
  Number(m.assists[0] > 0 || m.assists[1] < 30) +
  Number(m.height[0] > 150 || m.height[1] < 190) +
  Number(m.foot.length > 0) +
  Number(m.minScore !== "all");

const FEET = [
  { id: "right", label: "Right" },
  { id: "left", label: "Left" },
  { id: "both", label: "Both" },
];
const MIN_SCORES = ["all", "60", "72", "80", "90"];

export function MorePopover({
  value,
  onApply,
  close,
  scoreScope,
  onScoreScope,
}: {
  value: MoreFilters;
  onApply: (v: MoreFilters) => void;
  close: () => void;
  /** Score mode Both: which score the minimum applies to. */
  scoreScope?: { value: "league" | "world"; fixed: boolean };
  onScoreScope?: (s: "league" | "world") => void;
}) {
  const [d, setD] = useState<MoreFilters>(value);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between mb-2">
          <PopLabel>Min score{scoreScope?.fixed ? ` · ${scoreScope.value === "world" ? "World" : "League"}` : ""}</PopLabel>
          {scoreScope && !scoreScope.fixed && onScoreScope && (
            <span className="inline-flex border border-[var(--rule-strong)] rounded-[2px]">
              {(["league", "world"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onScoreScope(m)}
                  className={`px-2 py-0.5 font-mono text-[10px] uppercase ${scoreScope.value === m ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)]"}`}
                >
                  {m}
                </button>
              ))}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {MIN_SCORES.map((s) => (
            <Chip key={s} on={d.minScore === s} onClick={() => setD({ ...d, minScore: s })}>
              {s === "all" ? "Any" : `${s}+`}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <PopLabel className="mb-1">Goals · last season</PopLabel>
        <DualRange min={0} max={40} lo={d.goals[0]} hi={d.goals[1]} onChange={(a, b) => setD({ ...d, goals: [a, b] })} />
      </div>
      <div>
        <PopLabel className="mb-1">Assists · last season</PopLabel>
        <DualRange min={0} max={30} lo={d.assists[0]} hi={d.assists[1]} onChange={(a, b) => setD({ ...d, assists: [a, b] })} />
      </div>
      <div>
        <PopLabel className="mb-1">Height</PopLabel>
        <DualRange min={150} max={190} lo={d.height[0]} hi={d.height[1]} format={(v) => `${v} cm`} onChange={(a, b) => setD({ ...d, height: [a, b] })} />
      </div>
      <div>
        <PopLabel className="mb-2">Foot</PopLabel>
        <div className="flex gap-1.5">
          {FEET.map((f) => (
            <Chip key={f.id} on={d.foot.includes(f.id)} onClick={() => setD({ ...d, foot: d.foot.includes(f.id) ? d.foot.filter((x) => x !== f.id) : [...d.foot, f.id] })}>
              {f.label}
            </Chip>
          ))}
        </div>
      </div>
      <PopFooter onClear={() => setD(EMPTY_MORE)} onApply={() => (onApply(d), close())} />
    </div>
  );
}
