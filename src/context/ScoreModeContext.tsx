"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type ScoreMode = "league" | "world" | "both";

const STORAGE_KEY = "herscout:score-mode";

interface ScoreModeCtx {
  scoreMode: ScoreMode;
  setScoreMode: (mode: ScoreMode) => void;
}

const Ctx = createContext<ScoreModeCtx>({
  scoreMode: "league",
  setScoreMode: () => {},
});

export function ScoreModeProvider({ children }: { children: React.ReactNode }) {
  const [scoreMode, setScoreModeState] = useState<ScoreMode>("league");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as ScoreMode | null;
      if (saved === "league" || saved === "world" || saved === "both") {
        setScoreModeState(saved);
      }
    } catch {
      // ignore storage errors
    }
    fetch("/api/user/prefs?key=score_mode")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const m = j?.value?.mode;
        if (m === "league" || m === "world" || m === "both") {
          setScoreModeState(m);
          try {
            localStorage.setItem(STORAGE_KEY, m);
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const setScoreMode = useCallback((mode: ScoreMode) => {
    setScoreModeState(mode);
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {}
    fetch("/api/user/prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "score_mode", value: { mode } }),
    }).catch(() => {});
  }, []);

  return <Ctx.Provider value={{ scoreMode, setScoreMode }}>{children}</Ctx.Provider>;
}

export function useScoreMode() {
  return useContext(Ctx);
}

/** The score a mode ranks and colours by: World (League when a row has no World) or League. Both ranks by League. */
export function pickScore(
  leagueScore: number | null | undefined,
  worldScore: number | null | undefined,
  mode: ScoreMode
): number | null {
  if (mode === "world") return worldScore ?? leagueScore ?? null;
  return leagueScore ?? null;
}

/** Format score for compact places (11 Builder, Hub, Lab cards, Watchlists): "95 / 79" in Both, else one number. */
export function formatCompactScore(
  leagueScore: number | null | undefined,
  worldScore: number | null | undefined,
  mode: ScoreMode
): string {
  const l = leagueScore != null ? Math.round(leagueScore) : null;
  const w = worldScore != null ? Math.round(worldScore) : null;
  if (mode === "both") {
    if (l == null && w == null) return "—";
    return `${l ?? "—"} / ${w ?? "—"}`;
  }
  const v = mode === "world" ? w ?? l : l;
  return v != null ? String(v) : "—";
}
