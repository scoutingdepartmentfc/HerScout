"use client";

import React, { useState } from "react";
import { DualRange, PopFooter, PopLabel, rangeLabel } from "./FilterBar";
import { FilterTick } from "./FilterModal";
import { VALUE_LEGEND } from "@/components/value/ValueTags";

const MAX = 2_000_000;
const fmt = (v: number) => (v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}m` : `€${Math.round(v / 1000)}k`);
const lo = (v: string) => Number(v || 0);
const hi = (v: string) => (v === "" ? MAX : Number(v));

// Most players are worth under €100k: finer steps at the bottom of the bar
const STOPS = [0, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000].map((k) => k * 1000);
const at = (v: number) => STOPS.reduce((best, s, i) => (Math.abs(s - v) < Math.abs(STOPS[best] - v) ? i : best), 0);

/** "€30k–€2m · incl. est." */
export function valueLabel(min: string, max: string, includeEst: boolean) {
  const range = rangeLabel(lo(min), hi(max), 0, MAX, fmt, "");
  if (!range) return includeEst ? "Any" : "SD only";
  return `${range} · ${includeEst ? "incl. est." : "SD only"}`;
}

/** Value filter: range of the market value, with or without the estimates (SPEC_AGENCIES_VALUE §2.6). */
export function ValuePopover({ min, max, includeEst, onApply, close }: { min: string; max: string; includeEst: boolean; onApply: (min: string, max: string, est: boolean) => void; close: () => void }) {
  const [d, setD] = useState<[number, number]>([at(lo(min)), at(hi(max))]);
  const [est, setEst] = useState(includeEst);
  const last = STOPS.length - 1;
  return (
    <div>
      <PopLabel className="mb-3">Market value</PopLabel>
      <DualRange min={0} max={last} lo={d[0]} hi={d[1]} format={(i) => fmt(STOPS[i])} onChange={(a, b) => setD([a, b])} />
      <button type="button" aria-pressed={est} onClick={() => setEst(!est)} className="mt-3 flex items-center gap-2.5 text-[13px] text-[var(--text)]">
        <FilterTick on={est} />
        Include estimated values
      </button>
      <p className="mt-2 font-mono text-[10.5px] leading-snug text-[var(--text-dim)]">{VALUE_LEGEND}</p>
      <PopFooter
        onClear={() => {
          setD([0, last]);
          setEst(true);
        }}
        onApply={() => {
          onApply(d[0] > 0 ? String(STOPS[d[0]]) : "", d[1] < last ? String(STOPS[d[1]]) : "", est);
          close();
        }}
      />
    </div>
  );
}
