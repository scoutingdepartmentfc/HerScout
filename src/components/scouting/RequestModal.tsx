"use client";

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";

export function RequestModal({
  isOpen,
  onClose,
  playerIds,
  playerName,
  source,
  matchId,
  defaultNote,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  playerIds: string[];
  playerName: string;
  source: "watchlist" | "profile" | "match_report";
  matchId?: string | null;
  defaultNote?: string;
  onCreated?: () => void;
}) {
  const [scouts, setScouts] = useState<{ id: string; name: string }[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [requestType, setRequestType] = useState<"take_a_look" | "write_report" | "agent_info" | "other">("take_a_look");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10));
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const [note, setNote] = useState(defaultNote || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setNote(defaultNote || "");
    fetch("/api/scouts")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = (d?.scouts || d || []).filter((s: any) => s?.id && s?.name);
        setScouts(list);
      })
      .catch(() => {});
  }, [isOpen, defaultNote]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const names = scouts.filter((s) => selectedIds.includes(s.id)).map((s) => s.name);
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerIds,
          matchId: matchId || null,
          source,
          requestType,
          assigneeIds: selectedIds,
          assigneeNames: names,
          dueDate,
          priority,
          note,
        }),
      });
      if (res.ok) {
        onCreated?.();
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md border border-[var(--rule-strong)] bg-[#131312] p-5 space-y-4"
      >
        <div className="flex items-start justify-between border-b border-[var(--rule)] pb-3">
          <div>
            <div className="font-display text-2xl font-extrabold uppercase text-white">NEW REQUEST</div>
            <div className="font-mono text-[10px] uppercase text-[var(--text-dim)]">{playerName}</div>
          </div>
          <button type="button" onClick={onClose} className="text-[var(--text-dim)] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">TYPE</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["take_a_look", "Take a look"],
                ["write_report", "Write a report"],
                ["agent_info", "Agent info"],
                ["other", "Other"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRequestType(id)}
                className={`px-2.5 py-1.5 border font-mono text-[10px] uppercase cursor-pointer ${
                  requestType === id ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">ASSIGN TO</div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
            {scouts.map((s) => {
              const on = selectedIds.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    setSelectedIds((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                  }
                  className={`px-2 py-1 border font-mono text-[10px] cursor-pointer ${
                    on ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">DUE DATE</div>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
            />
          </div>
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">PRIORITY</div>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as any)}
              className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
            >
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">NOTE</div>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Context, what to check..."
            className="w-full p-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-3 py-1.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="px-4 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase cursor-pointer">
            {saving ? "Sending..." : "Send request"}
          </button>
        </div>
      </form>
    </div>
  );
}
