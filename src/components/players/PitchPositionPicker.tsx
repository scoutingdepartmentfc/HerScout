"use client";

/**
 * The developer's pitch position picker (click positions on the pitch), moved out of the Player Database modal so
 * it can open from the Position pill (v3.9 §2, mockup 13b) and from Compare › Add player. Same positions, same
 * values (Spanish position names stored in the data); mono styling.
 */
import React, { useState } from "react";
import { getPositionBadge } from "@/lib/positions";
import { Chip, PopFooter, PopLabel } from "./FilterBar";

export const PITCH_POSITIONS = [
  { id: "Delantero", short: "ST", x: 50, y: 12 },
  { id: "Extremo Izquierdo", short: "LW", x: 15, y: 22 },
  { id: "Extremo Derecho", short: "RW", x: 85, y: 22 },
  { id: "Mediapunta", short: "CAM", x: 50, y: 34 },
  { id: "Mediocentro", short: "CM", x: 50, y: 48 },
  { id: "Mediocentro Defensivo", short: "CDM", x: 50, y: 61 },
  { id: "Lateral Izquierdo", short: "LB", x: 14, y: 72 },
  { id: "Central Izquierdo", short: "LCB", x: 37, y: 76 },
  { id: "Central Derecho", short: "RCB", x: 63, y: 76 },
  { id: "Lateral Derecho", short: "RB", x: 86, y: 72 },
  { id: "Portero", short: "GK", x: 50, y: 91 },
] as const;

export const POSITION_GROUPS = [
  { label: "GK", ids: ["Portero"] },
  { label: "DEF", ids: ["Lateral Derecho", "Central Derecho", "Central Izquierdo", "Lateral Izquierdo"] },
  { label: "MID", ids: ["Mediocentro Defensivo", "Mediocentro", "Mediapunta"] },
  { label: "ATT", ids: ["Extremo Derecho", "Extremo Izquierdo", "Delantero"] },
] as const;

const shortOf = (id: string) => PITCH_POSITIONS.find((p) => p.id === id)?.short ?? getPositionBadge(id).code;

/** Pill text: "All", "CAM, LW, RW", "MID" when a whole group is picked, "5 positions" past four. */
export function positionsLabel(ids: string[]): string {
  if (ids.length === 0) return "All";
  for (const g of POSITION_GROUPS) {
    if (g.ids.length > 1 && g.ids.length === ids.length && g.ids.every((x) => ids.includes(x))) return g.label;
  }
  const order = PITCH_POSITIONS.map((p) => p.id as string);
  const sorted = [...ids].sort((a, b) => order.indexOf(b) - order.indexOf(a)); // back to front: GK … ST
  return ids.length <= 4 ? sorted.map(shortOf).join(", ") : `${ids.length} positions`;
}

export function PitchPositionPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <div className="relative w-full h-[300px] border border-[#3A3A38] bg-[#121211] select-none">
      <div className="absolute inset-x-0 top-1/2 border-t border-[#2E2E2C]" />
      <div className="absolute left-1/2 top-1/2 w-16 h-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#2E2E2C]" />
      <div className="absolute left-[30%] right-[30%] top-0 h-[16%] border border-t-0 border-[#2E2E2C]" />
      <div className="absolute left-[30%] right-[30%] bottom-0 h-[16%] border border-b-0 border-[#2E2E2C]" />
      {PITCH_POSITIONS.map((pos) => {
        const on = value.includes(pos.id);
        return (
          <button
            key={pos.id}
            type="button"
            title={getPositionBadge(pos.id).fullEn}
            aria-pressed={on}
            onClick={() => toggle(pos.id)}
            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 min-w-[40px] h-[26px] px-1.5 rounded-[13px] font-mono text-[11px] font-bold flex items-center justify-center transition-colors ${
              on
                ? "bg-[var(--paper)] text-[var(--ink)]"
                : "border border-[#5A5A57] text-[var(--text-muted)] bg-[#121211] hover:border-[var(--paper)] hover:text-[var(--text)]"
            }`}
          >
            {pos.short}
          </button>
        );
      })}
    </div>
  );
}

/** Group chips GK / DEF / MID / ATT: on when the whole group is picked. */
export function PositionGroupChips({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      {POSITION_GROUPS.map((g) => {
        const allOn = g.ids.every((id) => value.includes(id));
        return (
          <Chip
            key={g.label}
            on={allOn}
            onClick={() =>
              onChange(allOn ? value.filter((id) => !(g.ids as readonly string[]).includes(id)) : Array.from(new Set([...value, ...g.ids])))
            }
          >
            {g.label}
          </Chip>
        );
      })}
    </div>
  );
}

/** Position pill popover: pitch + group chips, draft until Apply. */
export function PositionPopover({ value, onApply, close }: { value: string[]; onApply: (ids: string[]) => void; close: () => void }) {
  const [draft, setDraft] = useState<string[]>(value);
  return (
    <div>
      <div className="flex items-center justify-between mb-2.5">
        <PopLabel>Position · click on the pitch</PopLabel>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">{positionsLabel(draft)}</span>
      </div>
      <PitchPositionPicker value={draft} onChange={setDraft} />
      <div className="mt-2.5">
        <PositionGroupChips value={draft} onChange={setDraft} />
      </div>
      <PopFooter
        onClear={() => setDraft([])}
        onApply={() => {
          onApply(draft);
          close();
        }}
      />
    </div>
  );
}
