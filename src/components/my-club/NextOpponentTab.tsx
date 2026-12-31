"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { scoreColor } from "@/lib/scorePalette";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return (n + (s[(v - 20) % 10] || s[v] || s[0])).toUpperCase();
}

export function NextOpponentTab({
  orgQuery,
  teamIdOverride,
  onChangeTeam,
}: {
  orgQuery: string;
  teamIdOverride: string | null;
  onChangeTeam: (teamId: string | null) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    const sep = orgQuery ? "&" : "?";
    const tq = teamIdOverride ? `${sep}teamId=${encodeURIComponent(teamIdOverride)}` : "";
    fetch(`/api/my-club/opponent${orgQuery}${tq}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [orgQuery, teamIdOverride]);

  if (loading) {
    return <div className="font-mono text-[11px] uppercase text-[var(--text-dim)] py-6">LOADING NEXT OPPONENT...</div>;
  }

  const rival = data?.rival;
  if (!rival) {
    return (
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-6 space-y-3">
        <div className="font-mono text-[12px] text-[var(--text-muted)]">
          No upcoming opponent found automatically. Pick a team from your league:
        </div>
        {data?.leagueTeams?.length > 0 && (
          <select
            value=""
            onChange={(e) => onChangeTeam(e.target.value || null)}
            className="px-3 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
          >
            <option value="">Choose team...</option>
            {data.leagueTeams.map((t: any) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Opponent header */}
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <EscudoEquipo teamName={rival.name} badgeUrl={rival.badgeUrl || undefined} size="md" />
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-white">{rival.name}</h2>
            <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
              {[
                rival.leagueName,
                rival.position != null ? ordinal(rival.position) : null,
                rival.points != null ? `${rival.points} PTS` : null,
                rival.nextMatch?.date ? new Date(rival.nextMatch.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).toUpperCase() : null,
                rival.nextMatch?.venue || null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 relative">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text)] hover:border-[var(--paper)] cursor-pointer"
          >
            CHANGE TEAM ▾
          </button>
          {pickerOpen && (
            <div className="absolute left-0 top-full mt-1 z-20 w-56 max-h-60 overflow-y-auto border border-[var(--rule-strong)] bg-[#0E0E0D] p-1">
              {(data.leagueTeams || []).map((t: any) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onChangeTeam(t.id);
                    setPickerOpen(false);
                  }}
                  className="w-full text-left px-2 py-1 text-[11px] text-[var(--text)] hover:bg-white/10 truncate"
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
          <Link
            href={`/lab?team=${encodeURIComponent(rival.name)}`}
            className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-white hover:border-[var(--paper)]"
          >
            OPEN IN THE LAB
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase cursor-pointer"
          >
            EXPORT BRIEF · PDF
          </button>
        </div>
      </div>

      {/* Probable XI + How they play */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Probable XI */}
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>PROBABLE XI · {data.formation}</span>
            <span>FROM LAST 5 LINEUPS · SCORE = LEAGUE</span>
          </div>

          {data.probableXI.length === 0 ? (
            <div className="font-mono text-[11px] text-[var(--text-dim)] py-10 text-center">
              Lineups per match are not available for this team.
            </div>
          ) : (
            <div className="relative border border-[var(--rule)] bg-[#0E0E0D] p-4 min-h-[340px] flex flex-col justify-between">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {data.probableXI.map((p: any) => (
                  <Link
                    key={p.id}
                    href={`/players/${p.id}`}
                    className="border border-[var(--panel-border)] bg-[var(--panel)] p-2.5 flex items-center gap-2.5 hover:border-white transition-colors"
                  >
                    {p.photoUrl ? (
                      <img src={p.photoUrl} alt={p.name} className="w-8 h-8 rounded-full object-cover grayscale shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#1C1C1B] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-bold text-white truncate">{p.name}</div>
                      <div className="font-mono text-[10px] flex items-center gap-1.5">
                        <span className="text-[var(--text-dim)]">{p.pos}</span>
                        <span style={{ color: p.score != null ? scoreColor(p.score, 100) : "var(--text-dim)" }}>
                          {p.score ?? "—"}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
              {data.missing?.length > 0 && (
                <div className="pt-3 mt-3 border-t border-[var(--rule)] font-mono text-[10.5px] text-[var(--text-dim)]">
                  Missing: {data.missing.join(" · ")}
                </div>
              )}
            </div>
          )}
        </div>

        {/* How they play + Strengths/Weaknesses + Key players */}
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-5">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>HOW THEY PLAY · VS {rival.leagueName || "LEAGUE"}</span>
            <span>| = LEAGUE AVERAGE</span>
          </div>

          <div className="space-y-2.5">
            {(data.howTheyPlay || []).map((m: any) => (
              <div key={m.key} className="grid grid-cols-[140px_1fr_44px_36px] items-center gap-2 font-mono text-[10.5px]">
                <span className="text-[var(--text-dim)] truncate">{m.label}</span>
                <div className="relative h-1.5 bg-[#0C0C0C]">
                  <div className="h-full bg-[#B9B8B2]" style={{ width: `${m.pctOfBar}%` }} />
                  <div
                    className="absolute top-[-3px] bottom-[-3px] w-[1px] bg-white/70"
                    style={{ left: `${m.avgPctOfBar}%` }}
                  />
                </div>
                <span className="text-right text-white tabular-nums">{m.value}</span>
                <span className="text-right text-[var(--text-dim)] tabular-nums">{m.rank || "—"}</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--rule)]">
            <div className="space-y-1.5">
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">STRENGTHS</div>
              <div className="flex flex-wrap gap-1.5">
                {(data.strengths || []).map((s: string) => (
                  <span key={s} className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text)]">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">WEAKNESSES</div>
              <div className="flex flex-wrap gap-1.5">
                {(data.weaknesses || []).map((w: string) => (
                  <span key={w} className="px-2 py-0.5 border border-[#D21F12] font-mono text-[9.5px] uppercase text-[#D21F12]">
                    {w}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--rule)]">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">KEY PLAYERS</div>
            {(data.keyPlayers || []).map((kp: any) => (
              <Link key={kp.id} href={`/players/${kp.id}`} className="flex items-center justify-between gap-3 py-1 hover:bg-white/[0.02]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {kp.photoUrl ? (
                    <img src={kp.photoUrl} alt={kp.name} className="w-7 h-7 rounded-full object-cover grayscale shrink-0" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-[#1C1C1B] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold text-white truncate">{kp.name}</div>
                    <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)] truncate">
                      {kp.pos} · {kp.context}
                    </div>
                  </div>
                </div>
                <span className="font-num text-lg tabular-nums" style={{ color: scoreColor(kp.score, 100) }}>
                  {kp.score}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
