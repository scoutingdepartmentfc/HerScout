"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AddToWatchlistButton } from "@/components/watchlist/AddToWatchlist";
import { ExpandableCard } from "./ExpandableCard";
import { LoadFailed } from "./LoadFailed";
import { Bandera } from "@/components/scouting/Bandera";

export interface SimilarPlayerItem {
  id: string;
  name: string;
  photoUrl?: string | null;
  country?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  age: number | null;
  position: string;
  similarity: number;
  form: "up" | "down" | "neutral" | null;
  source?: "scout" | "data";
  scoutName?: string;
  reason?: string;
}

interface SimilarPlayersBlockProps {
  currentPlayerId: string;
  players: SimilarPlayerItem[];
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
  /** Clicking a player puts her on the positional radar, next to this one */
  onCompare?: (playerId: string) => void;
}

export const SimilarPlayersBlock: React.FC<SimilarPlayersBlockProps> = ({
  currentPlayerId,
  players,
  loading = false,
  onRetry,
  onCompare,
}) => {
  const [scoutSimilar, setScoutSimilar] = useState<SimilarPlayerItem[]>([]);
  const [filter, setFilter] = useState<"all" | "scout" | "data">("all");

  useEffect(() => {
    if (!currentPlayerId) return;
    let active = true;
    fetch(`/api/players/${encodeURIComponent(currentPlayerId)}/similar`)
      .then((r) => (r.ok ? r.json() : { byScout: [] }))
      .then((j) => {
        if (!active || !Array.isArray(j.byScout)) return;
        setScoutSimilar(
          j.byScout.map((s: any) => ({
            id: s.id,
            name: s.name,
            photoUrl: s.photoUrl,
            country: s.country,
            teamName: s.teamName || "—",
            age: s.age ?? null,
            position: s.position || "—",
            similarity: 100,
            form: null,
            source: "scout" as const,
            scoutName: s.scoutName,
            reason: s.reason,
          }))
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentPlayerId]);

  const combinedRows: (SimilarPlayerItem & { dataSimilarity?: number })[] = React.useMemo(() => {
    const dataMap = new Map(players.map((p) => [p.id, p]));
    const scoutMerged = scoutSimilar.map((s) => {
      const dm = dataMap.get(s.id);
      return dm ? { ...s, dataSimilarity: dm.similarity } : s;
    });
    const scoutIds = new Set(scoutSimilar.map((s) => s.id));
    const dataOnly = players.filter((p) => !scoutIds.has(p.id)).map((p) => ({ ...p, source: "data" as const }));
    if (filter === "scout") return scoutMerged;
    if (filter === "data") return players.map((p) => ({ ...p, source: "data" as const }));
    return [...scoutMerged, ...dataOnly];
  }, [scoutSimilar, players, filter]);

  const renderTable = (rows: SimilarPlayerItem[]) => (
    <table className="w-full border-collapse text-[11.5px]">
      <thead>
        <tr className="text-[9.5px] text-[var(--text-muted)] uppercase tracking-[0.06em] border-b border-[var(--rule)]">
          <th className="text-left font-semibold py-[3px] px-1">Player</th>
          <th className="text-left font-semibold py-[3px] px-1">Match</th>
          <th className="text-left font-semibold py-[3px] px-1">Age</th>
          <th className="text-left font-semibold py-[3px] px-1">Pos</th>
          <th className="text-center font-semibold py-[3px] px-1">Form</th>
          <th className="py-[3px] px-1" />
        </tr>
      </thead>
      <tbody>
        {rows.map((sim) => {
          const isPivot = sim.position === "CDM" || sim.position === "DMF";
          const initials = sim.name
            .split(" ")
            .map((w) => w[0])
            .filter(Boolean)
            .slice(0, 2)
            .join("")
            .toUpperCase();

          const formGlyph =
            sim.form === "up" ? "▲" : sim.form === "down" ? "▼" : sim.form === "neutral" ? "■" : "—";
          const formColor =
            sim.form === "up" ? "#EDEBE6" : "#8A8A86";

          return (
            <tr key={sim.id} className="border-b border-[var(--rule)] last:border-b-0 hover:bg-white/[0.02]">
              <td className="py-1.5 px-1 whitespace-nowrap">
                <Link href={`/players/${sim.id}`} className="flex items-center gap-2 group">
                  <div className="w-[26px] h-[26px] rounded-full bg-[var(--hi)] flex items-center justify-center text-[10px] font-mono font-bold text-[var(--text-muted)] overflow-hidden shrink-0 border border-[var(--rule-strong)]">
                    {sim.photoUrl ? (
                      <img src={sim.photoUrl} alt={sim.name} className="w-full h-full object-cover object-top mono-photo" />
                    ) : (
                      initials
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-[13px] text-[var(--text)] group-hover:underline truncate max-w-[130px]">
                      {sim.name}
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[11px] uppercase text-[var(--text-muted)] truncate max-w-[135px]">
                      {sim.country && <Bandera country={sim.country} size="xs" />}
                      <span className="truncate">{sim.teamName || "—"}</span>
                    </div>
                  </div>
                </Link>
              </td>

              <td className="py-1.5 px-1 whitespace-nowrap">
                {sim.source === "scout" ? (
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1">
                      <span className="inline-block rounded-[2px] border border-[var(--rule-strong)] bg-transparent text-[var(--text)] px-1.5 py-[1px] font-mono text-[9px] font-bold uppercase tracking-[0.04em]">
                        BY SCOUT
                      </span>
                      {(sim as any).dataSimilarity != null && (
                        <span className="font-mono text-[9.5px] text-[var(--text-muted)] tabular-nums">
                          {(sim as any).dataSimilarity}%
                        </span>
                      )}
                    </div>
                    {sim.scoutName && (
                      <div className="font-mono text-[9px] uppercase text-[var(--text-dim)] truncate max-w-[110px]">
                        {sim.scoutName}
                      </div>
                    )}
                    {sim.reason && (
                      <div className="text-[10.5px] text-[var(--text-muted)] truncate max-w-[150px]" title={sim.reason}>
                        &ldquo;{sim.reason}&rdquo;
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[8.5px] uppercase text-[var(--text-dim)]">DATA MATCH</span>
                    <span className="font-num text-[12px] font-medium text-[var(--text)] tabular-nums">{sim.similarity}%</span>
                  </div>
                )}
              </td>

              <td className="py-[4px] px-1 text-[var(--text)] tabular-nums">{sim.age ?? "—"}</td>

              <td className="py-[4px] px-1">
                <span className="text-[10px] font-mono font-bold px-1.5 py-[1px] rounded-[2px] border border-[var(--rule-strong)] text-[var(--text)]">
                  {sim.position}
                </span>
              </td>

              <td className="py-[4px] px-1 text-center text-[12px]" style={{ color: formColor }}>
                {formGlyph}
              </td>

              <td className="py-[4px] px-1 text-right whitespace-nowrap">
                <AddToWatchlistButton playerId={sim.id} playerName={sim.name} dimClass="h-[20px] w-[20px] rounded-[2px] align-middle mr-1" className="[&_svg]:h-3 [&_svg]:w-3" />
                <Link
                  href={`/lab?view=compare&players=${currentPlayerId},${sim.id}`}
                  title={`Compare with ${sim.name}`}
                  className="inline-block text-[10.5px] font-mono font-semibold text-[var(--text)] border border-[var(--rule-strong)] hover:border-white rounded-[2px] px-1.5 py-[1px] transition-colors"
                >
                  ⇄
                </Link>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  // Compact view (mockup 20c): Player · Source · Sim.
  const renderList = (rows: (SimilarPlayerItem & { dataSimilarity?: number })[]) => (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_130px_56px] gap-3 pb-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
        <span>Player</span><span>Source</span><span className="text-right">Sim.</span>
      </div>
      {rows.map((sim) => {
        const byScout = sim.source === "scout";
        const sim100 = byScout ? sim.dataSimilarity : sim.similarity;
        return (
          <div
            key={sim.id}
            role="button"
            tabIndex={0}
            title={onCompare ? `Compare ${sim.name} on the radar` : undefined}
            onClick={() => onCompare?.(sim.id)}
            onKeyDown={(e) => e.key === "Enter" && onCompare?.(sim.id)}
            className="grid cursor-pointer grid-cols-[minmax(0,1fr)_130px_56px] items-center gap-3 border-t border-[var(--rule)] py-3 hover:bg-white/[0.02]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="h-10 w-10 shrink-0 overflow-hidden bg-[var(--hi)]">
                {sim.photoUrl ? <img src={sim.photoUrl} alt="" className="mono-photo h-full w-full object-cover object-top" /> : null}
              </span>
              <span className="min-w-0">
                <span className="flex items-baseline gap-2">
                  <Link href={`/players/${sim.id}`} onClick={(e) => e.stopPropagation()} className="truncate text-[15px] font-semibold text-[var(--text)] hover:underline">{sim.name}</Link>
                  <span className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{sim.position}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
                  {sim.country && <Bandera country={sim.country} size="xs" />}
                  <span className="truncate">{sim.teamName || "—"}</span>
                </span>
                {sim.reason && <span className="mt-1 block truncate text-[13.5px] text-[var(--text)]" title={sim.reason}>&ldquo;{sim.reason}&rdquo;</span>}
              </span>
            </div>
            <div>
              {byScout ? (
                <>
                  <span className="inline-block border border-[var(--text)] px-1.5 py-[2px] font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text)]">By scout</span>
                  {sim.scoutName && <div className="mt-1 truncate font-mono text-[10px] uppercase text-[var(--text-muted)]">{sim.scoutName}</div>}
                </>
              ) : (
                <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Data match</span>
              )}
            </div>
            <span className="text-right font-num text-[16px] tabular-nums text-[var(--text)]">{sim100 != null ? `${sim100}%` : "—"}</span>
          </div>
        );
      })}
    </div>
  );

  const filterBar = (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      {(
        [
          ["all", "All"],
          ["scout", `By scout · ${scoutSimilar.length}`],
          ["data", "Data match"],
        ] as const
      ).map(([k, lbl]) => (
        <button
          key={k}
          type="button"
          onClick={() => setFilter(k)}
          className={`rounded-[2px] border px-3 py-1.5 font-mono text-[10.5px] uppercase whitespace-nowrap transition-colors ${
            filter === k
              ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]"
              : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
          }`}
        >
          {lbl}
        </button>
      ))}
    </div>
  );

  return (
    <ExpandableCard
      title="Similar players"
      headerRight={filterBar}
      className="flex-none"
      expandedContent={
        combinedRows.length > 0 ? renderTable(combinedRows) : <p className="text-xs text-[var(--text-muted)]">No similar players found.</p>
      }
    >
      {loading && combinedRows.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)] animate-pulse">
          Finding similar profiles...
        </div>
      ) : combinedRows.length === 0 && onRetry ? (
        <LoadFailed onRetry={onRetry} />
      ) : combinedRows.length === 0 ? (
        <div className="py-8 text-center text-xs text-[var(--text-muted)]">
          {filter === "scout"
            ? "No scout-tagged similar players yet."
            : "Not enough minutes in pool for similarity match."}
        </div>
      ) : (
        <div className="space-y-2">
          {renderList(combinedRows.slice(0, 5))}
          <div className="pt-2 border-t border-[var(--rule)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
            SCOUT-TAGGED FIRST · HOVER A REASON TO READ IT WHOLE · CLICK TO COMPARE ON THE RADAR
          </div>
        </div>
      )}
    </ExpandableCard>
  );
};
