"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ExpandableCard } from "./ExpandableCard";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getFlagUrl } from "@/components/scouting/Bandera";
import { scoreColor } from "@/lib/scorePalette";

export interface RatingMatchPoint {
  matchId: string;
  competitionId?: string;
  date: string;
  opponent?: { id?: string; name?: string; badgeUrl?: string | null; tier?: string | null };
  competition?: string;
  rating: number | null;
  minutes?: number;
  isHome?: boolean;
  goalsFor?: number | null;
  goalsAgainst?: number | null;
}

interface RatingEvolutionBlockProps {
  matches: RatingMatchPoint[];
  selectedCompetition: string;
}

type RangeKey = "1m" | "3m" | "6m" | "1y" | "all";

const crestSizeForTier = (tier?: string | null): number => {
  switch (tier) {
    case "T1":
      return 24;
    case "T2":
      return 21;
    case "T3":
      return 18;
    case "T4":
      return 16;
    case "T5":
      return 14;
    case "T6":
      return 12;
    case "T7":
      return 11;
    default:
      return 13;
  }
};

const opponentBadgeSrc = (opp?: RatingMatchPoint["opponent"]): string | null => {
  if (!opp) return null;
  if (opp.badgeUrl) return opp.badgeUrl;
  const flag = getFlagUrl(opp.name, 40);
  if (flag) return flag;
  const isRm = opp.id === "vaikl8nl7hdr4y9jj4jyb9ey" || (opp.name || "").toLowerCase().includes("real madrid");
  if (isRm) return "https://pgrrozynqsqcgfyrpnts.supabase.co/storage/v1/object/public/team-badges/clubs/real_madrid_transparent.png";
  if (opp.id && !opp.id.startsWith("sd-")) {
    return `https://omo.akamai.opta.net/image.php?secure=true&h=omo.akamai.opta.net&sport=football&entity=team&description=badges&dimensions=150&id=${opp.id}`;
  }
  return null;
};

export const RatingEvolutionBlock: React.FC<RatingEvolutionBlockProps> = ({
  matches,
  selectedCompetition,
}) => {
  const router = useRouter();
  const [range, setRange] = useState<RangeKey>("3m");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 900, h: 152 });

  const validMatches = useMemo(() => {
    return (matches || [])
      .filter((m) => {
        if (m.rating == null || isNaN(Number(m.rating)) || !m.date) return false;
        if (selectedCompetition !== "all" && m.competitionId && m.competitionId !== selectedCompetition) {
          return false;
        }
        return true;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [matches, selectedCompetition]);

  const { filtered, prevAvg } = useMemo(() => {
    if (!validMatches.length) return { filtered: [], prevAvg: null as number | null };
    if (range === "all") return { filtered: validMatches, prevAvg: null as number | null };

    const now = new Date();
    const cutoff = new Date(now);
    const prevCutoff = new Date(now);
    if (range === "1m") {
      cutoff.setMonth(cutoff.getMonth() - 1);
      prevCutoff.setMonth(prevCutoff.getMonth() - 2);
    } else if (range === "3m") {
      cutoff.setMonth(cutoff.getMonth() - 3);
      prevCutoff.setMonth(prevCutoff.getMonth() - 6);
    } else if (range === "6m") {
      cutoff.setMonth(cutoff.getMonth() - 6);
      prevCutoff.setFullYear(prevCutoff.getFullYear() - 1);
    } else if (range === "1y") {
      cutoff.setFullYear(cutoff.getFullYear() - 1);
      prevCutoff.setFullYear(prevCutoff.getFullYear() - 2);
    }

    const cur = validMatches.filter((m) => new Date(m.date) >= cutoff);
    const prev = validMatches.filter((m) => {
      const d = new Date(m.date);
      return d >= prevCutoff && d < cutoff;
    });

    const pAvg =
      prev.length > 0
        ? prev.reduce((acc, m) => acc + Number(m.rating), 0) / prev.length
        : null;

    return { filtered: cur, prevAvg: pAvg };
  }, [validMatches, range]);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setBoxSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [filtered.length]);

  const rangeAvg = useMemo(() => {
    if (!filtered.length) return null;
    return filtered.reduce((acc, m) => acc + Number(m.rating), 0) / filtered.length;
  }, [filtered]);

  const delta = rangeAvg != null && prevAvg != null ? rangeAvg - prevAvg : null;

  const renderChart = (W = boxSize.w, H = boxSize.h, scope = "inline") => {
    if (filtered.length === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-[#8796b3]">
          <span>No rated matches in the last {range.toUpperCase()}.</span>
          {validMatches.length > 0 && range !== "all" && (
            <button
              type="button"
              onClick={() => setRange("all")}
              className="text-[11px] font-semibold text-[#5b8cff] hover:underline"
            >
              Show all {validMatches.length} matches
            </button>
          )}
        </div>
      );
    }

    const pl = 34;
    const pr = 12;
    const pt = 10;
    const pb = 22;
    const cw = W - pl - pr;
    const ch = H - pt - pb;

    const minY = Math.max(0, Math.min(5, Math.floor(Math.min(...filtered.map((m) => Number(m.rating))) - 0.5)));
    const maxY = 10;

    const pts = filtered.map((m, i) => {
      const x = filtered.length === 1 ? pl + cw / 2 : pl + (i / (filtered.length - 1)) * cw;
      const r = Number(m.rating);
      const y = pt + ((maxY - r) / (maxY - minY)) * ch;
      return { ...m, r, x, y };
    });

    let path = `M${pts[0].x},${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const cx = (pts[i - 1].x + pts[i].x) / 2;
      path += ` C${cx},${pts[i - 1].y} ${cx},${pts[i].y} ${pts[i].x},${pts[i].y}`;
    }
    const areaPath = `${path} L${pts[pts.length - 1].x},${pt + ch} L${pts[0].x},${pt + ch} Z`;
    const avgY = rangeAvg != null ? pt + ((maxY - rangeAvg) / (maxY - minY)) * ch : null;
    const hovered = hoveredIdx != null ? pts[hoveredIdx] : null;

    const gridTicks = [10, 9, 8, 7, 6, 5].filter((v) => v >= minY);
    const labelStep = pts.length > 18 ? 4 : pts.length > 10 ? 2 : 1;

    return (
      <div ref={chartWrapRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        {hovered &&
          typeof document !== "undefined" &&
          chartWrapRef.current &&
          (() => {
            const rect = chartWrapRef.current!.getBoundingClientRect();
            const px = rect.left + (hovered.x / W) * rect.width;
            const py = rect.top + (hovered.y / H) * rect.height;
            const clampedX = Math.max(95, Math.min(window.innerWidth - 95, px));
            const placeBelow = py < 90;
            return createPortal(
              <div
                className="fixed z-[9999] pointer-events-none -translate-x-1/2 bg-[var(--panel)] border border-[var(--rule-strong)] rounded-[4px] px-2.5 py-1.5 shadow-2xl text-[11px] min-w-[165px]"
                style={{
                  left: `${clampedX}px`,
                  top: placeBelow ? `${py + 16}px` : `${py - 12}px`,
                  transform: placeBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-0.5 mb-1">
                  <span className="text-[10px] text-[#8796b3] font-mono">
                    {new Date(hovered.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" })}
                  </span>
                  <span className="font-mono font-extrabold text-xs" style={{ color: scoreColor(hovered.r, 10) }}>
                    {hovered.r.toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-white font-medium truncate">
                  <EscudoEquipo teamId={hovered.opponent?.id} badgeUrl={hovered.opponent?.badgeUrl} name={hovered.opponent?.name} size={14} />
                  <span className="truncate">{hovered.isHome ? "vs" : "@"} {hovered.opponent?.name || "Opponent"}</span>
                  {hovered.opponent?.tier && (
                    <span className="rounded border border-white/20 px-1 py-[0.5px] font-mono text-[9px] text-[#c8d3e6] shrink-0">
                      {hovered.opponent.tier}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-[#8796b3] font-mono mt-0.5">
                  {hovered.goalsFor ?? "-"}–{hovered.goalsAgainst ?? "-"} · {hovered.minutes ?? 0}&apos;
                </div>
              </div>,
              document.body
            );
          })()}

        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="w-full h-full block select-none overflow-visible"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="s1RatingGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
          </defs>

          {gridTicks.map((v) => {
            const y = pt + ((maxY - v) / (maxY - minY)) * ch;
            return (
              <g key={v}>
                <line x1={pl} x2={W - pr} y1={y} y2={y} stroke="#1E1E1C" />
                <text x={4} y={y + 3.5} fill="#5A5A57" fontSize={10} fontFamily="monospace">
                  {v.toFixed(0)}
                </text>
              </g>
            );
          })}

          {avgY != null && rangeAvg != null && (
            <>
              <line x1={pl} x2={W - pr} y1={avgY} y2={avgY} stroke="#8A8A86" strokeDasharray="2 4" opacity={0.75} />
              <text x={W - pr - 52} y={avgY - 4} fill="#8A8A86" fontSize={10} fontFamily="monospace">
                avg {rangeAvg.toFixed(2)}
              </text>
            </>
          )}

          <path d={path} fill="none" stroke="#EDEBE6" strokeWidth={1.6} strokeLinecap="round" />

          {pts.map((p, i) => {
            const size = crestSizeForTier(p.opponent?.tier) + (hoveredIdx === i ? 2 : 0);
            const r = size / 2;
            const imgSrc = opponentBadgeSrc(p.opponent);
            const clipId = `re-crest-${scope}-${i}-${p.matchId.replace(/[^a-zA-Z0-9]/g, "")}`;
            return (
              <g
                key={p.matchId}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onClick={() => router.push(`/matches?matchId=${p.matchId}`)}
              >
                <circle cx={p.x} cy={p.y} r={Math.max(12, r + 3)} fill="transparent" />
                {imgSrc ? (
                  <>
                    <defs>
                      <clipPath id={clipId}>
                        <circle cx={p.x} cy={p.y} r={r - 1} />
                      </clipPath>
                    </defs>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r}
                      fill="#ffffff"
                      stroke={scoreColor(p.r, 10)}
                      strokeWidth={hoveredIdx === i ? 2.2 : 1.6}
                    />
                    <image
                      href={imgSrc}
                      x={p.x - (r - 1.5)}
                      y={p.y - (r - 1.5)}
                      width={(r - 1.5) * 2}
                      height={(r - 1.5) * 2}
                      preserveAspectRatio="xMidYMid meet"
                      clipPath={`url(#${clipId})`}
                    />
                  </>
                ) : (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={hoveredIdx === i ? 5.5 : 4}
                    fill={scoreColor(p.r, 10)}
                    stroke="#131312"
                    strokeWidth={1.5}
                  />
                )}
              </g>
            );
          })}

          {pts.map((p, i) => {
            const isFirst = i === 0;
            const isLast = i === pts.length - 1;
            if (!isFirst && !isLast && i % labelStep !== 0) return null;
            return (
              <text
                key={`dt-${p.matchId}`}
                x={p.x}
                y={H - 4}
                fill="#8796b3"
                fontSize={10}
                textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
              >
                {new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </text>
            );
          })}
        </svg>
      </div>
    );
  };

  const controls = (
    <div className="flex items-center gap-2.5">
      {rangeAvg != null && (
        <span className="font-mono text-[11px] uppercase text-[var(--text-muted)] hidden sm:inline">
          Range avg{" "}
          <strong className="font-num text-[12px]" style={{ color: scoreColor(rangeAvg, 10) }}>
            {rangeAvg.toFixed(2)}
          </strong>
          {delta != null && (
            <span className="ml-1.5 text-[11px] text-[var(--text-muted)]">
              · {delta >= 0 ? `+${delta.toFixed(1)} ↑` : `${delta.toFixed(1)} ↓`}
            </span>
          )}
        </span>
      )}
      <div className="inline-flex border border-[var(--rule-strong)] rounded-[2px] overflow-hidden font-mono text-[11px]">
        {(["1m", "3m", "6m", "1y", "all"] as RangeKey[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setRange(k)}
            className={`px-2 py-[2px] uppercase transition-colors ${
              range === k ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {k === "all" ? "All" : k}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <ExpandableCard
      title="Rating Evolution"
      tag="Match-by-match"
      tagTone="green"
      headerRight={controls}
      className="flex-none fit:h-[205px] land:h-auto land:flex-1 land:min-h-[150px]"
      expandedContent={<div className="h-[360px] flex flex-col">{renderChart(900, 320, "modal")}</div>}
    >
      {renderChart(boxSize.w, boxSize.h, "inline")}
    </ExpandableCard>
  );
};
