"use client";

import React, { useState } from "react";
import { ABSENCE_REASONS, type Absence, type AbsenceReason, type AbsenceStatus } from "@/lib/absence";

const month = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { month: "2-digit", year: "numeric" }) : null;

/** "● Injured out since 08/2026 · 0′ in 26/27 · expected back 02/2027" + a small editor for the scout's reason. */
export function AbsenceLine({ playerId, status, absence, minutes, season, onSaved }: {
  playerId: string;
  status: AbsenceStatus | null;
  absence: Absence | null;
  minutes: number;
  season: string | null;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AbsenceReason>("Injured");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!status) return null;

  const start = () => {
    setReason(absence?.reason || (status.injured ? "Injured" : "Not selected"));
    setSince((absence?.since || status.since || "").slice(0, 10));
    setUntil((absence?.until || status.until || "").slice(0, 10));
    setError(null);
    setOpen(true);
  };
  const save = async (r: AbsenceReason | null) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/players/${playerId}/absence`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: r, since: since || null, until: until || null }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Not saved");
      setOpen(false);
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const facts = [
    status.since && `out since ${month(status.since)}`,
    season && !status.label.startsWith("No minutes") && `${minutes}\u2032 in ${season}`,
    status.until && `expected back ${month(status.until)}`,
  ].filter(Boolean);
  const field = "h-8 border border-[var(--rule-strong)] bg-[var(--panel)] px-2 text-[13px] text-[var(--text)]";

  return (
    <div className="mt-2 text-[13.5px] text-[var(--text-muted)]">
      <span className={status.injured ? "font-bold text-[#D21F12]" : ""}>{status.injured && "● "}{status.label}</span>
      {facts.length > 0 && <span className="ml-2">{facts.join(" · ")}</span>}
      <button type="button" onClick={() => (open ? setOpen(false) : start())} className="ml-2 font-mono text-[11px] uppercase underline underline-offset-2 hover:text-[var(--text)]">
        {status.byScout ? "Edit" : "Set reason"}
      </button>
      {open && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value as AbsenceReason)} className={field}>
            {ABSENCE_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-[12px]">Since <input type="date" value={since} onChange={(e) => setSince(e.target.value)} className={field} /></label>
          <label className="flex items-center gap-1.5 text-[12px]">Back <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={field} /></label>
          <button type="button" disabled={busy} onClick={() => save(reason)} className="h-8 bg-[var(--paper)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--ink)] disabled:opacity-50">Save</button>
          {absence && <button type="button" disabled={busy} onClick={() => save(null)} className="h-8 border border-[var(--rule-strong)] px-3 font-mono text-[11px] uppercase">Remove</button>}
          {error && <span className="text-[12px] text-[#D21F12]">{error}</span>}
        </div>
      )}
    </div>
  );
}
