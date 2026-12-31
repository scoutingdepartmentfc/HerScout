"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { scoreColor } from "@/lib/scorePalette";

export interface RosterPlayerRow {
  id: string;
  name: string;
  fullName: string;
  photoUrl: string | null;
  country: string | null;
  position: string;
  line: "GK" | "DEF" | "MID" | "ATT";
  age: number | null;
  squadRole: "starter" | "rotation" | "prospect" | "on_loan";
  score: number | null;
  minutes: number;
  goals: number;
  assists: number;
  matchesPlayed: number;
  contractExpires: string | null;
  contractYear: string | null;
  contractExpiring: boolean;
  status: "available" | "injured" | "suspended";
  statusNote: string | null;
  expectedReturn: string | null;
  agentId: string | null;
  agentName: string | null;
  isManual: boolean;
  annualWage?: number | null;
}

interface RosterSummary {
  playersCount: number;
  avgAge: number | null;
  avgScore: number | null;
  under23: number;
  nationalities: number;
  contractsEnding: number;
  topScorers: { id: string; name: string; photoUrl: string | null; value: number }[];
  mostMinutes: { id: string; name: string; photoUrl: string | null; value: number }[];
  scoreByLine: { GK: number | null; DEF: number | null; MID: number | null; ATT: number | null };
}

type SortKey = "name" | "position" | "squadRole" | "score" | "minutes" | "goals" | "contractYear" | "status" | "annualWage";

export function RosterTab({
  orgQuery,
  hasFinanceAccess,
  onMeetPlayer,
}: {
  orgQuery: string;
  hasFinanceAccess: boolean;
  onMeetPlayer: (player: RosterPlayerRow) => void;
}) {
  const [roster, setRoster] = useState<RosterPlayerRow[]>([]);
  const [summary, setSummary] = useState<RosterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [lineFilter, setLineFilter] = useState<"ALL" | "GK" | "DEF" | "MID" | "ATT">("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Add player modal
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [addResults, setAddResults] = useState<any[]>([]);
  const [addRole, setAddRole] = useState<"starter" | "rotation" | "prospect" | "on_loan">("rotation");

  // CSV wage import
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/my-club/roster${orgQuery}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRoster(data.roster || []);
        setSummary(data.summary || null);
      }
    } finally {
      setLoading(false);
    }
  }, [orgQuery]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!addOpen || addQuery.trim().length < 2) {
      setAddResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const sep = orgQuery ? "&" : "?";
      const res = await fetch(`/api/my-club/roster${orgQuery}${sep}searchPlayers=${encodeURIComponent(addQuery.trim())}`);
      if (res.ok) {
        const data = await res.json();
        setAddResults(data.players || []);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [addOpen, addQuery, orgQuery]);

  const patchPlayer = async (payload: Record<string, any>) => {
    const res = await fetch(`/api/my-club/roster${orgQuery}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) await load();
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortKey(key);
      setSortDir(key === "name" || key === "position" ? "asc" : "desc");
    }
  };

  const mainPlayers = useMemo(() => {
    const list = roster.filter(
      (r) => r.squadRole !== "on_loan" && (lineFilter === "ALL" || r.line === lineFilter)
    );
    return [...list].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      const va = (a as any)[sortKey];
      const vb = (b as any)[sortKey];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }, [roster, lineFilter, sortKey, sortDir]);

  const onLoanPlayers = useMemo(() => roster.filter((r) => r.squadRole === "on_loan"), [roster]);

  const importCsvWages = async () => {
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const byName = new Map(roster.map((r) => [r.name.toLowerCase(), r.id]));
    const byFull = new Map(roster.map((r) => [r.fullName.toLowerCase(), r.id]));
    const rows: { playerId: string; annualWage: number }[] = [];
    for (const line of lines) {
      const parts = line.split(/[;,]/).map((s) => s.trim());
      if (parts.length < 2) continue;
      const id = byName.get(parts[0].toLowerCase()) || byFull.get(parts[0].toLowerCase()) || parts[0];
      const wage = Number(parts[1].replace(/[^0-9.]/g, ""));
      if (id && Number.isFinite(wage)) rows.push({ playerId: id, annualWage: wage });
    }
    if (rows.length) {
      await patchPlayer({ action: "importWages", rows });
      setCsvOpen(false);
      setCsvText("");
    }
  };

  if (loading) {
    return <div className="font-mono text-[11px] uppercase text-[var(--text-dim)] py-6">LOADING ROSTER...</div>;
  }

  return (
    <div className="space-y-5">
      {/* SQUAD SUMMARY */}
      {summary && (
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
              SQUAD SUMMARY
            </div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
              LEAGUE · SCORE = LEAGUE
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-4 border-b border-[var(--rule)]">
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">PLAYERS</div>
              <div className="font-num text-2xl text-white mt-0.5">{summary.playersCount}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">AVERAGE AGE</div>
              <div className="font-num text-2xl text-white mt-0.5">{summary.avgAge ?? "—"}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">AVERAGE SCORE</div>
              <div
                className="font-num text-2xl mt-0.5"
                style={{ color: summary.avgScore != null ? scoreColor(summary.avgScore, 100) : "var(--text-dim)" }}
              >
                {summary.avgScore ?? "—"}
              </div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">UNDER 23</div>
              <div className="font-num text-2xl text-white mt-0.5">{summary.under23}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">NATIONALITIES</div>
              <div className="font-num text-2xl text-white mt-0.5">{summary.nationalities}</div>
            </div>
            <div>
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">CONTRACTS ENDING</div>
              <div
                className="font-num text-2xl mt-0.5"
                style={{ color: summary.contractsEnding > 0 ? "#D21F12" : "var(--text)" }}
              >
                {summary.contractsEnding}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Top scorers */}
            <div className="space-y-2">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">TOP SCORERS</div>
              {summary.topScorers.length === 0 ? (
                <div className="font-mono text-[11px] text-[var(--text-dim)]">No goals recorded yet</div>
              ) : (
                summary.topScorers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text)] truncate">{p.name}</span>
                    <span className="font-num text-white tabular-nums">{p.value}</span>
                  </div>
                ))
              )}
            </div>

            {/* Most minutes */}
            <div className="space-y-2">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">MOST MINUTES</div>
              {summary.mostMinutes.length === 0 ? (
                <div className="font-mono text-[11px] text-[var(--text-dim)]">No minutes recorded yet</div>
              ) : (
                summary.mostMinutes.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text)] truncate">{p.name}</span>
                    <span className="font-num text-white tabular-nums">{p.value.toLocaleString()}&apos;</span>
                  </div>
                ))
              )}
            </div>

            {/* Score by line */}
            <div className="space-y-2">
              <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">SCORE BY LINE</div>
              {(["GK", "DEF", "MID", "ATT"] as const).map((ln) => {
                const v = summary.scoreByLine[ln];
                const col = v != null ? scoreColor(v, 100) : "var(--text-dim)";
                return (
                  <div key={ln} className="grid grid-cols-[34px_1fr_28px] items-center gap-2 text-[11px] font-mono">
                    <span className="text-[var(--text-dim)]">{ln}</span>
                    <div className="h-1.5 bg-[#0C0C0C] overflow-hidden">
                      <div className="h-full" style={{ width: `${v ?? 0}%`, backgroundColor: col }} />
                    </div>
                    <span className="text-right font-num" style={{ color: col }}>{v ?? "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TABLE */}
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1">
            {(["ALL", "GK", "DEF", "MID", "ATT"] as const).map((ln) => {
              const cnt =
                ln === "ALL"
                  ? roster.filter((r) => r.squadRole !== "on_loan").length
                  : roster.filter((r) => r.squadRole !== "on_loan" && r.line === ln).length;
              const on = lineFilter === ln;
              return (
                <button
                  key={ln}
                  type="button"
                  onClick={() => setLineFilter(ln)}
                  className={`px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    on
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {ln === "ALL" ? `ALL ${cnt}` : ln}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasFinanceAccess && (
              <button
                type="button"
                onClick={() => setCsvOpen((v) => !v)}
                className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                IMPORT WAGES CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => setAddOpen((v) => !v)}
              className="px-2.5 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              + ADD PLAYER
            </button>
          </div>
        </div>

        {csvOpen && hasFinanceAccess && (
          <div className="border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 space-y-2">
            <div className="font-mono text-[10px] uppercase text-[var(--text-dim)]">
              PASTE CSV: PLAYER NAME, ANNUAL WAGE (€) — ONE PER LINE
            </div>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"S. Bruun, 180000\nC. Weir, 220000"}
              className="w-full p-2 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white outline-none"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCsvOpen(false)} className="px-2.5 py-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">
                CANCEL
              </button>
              <button type="button" onClick={importCsvWages} className="px-3 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase">
                IMPORT WAGES
              </button>
            </div>
          </div>
        )}

        {addOpen && (
          <div className="border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={addQuery}
                onChange={(e) => setAddQuery(e.target.value)}
                placeholder="Search player in Sponda database..."
                className="flex-1 min-w-[220px] px-2.5 py-1.5 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white outline-none"
              />
              <select
                value={addRole}
                onChange={(e) => setAddRole(e.target.value as any)}
                className="px-2.5 py-1.5 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white"
              >
                <option value="starter">Starter</option>
                <option value="rotation">Rotation</option>
                <option value="prospect">Prospect</option>
                <option value="on_loan">On loan</option>
              </select>
            </div>
            {addResults.length > 0 && (
              <div className="max-h-44 overflow-y-auto divide-y divide-[var(--rule)] border border-[var(--panel-border)]">
                {addResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={async () => {
                      await patchPlayer({ playerId: p.id, squadRole: addRole, isManual: true });
                      setAddOpen(false);
                      setAddQuery("");
                    }}
                    className="w-full text-left px-2.5 py-1.5 hover:bg-white/5 flex items-center justify-between text-[11px]"
                  >
                    <span className="text-white font-semibold">{p.match_name || p.name}</span>
                    <span className="font-mono text-[10px] text-[var(--text-dim)]">
                      {[p.primary_position, p.fm_team_name, p.country].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[#EDEBE6]/20 bg-[#1A1A19] font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">
                <th className="py-2 px-2 cursor-pointer" onClick={() => handleSort("name")}>PLAYER</th>
                <th className="py-2 px-2 cursor-pointer" onClick={() => handleSort("position")}>POS</th>
                <th className="py-2 px-2 cursor-pointer" onClick={() => handleSort("squadRole")}>ROLE</th>
                <th className="py-2 px-2 cursor-pointer text-right" onClick={() => handleSort("score")}>SCORE</th>
                <th className="py-2 px-2 cursor-pointer text-right" onClick={() => handleSort("minutes")}>MIN</th>
                <th className="py-2 px-2 cursor-pointer text-right" onClick={() => handleSort("goals")}>G/A</th>
                <th className="py-2 px-2 cursor-pointer" onClick={() => handleSort("contractYear")}>CONTRACT</th>
                <th className="py-2 px-2 cursor-pointer" onClick={() => handleSort("status")}>STATUS</th>
                <th className="py-2 px-2">AGENT</th>
                {hasFinanceAccess && (
                  <th className="py-2 px-2 cursor-pointer text-right" onClick={() => handleSort("annualWage")}>WAGE / YR</th>
                )}
                <th className="py-2 px-2 text-right">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)] text-[12px]">
              {mainPlayers.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]">
                  <td className="py-2 px-2">
                    <Link href={`/players/${p.id}`} className="flex items-center gap-2 hover:underline text-white font-semibold">
                      {p.photoUrl ? (
                        <img src={p.photoUrl} alt={p.name} className="w-6 h-6 rounded-full object-cover grayscale shrink-0" />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#1C1C1B] shrink-0" />
                      )}
                      <span className="truncate max-w-[170px]">{p.name}</span>
                    </Link>
                  </td>
                  <td className="py-2 px-2 font-mono text-[11px] text-[var(--text-muted)]">{p.position}</td>
                  <td className="py-2 px-2">
                    <select
                      value={p.squadRole}
                      onChange={(e) => patchPlayer({ playerId: p.id, squadRole: e.target.value })}
                      className="bg-transparent border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text)]"
                    >
                      <option value="starter">Starter</option>
                      <option value="rotation">Rotation</option>
                      <option value="prospect">Prospect</option>
                      <option value="on_loan">On loan</option>
                    </select>
                  </td>
                  <td
                    className="py-2 px-2 text-right font-num tabular-nums"
                    style={{ color: p.score != null ? scoreColor(p.score, 100) : "var(--text-dim)" }}
                  >
                    {p.score ?? "—"}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {p.minutes ? `${p.minutes.toLocaleString()}'` : "—"}
                  </td>
                  <td className="py-2 px-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    {p.goals}/{p.assists}
                  </td>
                  <td
                    className="py-2 px-2 font-mono text-[11px] tabular-nums"
                    style={{ color: p.contractExpiring ? "#D21F12" : "var(--text-muted)" }}
                  >
                    {p.contractYear || "—"}
                  </td>
                  <td className="py-2 px-2">
                    <select
                      value={p.status}
                      onChange={(e) => patchPlayer({ playerId: p.id, status: e.target.value })}
                      className="bg-transparent border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[10.5px]"
                      style={{ color: p.status === "available" ? "var(--text)" : "#D21F12" }}
                    >
                      <option value="available">Available</option>
                      <option value="injured">Injured</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </td>
                  <td className="py-2 px-2 font-mono text-[10.5px] text-[var(--text-dim)] truncate max-w-[130px]">
                    {p.agentName || "—"}
                  </td>
                  {hasFinanceAccess && (
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        defaultValue={p.annualWage ?? ""}
                        placeholder="€"
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          const next = val === "" ? null : Number(val);
                          if (next !== (p.annualWage ?? null)) {
                            patchPlayer({ playerId: p.id, annualWage: next });
                          }
                        }}
                        className="w-24 px-1.5 py-0.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-right font-mono text-[11px] text-white outline-none focus:border-[var(--paper)]"
                      />
                    </td>
                  )}
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => onMeetPlayer(p)}
                      className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text)] hover:border-[var(--paper)] cursor-pointer"
                    >
                      MEET
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ON LOAN */}
      {onLoanPlayers.length > 0 && (
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-2">
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
            ON LOAN · {onLoanPlayers.length}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {onLoanPlayers.map((p) => (
              <div key={p.id} className="border border-[var(--rule)] p-2.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <Link href={`/players/${p.id}`} className="text-white font-semibold hover:underline truncate block">
                    {p.name}
                  </Link>
                  <div className="font-mono text-[10px] text-[var(--text-dim)]">
                    {p.position} · {p.score ?? "—"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => patchPlayer({ playerId: p.id, squadRole: "starter" })}
                  className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
                >
                  RECALL
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
