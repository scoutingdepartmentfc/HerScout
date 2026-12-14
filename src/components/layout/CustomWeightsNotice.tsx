"use client";

import Link from "next/link";
import { useCustomWeights } from "@/lib/customWeights";

/** RATING_SPEC «Modo prueba»: notice across the app while the user tries her own rating weights. */
export function CustomWeightsNotice() {
  const active = useCustomWeights();
  if (!active) return null;
  return (
    <div className="relative z-40 flex items-center justify-center gap-3 border-b border-[var(--rule)] bg-[var(--paper)] px-4 py-1 text-[var(--ink)]">
      <span className="font-mono text-[11px] uppercase tracking-[0.08em] font-semibold">Custom weights</span>
      <span className="text-xs">Player profiles show ratings with your test weights, only for you. Lists and rankings keep the official score.</span>
      <Link href="/settings#rating-weights" className="font-mono text-[11px] uppercase tracking-[0.08em] underline">
        Change
      </Link>
    </div>
  );
}
