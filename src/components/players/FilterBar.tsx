"use client";

/**
 * v3.9 §2 filter bar pieces: pill + popover (with Apply), chips, dual range. Mono look from the v3.9 mockups
 * (13a/13b): pills 34 px round, white border when active; popover #161615 with a 1 px #3A3A38 border.
 */
import React, { useEffect, useRef, useState } from "react";

export function FilterPill({
  label,
  value,
  active,
  onClick,
  popover,
  popoverWidth = 320,
  dashed,
}: {
  label?: string;
  value: React.ReactNode;
  active?: boolean;
  /** Opens something else (a modal) instead of a popover. */
  onClick?: () => void;
  /** Popover content; `close` closes it (call it from Apply). */
  popover?: (close: () => void) => React.ReactNode;
  popoverWidth?: number;
  dashed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    if (onClick) return onClick();
    if (!open && ref.current) {
      // Keep the popover on screen: open to the left when the pill is near the right edge
      const r = ref.current.getBoundingClientRect();
      setAlignRight(r.left + popoverWidth > window.innerWidth - 16);
    }
    setOpen((o) => !o);
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={popover ? open : undefined}
        className={`inline-flex items-center gap-2 h-[34px] px-3 rounded-full border text-[13px] whitespace-nowrap transition-colors ${
          active || open
            ? "border-[var(--paper)] text-[var(--text)]"
            : `border-[var(--rule-strong)] text-[var(--text)] hover:border-[#5A5A57] ${dashed ? "border-dashed" : ""}`
        }`}
      >
        {label && <small className="font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">{label}</small>}
        <span className="inline-flex items-center gap-1.5 max-w-[220px] truncate">{value}</span>
        {!dashed && <span className="text-[var(--text-muted)] text-[10px]">▾</span>}
      </button>
      {open && popover && (
        <div
          className={`absolute top-[calc(100%+8px)] z-50 bg-[#161615] border border-[#3A3A38] rounded-[3px] p-4 shadow-[0_18px_40px_rgba(0,0,0,.6)] ${alignRight ? "right-0" : "left-0"}`}
          style={{ width: popoverWidth }}
        >
          {popover(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export const PopLabel = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)] ${className}`}>{children}</div>
);

export function Chip({ on, onClick, children, className = "" }: { on?: boolean; onClick?: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2 py-[5px] rounded-[2px] border font-mono text-[11.5px] transition-colors ${
        on
          ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
          : "border-[var(--rule-strong)] text-[var(--text)] hover:border-[#5A5A57]"
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** Footer of every popover: Clear on the left, Apply on the right. */
export function PopFooter({ onClear, onApply, left }: { onClear?: () => void; onApply: () => void; left?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mt-4">
      <div className="flex items-center gap-3">
        {onClear && (
          <button type="button" onClick={onClear} className="font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-[var(--text)]">
            Clear
          </button>
        )}
        {left}
      </div>
      <button
        type="button"
        onClick={onApply}
        className="h-[30px] px-3 rounded-[2px] bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] hover:bg-white"
      >
        Apply
      </button>
    </div>
  );
}

/** Two-thumb range on one track. `lo`/`hi` at the ends mean "no limit". */
export function DualRange({
  min,
  max,
  step = 1,
  lo,
  hi,
  onChange,
  format = (v) => String(v),
}: {
  min: number;
  max: number;
  step?: number;
  lo: number;
  hi: number;
  onChange: (lo: number, hi: number) => void;
  format?: (v: number) => string;
}) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <div>
      <div className="flex items-center justify-between font-mono text-[12px] text-[var(--text)] mb-2">
        <span>{lo <= min ? "Any" : `≥ ${format(lo)}`}</span>
        <span>{hi >= max ? "Any" : `≤ ${format(hi)}`}</span>
      </div>
      <div className="relative h-6 flex items-center select-none">
        <div className="absolute w-full h-[3px] bg-[#2A2A28]" />
        <div className="absolute h-[3px] bg-[var(--paper)]" style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={lo}
          onChange={(e) => onChange(Math.min(Number(e.target.value), hi), hi)}
          className="range-slider-thumb absolute w-full h-1.5 appearance-none bg-transparent pointer-events-none"
          style={{ zIndex: lo > max - (max - min) * 0.2 ? 20 : 10 }}
          aria-label="Minimum"
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={hi}
          onChange={(e) => onChange(lo, Math.max(Number(e.target.value), lo))}
          className="range-slider-thumb absolute w-full h-1.5 appearance-none bg-transparent pointer-events-none"
          style={{ zIndex: 15 }}
          aria-label="Maximum"
        />
      </div>
    </div>
  );
}

/** Popover body for a range filter, with a local draft until Apply. */
export function RangePopover({
  title,
  min,
  max,
  step,
  lo,
  hi,
  format,
  onApply,
  close,
}: {
  title: string;
  min: number;
  max: number;
  step?: number;
  lo: number;
  hi: number;
  format?: (v: number) => string;
  onApply: (lo: number, hi: number) => void;
  close: () => void;
}) {
  const [d, setD] = useState<[number, number]>([lo, hi]);
  return (
    <div>
      <PopLabel className="mb-3">{title}</PopLabel>
      <DualRange min={min} max={max} step={step} lo={d[0]} hi={d[1]} format={format} onChange={(a, b) => setD([a, b])} />
      <PopFooter
        onClear={() => setD([min, max])}
        onApply={() => {
          onApply(d[0], d[1]);
          close();
        }}
      />
    </div>
  );
}

/** "≥ 20", "≤ 30", "20–30" or "All". */
export function rangeLabel(lo: number, hi: number, min: number, max: number, fmt: (v: number) => string = String, all = "All") {
  const hasLo = lo > min;
  const hasHi = hi < max;
  if (hasLo && hasHi) return `${fmt(lo)}–${fmt(hi)}`;
  if (hasLo) return `≥ ${fmt(lo)}`;
  if (hasHi) return `≤ ${fmt(hi)}`;
  return all;
}
