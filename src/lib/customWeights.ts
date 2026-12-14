"use client";

/**
 * RATING_SPEC «Modo prueba»: true when the signed-in user is trying her own rating weights
 * (user_view_prefs.rating_weights_test.active). Cached for the session; the weights screen fires
 * "sponda:custom-weights" when it changes.
 */
import { useEffect, useState } from "react";

const EVENT = "sponda:custom-weights";
let memo: boolean | null = null;
let inflight: Promise<boolean> | null = null;

function fetchActive(force = false): Promise<boolean> {
  if (!force && memo != null) return Promise.resolve(memo);
  if (!force && inflight) return inflight;
  inflight = fetch("/api/rating-weights", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (memo = !!j?.test?.active))
    .catch(() => (memo = false))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function useCustomWeights(): boolean {
  const [active, setActive] = useState<boolean>(memo ?? false);
  useEffect(() => {
    let alive = true;
    fetchActive().then((v) => alive && setActive(v));
    const onChange = () => fetchActive(true).then((v) => alive && setActive(v));
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, onChange);
    };
  }, []);
  return active;
}
