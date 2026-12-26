"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { type BoardHistoryEntry, type BoardShareEntry, formatRelativeTime } from "@/lib/builderBoard";

export function BoardHistoryDrawer({
  isOpen,
  onClose,
  history,
  onRestore,
}: {
  isOpen: boolean;
  onClose: () => void;
  history: BoardHistoryEntry[];
  onRestore: (entry: BoardHistoryEntry) => void;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end" onClick={onClose}>
      <div
        className="w-full max-w-md bg-[#131312] border-l border-[var(--rule-strong)] h-full flex flex-col p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
          <div>
            <div className="font-display text-2xl font-extrabold uppercase text-white">BOARD HISTORY</div>
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
              LAST {history.length} VERSIONS · RESTORE CREATES A NEW VERSION
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 border border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--rule)] mt-3">
          {history.length === 0 ? (
            <div className="py-10 text-center font-mono text-[11px] text-[var(--text-dim)]">
              No edits recorded yet.
            </div>
          ) : (
            history.map((h) => (
              <div key={h.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold text-[var(--text)]">{h.summary}</div>
                  <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)] mt-0.5">
                    {formatRelativeTime(h.timestamp)} · {h.actor}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestore(h)}
                  className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text)] hover:border-white shrink-0 cursor-pointer"
                >
                  RESTORE
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function BoardShareModal({
  isOpen,
  onClose,
  boardName,
  shares,
  onChangeShares,
}: {
  isOpen: boolean;
  onClose: () => void;
  boardName: string;
  shares: BoardShareEntry[];
  onChangeShares: (next: BoardShareEntry[]) => void;
}) {
  const [scouts, setScouts] = useState<{ id: string; name: string }[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [access, setAccess] = useState<"view" | "edit">("view");

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/scouts")
      .then((r) => (r.ok ? r.json() : { scouts: [] }))
      .then((j) => setScouts(Array.isArray(j.scouts) ? j.scouts : []))
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-[#131312] border border-[var(--rule-strong)] p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2.5">
          <div>
            <div className="font-display text-2xl font-extrabold uppercase text-white">SHARE BOARD</div>
            <div className="font-mono text-[10px] uppercase text-[var(--text-muted)] truncate">{boardName}</div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[var(--text-muted)] hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex-1 px-2.5 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12px] text-[var(--text)] outline-none"
          >
            <option value="">Choose scout...</option>
            {scouts.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={access}
            onChange={(e) => setAccess(e.target.value as "view" | "edit")}
            className="px-2.5 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] uppercase text-[var(--text)] outline-none"
          >
            <option value="view">Can view</option>
            <option value="edit">Can edit</option>
          </select>
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => {
              const s = scouts.find((x) => x.id === selectedId);
              if (!s) return;
              const next = shares.filter((x) => x.scoutId !== s.id);
              onChangeShares([...next, { scoutId: s.id, scoutName: s.name, access }]);
              setSelectedId("");
            }}
            className="px-3 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase disabled:opacity-40 cursor-pointer"
          >
            ADD
          </button>
        </div>

        <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
          {shares.length === 0 ? (
            <div className="py-4 text-center font-mono text-[10.5px] text-[var(--text-dim)]">
              Private to you. Add scouts above to share.
            </div>
          ) : (
            shares.map((sh) => (
              <div key={sh.scoutId} className="py-2 flex items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-[var(--text)]">{sh.scoutName}</span>
                <div className="flex items-center gap-2">
                  <select
                    value={sh.access}
                    onChange={(e) =>
                      onChangeShares(
                        shares.map((x) => (x.scoutId === sh.scoutId ? { ...x, access: e.target.value as "view" | "edit" } : x))
                      )
                    }
                    className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text)]"
                  >
                    <option value="view">Can view</option>
                    <option value="edit">Can edit</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => onChangeShares(shares.filter((x) => x.scoutId !== sh.scoutId))}
                    className="text-[var(--text-muted)] hover:text-[#D21F12] px-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
