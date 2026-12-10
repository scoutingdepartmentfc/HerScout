"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { TierSelector } from "@/components/clubs/TierSelector";
import { LEAGUE_TIERS } from "@/lib/clubTiers";
import { bumpClubsVersion } from "@/lib/clubsCache";
import { coefFor } from "@/lib/positionalScoring";

interface LeagueRow {
  id: string;
  name: string;
  country: string | null;
  tier: string | null;
  strength_coef?: number | null;
  strength_coef_suggested?: number | null;
}

export function LeagueTiersManager() {
  const [q, setQ] = useState("");
  const [onlyUnset, setOnlyUnset] = useState(false);
  const [leagues, setLeagues] = useState<LeagueRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [coefMsg, setCoefMsg] = useState<string | null>(null);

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
      // v3.9 §1B: league strength coefficients (World score) next to the level
      const cRes = await fetch(`/api/admin/league-coefficients?${qs}`, { cache: "no-store" });
      const cj = cRes.ok ? await cRes.json() : { leagues: [] };
      const coefs = new Map<string, any>((cj.leagues || []).map((c: any) => [c.id, c]));
      setLeagues(
        (j.leagues || []).map((l: LeagueRow) => ({
          ...l,
          strength_coef: coefs.get(l.id)?.strength_coef ?? null,
          strength_coef_suggested: coefs.get(l.id)?.strength_coef_suggested ?? null,
        }))
      );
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

  const coefCall = async (method: "PATCH" | "POST", body: Record<string, unknown>) => {
    const res = await fetch("/api/admin/league-coefficients", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || "Failed");
    return j;
  };

  const setCoef = async (competitionId: string, raw: string, approveSuggested = false) => {
    setSavingId(competitionId);
    setError(null);
    try {
      const j = approveSuggested
        ? await coefCall("PATCH", { competitionId, approveSuggested: true })
        : await coefCall("PATCH", { competitionId, strengthCoef: raw === "" ? null : Number(raw) });
      setLeagues((prev) =>
        prev.map((l) =>
          l.id === competitionId
            ? { ...l, strength_coef: j.league?.strength_coef ?? null, strength_coef_suggested: j.league?.strength_coef_suggested ?? null }
            : l
        )
      );
      setCoefMsg("Coefficient saved. Run “Recompute scores” to update the World scores.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSavingId(null);
    }
  };

  const runAction = async (action: "calibrate" | "recompute") => {
    setError(null);
    setCoefMsg(action === "calibrate" ? "Calibrating from player moves…" : "Starting the recompute…");
    try {
      const j = await coefCall("POST", { action });
      setCoefMsg(
        action === "calibrate"
          ? `Suggested coefficients for ${j.suggestedCount ?? 0} leagues (approve them one by one).`
          : "Recompute started on GitHub Actions (pipeline “puntuar”): League and World scores update in ~3 min."
      );
      if (action === "calibrate") load();
    } catch (e: any) {
      setError(e.message);
      setCoefMsg(null);
    }
  };

  return (
    <Card>
      <CardHeader className="py-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">League Tiers (L1–L5) · Strength ×</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Assign L1 (top) to L5 (lower) to each league. The level sets the strength used by the World score
            (L1 1.00 · L2 0.88 · L3 0.78 · L4 0.70 · L5 0.62); type a value to override it.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => runAction("calibrate")} className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-white" title="Suggest coefficients from players who changed league (rating before vs after)">
            Calibrate
          </button>
          <button type="button" onClick={() => runAction("recompute")} className="rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground hover:text-white" title="Recompute League and World scores of every player">
            Recompute scores
          </button>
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
        {coefMsg && <p className="text-xs text-muted-foreground py-2">{coefMsg}</p>}
        {loading && !leagues.length && <p className="text-xs text-muted-foreground py-2">Loading...</p>}
        {leagues.map((l) => {
          const flag = getFlagUrl(l.country, 40);
          return (
            <div key={l.id} className="flex items-center justify-between py-2 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {flag && <img src={flag} alt={l.country || ""} className="w-4 h-3 rounded-[2px] object-cover shrink-0" />}
                <span className="text-xs font-medium text-white truncate">{l.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {l.strength_coef_suggested != null && (
                  <button
                    type="button"
                    onClick={() => setCoef(l.id, "", true)}
                    className="font-mono text-[10.5px] text-amber-300 hover:text-white"
                    title="Suggested from player moves: click to approve"
                  >
                    suggested ×{Number(l.strength_coef_suggested).toFixed(2)} ✓
                  </button>
                )}
                <span className="font-mono text-[11px] text-muted-foreground">×</span>
                <input
                  key={`${l.id}-${l.strength_coef ?? ""}-${l.tier ?? ""}`}
                  defaultValue={l.strength_coef != null ? Number(l.strength_coef).toFixed(2) : ""}
                  placeholder={coefFor({ tier: l.tier }).toFixed(2)}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    const cur = l.strength_coef != null ? Number(l.strength_coef).toFixed(2) : "";
                    if (v !== cur) setCoef(l.id, v);
                  }}
                  className="w-14 rounded-md border border-border bg-secondary/40 px-1.5 py-0.5 text-xs text-white font-mono"
                  title="League strength (0.10–1.00). Empty = from the level"
                  disabled={savingId === l.id}
                />
                <TierSelector
                  options={LEAGUE_TIERS.map((t) => t.id)}
                  value={l.tier}
                  editable={true}
                  busy={savingId === l.id}
                  onSelect={(t) => setTier(l.id, t)}
                />
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
