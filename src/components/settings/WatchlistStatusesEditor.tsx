"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useThemeContext } from "@/context/ThemeContext";
import { STATUS_PALETTE, WatchlistStatus } from "@/lib/watchlistStatuses";

/** Settings → Watchlist statuses (per organisation). Renaming keeps players; deleting asks where to move them. */
export function WatchlistStatusesEditor({ canEdit }: { canEdit: boolean }) {
  const { currentClub } = useThemeContext();
  const [statuses, setStatuses] = useState<WatchlistStatus[]>([]);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [newName, setNewName] = useState("");
  const [palette, setPalette] = useState<string | null>(null);


  const call = useCallback(
    async (method: string, body?: unknown, query = "") => {
      setBusy(true);
      setError(null);
      try {
        const r = await fetch(`/api/watchlist-statuses${query}`, {
          method,
          headers: { "Content-Type": "application/json", "x-user-org-id": currentClub.id },
          body: body ? JSON.stringify(body) : undefined,
          cache: "no-store",
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not save");
        if (j.statuses) setStatuses(j.statuses);
        setPending(!!j.pendingMigration);
        return j;
      } catch (e: any) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    },
    [currentClub.id]
  );

  useEffect(() => {
    call("GET");
  }, [call]);

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= statuses.length) return;
    const next = [...statuses];
    [next[i], next[j]] = [next[j], next[i]];
    setStatuses(next);
    call("PATCH", { order: next.map((s) => s.id) });
  };

  const add = async () => {
    if (!newName.trim()) return;
    const j = await call("POST", { name: newName.trim(), color: "#8A8A86" });
    if (j?.status) {
      setNewName("");
      call("GET");
    }
  };

  const disabled = !canEdit || pending || busy;

  return (
    <section className="pn p-5 space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="section-title">Watchlist statuses</h2>
        <p className="page-subtitle">The order drives the status filter and the Board columns.</p>
      </div>
      {pending && (
        <p className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
          Showing the defaults: apply the v3.8 database migration to edit them.
        </p>
      )}

      <div className="divide-y divide-[var(--rule)] border border-[var(--rule-strong)]">
        <div className="hidden sm:grid grid-cols-[56px_1fr_90px_100px_120px] items-center gap-3 px-3 py-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
          <span>Order</span>
          <span>Name</span>
          <span>Default</span>
          <span>Discarded</span>
          <span />
        </div>
        {statuses.map((s, i) => (
          <div key={s.id} className="grid grid-cols-[56px_1fr] sm:grid-cols-[56px_1fr_90px_100px_120px] items-center gap-3 px-3 py-2">
            <div className="flex items-center gap-0.5">
              <button type="button" disabled={disabled || i === 0} onClick={() => move(i, -1)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30" aria-label="Move up">
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button type="button" disabled={disabled || i === statuses.length - 1} onClick={() => move(i, 1)} className="p-1 text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30" aria-label="Move down">
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="relative flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setPalette(palette === s.id ? null : s.id)}
                className="h-5 w-5 shrink-0 border border-[var(--rule-strong)] flex items-center justify-center"
                aria-label="Status colour"
              >
                <span className="h-[9px] w-[9px] rounded-full" style={{ background: s.color }} />
              </button>
              {palette === s.id && (
                <div className="absolute left-0 top-7 z-20 flex gap-1 border border-[var(--rule-strong)] bg-[var(--panel)] p-1.5 shadow-xl">
                  {STATUS_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setPalette(null);
                        call("PATCH", { id: s.id, color: c });
                      }}
                      className={`h-6 w-6 flex items-center justify-center border ${s.color === c ? "border-[var(--paper)]" : "border-transparent"}`}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ background: c }} />
                    </button>
                  ))}
                </div>
              )}
              <input
                defaultValue={s.name}
                disabled={disabled}
                onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.name && call("PATCH", { id: s.id, name: e.target.value })}
                className={`h-8 w-full min-w-0 border border-transparent bg-transparent px-1.5 text-[14px] text-[var(--text)] outline-none hover:border-[var(--rule-strong)] focus:border-[var(--text-muted)] ${
                  s.is_discarded ? "opacity-50" : ""
                }`}
              />
            </div>
            <label className="col-start-2 sm:col-start-auto flex items-center gap-2 font-mono text-[11px] uppercase text-[var(--text-muted)]">
              <input type="radio" name="default-status" checked={s.is_default} disabled={disabled} onChange={() => call("PATCH", { id: s.id, is_default: true })} />
              <span className="sm:hidden">Default</span>
            </label>
            <label className="col-start-2 sm:col-start-auto flex items-center gap-2 font-mono text-[11px] uppercase text-[var(--text-muted)]">
              <input type="checkbox" checked={s.is_discarded} disabled={disabled} onChange={(e) => call("PATCH", { id: s.id, is_discarded: e.target.checked })} />
              <span className="sm:hidden">Counts as discarded</span>
            </label>
            <div className="col-start-2 sm:col-start-auto flex justify-end">
              {deleting === s.id ? (
                <div className="flex items-center gap-1.5">
                  <select
                    value={moveTo}
                    onChange={(e) => setMoveTo(e.target.value)}
                    className="h-8 max-w-[120px] border border-[var(--rule-strong)] bg-[#0C0C0C] px-1.5 text-[12px] text-[var(--text)]"
                  >
                    <option value="">Move to…</option>
                    {statuses
                      .filter((o) => o.id !== s.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!moveTo || busy}
                    onClick={async () => {
                      await call("DELETE", undefined, `?id=${encodeURIComponent(s.id)}&moveTo=${encodeURIComponent(moveTo)}`);
                      setDeleting(null);
                      setMoveTo("");
                    }}
                    className="h-8 px-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10.5px] font-bold uppercase disabled:opacity-40"
                  >
                    Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={disabled || statuses.length <= 1}
                  onClick={() => setDeleting(s.id)}
                  className="p-1.5 text-[var(--text-dim)] hover:text-[var(--text)] disabled:opacity-30"
                  aria-label={`Delete ${s.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          value={newName}
          disabled={disabled}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="New status name"
          className="h-9 w-60 max-w-full border border-[var(--rule-strong)] bg-black/40 px-3 text-[14px] text-[var(--text)] outline-none focus:border-[var(--text-muted)]"
        />
        <button
          type="button"
          onClick={add}
          disabled={disabled || !newName.trim()}
          className="inline-flex h-9 items-center gap-1.5 border border-dashed border-[var(--rule-strong)] px-3 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" /> Add status
        </button>
        {error && <span className="text-[12px] text-[var(--alert)]">{error}</span>}
      </div>
    </section>
  );
}
