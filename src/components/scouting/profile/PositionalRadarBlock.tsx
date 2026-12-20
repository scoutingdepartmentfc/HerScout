"use client";

import React, { useId, useState } from "react";
import { ExpandableCard } from "./ExpandableCard";
import { LoadFailed } from "./LoadFailed";
import { scoreColor } from "@/lib/scorePalette";

export interface RadarStat {
  key: string;
  label: string;
  shortLabel: string;
  leaguePercentile: number | null;
  leagueAvgPercentile?: number | null;
}

export interface CompareCandidate {
  id: string;
  name: string;
  teamName: string;
}

interface PositionalRadarBlockProps {
  playerName: string;
  shortCode: string;
  leagueName?: string | null;
  stats: RadarStat[];
  comparePlayer?: { id: string; name: string; percentiles: (number | null)[] } | null;
  compareCandidates: CompareCandidate[];
  selectedCompareId: string;
  onSelectCompareId: (id: string) => void;
  loading?: boolean;
  /** Set when the data could not be loaded: shows the error with a Retry button */
  onRetry?: () => void;
  compareMode?: "median" | "lastSeason";
  onCompareModeChange?: (mode: "median" | "lastSeason") => void;
  lastSeasonLabel?: string | null;
  lastSeasonScores?: Record<string, number | null> | null;
  lastSeasonLeagueNote?: string | null;
}

export const PositionalRadarBlock: React.FC<PositionalRadarBlockProps> = ({
  playerName,
  shortCode,
  leagueName,
  stats,
  comparePlayer,
  compareCandidates,
  selectedCompareId,
  onSelectCompareId,
  loading = false,
  onRetry,
  compareMode = "median",
  onCompareModeChange,
  lastSeasonLabel = null,
  lastSeasonScores = null,
  lastSeasonLeagueNote = null,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const renderSvg = (width: number, height: number, R: number) => {
    const n = stats.length;
    if (n === 0) return null;

    const cx = width / 2;
    const cy = height / 2 + 2;
    const angleOf = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const pt = (i: number, r: number): [number, number] => {
      const a = angleOf(i);
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    };

    const playerPts = stats
      .map((s, i) => pt(i, (R * (s.leaguePercentile ?? 0)) / 100).join(","))
      .join(" ");

    const avgPts = stats
      .map((s, i) => {
        const refVal =
          compareMode === "lastSeason" && lastSeasonScores
            ? (lastSeasonScores[s.key] ?? 0)
            : (s.leagueAvgPercentile ?? 50);
        return pt(i, (R * refVal) / 100).join(",");
      })
      .join(" ");

    const cmpPts =
      comparePlayer && comparePlayer.percentiles.length === n
        ? comparePlayer.percentiles.map((v, i) => pt(i, (R * (v ?? 0)) / 100).join(",")).join(" ")
        : null;

    const hovStat = hoveredIdx != null ? stats[hoveredIdx] : null;
    const hovCmp = hoveredIdx != null && comparePlayer ? comparePlayer.percentiles[hoveredIdx] : null;

    return (
      <div className="relative w-full h-full flex items-center justify-center">
        {hovStat && (
          <div className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-20 rounded-md border border-[#3b6ff5]/50 bg-[#081022]/95 px-2.5 py-1 text-[10.5px] shadow-xl flex items-center gap-2.5 whitespace-nowrap">
            <span className="font-bold text-white">{hovStat.shortLabel}</span>
            <span className="font-mono font-extrabold" style={{ color: scoreColor(hovStat.leaguePercentile ?? 0, 100) }}>
              {hovStat.leaguePercentile != null ? `P${hovStat.leaguePercentile}` : "—"}
            </span>
            <span className="text-[#8796b3] font-mono">
              Med {hovStat.leagueAvgPercentile != null ? `P${Math.round(hovStat.leagueAvgPercentile)}` : "P50"}
            </span>
            {comparePlayer && (
              <span className="text-[#f5b942] font-mono font-bold">
                cmp {hovCmp != null ? `P${hovCmp}` : "—"}
              </span>
            )}
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full max-h-[305px] select-none overflow-visible"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <radialGradient id={`rad-bg-${uid}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#1C1C1B" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#0C0C0C" stopOpacity="0.1" />
            </radialGradient>
            <linearGradient id={`rad-fill-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#EDEBE6" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#EDEBE6" stopOpacity="0.06" />
            </linearGradient>
            <linearGradient id={`rad-cmp-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8A8A86" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#8A8A86" stopOpacity="0.04" />
            </linearGradient>
            <filter id={`rad-glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle radial backdrop */}
          <polygon
            points={stats.map((_, i) => pt(i, R).join(",")).join(" ")}
            fill={`url(#rad-bg-${uid})`}
          />

          {/* Concentric grid polygons + scale ticks */}
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <polygon
                points={stats.map((_, i) => pt(i, R * f).join(",")).join(" ")}
                fill="none"
                stroke={f === 1 ? "#2b3e66" : "#1c2b4a"}
                strokeWidth={f === 1 ? 1.2 : 0.9}
              />
              {f < 1 && (
                <text
                  x={cx + 3}
                  y={cy - R * f + 3}
                  fill="#4d6085"
                  fontSize={8}
                  fontFamily="monospace"
                >
                  {Math.round(f * 100)}
                </text>
              )}
            </g>
          ))}

          {/* Radial spokes + smart-anchored Axis labels */}
          {stats.map((s, i) => {
            const a = angleOf(i);
            const cos = Math.cos(a);
            const sin = Math.sin(a);
            const [x, y] = pt(i, R);
            const [tx, ty] = pt(i, R + 18);
            const anchor = cos > 0.25 ? "start" : cos < -0.25 ? "end" : "middle";
            const dyShift = sin < -0.6 ? -10 : sin > 0.6 ? 12 : 0;
            const pct = s.leaguePercentile;
            const pctColor = pct != null ? scoreColor(pct, 100) : "#8796b3";
            const isHov = hoveredIdx === i;

            return (
              <g
                key={s.key}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
              >
                <line
                  x1={cx}
                  y1={cy}
                  x2={x}
                  y2={y}
                  stroke={isHov ? "#EDEBE6" : "#262624"}
                  strokeWidth={isHov ? 1.5 : 1}
                />
                <text
                  x={tx}
                  y={ty + dyShift - 3}
                  fill={isHov ? "#ffffff" : "#e6edf7"}
                  fontSize={13}
                  fontWeight={700}
                  textAnchor={anchor}
                >
                  {s.shortLabel}
                </text>
                <text
                  x={tx}
                  y={ty + dyShift + 12}
                  fill={pctColor}
                  fontSize={12.5}
                  fontWeight={800}
                  fontFamily="monospace"
                  textAnchor={anchor}
                >
                  {pct != null ? `P${pct}` : "—"}
                </text>
              </g>
            );
          })}

          {/* Position average in league (dashed white) */}
          <polygon
            points={avgPts}
            fill="none"
            stroke="#cbd5e1"
            strokeWidth={1.2}
            strokeDasharray="4 3"
            opacity={0.55}
          />

          {/* Optional comparison player (dashed grey) */}
          {cmpPts && (
            <polygon
              points={cmpPts}
              fill={`url(#rad-cmp-${uid})`}
              stroke="#8A8A86"
              strokeWidth={1.3}
              strokeDasharray="3 3"
              opacity={0.9}
            />
          )}

          {/* Target Player (Mono white 1.5px + 7% fill) */}
          <polygon
            points={playerPts}
            fill={`url(#rad-fill-${uid})`}
            stroke="#EDEBE6"
            strokeWidth={1.5}
            strokeLinejoin="round"
          />

          {/* Interactive vertices */}
          {stats.map((s, i) => {
            const [x, y] = pt(i, (R * (s.leaguePercentile ?? 0)) / 100);
            const isHov = hoveredIdx === i;
            const vColor = s.leaguePercentile != null ? scoreColor(s.leaguePercentile, 100) : "#5b8cff";
            return (
              <g
                key={`dot-${s.key}`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
              >
                <circle cx={x} cy={y} r={11} fill="transparent" />
                {isHov && <circle cx={x} cy={y} r={7.5} fill={vColor} opacity={0.25} />}
                <circle
                  cx={x}
                  cy={y}
                  r={isHov ? 5 : 3.6}
                  fill="#0b1426"
                  stroke={vColor}
                  strokeWidth={2.2}
                />
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  const legend = (
    <div className="flex flex-col items-start justify-center gap-2.5 text-[11px] text-[#8796b3] shrink-0">
      <span className="inline-flex items-center gap-1.5 text-[#e6edf7] font-semibold">
        <i className="w-2.5 h-2.5 rounded-[2px] inline-block bg-[#5b8cff] shrink-0" />
        <span className="truncate max-w-[125px]" title={playerName}>{playerName}</span>
      </span>
      <span className="inline-flex items-start gap-1.5 leading-tight">
        <i className="w-2.5 h-2.5 rounded-[2px] inline-block border border-dashed border-white shrink-0 mt-0.5" />
        <span>
          {compareMode === "lastSeason" && lastSeasonLabel
            ? `${playerName} ${lastSeasonLabel}${lastSeasonLeagueNote ? ` (${lastSeasonLeagueNote})` : ""}`
            : `${shortCode} Med ${leagueName ? leagueName.split(" ").slice(0, 2).join(" ") : "League"}`}
        </span>
      </span>
      <label className="flex flex-col gap-1 w-full">
        <span className="inline-flex items-center gap-1.5 text-[10px] text-[#8796b3]">
          <i className="w-2.5 h-2.5 rounded-[2px] inline-block bg-[#f5b942] shrink-0" />
          Compare
        </span>
        <select
          value={selectedCompareId}
          onChange={(e) => onSelectCompareId(e.target.value)}
          className="bg-[#0b1426] border border-[#1c2a45] rounded px-1.5 py-1 text-[10.5px] text-[#e6edf7] focus:outline-none focus:border-[#f5b942] w-full"
        >
          <option value="">Optional…</option>
          {compareCandidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.teamName})
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  return (
    <ExpandableCard
      title="Positional radar"
      tag={lastSeasonLabel && onCompareModeChange ? undefined : "Score"}
      headerRight={
        lastSeasonLabel && onCompareModeChange ? (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <span className="font-mono text-[9.5px] uppercase text-[var(--text-muted)] mr-0.5">vs</span>
            {(
              [
                ["median", "League median"],
                ["lastSeason", lastSeasonLabel],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => onCompareModeChange(k)}
                className={`rounded-[2px] border px-1.5 py-[1px] font-mono text-[9.5px] whitespace-nowrap transition-colors ${
                  compareMode === k
                    ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                    : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        ) : undefined
      }
      className="flex-none fit:h-[404px] land:h-auto land:flex-1 land:min-h-[300px]"
      expandedContent={
        <div className="flex flex-wrap items-center justify-center gap-6 py-4">
          <div className="w-full max-w-[560px] h-[400px]">{renderSvg(560, 400, 142)}</div>
          {legend}
        </div>
      }
    >
      {loading && stats.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-[#8796b3] animate-pulse">
          Loading positional radar...
        </div>
      ) : stats.length === 0 && onRetry ? (
        <LoadFailed onRetry={onRetry} />
      ) : stats.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-[#8796b3]">
          No percentile radar data available.
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_136px] items-center gap-2">
          <div className="h-full min-h-0 w-full flex items-center justify-center">
            {renderSvg(410, 305, 108)}
          </div>
          {legend}
        </div>
      )}
    </ExpandableCard>
  );
};
