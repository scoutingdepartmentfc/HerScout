"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import type { Agency, Agent, Rep } from "./types";

type Data = { agencies: Agency[]; reps: Rep[] };
const EVENT = "hs-agencies-changed";

/** Call it after any change: every open list reloads. */
export const agenciesChanged = () => window.dispatchEvent(new Event(EVENT));

/** Agencies of the organisation and who represents each player. Kept only in memory: it is personal data. */
export function useAgencies() {
  const { call } = useScopedFetch();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    let off = false;
    call<Data>("/api/agencies").then(
      (d) => !off && (setData(d), setError(null)),
      (e) => !off && setError(e.message)
    );
    return () => {
      off = true;
    };
  }, [call]);

  useEffect(() => {
    let stop = load();
    const on = () => {
      stop();
      stop = load();
    };
    window.addEventListener(EVENT, on);
    return () => {
      stop();
      window.removeEventListener(EVENT, on);
    };
  }, [load]);

  const repByPlayer = useMemo(() => {
    const byId = new Map((data?.agencies || []).map((a) => [a.id, a]));
    const out = new Map<string, { agency: Agency; agent: Agent | null }>();
    for (const r of data?.reps || []) {
      const agency = byId.get(r.agencyId);
      if (agency) out.set(r.playerId, { agency, agent: agency.agents.find((g) => g.id === r.agentId) || null });
    }
    return out;
  }, [data]);

  return { agencies: data?.agencies || [], reps: data?.reps || [], repByPlayer, loading: !data && !error, error, reload: load };
}
