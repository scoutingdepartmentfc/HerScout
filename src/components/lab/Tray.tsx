"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Avatar } from "@/components/watchlist/bits";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { usePlayersList } from "@/lib/playersList";
import { mono } from "./controls";
import { useLab } from "./labState";

/** Players already in a visible watchlist (Display → Watchlist highlight). */
export function useWatchedIds() {
  const { call, orgId, scoutId } = useScopedFetch();
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    call<{ ids: string[] }>("/api/watchlists/player-ids")
      .then((j) => setIds(new Set(j.ids)))
      .catch(() => {});
  }, [call, orgId, scoutId]);
  return ids;
}

/** Compare tray (bottom of every Lab view): up to 4 players picked from any chart or table. */
export function CompareTray() {
  const { tray, toggleTray, setTray } = useLab();
  const { players } = usePlayersList();
  const router = useRouter();
  if (!tray.length) return null;
  const byId = new Map(players.map((p) => [p.id, p]));
  return (
    <div className="pn sticky bottom-3 z-30 flex flex-wrap items-center gap-2 px-4 py-3 shadow-2xl">
      <span className={`${mono} mr-1 text-[11px] text-[var(--text-muted)]`}>Compare tray</span>
      {tray.map((id) => {
        const p = byId.get(id);
        return (
          <span key={id} className="inline-flex h-[38px] items-center gap-2 rounded-[19px] border border-[var(--rule-strong)] pl-1 pr-3 text-[14.5px]">
            <Avatar url={p?.photoUrl} size={30} />
            <span className="max-w-[160px] truncate">{(p?.matchName as string) || p?.name || "—"}</span>
            <button type="button" onClick={() => toggleTray(id)} aria-label="Remove" className="text-[var(--text-muted)] hover:text-[var(--text)]">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        );
      })}
      {tray.length < 4 && <span className={`${mono} text-[11px] text-[var(--text-dim)]`}>+ add up to 4</span>}
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => setTray([])} className={`${mono} h-10 border border-[var(--rule-strong)] px-4 text-[11.5px] hover:border-[var(--text-dim)]`}>
          Clear
        </button>
        <button
          type="button"
          onClick={() => router.push(`/lab?view=compare&players=${tray.join(",")}`)}
          className={`${mono} h-10 bg-[var(--paper)] px-4 text-[11.5px] font-bold text-[var(--ink)]`}
        >
          Compare {tray.length} →
        </button>
      </div>
    </div>
  );
}
