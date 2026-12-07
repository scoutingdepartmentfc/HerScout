"use client";

import React from "react";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { scoreColor } from "@/lib/scorePalette";

export function ageFrom(birth?: string | null) {
  if (!birth) return null;
  const d = new Date(birth);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) a--;
  return a;
}

export function monthsLeft(until?: string | null) {
  if (!until) return null;
  const t = new Date(until).getTime();
  if (isNaN(t)) return null;
  return Math.round((t - Date.now()) / (30.4375 * 864e5));
}

/** mm/yyyy, red when ≤ 12 months (the only red in a row). */
export function ContractText({ until, className = "" }: { until?: string | null; className?: string }) {
  if (!until) return <span className={`text-[var(--text-dim)] ${className}`}>—</span>;
  const d = new Date(until);
  if (isNaN(d.getTime())) return <span className={`text-[var(--text-dim)] ${className}`}>—</span>;
  const m = monthsLeft(until)!;
  const txt = `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  return (
    <span className={`${m <= 12 ? "text-[var(--alert)]" : "text-[var(--text)]"} ${className}`} title={m < 0 ? "Expired" : `${m} months left`}>
      {txt}
    </span>
  );
}

/** B/W photo or silhouette. */
export function Avatar({ url, size = 40, faded = false }: { url?: string | null; size?: number; faded?: boolean }) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#1C1C1B] ${faded ? "opacity-50" : ""}`}
      style={{ width: size, height: size }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="mono-photo h-full w-full" loading="lazy" />
      ) : (
        <PlayerSilhouette className="h-[85%] w-[85%] translate-y-[8%] text-[#5A5A57]" />
      )}
    </span>
  );
}

/** Last 5 match ratings (1–10) as scale-coloured bars; dashes for missing matches. */
export function FormBars({ ratings }: { ratings?: number[] | null }) {
  const r = (ratings || []).slice(-5);
  return (
    <span className="inline-flex h-[22px] items-end gap-[3px]" title={r.length ? `Last ${r.length}: ${r.map((x) => x.toFixed(1)).join(" · ")}` : "No recent matches"}>
      {Array.from({ length: 5 }).map((_, i) => {
        const v = r[i];
        if (v == null) return <span key={i} className="h-[2px] w-[5px] bg-[#3A3A38]" />;
        const h = Math.max(5, Math.min(22, Math.round(((v - 4) / 5) * 18 + 4)));
        return <span key={i} className="w-[5px]" style={{ height: h, background: scoreColor(v, 10) }} />;
      })}
    </span>
  );
}

/** Read-only chrome stars of a report (0–5, halves). Accepts a 1–5 or a 1–10 rating. */
export function ChromeStars({ rating, size = 14 }: { rating?: number | null; size?: number }) {
  if (rating == null) return <span className="text-[var(--text-dim)]">—</span>;
  const v = Number(rating) > 5 ? Number(rating) / 2 : Number(rating);
  const stars = Math.round(v * 2) / 2;
  return (
    <span className="inline-flex items-center gap-[3px]" title={`${stars} / 5`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const fill = stars >= i + 1 ? 1 : stars >= i + 0.5 ? 0.5 : 0;
        return (
          <span key={i} className="relative inline-block leading-none" style={{ width: size, height: size, fontSize: size }}>
            <span className="absolute inset-0 text-[#3A3A38]">★</span>
            {fill > 0 && (
              <span className="chrome-text absolute inset-0 overflow-hidden" style={{ width: fill === 1 ? "100%" : "50%" }}>
                ★
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export const relTime = (iso?: string | null) => {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "1 day ago" : `${d} days ago`;
};

export const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).toUpperCase() : "";
