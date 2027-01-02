"use client";

import React, { useMemo, useState } from "react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";

export interface MarketValuePoint {
  date: string;
  market_value: number | null;
  club_name?: string | null;
  club_badge_url?: string | null;
  sd_club_id?: string | null;
  club_tier?: string | null;
}

interface MarketValueBlockProps {
  marketValues: MarketValuePoint[];
  valueEst?: number | null;
  currentClubName?: string | null;
  currentClubId?: string | null;
  currentClubBadge?: string | null;
  currentClubTier?: string | null;
  updatedAt?: string | null;
}

interface YearBar {
  year: number;
  kind: "source" | "estimate" | "nodata";
  value: number | null;
  date: string | null;
  clubName: string | null;
  badgeUrl: string | null;
  teamId: string | null;
  tier: string | null;
  isCurrentYear: boolean;
  isPeak: boolean;
  clubChanged: boolean;
}

const fmtEur = (v: number | null | undefined) => {
  if (v == null || !Number.isFinite(v) || v <= 0) return "—";
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `€${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.?0+$/, "")}m`;
  }
  return `€${Math.round(v / 1000)}k`;
};

const fmtSignedEur = (delta: number) => {
  const abs = Math.abs(delta);
  const sign = delta >= 0 ? "+" : "−";
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}m`;
  return `${sign}€${Math.round(abs / 1000)}k`;
};

const fmtDate = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
};

export const MarketValueBlock: React.FC<MarketValueBlockProps> = ({
  marketValues,
  valueEst = null,
  currentClubName = null,
  currentClubId = null,
  currentClubBadge = null,
  currentClubTier = null,
  updatedAt = null,
}) => {
  const [range, setRange] = useState<"5y" | "all">("5y");
  const [hoveredYear, setHoveredYear] = useState<number | null>(null);

  const curYear = new Date().getFullYear();

  const { bars, caseType, currentDisplay, currentIsEst, peakSource, firstSource, lastSource, lastDelta, hasAny } =
    useMemo(() => {
      // Group source valuations by year (last valuation per year); 0 or <= 0 => no data
      const byYear = new Map<number, MarketValuePoint>();
      const sorted = [...(marketValues || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
      for (const mv of sorted) {
        const y = new Date(mv.date).getFullYear();
        if (!Number.isFinite(y)) continue;
        byYear.set(y, mv);
      }

      const sourceYears = Array.from(byYear.entries())
        .filter(([, mv]) => mv.market_value != null && Number(mv.market_value) > 0)
        .sort((a, b) => a[0] - b[0]);

      const estValid = valueEst != null && Number(valueEst) > 0 ? Number(valueEst) : null;

      if (sourceYears.length === 0 && !estValid) {
        return {
          bars: [] as YearBar[],
          caseType: "C" as const,
          currentDisplay: null,
          currentIsEst: false,
          peakSource: null,
          firstSource: null,
          lastSource: null,
          lastDelta: null,
          hasAny: false,
        };
      }

      // Determine year span
      const allYears = Array.from(byYear.keys()).sort((a, b) => a - b);
      const minYear = allYears.length ? allYears[0] : curYear;
      const maxYear = Math.max(curYear, allYears.length ? allYears[allYears.length - 1] : curYear);

      const built: YearBar[] = [];
      let prevClub: string | null = null;
      let prevBadge: string | null = null;
      const lastMvYear = allYears.length ? allYears[allYears.length - 1] : curYear;
      for (let y = minYear; y <= maxYear; y++) {
        const mv = byYear.get(y);
        const val = mv?.market_value != null && Number(mv.market_value) > 0 ? Number(mv.market_value) : null;
        const club: string | null = mv?.club_name || (y >= lastMvYear ? currentClubName : prevClub);
        const badge: string | null = mv?.club_badge_url || (y >= lastMvYear ? currentClubBadge : prevBadge);
        const clubChanged = Boolean(prevClub && club && prevClub.toLowerCase() !== club.toLowerCase());
        if (club) prevClub = club;
        if (badge) prevBadge = badge;

        if (val != null) {
          built.push({
            year: y,
            kind: "source",
            value: val,
            date: mv?.date || null,
            clubName: club,
            badgeUrl: badge,
            teamId: y >= lastMvYear ? currentClubId : null,
            tier: mv?.club_tier || (y >= lastMvYear ? currentClubTier : null),
            isCurrentYear: y === curYear,
            isPeak: false,
            clubChanged,
          });
        } else if (y === curYear && estValid != null) {
          built.push({
            year: y,
            kind: "estimate",
            value: estValid,
            date: updatedAt,
            clubName: currentClubName || club,
            badgeUrl: currentClubBadge || badge,
            teamId: currentClubId,
            tier: currentClubTier,
            isCurrentYear: true,
            isPeak: false,
            clubChanged,
          });
        } else if (allYears.length > 0 && y >= minYear) {
          built.push({
            year: y,
            kind: "nodata",
            value: null,
            date: null,
            clubName: club,
            badgeUrl: badge,
            teamId: y >= lastMvYear ? currentClubId : null,
            tier: mv?.club_tier || (y >= lastMvYear ? currentClubTier : null),
            isCurrentYear: y === curYear,
            isPeak: false,
            clubChanged,
          });
        }
      }

      // Peak across source bars only (§4.3)
      let peak: { year: number; value: number } | null = null;
      for (const b of built) {
        if (b.kind === "source" && b.value != null) {
          if (!peak || b.value > peak.value) peak = { year: b.year, value: b.value };
        }
      }
      if (peak) {
        for (const b of built) {
          if (b.kind === "source" && b.year === peak.year && b.value === peak.value) b.isPeak = true;
        }
      }

      const shownBars = range === "5y" && built.length > 5 ? built.slice(-5) : built;
      const firstSrc = sourceYears[0] ? { year: sourceYears[0][0], value: Number(sourceYears[0][1].market_value) } : null;
      const lastSrc = sourceYears.length
        ? { year: sourceYears[sourceYears.length - 1][0], value: Number(sourceYears[sourceYears.length - 1][1].market_value) }
        : null;
      const prevSrc =
        sourceYears.length >= 2
          ? { year: sourceYears[sourceYears.length - 2][0], value: Number(sourceYears[sourceYears.length - 2][1].market_value) }
          : null;
      const lastBar = built[built.length - 1];
      const isEst = lastBar?.kind === "estimate";
      const curDisp = lastBar?.value ?? lastSrc?.value ?? estValid;

      const cType: "A" | "B" | "C" =
        sourceYears.length === 0 ? "C" : isEst || (lastSrc && lastSrc.year < curYear) ? "B" : "A";

      return {
        bars: shownBars,
        caseType: cType,
        currentDisplay: curDisp,
        currentIsEst: isEst,
        peakSource: peak,
        firstSource: firstSrc,
        lastSource: lastSrc,
        lastDelta: lastSrc && prevSrc ? lastSrc.value - prevSrc.value : null,
        hasAny: true,
      };
    }, [marketValues, valueEst, currentClubName, currentClubId, currentClubBadge, currentClubTier, updatedAt, range, curYear]);

  const maxVal = Math.max(1, ...bars.map((b) => b.value || 0));
  const hovBar = hoveredYear != null ? bars.find((b) => b.year === hoveredYear) : null;

  return (
    <div className="pn px-4 py-3.5 flex flex-col justify-between min-h-0 h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5 shrink-0">
        <span className="s1-title whitespace-nowrap">Market value · by year</span>
        <div className="inline-flex border border-[var(--rule-strong)]">
          {(
            [
              ["5y", "5Y"],
              ["all", "All"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setRange(k)}
              className={`px-2 py-0.5 font-mono text-[10px] uppercase transition-colors ${
                range === k ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)] hover:text-white"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {!hasAny ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs font-mono text-[var(--text-muted)]">
          No market value data yet.
        </div>
      ) : (
        <>
          {/* Top KPIs (§4.2 & §4.3) */}
          <div className="flex flex-wrap items-end gap-x-5 gap-y-2 pb-3 border-b border-[var(--rule)]">
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Current</div>
              <div className="font-num text-[24px] font-bold leading-none text-white mt-0.5 flex items-center gap-1.5">
                <span>{fmtEur(currentDisplay)}</span>
                {currentIsEst && (
                  <span
                    title="Sponda estimate — the source has no value for this league"
                    className="border border-[var(--rule-strong)] px-1 py-0.5 font-mono text-[9.5px] font-bold uppercase text-[var(--text-muted)]"
                  >
                    EST
                  </span>
                )}
              </div>
            </div>

            {caseType === "A" && peakSource && (
              <>
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Peak</div>
                  <div className="font-mono text-[12px] text-[var(--text)] mt-0.5">
                    {fmtEur(peakSource.value)} · {peakSource.year}
                  </div>
                </div>
                {firstSource && currentDisplay != null && (
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Since {firstSource.year}
                    </div>
                    <div className="font-mono text-[12px] text-[var(--text)] mt-0.5">
                      {fmtSignedEur(currentDisplay - firstSource.value)}
                    </div>
                  </div>
                )}
                {lastDelta != null && (
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Last change</div>
                    <div className="font-mono text-[12px] text-[var(--text)] mt-0.5">{fmtSignedEur(lastDelta)}</div>
                  </div>
                )}
              </>
            )}

            {caseType === "B" && (
              <>
                {lastSource && (
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Last source value
                    </div>
                    <div className="font-mono text-[12px] text-[var(--text)] mt-0.5">
                      {fmtEur(lastSource.value)} · {lastSource.year}
                    </div>
                  </div>
                )}
                {peakSource && (
                  <div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Peak (source)
                    </div>
                    <div className="font-mono text-[12px] text-[var(--text)] mt-0.5">
                      {fmtEur(peakSource.value)} · {peakSource.year}
                    </div>
                  </div>
                )}
              </>
            )}

            {caseType === "C" && (
              <div>
                <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Source</div>
                <div className="font-mono text-[12px] text-[var(--text-muted)] mt-0.5">no value ever</div>
              </div>
            )}
          </div>

          {/* Bar Chart */}
          <div className="relative pt-5 pb-2 flex-1 flex flex-col justify-end min-h-[155px]">
            {hovBar && (
              <div className="absolute top-0 right-0 z-10 border border-[var(--rule-strong)] bg-[#0C0C0C] px-2.5 py-1 font-mono text-[10px] text-[var(--text)]">
                {hovBar.kind === "estimate"
                  ? `${fmtEur(hovBar.value)} EST · Sponda estimate — no source value for this league`
                  : hovBar.kind === "nodata"
                    ? `${hovBar.year}: No data`
                    : `${fmtEur(hovBar.value)} · ${fmtDate(hovBar.date)} · ${hovBar.clubName || "—"} (${hovBar.tier || "T–"})`}
              </div>
            )}

            <div className="grid gap-2 items-end" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
              {bars.map((b) => {
                const hPct = b.value != null ? Math.max(12, Math.round((b.value / maxVal) * 100)) : 0;
                return (
                  <div
                    key={b.year}
                    onMouseEnter={() => setHoveredYear(b.year)}
                    onMouseLeave={() => setHoveredYear(null)}
                    className="relative flex flex-col items-center gap-1.5 group cursor-default"
                  >
                    {b.clubChanged && (
                      <span
                        title="Club change"
                        className="absolute -left-2.5 bottom-7 font-mono text-[10px] text-[var(--text-muted)]"
                      >
                        ⇄
                      </span>
                    )}

                    {/* Value above bar */}
                    <div className="font-mono text-[10px] text-white whitespace-nowrap flex items-center gap-0.5 h-4">
                      {b.kind === "nodata" ? (
                        <span className="text-[8.5px] text-[var(--text-dim)]">NO DATA</span>
                      ) : (
                        <>
                          <span>{fmtEur(b.value)}</span>
                          {b.isPeak && <span className="text-[8px]">▲</span>}
                          {b.kind === "estimate" && (
                            <span className="text-[8px] border border-[var(--rule-strong)] px-0.5 text-[var(--text-muted)]">
                              EST
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    {/* Bar */}
                    <div className="w-full h-[76px] flex items-end justify-center px-1">
                      {b.kind === "nodata" ? (
                        <div className="w-full border-b border-dashed border-[var(--rule-strong)]" />
                      ) : b.kind === "estimate" ? (
                        <div
                          className="w-full max-w-[44px] border border-dashed border-[var(--paper)] bg-transparent transition-all"
                          style={{ height: `${hPct}%` }}
                        />
                      ) : b.isCurrentYear ? (
                        <div
                          className="w-full max-w-[44px] bg-[var(--paper)] transition-all"
                          style={{ height: `${hPct}%` }}
                        />
                      ) : (
                        <div
                          className="w-full max-w-[44px] border border-[#3A3A38] transition-all"
                          style={{
                            height: `${hPct}%`,
                            background:
                              "repeating-linear-gradient(-45deg, #2D2D2B 0px, #2D2D2B 4px, #191918 4px, #191918 8px)",
                          }}
                        />
                      )}
                    </div>

                    {/* Crest + Year */}
                    <div className="flex flex-col items-center gap-1 pt-1 border-t border-[var(--rule)] w-full">
                      <EscudoEquipo teamId={b.teamId} badgeUrl={b.badgeUrl} name={b.clubName || undefined} size={18} />
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">{b.year}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Footer */}
          <div className="pt-2 border-t border-[var(--rule)] flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] uppercase tracking-[0.04em] text-[var(--text-dim)]">
            <span>
              ⇄ club change · {caseType === "C" ? "sponda estimate" : "source"}
              {updatedAt ? ` · updated ${fmtDate(updatedAt)}` : ""}
            </span>
            <span>no score colours (money)</span>
          </div>
        </>
      )}
    </div>
  );
};
