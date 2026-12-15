"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { LAB_METRICS, LabMetric } from "./labData";

export const mono = "font-mono uppercase tracking-[0.05em]";

/** Pill with a dropdown panel under it; closes on outside click / Escape. */
export function Dropdown({
  label,
  value,
  active,
  onClear,
  children,
  width = 300,
  align = "left",
  pill = true,
  startOpen = false,
}: {
  label?: string;
  value: React.ReactNode;
  active?: boolean;
  onClear?: () => void;
  children: (close: () => void) => React.ReactNode;
  width?: number;
  align?: "left" | "right";
  pill?: boolean;
  /** Opens as soon as it appears (a filter just added). */
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const d = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", d);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", d);
      document.removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={
          pill
            ? `inline-flex h-[34px] items-center gap-2 rounded-[17px] border px-3.5 text-[14px] whitespace-nowrap transition-colors ${
                active ? "border-[var(--text-dim)] bg-[#1A1A19] text-[var(--text)]" : "border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-dim)]"
              }`
            : `inline-flex h-9 items-center gap-2 border border-[var(--rule-strong)] px-3 text-[14px] whitespace-nowrap hover:border-[var(--text-dim)]`
        }
      >
        {label && <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>{label}</span>}
        <span className="truncate max-w-[220px]">{value}</span>
        {onClear ? (
          <span
            role="button"
            aria-label="Remove filter"
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            className="text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <X className="h-3.5 w-3.5" />
          </span>
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        )}
      </button>
      {open && (
        <div
          className={`absolute top-[calc(100%+6px)] z-50 border border-[var(--rule-strong)] bg-[var(--panel)] p-3 shadow-2xl ${align === "right" ? "right-0" : "left-0"}`}
          style={{ width: `min(${width}px, calc(100vw - 24px))` }}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Searchable metric list grouped by category. */
export function MetricPicker({
  value,
  onPick,
  exclude = [],
  only,
}: {
  value?: string;
  onPick: (key: string) => void;
  exclude?: string[];
  only?: (m: LabMetric) => boolean;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return LAB_METRICS.filter((m) => !exclude.includes(m.key) && (!only || only(m)) && (!s || `${m.name} ${m.short} ${m.group}`.toLowerCase().includes(s)));
  }, [q, exclude, only]);
  const groups = useMemo(() => {
    const g = new Map<string, LabMetric[]>();
    for (const m of list) g.set(m.group, [...(g.get(m.group) || []), m]);
    return Array.from(g.entries());
  }, [list]);
  return (
    <div>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search any metric…"
        className="h-9 w-full border border-[var(--rule-strong)] bg-black/40 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
      />
      <div className="mt-2 max-h-[320px] overflow-y-auto">
        {groups.map(([g, ms]) => (
          <div key={g} className="pb-1">
            <div className={`${mono} px-1 pt-2 pb-1 text-[10.5px] text-[var(--text-dim)]`}>{g}</div>
            {ms.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => onPick(m.key)}
                className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${m.key === value ? "bg-[var(--hi)] text-[var(--text)]" : "text-[var(--text-muted)]"}`}
              >
                {m.name}
              </button>
            ))}
          </div>
        ))}
        {!groups.length && <p className="px-1 py-3 text-[12.5px] text-[var(--text-dim)]">No metric matches.</p>}
      </div>
    </div>
  );
}

/**
 * Single or range slider with the population histogram behind the track (SPEC §5d), plus typed values.
 * Pass `value` as [min, max]; a null end = open.
 */
export function HistSlider({
  values,
  value,
  onChange,
  min,
  max,
  step = 1,
  single,
  fmt = (v) => String(v),
}: {
  values: number[];
  value: [number | null, number | null];
  onChange: (v: [number | null, number | null]) => void;
  min: number;
  max: number;
  step?: number;
  /** "min" → only the lower handle (≥), "max" → only the upper (≤) */
  single?: "min" | "max";
  fmt?: (v: number) => string;
}) {
  const BINS = 28;
  const span = max - min || 1;
  const bins = useMemo(() => {
    const b = new Array(BINS).fill(0);
    for (const v of values) {
      if (!Number.isFinite(v)) continue;
      const i = Math.min(BINS - 1, Math.max(0, Math.floor(((v - min) / span) * BINS)));
      b[i]++;
    }
    return b;
  }, [values, min, span]);
  const top = Math.max(1, ...bins);
  const lo = value[0] ?? min;
  const hi = value[1] ?? max;
  const inside = (i: number) => {
    const a = min + (i / BINS) * span;
    const z = min + ((i + 1) / BINS) * span;
    return z > lo && a < hi;
  };
  const round = (v: number) => Math.round(v / step) * step;
  const count = values.filter((v) => v >= lo && v <= hi).length;

  return (
    <div>
      <div className="relative h-[54px]">
        <div className="absolute inset-x-0 bottom-[12px] flex h-[40px] items-end gap-[1px]">
          {bins.map((n, i) => (
            <span key={i} className="flex-1" style={{ height: `${Math.max(2, (n / top) * 100)}%`, background: inside(i) ? "#8A8A86" : "#2A2A28" }} />
          ))}
        </div>
        <div className="absolute inset-x-0 bottom-[6px] h-[2px] bg-[#2A2A28]" />
        <div className="absolute bottom-[6px] h-[2px] bg-[var(--paper)]" style={{ left: `${((lo - min) / span) * 100}%`, right: `${100 - ((hi - min) / span) * 100}%` }} />
        {single !== "max" && (
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={lo}
            onChange={(e) => onChange([Math.min(Number(e.target.value), hi), value[1]])}
            className="sp-range absolute inset-x-0 bottom-0 w-full"
            aria-label="Minimum"
          />
        )}
        {single !== "min" && (
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={hi}
            onChange={(e) => onChange([value[0], Math.max(Number(e.target.value), lo)])}
            className="sp-range absolute inset-x-0 bottom-0 w-full"
            aria-label="Maximum"
          />
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        {single !== "max" ? (
          <input
            type="number"
            step={step}
            value={value[0] ?? ""}
            placeholder={fmt(min)}
            onChange={(e) => onChange([e.target.value === "" ? null : round(Number(e.target.value)), value[1]])}
            className="h-8 w-24 border border-[var(--rule-strong)] bg-black/40 px-2 font-mono text-[12px]"
          />
        ) : (
          <span />
        )}
        <span className={`${mono} text-[10.5px] text-[var(--text-dim)]`}>{count.toLocaleString("en-GB")} players</span>
        {single !== "min" ? (
          <input
            type="number"
            step={step}
            value={value[1] ?? ""}
            placeholder={fmt(max)}
            onChange={(e) => onChange([value[0], e.target.value === "" ? null : round(Number(e.target.value))])}
            className="h-8 w-24 border border-[var(--rule-strong)] bg-black/40 px-2 text-right font-mono text-[12px]"
          />
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} className="flex w-full items-center justify-between py-1.5 text-[13.5px] text-[var(--text)]">
      {label}
      <span className={`relative h-[18px] w-[32px] rounded-full transition-colors ${on ? "bg-[var(--paper)]" : "bg-[#2A2A28]"}`}>
        <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full transition-all ${on ? "left-[16px] bg-[var(--ink)]" : "left-[2px] bg-[#8A8A86]"}`} />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex border border-[var(--rule-strong)]">
      {options.map((o, i) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`${mono} h-9 px-3 text-[11.5px] whitespace-nowrap ${i ? "border-l border-[var(--rule-strong)]" : ""} ${
            value === o.id ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
