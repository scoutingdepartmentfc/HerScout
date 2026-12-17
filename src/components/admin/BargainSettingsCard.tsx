"use client";

import React, { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { BARGAIN_LIMITS, type BargainSettings } from "@/lib/marketValue";
import { bumpPlayersVersion } from "@/lib/playersList";

const FIELDS: { key: keyof BargainSettings; label: string; unit: string; step: number; help: string }[] = [
  { key: "ratio", label: "Performance ÷ market value", unit: "×", step: 0.1, help: "How many times more she has to perform than she is worth." },
  { key: "minScore", label: "League score", unit: "or more", step: 1, help: "Score inside her own league." },
  { key: "minMinutes", label: "Minutes this season", unit: "′", step: 10, help: "League minutes." },
  { key: "minShare", label: "Share of team minutes", unit: "%", step: 1, help: "Of the minutes her team has played so far." },
  { key: "minLeagueValues", label: "Real values in her league", unit: "players", step: 1, help: "Estimated values only. With fewer, the estimate cannot be checked and nobody is tagged." },
];

/** SPEC_AGENCIES_VALUE §2.4: the thresholds behind the BARGAIN tag. */
export function BargainSettingsCard() {
  const [saved, setSaved] = useState<BargainSettings | null>(null);
  const [defaults, setDefaults] = useState<BargainSettings | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [computedAt, setComputedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toDraft = (s: BargainSettings) => setDraft(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)])));
  useEffect(() => {
    fetch("/api/admin/bargain", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load the thresholds");
        setSaved(j.settings);
        setDefaults(j.defaults);
        setComputedAt(j.computedAt);
        toDraft(j.settings);
      })
      .catch((e) => setMsg(e.message));
  }, []);

  const values = Object.fromEntries(FIELDS.map((f) => [f.key, draft[f.key]?.trim() ? Number(draft[f.key]) : NaN])) as unknown as BargainSettings;
  const wrong = FIELDS.filter((f) => !(values[f.key] >= BARGAIN_LIMITS[f.key][0] && values[f.key] <= BARGAIN_LIMITS[f.key][1]));
  const changed = !!saved && FIELDS.some((f) => values[f.key] !== saved[f.key]);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/bargain", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not save");
      setSaved(j.settings);
      bumpPlayersVersion();
      setMsg("Saved. Player Database updates the next time it loads.");
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bargain</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-[13px] text-[var(--text-muted)]">
          A player is tagged BARGAIN when she meets every condition.
          {computedAt && ` Values last calculated on ${new Date(computedAt).toLocaleDateString("en-GB")}; they are recalculated with every data update.`}
        </p>
        {saved && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="block font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">{f.label}</span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <input
                      type="number"
                      step={f.step}
                      min={BARGAIN_LIMITS[f.key][0]}
                      max={BARGAIN_LIMITS[f.key][1]}
                      value={draft[f.key] ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      aria-invalid={wrong.includes(f)}
                      className={`h-[34px] w-[84px] rounded-[2px] border bg-transparent px-2.5 font-mono text-[13px] text-[var(--text)] outline-none focus:border-[var(--paper)] ${wrong.includes(f) ? "border-[#D21F12]" : "border-[var(--rule-strong)]"}`}
                    />
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">{f.unit}</span>
                  </span>
                  <span className="mt-1.5 block text-[12px] leading-snug text-[var(--text-dim)]">{f.help}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy || !changed || wrong.length > 0}
                onClick={save}
                className="h-[32px] rounded-[2px] bg-[var(--paper)] px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-white disabled:opacity-40"
              >
                {busy ? "Saving…" : "Save"}
              </button>
              <button type="button" onClick={() => defaults && toDraft(defaults)} className="font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-[var(--text)]">
                Default values
              </button>
            </div>
          </>
        )}
        {msg && <p className="text-[12.5px] text-[var(--text)]">{msg}</p>}
      </CardContent>
    </Card>
  );
}
