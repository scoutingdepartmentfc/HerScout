"use client";

/**
 * RATING_SPEC «Orden de visualización»: per user and position, display only (the rating never changes).
 * `By weight` (default) = heaviest first; `Custom` = the order the user dragged in Administration › Rating weights.
 * Used by Positional stats, the profile radar and Compare. Stored in user_view_prefs (key metric_order) and mirrored
 * in localStorage so the first paint already has it.
 */
import { useCallback, useEffect, useState } from "react";

export interface MetricOrder {
  mode: "weight" | "custom";
  custom: Record<string, string[] | null>;
}

const STORAGE_KEY = "herscout:metric-order";
const EVENT = "sponda:metric-order";
const DEFAULT: MetricOrder = { mode: "weight", custom: {} };

let memo: MetricOrder | null = null;

function readLocal(): MetricOrder {
  if (memo) return memo;
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (v && (v.mode === "weight" || v.mode === "custom")) memo = { mode: v.mode, custom: v.custom || {} };
  } catch {
    // ignore
  }
  return memo || DEFAULT;
}

function write(next: MetricOrder) {
  memo = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(EVENT));
  fetch("/api/user/prefs", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: "metric_order", value: next }),
  }).catch(() => {});
}

/** Order a position's metrics for display. Items need `key` and (for By weight) `weight`. */
export function orderMetrics<T extends { key: string; weight?: number }>(items: T[], order: MetricOrder, position: string): T[] {
  if (order.mode === "custom") {
    const list = order.custom?.[position];
    if (list?.length) {
      const idx = (k: string) => {
        const i = list.indexOf(k);
        return i < 0 ? list.length + items.findIndex((x) => x.key === k) : i;
      };
      return [...items].sort((a, b) => idx(a.key) - idx(b.key));
    }
  }
  if (items.every((x) => x.weight == null)) return items;
  return [...items].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
}

export function useMetricOrder() {
  const [order, setOrder] = useState<MetricOrder>(DEFAULT);

  useEffect(() => {
    setOrder(readLocal());
    const sync = () => setOrder(readLocal());
    window.addEventListener(EVENT, sync);
    fetch("/api/user/prefs?key=metric_order")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const v = j?.value;
        if (v && (v.mode === "weight" || v.mode === "custom")) {
          memo = { mode: v.mode, custom: v.custom || {} };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(memo));
          } catch {}
          setOrder(memo);
        }
      })
      .catch(() => {});
    return () => window.removeEventListener(EVENT, sync);
  }, []);

  const setPositionOrder = useCallback((position: string, keys: string[] | null) => {
    const cur = readLocal();
    write({ mode: keys ? "custom" : cur.mode, custom: { ...cur.custom, [position]: keys } });
  }, []);

  const setOrderMode = useCallback((mode: MetricOrder["mode"], seed?: Record<string, string[]>) => {
    const cur = readLocal();
    write({ mode, custom: { ...cur.custom, ...(seed || {}) } });
  }, []);

  return { order, setPositionOrder, setOrderMode };
}
