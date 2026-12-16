"use client";

import React, { useState } from "react";
import { FilterTick } from "@/components/players/FilterModal";
import { PopFooter } from "@/components/players/FilterBar";
import { matchesText } from "@/lib/agencies/names";
import { FIELD } from "./bits";

/** Agency and Agent filters of Player Database: typeahead, several allowed. */
export function AgencyFilterPopover({
  options,
  value,
  placeholder,
  empty,
  onApply,
  close,
}: {
  options: { id: string; name: string; note?: string; count: number }[];
  value: string[];
  placeholder: string;
  empty: string;
  onApply: (v: string[]) => void;
  close: () => void;
}) {
  const [d, setD] = useState(value);
  const [q, setQ] = useState("");
  const shown = options
    .filter((o) => !q.trim() || matchesText(`${o.name} ${o.note || ""}`, q))
    .sort((a, b) => Number(value.includes(b.id)) - Number(value.includes(a.id)) || b.count - a.count || a.name.localeCompare(b.name));
  return (
    <div>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={FIELD} />
      <div className="mt-2 max-h-[260px] overflow-y-auto">
        {shown.map((o) => {
          const on = d.includes(o.id);
          return (
            <button key={o.id} type="button" aria-pressed={on} onClick={() => setD(on ? d.filter((x) => x !== o.id) : [...d, o.id])} className={`flex min-h-[32px] w-full items-center gap-2.5 px-1 text-left text-[13px] hover:bg-white/[0.04] ${on ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
              <FilterTick on={on} />
              <span className="truncate">
                {o.name}
                {o.note && <span className="text-[var(--text-dim)]"> · {o.note}</span>}
              </span>
              <span className="ml-auto font-mono text-[11px] text-[var(--text-dim)]">{o.count}</span>
            </button>
          );
        })}
        {!shown.length && <div className="px-1 py-3 text-[12px] text-[var(--text-muted)]">{options.length ? "Nothing matches." : empty}</div>}
      </div>
      <PopFooter onClear={() => setD([])} onApply={() => (onApply(d), close())} />
    </div>
  );
}
