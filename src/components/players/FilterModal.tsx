"use client";

/** Window for the long filters (League, Club): same mono look as the filter bar popovers. Changes apply at once. */
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Search } from "lucide-react";

/** Square tick shared by the filter lists. */
export const FilterTick = ({ on }: { on: boolean }) => (
  <span
    aria-hidden="true"
    className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center text-[9px] ${on ? "bg-[var(--paper)] border-[var(--paper)] text-[var(--ink)]" : "border-[#5A5A57]"}`}
  >
    {on ? "✓" : ""}
  </span>
);

/** "Selected", "Quick pick"…: label on the left, controls on the right. */
export const FilterRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
    <span className="w-[84px] shrink-0 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">{label}</span>
    <div className="min-w-0 flex-1">{children}</div>
  </div>
);

export const PickButton = ({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: React.ReactNode }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    title={title}
    className={`h-[28px] max-w-[200px] truncate rounded-[2px] border px-2.5 font-mono text-[11px] uppercase ${
      on ? "border-[var(--paper)] bg-[var(--paper)] font-bold text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:border-[#5A5A57] hover:text-[var(--text)]"
    }`}
  >
    {children}
  </button>
);

/** White chip with ✕; `children` = flag or crest. */
export const FilterChip = ({ label, onRemove, children }: { label: string; onRemove: () => void; children?: React.ReactNode }) => (
  <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="inline-flex h-[28px] max-w-[240px] items-center gap-2 rounded-[2px] bg-[var(--paper)] px-2.5 font-mono text-[11px] uppercase text-[var(--ink)] hover:bg-white">
    {children}
    <span className="truncate">{label}</span>
    <span aria-hidden="true" className="opacity-60">✕</span>
  </button>
);

export function SegmentButtons<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex max-w-full flex-wrap rounded-[2px] border border-[var(--rule-strong)]">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`h-[28px] px-3 font-mono text-[11px] uppercase ${value === o.id ? "bg-[var(--paper)] font-bold text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FilterModal({
  title,
  subtitle,
  search,
  onSearch,
  placeholder,
  onClear,
  onClose,
  maxWidth,
  top,
  note,
  summary,
  onScrollEnd,
  children,
}: {
  title: string;
  subtitle: string;
  search: string;
  onSearch: (v: string) => void;
  placeholder: string;
  /** Only passed when something is selected. */
  onClear?: () => void;
  onClose: () => void;
  maxWidth: number;
  /** Fixed rows between the title and the list. */
  top?: React.ReactNode;
  /** Footer: legend on the left, figure next to the buttons. */
  note?: React.ReactNode;
  summary?: string;
  onScrollEnd?: () => void;
  children: React.ReactNode;
}) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // In <body>: inside the page it would stay under the header
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85vh] w-full flex-col overflow-hidden rounded-[3px] border border-[#3A3A38] bg-[#161615] text-[var(--text)] shadow-[0_18px_40px_rgba(0,0,0,.6)]"
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule-strong)] p-4">
          <div>
            <h3 className="font-display text-[24px] font-extrabold uppercase leading-none tracking-[0.03em]">{title}</h3>
            <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">{subtitle}</p>
          </div>
          <div className="flex h-[34px] w-full items-center gap-2 rounded-[2px] border border-[var(--rule-strong)] px-2.5 focus-within:border-[#5A5A57] sm:w-[280px]">
            <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <input
              autoFocus
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder={placeholder}
              aria-label={placeholder}
              className="w-full bg-transparent text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
            />
          </div>
        </div>
        {top && <div className="space-y-2.5 border-b border-[var(--rule-strong)] p-4">{top}</div>}
        <div
          className="min-h-0 flex-1 overflow-y-auto p-4"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (onScrollEnd && el.scrollHeight - el.scrollTop - el.clientHeight < 600) onScrollEnd();
          }}
        >
          {children}
        </div>
        <div className="flex items-center gap-4 border-t border-[var(--rule-strong)] px-4 py-3">
          <span className="mr-auto hidden font-mono text-[11px] uppercase text-[var(--text-muted)] sm:block">{note}</span>
          {summary && <span className="mr-auto font-mono text-[11px] uppercase tabular-nums text-[var(--text)] sm:mr-0">{summary}</span>}
          <button
            type="button"
            onClick={onClear}
            disabled={!onClear}
            className="font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-[var(--text)] disabled:pointer-events-none disabled:opacity-40"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-[30px] rounded-[2px] bg-[var(--paper)] px-3 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
