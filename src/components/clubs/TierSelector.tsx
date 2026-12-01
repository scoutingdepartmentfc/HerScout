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
            className={`h-[22px] min-w-[24px] px-1.5 rounded-[4px] font-mono text-[10px] leading-none transition-colors ${
              active
                ? "bg-[#e6edf7] text-[#0A0A14] border border-[#e6edf7] font-extrabold"
                : isUnset
                  ? "border border-dashed border-[#334569] text-[#8796b3] bg-transparent"
                  : "border border-[#253759] text-[#8796b3] bg-transparent"
            } ${editable ? "hover:border-[#e6edf7]/70 hover:text-[#e6edf7] cursor-pointer" : "cursor-default opacity-85"}`}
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
