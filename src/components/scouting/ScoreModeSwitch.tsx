"use client";

import React from "react";
import { useScoreMode, ScoreMode } from "@/context/ScoreModeContext";

const OPTIONS: { id: ScoreMode; label: string }[] = [
  { id: "league", label: "League" },
  { id: "world", label: "World" },
  { id: "both", label: "Both" },
];

export function ScoreModeSwitch({ className = "" }: { className?: string }) {
  const { scoreMode, setScoreMode } = useScoreMode();
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-dim)]">Score</span>
      <div className="inline-flex border border-[#3A3A38] bg-[#0B0B0A] rounded-[2px] p-0.5">
        {OPTIONS.map((opt) => {
          const active = scoreMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScoreMode(opt.id)}
              className={`px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.05em] transition-colors rounded-[1px] ${
                active
                  ? "bg-[#F4F4F1] text-[#050505] font-bold"
                  : "text-[#9C9C98] hover:text-[#F4F4F1]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
