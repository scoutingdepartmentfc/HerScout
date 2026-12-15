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

export function FilterModal({
  title,
  subtitle,
  search,
  onSearch,
  placeholder,
  onClear,
  onClose,
  maxWidth,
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
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        <div className="flex items-center justify-between gap-3 border-t border-[var(--rule-strong)] px-4 py-3">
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
