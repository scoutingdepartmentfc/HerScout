"use client";

import { useEffect, useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { WatchlistStatus } from "@/lib/watchlistStatuses";

const cache = new Map<string, WatchlistStatus[]>();

/** Watchlist statuses of the current organisation (Settings → Watchlist statuses), cached per session. */
export function useWatchlistStatuses() {
  const { call, orgId } = useScopedFetch();
  const [statuses, setStatuses] = useState<WatchlistStatus[]>(cache.get(orgId) || []);

  useEffect(() => {
    let alive = true;
    call<{ statuses: WatchlistStatus[] }>("/api/watchlist-statuses")
      .then((j) => {
        cache.set(orgId, j.statuses || []);
        if (alive) setStatuses(j.statuses || []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [call, orgId]);

  return statuses;
}

export function StatusDot({ color, size = 7 }: { color: string; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: color }} />;
}
