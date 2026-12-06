"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { TierSelector } from "@/components/clubs/TierSelector";
import { LEAGUE_TIERS } from "@/lib/clubTiers";
import { bumpClubsVersion } from "@/lib/clubsCache";

interface LeagueRow {
  id: string;
  name: string;
  country: string | null;
  tier: string | null;
}

export function LeagueTiersManager() {
  const [q, setQ] = useState("");
  const [onlyUnset, setOnlyUnset] = useState(false);
  const [leagues, setLeagues] = useState<LeagueRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set("q", q.trim());
      if (onlyUnset) qs.set("unset", "1");
      const res = await fetch(`/api/admin/league-tiers?${qs}`, { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to load leagues");
      setLeagues(j.leagues || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [q, onlyUnset]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const setTier = async (competitionId: string, tier: string | null) => {
    setSavingId(competitionId);
    try {
      const res = await fetch("/api/admin/league-tiers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competitionId, tier }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to save");
      bumpClubsVersion();
      setLeagues((prev) => prev.map((l) => (l.id === competitionId ? { ...l, tier } : l)));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="py-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">League Tiers (L1–L5)</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Assign L1 (top) to L5 (lower) to each league for club and transfer context.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={onlyUnset} onChange={(e) => setOnlyUnset(e.target.checked)} />
            Only without tier
          </label>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search league..."
            className="rounded-md border border-border bg-secondary/40 px-2.5 py-1 text-xs text-white placeholder:text-muted-foreground"
          />
        </div>
      </CardHeader>
      <CardContent className="max-h-72 overflow-y-auto divide-y divide-border/40">
        {error && <p className="text-xs text-rose-400 py-2">{error}</p>}
        {loading && !leagues.length && <p className="text-xs text-muted-foreground py-2">Loading...</p>}
        {leagues.map((l) => {
          const flag = getFlagUrl(l.country, 40);
          return (
            <div key={l.id} className="flex items-center justify-between py-2 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {flag && <img src={flag} alt={l.country || ""} className="w-4 h-3 rounded-[2px] object-cover shrink-0" />}
                <span className="text-xs font-medium text-white truncate">{l.name}</span>
              </div>
              <TierSelector
                options={LEAGUE_TIERS.map((t) => t.id)}
                value={l.tier}
                editable={true}
                busy={savingId === l.id}
                onSelect={(t) => setTier(l.id, t)}
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
