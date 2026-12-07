"use client";

import { useCallback, useEffect, useState } from "react";
import { useThemeContext } from "@/context/ThemeContext";

// Same storage key / event as useCurrentScout ("Viewing as"), read directly so this hook never fetches the scouts
const SCOUT_KEY = "hs_scout_id";
const SCOUT_EVENT = "hs-scout-changed";

function storedScout(): string | null {
  try {
    return localStorage.getItem(SCOUT_KEY);
  } catch {
    return null;
  }
}

/**
 * fetch() for the per-organisation / per-scout APIs (watchlists, boards, prefs…): adds x-user-org-id and
 * x-scout-id (the "Viewing as" scout), parses JSON and throws on errors.
 */
export function useScopedFetch() {
  const { currentClub } = useThemeContext();
  const [scoutId, setScoutId] = useState<string | null>(null);

  useEffect(() => {
    setScoutId(storedScout());
    const on = () => setScoutId(storedScout());
    window.addEventListener(SCOUT_EVENT, on);
    return () => window.removeEventListener(SCOUT_EVENT, on);
  }, []);

  const call = useCallback(
    async <T = any>(url: string, init?: { method?: string; body?: unknown }): Promise<T> => {
      const sid = storedScout();
      const res = await fetch(url, {
        method: init?.method || "GET",
        headers: {
          "Content-Type": "application/json",
          "x-user-org-id": currentClub.id,
          ...(sid ? { "x-scout-id": sid } : {}),
        },
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      return j as T;
    },
    // scoutId: re-create when the scout changes so effects depending on `call` reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentClub.id, scoutId]
  );

  return { call, orgId: currentClub.id, scoutId };
}
