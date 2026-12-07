"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Lock, RotateCcw } from "lucide-react";
import { useThemeContext } from "@/context/ThemeContext";
import { DEFAULT_SCALE_COLORS, RESERVED_RED, applyScaleColors, currentScaleColors } from "@/lib/scorePalette";
import { MIN_CONTRAST, MIN_DELTA_E, PAGE_BG, contrastRatio, deltaE } from "@/lib/colorChecks";
import { SCALE_EVENT } from "@/components/layout/ScaleColorsLoader";

const BANDS = ["90+", "80–89", "72–79", "60–71", "< 60"];
const PRESETS: { name: string; colors: string[] }[] = [
  { name: "Mono (default)", colors: [...DEFAULT_SCALE_COLORS] },
  { name: "Cool", colors: ["#8C7CFF", "#5CC8FF", "#4FD1B5", "#F4C35C", "#FFFFFF"] },
  { name: "Colour-blind safe", colors: ["#CC79A7", "#56B4E9", "#2BB58B", "#E69F00", "#FFFFFF"] },
  { name: "Warm", colors: ["#B78CFF", "#7BE38F", "#C9D65A", "#F29E4C", "#FFFFFF"] },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Settings → Appearance · scale colours (per organisation). Red is reserved for alerts. */
export function ScaleColorsEditor({ canEdit }: { canEdit: boolean }) {
  const { currentClub } = useThemeContext();
  const [colors, setColors] = useState<string[]>(currentScaleColors());
  const [saved, setSaved] = useState<string[]>(currentScaleColors());
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings", { headers: { "x-user-org-id": currentClub.id }, cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.scaleColors)) {
          setColors(j.scaleColors);
          setSaved(j.scaleColors);
        }
      })
      .catch(() => {});
  }, [currentClub.id]);

  const warnings = useMemo(() => {
    const w: string[] = [];
    if (!colors.every((c) => HEX_RE.test(c))) return ["Every colour must be a hex value like #7369F0."];
    colors.forEach((c, i) => {
      if (deltaE(c, RESERVED_RED) < MIN_DELTA_E) w.push(`${BANDS[i]} is too close to the alert red.`);
      const cr = contrastRatio(c, PAGE_BG);
      if (cr < MIN_CONTRAST) w.push(`${BANDS[i]} has low contrast on the dark background (${cr.toFixed(1)}:1, needs 3:1).`);
    });
    for (let i = 0; i < colors.length; i++)
      for (let j = i + 1; j < colors.length; j++) {
        const d = deltaE(colors[i], colors[j]);
        if (d < MIN_DELTA_E) w.push(`${BANDS[i]} and ${BANDS[j]} are too close to tell apart (ΔE ${d.toFixed(0)}).`);
      }
    return w;
  }, [colors]);

  const blocked = !colors.every((c) => HEX_RE.test(c)) || colors.some((c) => c.toUpperCase() === RESERVED_RED);
  const dirty = colors.join() !== saved.join();

  const save = async () => {
    setState("saving");
    setError(null);
    try {
      const r = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-user-org-id": currentClub.id },
        body: JSON.stringify({ scaleColors: colors }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not save");
      setSaved(j.scaleColors);
      applyScaleColors(j.scaleColors);
      window.dispatchEvent(new Event(SCALE_EVENT));
      setState("saved");
    } catch (e: any) {
      setError(e.message);
      setState("error");
    }
  };

  const set = (i: number, v: string) => {
    setState("idle");
    setColors((prev) => prev.map((c, k) => (k === i ? v : c)));
  };

  return (
    <section className="pn p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="section-title">Scale colours</h2>
          <p className="page-subtitle">Used for every number, bar, heat table and chart. Applies to the whole organisation.</p>
        </div>
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => {
            setState("idle");
            setColors([...DEFAULT_SCALE_COLORS]);
          }}
          className="inline-flex items-center gap-1.5 border border-[var(--rule-strong)] px-3 h-8 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset to default
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => {
          const active = p.colors.join().toUpperCase() === colors.join().toUpperCase();
          return (
            <button
              key={p.name}
              type="button"
              disabled={!canEdit}
              onClick={() => {
                setState("idle");
                setColors([...p.colors]);
              }}
              className={`flex items-center gap-2 border px-3 h-9 rounded-[2px] disabled:opacity-40 ${
                active ? "border-[var(--paper)] bg-[var(--hi)]" : "border-[var(--rule-strong)] hover:border-[var(--text-dim)]"
              }`}
            >
              <span className="flex">
                {p.colors.map((c) => (
                  <span key={c} className="h-3.5 w-3.5" style={{ background: c }} />
                ))}
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text)]">{p.name}</span>
            </button>
          );
        })}
      </div>

      {/* Bands */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {colors.map((c, i) => (
          <label key={BANDS[i]} className="border border-[var(--rule-strong)] p-3 space-y-2">
            <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">{BANDS[i]}</div>
            <div className="font-num text-[26px] font-bold leading-none" style={{ color: HEX_RE.test(c) ? c : undefined }}>
              {[93, 84, 76, 65, 48][i]}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={HEX_RE.test(c) ? c : "#000000"}
                disabled={!canEdit}
                onChange={(e) => set(i, e.target.value.toUpperCase())}
                className="h-8 w-9 cursor-pointer border border-[var(--rule-strong)] bg-transparent p-0.5 disabled:cursor-not-allowed"
              />
              <input
                value={c}
                disabled={!canEdit}
                onChange={(e) => set(i, e.target.value.trim())}
                className="h-8 w-full min-w-0 border border-[var(--rule-strong)] bg-black/40 px-2 font-mono text-[12px] uppercase text-[var(--text)] outline-none focus:border-[var(--text-muted)]"
              />
            </div>
          </label>
        ))}
        <div className="border border-dashed border-[var(--rule-strong)] p-3 space-y-2 opacity-80" title="Red is reserved for alerts">
          <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            <Lock className="h-3 w-3" /> Alerts
          </div>
          <div className="font-num text-[26px] font-bold leading-none" style={{ color: RESERVED_RED }}>
            !
          </div>
          <div className="font-mono text-[11px] text-[var(--text-dim)]">{RESERVED_RED} · locked</div>
        </div>
      </div>

      {warnings.length > 0 && (
        <ul className="space-y-1">
          {warnings.map((w) => (
            <li key={w} className="flex items-start gap-2 text-[12.5px] text-[var(--s-60)]">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!canEdit || !dirty || blocked || state === "saving"}
          className="h-9 px-4 bg-[var(--paper)] text-[var(--ink)] font-mono text-[11.5px] font-bold uppercase tracking-[0.06em] rounded-[2px] disabled:opacity-40"
        >
          {state === "saving" ? "Saving…" : "Save colours"}
        </button>
        {state === "saved" && !dirty && <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">Saved · applied everywhere</span>}
        {error && <span className="text-[12px] text-[var(--alert)]">{error}</span>}
        {!canEdit && <span className="font-mono text-[11px] uppercase text-[var(--text-dim)]">Only a chief scout or admin can change these</span>}
      </div>
    </section>
  );
}
