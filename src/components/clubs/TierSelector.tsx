"use client";

import React from "react";

interface TierSelectorProps {
  options: string[];
  value: string | null;
  editable: boolean;
  busy?: boolean;
  showUnsetHint?: boolean;
  onSelect: (tier: string | null) => void;
}

/**
 * Neutral inline tier selector (SPEC §5c / §6.7):
 * - Selected square: #e6edf7 background with #0A0A14 text
 * - Unselected squares: outlined only
 * - Empty value: dashed outline
 * - No purple or amber
 */
export const TierSelector: React.FC<TierSelectorProps> = ({
  options,
  value,
  editable,
  busy = false,
  showUnsetHint = false,
  onSelect,
}) => {
  const isUnset = !value;
  return (
    <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {options.map((opt) => {
        const active = value === opt;
        return (
          <button
            key={opt}
            type="button"
            disabled={!editable || busy}
            onClick={() => {
              if (!editable || busy) return;
              onSelect(active ? null : opt);
            }}
            title={
              editable
                ? active
                  ? `Clear ${opt}`
                  : `Set ${opt}`
                : value
                  ? `${opt}`
                  : "Administrator login required to edit"
            }
            className={`h-[22px] min-w-[24px] px-1.5 font-mono text-[10px] leading-none transition-colors ${
              active
                ? "bg-[var(--paper)] text-[var(--ink)] border border-[var(--paper)] font-bold"
                : isUnset
                  ? "border border-dashed border-[var(--rule-strong)] text-[var(--text-dim)] bg-transparent"
                  : "border border-[var(--panel-border)] text-[var(--text-dim)] bg-transparent"
            } ${editable ? "hover:border-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer" : "cursor-default opacity-85"}`}
          >
            {opt}
          </button>
        );
      })}
      {showUnsetHint && isUnset && (
        <span className="ml-1.5 text-[10px] text-[#8796b3] whitespace-nowrap">set tier</span>
      )}
    </div>
  );
};
