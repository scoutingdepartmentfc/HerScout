"use client";

/**
 * RATING_SPEC «Modo prueba» + official weights version, from /api/rating-weights (cached for the session; the
 * weights screen fires "sponda:custom-weights" after a change).
 * - useCustomWeights(): true when the user is trying her own weights (user_view_prefs.rating_weights_test.active).
 * - useWeightsVersion(): current official version; the profile puts it in the radar URL so the CDN cache of the
 *   old weights is never served after a change.
 */
import { useEffect, useState } from "react";

const EVENT = "sponda:custom-weights";
type State = { active: boolean; version: number };
let memo: State | null = null;
let inflight: Promise<State> | null = null;

function fetchState(force = false): Promise<State> {
  if (!force && memo) return Promise.resolve(memo);
  if (!force && inflight) return inflight;
  inflight = fetch("/api/rating-weights", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (memo = { active: !!j?.test?.active, version: Number(j?.officialVersion) || 0 }))
    .catch(() => (memo = { active: false, version: 0 }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function useWeightsState(): State | null {
  const [state, setState] = useState<State | null>(memo);
  useEffect(() => {
    let alive = true;
    fetchState().then((v) => alive && setState(v));
    const onChange = () => fetchState(true).then((v) => alive && setState(v));
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, []);
  return state;
}

export function useCustomWeights(): boolean {
  return !!useWeightsState()?.active;
}

/** Official weights version; null while loading. */
export function useWeightsVersion(): number | null {
  const s = useWeightsState();
  return s ? s.version : null;
}

/** Profiles re-read the weights after a change (saved, restored or tried). */
export function notifyWeightsChanged() {
  window.dispatchEvent(new Event(EVENT));
}
