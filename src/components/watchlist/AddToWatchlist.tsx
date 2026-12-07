"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Plus, Star, X } from "lucide-react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { StatusDot, useWatchlistStatuses } from "./useStatuses";

interface ListOption {
  id: string;
  name: string;
  member: boolean;
  statusId: string | null;
}

/**
 * ☆ Add to watchlist from anywhere (SPEC v3.7 §5e, mockup 11d): checkboxes for every list (a player can be in
 * several) + "+ New watchlist", a status, an optional note and Save. Rendered in a portal so tables never clip it.
 */
export function AddToWatchlistButton({
  playerId,
  playerName,
  className = "",
  size = "md",
  initialIn = false,
  dimClass,
}: {
  playerId: string;
  playerName: string;
  className?: string;
  size?: "sm" | "md";
  /** Already in a watchlist (from the page's own data), before the popover loads */
  initialIn?: boolean;
  /** Overrides the default square size classes */
  dimClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [inAny, setInAny] = useState(initialIn);
  useEffect(() => setInAny(initialIn), [initialIn]);
  const btn = useRef<HTMLButtonElement>(null);
  const dim = dimClass || (size === "sm" ? "h-7 w-7" : "h-9 w-9");

  return (
    <>
      <button
        ref={btn}
        type="button"
        title="Add to watchlist"
        aria-label={`Add ${playerName} to a watchlist`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={`${dim} inline-flex shrink-0 items-center justify-center border border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--text-dim)] transition-colors ${
          inAny ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] hover:text-[var(--ink)]" : ""
        } ${className}`}
      >
        <Star className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} fill={inAny ? "currentColor" : "none"} />
      </button>
      {open && (
        <WatchlistPopover anchor={btn.current} playerId={playerId} playerName={playerName} onClose={() => setOpen(false)} onSaved={setInAny} />
      )}
    </>
  );
}

function WatchlistPopover({
  anchor,
  playerId,
  playerName,
  onClose,
  onSaved,
}: {
  anchor: HTMLElement | null;
  playerId: string;
  playerName: string;
  onClose: () => void;
  onSaved: (inAny: boolean) => void;
}) {
  const { call } = useScopedFetch();
  const statuses = useWatchlistStatuses();
  const [lists, setLists] = useState<ListOption[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [statusId, setStatusId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [newName, setNewName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: -9999, left: -9999 });
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const j = await call<{ lists: ListOption[]; pendingMigration?: boolean }>(`/api/watchlists/membership?playerId=${encodeURIComponent(playerId)}`);
      if (j.pendingMigration) setError("Watchlists are not set up yet (database migration pending).");
      setLists(j.lists);
      setChecked(new Set(j.lists.filter((l) => l.member).map((l) => l.id)));
      onSaved(j.lists.some((l) => l.member));
    } catch (e: any) {
      setError(e.message);
      setLists([]);
    }
  }, [call, playerId, onSaved]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!statusId && statuses.length) setStatusId((statuses.find((s) => s.is_default) || statuses[0]).id);
  }, [statuses, statusId]);

  // Position next to the ☆, inside the viewport
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const w = Math.min(360, window.innerWidth - 16);
      const h = box.current?.offsetHeight || 420;
      let top = r.bottom + 6;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
      const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor, lists]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (box.current?.contains(e.target as Node) || anchor?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  const createList = async () => {
    const name = (newName || "").trim();
    if (!name) return;
    try {
      const j = await call<{ list: { id: string; name: string } }>("/api/watchlists", { method: "POST", body: { name } });
      setLists((prev) => [...(prev || []), { id: j.list.id, name: j.list.name, member: false, statusId: null }]);
      setChecked((prev) => new Set(prev).add(j.list.id));
      setNewName(null);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await call("/api/watchlists/membership", { method: "POST", body: { playerId, listIds: Array.from(checked), statusId, note } });
      onSaved(checked.size > 0);
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label={`Add ${playerName} to watchlists`}
      onClick={(e) => e.stopPropagation()}
      style={{ top: pos.top, left: pos.left, width: "min(360px, calc(100vw - 16px))" }}
      className="fixed z-[80] border border-[var(--rule-strong)] bg-[var(--panel)] p-4 shadow-2xl text-[var(--text)]"
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)] truncate">Add {playerName} to…</div>
        <button type="button" onClick={onClose} className="p-1 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Close">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-[220px] overflow-y-auto divide-y divide-[var(--rule)]">
        {lists === null && <p className="py-3 font-mono text-[11px] uppercase text-[var(--text-dim)]">Loading…</p>}
        {lists?.map((l) => {
          const on = checked.has(l.id);
          return (
            <label key={l.id} className="flex cursor-pointer items-center gap-3 py-2.5 text-[14.5px]">
              <span
                className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center border ${
                  on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--text-dim)]"
                }`}
              >
                {on && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <input
                type="checkbox"
                className="sr-only"
                checked={on}
                onChange={() =>
                  setChecked((prev) => {
                    const n = new Set(prev);
                    if (n.has(l.id)) n.delete(l.id);
                    else n.add(l.id);
                    return n;
                  })
                }
              />
              <span className="truncate">{l.name}</span>
            </label>
          );
        })}
      </div>

      {newName === null ? (
        <button type="button" onClick={() => setNewName("")} className="mt-1 inline-flex items-center gap-1 py-2 text-[14px] text-[var(--text-muted)] hover:text-[var(--text)]">
          <Plus className="h-3.5 w-3.5" /> New watchlist
        </button>
      ) : (
        <div className="mt-2 flex gap-1.5">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createList()}
            placeholder="List name"
            className="h-9 flex-1 min-w-0 border border-[var(--rule-strong)] bg-black/40 px-2.5 text-[14px] outline-none focus:border-[var(--text-muted)]"
          />
          <button type="button" onClick={createList} className="h-9 px-3 border border-[var(--rule-strong)] font-mono text-[11px] uppercase">
            Create
          </button>
        </div>
      )}

      <div className="mt-3 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Status</div>
      <div className="mt-1.5 flex flex-wrap border border-[var(--rule-strong)]">
        {statuses
          .filter((s) => !s.is_discarded)
          .map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusId(s.id)}
              className={`flex items-center gap-1.5 px-2.5 h-8 font-mono text-[11px] uppercase tracking-[0.04em] ${
                statusId === s.id ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <StatusDot color={s.color} /> {s.name}
            </button>
          ))}
      </div>

      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)…"
        className="mt-3 h-10 w-full border border-[var(--rule-strong)] bg-black/40 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
      />
      {error && <p className="mt-2 text-[12px] text-[var(--alert)]">{error}</p>}
      <button
        type="button"
        disabled={saving || lists === null}
        onClick={save}
        className="mt-3 h-10 w-full bg-[var(--paper)] text-[var(--ink)] font-mono text-[12px] font-bold uppercase tracking-[0.08em] disabled:opacity-50"
      >
        {saving ? "Saving…" : `Save · ${checked.size} ${checked.size === 1 ? "list" : "lists"}`}
      </button>
    </div>,
    document.body
  );
}
