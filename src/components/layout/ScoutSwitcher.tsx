"use client";

import React, { useState } from "react";
import { Check, ChevronDown, Eye, Plus } from "lucide-react";
import { useCurrentScout } from "@/lib/useCurrentScout";

/** Mobile drawer version: the scout list rendered inline (no popover). */
export function ScoutPickerInline() {
  const { scouts, scout, select, create } = useCurrentScout();
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    try {
      setErr(null);
      await create(name.trim());
      setName("");
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {scouts.map((s) => {
          const active = scout?.id === s.id;
          return (
            <button
              key={s.id}
              onClick={() => select(s.id)}
              className={`flex min-h-[38px] items-center gap-1.5 border px-3 rounded-[2px] text-[13px] transition-colors ${
                active
                  ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-semibold"
                  : "border-[var(--rule-strong)] bg-[var(--panel)] text-[var(--text-muted)]"
              }`}
            >
              {active && <Check className="w-3.5 h-3.5" />}
              <span className="max-w-[160px] truncate">{s.name}</span>
            </button>
          );
        })}
        {!scouts.length && <p className="text-[12px] text-[var(--text-muted)]">No scouts yet — add one below.</p>}
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="New scout name"
          className="h-[38px] flex-1 min-w-0 bg-black/40 border border-[var(--rule-strong)] px-3 text-[16px] text-[var(--text)] outline-none focus:border-[var(--text-muted)] rounded-[2px]"
        />
        <button onClick={add} className="flex h-[38px] w-[38px] items-center justify-center bg-[var(--paper)] text-[var(--ink)] rounded-[2px]" aria-label="Add scout">
          <Plus className="w-4 h-4" />
        </button>
      </div>
      {err && <p className="mt-1 text-[11px] text-red-400">{err}</p>}
    </div>
  );
}

/** "Viewing as <scout>" — who is filling in match reports, attendance and stars. */
export function ScoutSwitcher({ pillClass }: { pillClass: string }) {
  const { scouts, scout, select, create } = useCurrentScout();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    try {
      setErr(null);
      await create(name.trim());
      setName("");
      setOpen(false);
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className={`${pillClass} text-muted-foreground hover:text-white`} title="Scout you are acting as">
        <Eye className="w-3.5 h-3.5 text-primary" />
        <span className="hidden md:inline font-display font-semibold uppercase tracking-wide max-w-[120px] truncate">
          {scout ? scout.name : "Select scout"}
        </span>
        <ChevronDown className="w-3 h-3 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-60 border border-border bg-card p-1 shadow-xl z-50">
          <div className="px-2 py-1.5 font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border/60">
            Viewing as scout
          </div>
          <div className="max-h-60 overflow-y-auto">
            {scouts.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  select(s.id);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-2.5 py-1.5 text-xs text-left text-foreground hover:bg-secondary/60"
              >
                <span className="truncate">{s.name}</span>
                {scout?.id === s.id && <Check className="w-3.5 h-3.5 text-primary" />}
              </button>
            ))}
            {!scouts.length && <p className="px-2.5 py-2 text-[11px] text-muted-foreground">No scouts yet — add one below.</p>}
          </div>
          <div className="flex items-center gap-1 border-t border-border/60 p-1.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="New scout name"
              className="flex-1 min-w-0 bg-background border border-border px-2 py-1 text-xs text-white outline-none focus:border-primary"
            />
            <button onClick={add} className="p-1.5 bg-primary text-white" aria-label="Add scout">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {err && <p className="px-2.5 pb-1.5 text-[10px] text-red-400">{err}</p>}
        </div>
      )}
    </div>
  );
}
