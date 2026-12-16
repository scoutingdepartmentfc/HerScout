"use client";

import React from "react";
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
}

interface SimilarPlayersBlockProps {
  currentPlayerId: string;
  players: SimilarPlayerItem[];
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
}

export const SimilarPlayersBlock: React.FC<SimilarPlayersBlockProps> = ({
  currentPlayerId,
  players,
  loading = false,
  onRetry,
}) => {
  const renderTable = (rows: SimilarPlayerItem[]) => (
    <table className="w-full border-collapse text-[11.5px]">
      <thead>
        <tr className="text-[9.5px] text-[#8796b3] uppercase tracking-[0.06em] border-b border-[#1c2a45]">
          <th className="text-left font-semibold py-[3px] px-1">Player</th>
          <th className="text-left font-semibold py-[3px] px-1">Similarity</th>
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
                <span className="font-num text-[12px] font-medium text-[var(--text)] tabular-nums">{sim.similarity}%</span>
              </td>

              <td className="py-[4px] px-1 text-[#e6edf7] tabular-nums">{sim.age ?? "—"}</td>

              <td className="py-[4px] px-1">
                <span
                  className="text-[10px] font-bold px-1.5 py-[1px] rounded-[4px] border"
                  style={{
                    color: isPivot ? "#f5b942" : "#5b8cff",
                    borderColor: isPivot ? "#f5b942" : "#5b8cff",
                  }}
                >
                  {sim.position}
                </span>
              </td>

              <td className="py-[4px] px-1 text-center text-[12px]" style={{ color: formColor }}>
                {formGlyph}
              </td>

              <td className="py-[4px] px-1 text-right whitespace-nowrap">
                <AddToWatchlistButton playerId={sim.id} playerName={sim.name} dimClass="h-[20px] w-[20px] rounded-[4px] align-middle mr-1" className="[&_svg]:h-3 [&_svg]:w-3" />
                <Link
                  href={`/lab?view=compare&players=${currentPlayerId},${sim.id}`}
                  title={`Compare with ${sim.name}`}
                  className="inline-block text-[10.5px] font-semibold text-[#5b8cff] border border-[#3b6ff555] hover:bg-[#3b6ff5]/20 rounded-[4px] px-1.5 py-[1px] transition-colors"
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

  return (
    <ExpandableCard
      title="Similar players"
      tag="Data match"
      tagTone="green"
      className="flex-none"
      expandedContent={
        players.length > 0 ? renderTable(players) : <p className="text-xs text-[#8796b3]">No similar players found.</p>
      }
    >
      {loading && players.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#8796b3] animate-pulse">
          Finding similar profiles...
        </div>
      ) : players.length === 0 && onRetry ? (
        <LoadFailed onRetry={onRetry} />
      ) : players.length === 0 ? (
        <div className="py-8 text-center text-xs text-[#8796b3]">
          Not enough minutes in pool for similarity match.
        </div>
      ) : (
        renderTable(players.slice(0, 4))
      )}
    </ExpandableCard>
  );
};
