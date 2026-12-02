"use client";

import React from "react";
import { Star } from "lucide-react";
import { scoreColor } from "@/lib/scorePalette";
import { clampStars, tapRatingBlock } from "@/lib/matchReportLogic";
import type { Tri } from "./types";

/** 10-block bar: tap = whole point, tap again = .5 (SPEC §5.3). */
export function RatingBar({
  value,
  onChange,
  size = "lg",
}: {
  value: number | null;
  onChange: (v: number) => void;
  size?: "lg" | "sm";
}) {
  const color = value != null ? scoreColor(value, 10) : "var(--track)";
  const lg = size === "lg";
  return (
    <div className={`flex ${lg ? "gap-1.5" : "gap-[2px]"}`} role="group" aria-label="Match rating">
      {Array.from({ length: 10 }, (_, i) => {
        const block = i + 1;
        const full = value != null && value >= block;
        const half = value != null && value === block - 0.5;
        return (
          <button
            key={block}
            type="button"
            tabIndex={-1}
            onClick={() => onChange(tapRatingBlock(value, block))}
            className={`relative overflow-hidden ${
              lg
                ? "h-8 flex-1 min-w-[24px] font-mono text-[10.5px] font-bold"
                : "h-[14px] w-[8px]"
            } bg-[var(--track)] text-[var(--text-dim)] transition-opacity hover:opacity-90 cursor-pointer`}
            title={`${block}`}
          >
            {(full || half) && (
              <span
                className="absolute inset-y-0 left-0"
                style={{ width: full ? "100%" : "50%", backgroundColor: color }}
              />
            )}
            {lg && (
              <span
                className="relative"
                style={{ color: full ? "#111111" : undefined }}
              >
                {block}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Score text for /10 values (Mono: coloured text, no box). */
export function ScoreChip({ value, className = "" }: { value: number | null | undefined; className?: string }) {
  if (value == null) return <span className={`font-mono text-[var(--text-dim)] ${className}`}>—</span>;
  return (
    <span
      className={`font-mono font-bold tabular-nums ${className}`}
      style={{ color: scoreColor(value, 10) }}
    >
      {Number(value).toFixed(1)}
    </span>
  );
}

/** Read-only or interactive 0.5–5 monochrome stars. */
export function Stars({
  value,
  onChange,
  size = 15,
}: {
  value: number | null;
  onChange?: (v: number) => void;
  tone?: "now" | "potential";
  size?: number;
}) {
  const fill = "#EDEBE6";
  return (
    <span className="inline-flex items-center gap-[2px]">
      {Array.from({ length: 5 }, (_, i) => {
        const n = i + 1;
        const portion = value == null ? 0 : value >= n ? 1 : value >= n - 0.5 ? 0.5 : 0;
        const Comp = onChange ? "button" : "span";
        return (
          <Comp
            key={n}
            {...(onChange
              ? {
                  type: "button" as const,
                  tabIndex: -1,
                  title: `${n - 0.5} / ${n}`,
                  onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const leftHalf = e.clientX - rect.left < rect.width / 2;
                    onChange(clampStars(leftHalf ? n - 0.5 : n));
                  },
                }
              : {})}
            className={`relative inline-block ${onChange ? "cursor-pointer" : ""}`}
            style={{ width: size, height: size }}
          >
            <Star className="absolute inset-0 text-[#2A2A28]" style={{ width: size, height: size }} fill="#2A2A28" />
            {portion > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: portion === 1 ? size : size / 2 }}>
                <Star style={{ width: size, height: size, color: fill }} fill={fill} />
              </span>
            )}
          </Comp>
        );
      })}
    </span>
  );
}

export function StarsAdjust({
  value,
  onChange,
  tone,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  tone: "now" | "potential";
}) {
  const step = (d: number) => onChange(clampStars((value ?? 2.5) + d));
  const btn =
    "h-5 w-5 border border-[var(--panel-border)] bg-transparent font-mono text-[10px] text-[var(--text-muted)] hover:border-[var(--rule-strong)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer";
  return (
    <div className="inline-flex items-center gap-1">
      <Stars value={value} onChange={onChange} tone={tone} size={14} />
      <button type="button" tabIndex={-1} className={btn} onClick={() => step(-0.5)} title="−0.5">
        −
      </button>
      <button type="button" tabIndex={-1} className={btn} onClick={() => step(0.5)} title="+0.5">
        +
      </button>
    </div>
  );
}

/** ▲ Better / = Same / ▼ Worse (Mono: active = paper fill) */
export function TriToggle({
  value,
  onChange,
  compact = false,
}: {
  value: Tri | undefined;
  onChange: (v: Tri | undefined) => void;
  compact?: boolean;
}) {
  const opts: { v: Tri; label: string }[] = [
    { v: 1, label: compact ? "▲" : "▲ Better" },
    { v: 0, label: compact ? "=" : "= Same" },
    { v: -1, label: compact ? "▼" : "▼ Worse" },
  ];
  return (
    <div className={`grid grid-cols-3 ${compact ? "gap-1" : "gap-1"}`}>
      {opts.map((o) => {
        const active = value === o.v;
        return (
          <button
            key={o.v}
            type="button"
            tabIndex={-1}
            onClick={() => onChange(active ? undefined : o.v)}
            className={`border font-mono transition-colors cursor-pointer ${
              compact ? "h-6 w-6 text-[10px]" : "h-7 text-[10.5px]"
            } ${
              active
                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                : "bg-transparent text-[var(--text-dim)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Section({
  title,
  hint,
  right,
  children,
  className = "",
}: {
  title: string;
  hint?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  accent?: boolean;
  className?: string;
}) {
  return (
    <section className={`py-3 border-t border-[var(--rule)] ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
            {title}
          </span>
          {hint && (
            <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
              {hint}
            </span>
          )}
        </div>
        {right && <div className="ml-auto">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function AutoBadge({ label = "AUTO" }: { label?: string }) {
  return (
    <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-dim)] border border-[var(--panel-border)] px-1 py-[1px]">
      {label}
    </span>
  );
}
