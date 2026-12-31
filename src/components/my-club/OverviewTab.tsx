"use client";

import React, { useEffect, useState } from "react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";

function formatEur(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `€${(n / 1_000_000).toFixed(2)}m`;
  if (Math.abs(n) >= 1_000) return `€${Math.round(n / 1_000)}k`;
  return `€${Math.round(n)}`;
}

export function OverviewTab({
  orgQuery,
  clubName,
  clubBadgeUrl,
  hasFinanceAccess,
  onOpenOpponent,
  onOpenCalendar,
  onOpenRoster,
  onOpenFinance,
}: {
  orgQuery: string;
  clubName: string;
  clubBadgeUrl: string | null;
  hasFinanceAccess: boolean;
  onOpenOpponent: (rivalId: string | null) => void;
  onOpenCalendar: () => void;
  onOpenRoster: () => void;
  onOpenFinance: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/my-club/overview${orgQuery}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [orgQuery]);

  if (loading) {
    return <div className="font-mono text-[11px] uppercase text-[var(--text-dim)] py-6">LOADING OVERVIEW...</div>;
  }
  if (!data) return null;

  const nm = data.nextMatch;

  return (
    <div className="space-y-4">
      {/* Top row: Next match + Today agenda */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>
              NEXT MATCH
              {nm?.competition ? ` · ${nm.competition}` : ""}
              {nm?.week ? ` · MATCHDAY ${nm.week}` : ""}
            </span>
            {nm && <span>{nm.daysUntil === 0 ? "TODAY" : `IN ${nm.daysUntil} DAYS`}</span>}
          </div>

          {nm ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <EscudoEquipo
                  teamName={nm.isHome ? clubName : nm.rivalFullName}
                  badgeUrl={(nm.isHome ? clubBadgeUrl : nm.rivalBadgeUrl) || undefined}
                  size="md"
                />
                <span className="font-display text-2xl md:text-3xl font-extrabold uppercase text-white">
                  {nm.isHome ? clubName : nm.rivalName}
                </span>
                <span className="font-mono text-xs text-[var(--text-dim)]">VS</span>
                <span className="font-display text-2xl md:text-3xl font-extrabold uppercase text-white">
                  {nm.isHome ? nm.rivalName : clubName}
                </span>
                <EscudoEquipo
                  teamName={nm.isHome ? nm.rivalFullName : clubName}
                  badgeUrl={(nm.isHome ? nm.rivalBadgeUrl : clubBadgeUrl) || undefined}
                  size="md"
                />
              </div>

              <div className="grid grid-cols-3 gap-4 pt-1">
                <div>
                  <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">DATE</div>
                  <div className="text-[12px] font-semibold text-white">
                    {new Date(nm.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} ·{" "}
                    {new Date(nm.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">STADIUM</div>
                  <div className="text-[12px] text-[var(--text)] truncate">{nm.venue || "—"}</div>
                </div>
                <div>
                  <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">COMPETITION</div>
                  <div className="text-[12px] text-[var(--text)] truncate">{nm.competition || "—"}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenOpponent(nm.rivalId)}
                  className="px-3.5 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] cursor-pointer"
                >
                  OPEN OPPONENT REPORT
                </button>
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="px-3.5 py-2 border border-[var(--panel-border)] font-mono text-[10.5px] uppercase text-[var(--text)] hover:border-[var(--paper)] cursor-pointer"
                >
                  CALENDAR
                </button>
              </div>
            </>
          ) : (
            <div className="font-mono text-[11px] text-[var(--text-dim)] py-4">No upcoming fixtures found in database.</div>
          )}
        </div>

        {/* Today · Agenda */}
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-3">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>TODAY · AGENDA</span>
            <span>{new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase()}</span>
          </div>

          {data.todayAgenda.length === 0 ? (
            <div className="font-mono text-[11px] text-[var(--text-dim)] py-4">No meetings or trips scheduled today.</div>
          ) : (
            <div className="space-y-3">
              {data.todayAgenda.map((item: any) => (
                <div key={item.id} className="flex items-center gap-3">
                  {item.photoUrl ? (
                    <img src={item.photoUrl} alt={item.title} className="w-8 h-8 rounded-full object-cover grayscale shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#1D1D1C] border border-[var(--panel-border)] flex items-center justify-center font-mono text-[9px] uppercase text-[var(--text-dim)] shrink-0">
                      {item.kind === "trip" ? "✈" : "MT"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold text-white truncate">{item.title}</div>
                    <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)] truncate">
                      {new Date(item.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })} · {item.place} · {item.type}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom row */}
      <div className={`grid grid-cols-1 ${hasFinanceAccess ? "lg:grid-cols-3" : "lg:grid-cols-2"} gap-4`}>
        {/* Upcoming matches */}
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-3">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>UPCOMING MATCHES</span>
            <button type="button" onClick={onOpenCalendar} className="hover:text-white cursor-pointer">
              SEE CALENDAR →
            </button>
          </div>
          {data.upcomingMatches.length === 0 ? (
            <div className="font-mono text-[11px] text-[var(--text-dim)]">No upcoming matches.</div>
          ) : (
            <div className="divide-y divide-[var(--rule)]">
              {data.upcomingMatches.map((m: any) => (
                <div key={m.id} className="py-2 flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[10px] uppercase text-[var(--text-dim)] w-16 shrink-0">
                      {new Date(m.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase()}
                    </span>
                    <EscudoEquipo teamName={m.rivalFullName} badgeUrl={m.rivalBadgeUrl || undefined} size="xs" className="shrink-0" />
                    <span className="text-white truncate">{m.rivalFullName}</span>
                  </div>
                  <span className="font-mono text-[10px] uppercase text-[var(--text-dim)] shrink-0">
                    {m.competition ? `${m.competition} · ` : ""}
                    {m.isHome ? "H" : "A"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Squad availability */}
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-3">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>SQUAD AVAILABILITY</span>
            <button type="button" onClick={onOpenRoster} className="hover:text-white cursor-pointer">
              ROSTER →
            </button>
          </div>
          <div className="grid grid-cols-3 gap-3 pb-2 border-b border-[var(--rule)]">
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">AVAILABLE</div>
              <div className="font-num text-2xl text-white">{data.availability.available}</div>
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">INJURED</div>
              <div className="font-num text-2xl" style={{ color: data.availability.injured > 0 ? "#D21F12" : "var(--text)" }}>
                {data.availability.injured}
              </div>
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">SUSPENDED</div>
              <div className="font-num text-2xl" style={{ color: data.availability.suspended > 0 ? "#D21F12" : "var(--text)" }}>
                {data.availability.suspended}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            {data.availability.unavailable.slice(0, 4).map((p: any) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                <span className="text-white truncate">{p.name}</span>
                <span className="font-mono text-[9.5px] uppercase shrink-0" style={{ color: "#D21F12" }}>
                  {p.note || p.status}
                  {p.expectedReturn ? ` · ${p.expectedReturn}` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Budget snapshot (finance roles only) */}
        {hasFinanceAccess && data.budgetSnapshot && (
          <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
              <span>BUDGET · FINANCIAL LAB</span>
              <button type="button" onClick={onOpenFinance} className="hover:text-white cursor-pointer">
                OPEN →
              </button>
            </div>
            <div className="flex items-end justify-between">
              <div>
                <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">USED</div>
                <div className="font-num text-2xl text-white">{formatEur(data.budgetSnapshot.used)}</div>
              </div>
              <div className="text-right">
                <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">LEFT</div>
                <div
                  className="font-num text-2xl"
                  style={{ color: data.budgetSnapshot.left < 0 ? "#D21F12" : "var(--text)" }}
                >
                  {formatEur(data.budgetSnapshot.left)}
                </div>
              </div>
            </div>
            <div className="h-2 bg-[#0C0C0C] overflow-hidden">
              <div
                className="h-full"
                style={{
                  width: `${
                    data.budgetSnapshot.totalBudget > 0
                      ? Math.min(100, Math.round((data.budgetSnapshot.used / data.budgetSnapshot.totalBudget) * 100))
                      : 0
                  }%`,
                  backgroundColor: data.budgetSnapshot.left < 0 ? "#D21F12" : "var(--paper)",
                }}
              />
            </div>
            <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between font-mono text-[10px] uppercase">
              <span className="text-[var(--text-dim)]">CONTRACTS ENDING JUNE</span>
              <span
                className="font-num text-base"
                style={{ color: data.budgetSnapshot.contractsEnding > 0 ? "#D21F12" : "var(--text)" }}
              >
                {data.budgetSnapshot.contractsEnding}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
