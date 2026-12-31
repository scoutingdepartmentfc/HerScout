"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

interface ScenarioMove {
  id: string;
  type: "sign" | "release" | "renew" | "sell";
  playerId?: string;
  playerName: string;
  source?: string;
  wageDelta: number; // + or - annual wage
  feeDelta: number;  // + transfer cost, - sale income
}

function fmtEur(n: number): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(2)}m`;
  if (abs >= 1_000) return `${sign}€${Math.round(abs / 1_000)}k`;
  return `${sign}€${Math.round(abs)}`;
}

export function FinancialLabTab({ orgQuery }: { orgQuery: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);

  // Add cost line / entry
  const [addingLine, setAddingLine] = useState(false);
  const [newLineName, setNewLineName] = useState("");
  const [entryLineId, setEntryLineId] = useState<string | null>(null);
  const [entryAmount, setEntryAmount] = useState("");
  const [entryNote, setEntryNote] = useState("");

  // Add move to scenario
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveType, setMoveType] = useState<"sign" | "release" | "renew" | "sell">("sign");
  const [moveName, setMoveName] = useState("");
  const [moveWage, setMoveWage] = useState("");
  const [moveFee, setMoveFee] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/my-club/finance${orgQuery}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setData(d);
        if (d.scenarios?.length && !activeScenarioId) {
          setActiveScenarioId(d.scenarios[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [orgQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  const post = async (payload: Record<string, any>) => {
    const res = await fetch(`/api/my-club/finance${orgQuery}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const j = await res.json();
      await load();
      return j;
    }
    return null;
  };

  const scenarios: any[] = data?.scenarios || [];
  const activeScenario = scenarios.find((s) => s.id === activeScenarioId) || scenarios[0] || null;
  const moves: ScenarioMove[] = Array.isArray(activeScenario?.moves) ? activeScenario.moves : [];

  const scenarioTotals = useMemo(() => {
    const b = data?.budget;
    if (!b) return null;
    const calc = (scMoves: ScenarioMove[]) => {
      const wageDelta = scMoves.reduce((s, m) => s + Number(m.wageDelta || 0), 0);
      const feeDelta = scMoves.reduce((s, m) => s + Number(m.feeDelta || 0), 0);
      const wagesAfter = b.playerWagesUsed + wageDelta;
      const transfersAfter = b.transfersUsed + feeDelta;
      const wholeLeft = b.totalBudget - (wagesAfter + transfersAfter + b.otherUsedTotal);
      return {
        wagesAfter,
        wagesOver: wagesAfter - b.playerWagesBudget,
        transfersAfter,
        transfersOver: transfersAfter - b.transfersBudget,
        wholeLeft,
      };
    };
    return {
      active: calc(moves),
      all: scenarios.map((sc) => ({ id: sc.id, name: sc.name, ...calc(sc.moves || []) })),
    };
  }, [data, moves, scenarios]);

  const addMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScenario || !moveName.trim()) return;
    const w = Number(moveWage || 0);
    const f = Number(moveFee || 0);
    const wageDelta = moveType === "release" || moveType === "sell" ? -Math.abs(w) : w;
    const feeDelta = moveType === "sell" ? -Math.abs(f) : moveType === "sign" ? Math.abs(f) : 0;
    const nextMoves: ScenarioMove[] = [
      ...moves,
      {
        id: `${Date.now()}`,
        type: moveType,
        playerName: moveName.trim(),
        wageDelta,
        feeDelta,
      },
    ];
    await post({ action: "saveScenario", id: activeScenario.id, name: activeScenario.name, moves: nextMoves });
    setMoveOpen(false);
    setMoveName("");
    setMoveWage("");
    setMoveFee("");
  };

  if (loading) {
    return <div className="font-mono text-[11px] uppercase text-[var(--text-dim)] py-6">LOADING FINANCIAL LAB...</div>;
  }
  if (!data) return null;

  const b = data.budget;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-4 items-start">
      {/* LEFT: YOUR BUDGET */}
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold uppercase text-white">YOUR BUDGET</h2>
          <span className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">ONLY YOUR CLUB SEES THIS</span>
        </div>

        <div className="space-y-1">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">TOTAL BUDGET (€)</div>
          <input
            type="number"
            min={0}
            step={10000}
            defaultValue={b.totalBudget}
            onBlur={(e) => post({ action: "updateBudget", totalBudget: Number(e.target.value || 0) })}
            className="w-full px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] font-num text-2xl text-white outline-none focus:border-[var(--paper)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">PLAYER WAGES (€)</div>
            <input
              type="number"
              min={0}
              step={10000}
              defaultValue={b.playerWagesBudget}
              onBlur={(e) => post({ action: "updateBudget", playerWagesBudget: Number(e.target.value || 0) })}
              className="w-full px-3 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-num text-lg text-white outline-none focus:border-[var(--paper)]"
            />
          </div>
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">TRANSFERS (€)</div>
            <input
              type="number"
              min={0}
              step={10000}
              defaultValue={b.transfersBudget}
              onBlur={(e) => post({ action: "updateBudget", transfersBudget: Number(e.target.value || 0) })}
              className="w-full px-3 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-num text-lg text-white outline-none focus:border-[var(--paper)]"
            />
          </div>
        </div>

        {/* OTHER COSTS */}
        <div className="space-y-2 pt-2 border-t border-[var(--rule)]">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">OTHER COSTS</div>
          <div className="divide-y divide-[var(--rule)]">
            {(data.lines || []).map((l: any) => {
              const over = l.budget_amount > 0 && l.used_amount > l.budget_amount;
              return (
                <div key={l.id} className="py-1.5 space-y-1">
                  <div className="grid grid-cols-[1fr_95px_120px_auto] items-center gap-2 text-[11.5px]">
                    <span className="text-white truncate">{l.name}</span>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      defaultValue={l.budget_amount}
                      onBlur={(e) => post({ action: "updateLine", id: l.id, budgetAmount: Number(e.target.value || 0) })}
                      className="px-1.5 py-0.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white text-right outline-none"
                    />
                    <span
                      className="font-mono text-[10px] uppercase text-right tabular-nums"
                      style={{ color: over ? "#D21F12" : "var(--text-dim)" }}
                    >
                      USED {fmtEur(l.used_amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEntryLineId(entryLineId === l.id ? null : l.id)}
                      className="font-mono text-[10px] text-[var(--text-dim)] hover:text-white cursor-pointer"
                      title="Add manual cost entry"
                    >
                      +
                    </button>
                  </div>
                  {entryLineId === l.id && (
                    <div className="flex gap-1.5 pt-1">
                      <input
                        type="number"
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        placeholder="Amount €"
                        className="w-24 px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] text-white"
                      />
                      <input
                        value={entryNote}
                        onChange={(e) => setEntryNote(e.target.value)}
                        placeholder="Note"
                        className="flex-1 px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] text-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await post({ action: "addEntry", lineId: l.id, amount: Number(entryAmount || 0), note: entryNote });
                          setEntryLineId(null);
                          setEntryAmount("");
                          setEntryNote("");
                        }}
                        className="px-2 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase"
                      >
                        ADD
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {addingLine ? (
            <div className="flex gap-2 pt-1">
              <input
                value={newLineName}
                onChange={(e) => setNewLineName(e.target.value)}
                placeholder="Cost line name..."
                className="flex-1 px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  if (newLineName.trim()) {
                    await post({ action: "addLine", name: newLineName.trim() });
                    setNewLineName("");
                    setAddingLine(false);
                  }
                }}
                className="px-2.5 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase"
              >
                SAVE
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingLine(true)}
              className="font-mono text-[10px] uppercase text-[var(--text-dim)] hover:text-white cursor-pointer"
            >
              + ADD A COST LINE
            </button>
          )}
        </div>

        {/* Bars */}
        <div className="space-y-3 pt-2 border-t border-[var(--rule)]">
          {[
            { label: "PLAYER WAGES USED", used: b.playerWagesUsed, max: b.playerWagesBudget },
            { label: "TRANSFERS USED", used: b.transfersUsed, max: b.transfersBudget },
          ].map((bar) => {
            const over = bar.max > 0 && bar.used > bar.max;
            const pct = bar.max > 0 ? Math.min(100, Math.round((bar.used / bar.max) * 100)) : 0;
            return (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between font-mono text-[10px] uppercase">
                  <span className="text-[var(--text-dim)]">{bar.label}</span>
                  <span style={{ color: over ? "#D21F12" : "var(--text)" }}>
                    {fmtEur(bar.used)} OF {fmtEur(bar.max)}
                  </span>
                </div>
                <div className="h-2 bg-[#0C0C0C] overflow-hidden">
                  <div className="h-full" style={{ width: `${pct}%`, backgroundColor: over ? "#D21F12" : "var(--paper)" }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between font-mono text-[10px] uppercase">
          <span className="text-[var(--text-dim)]">CONTRACTS ENDING JUNE</span>
          <span className="font-num text-base" style={{ color: b.contractsEndingCount > 0 ? "#D21F12" : "var(--text)" }}>
            {b.contractsEndingCount} · {fmtEur(b.contractsEndingWages)}/YR
          </span>
        </div>
      </div>

      {/* RIGHT: PLAY WITH IT · SCENARIOS */}
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-extrabold uppercase text-white">
            PLAY WITH IT · {activeScenario?.name || "SCENARIO A"}
          </h2>
          <div className="flex items-center gap-1">
            {scenarios.map((sc) => {
              const on = sc.id === activeScenario?.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setActiveScenarioId(sc.id)}
                  className={`px-2 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    on ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {sc.name.replace(/^Scenario\s+/i, "")}
                </button>
              );
            })}
            <button
              type="button"
              onClick={async () => {
                const nextLetter = String.fromCharCode(65 + scenarios.length);
                const res = await post({ action: "saveScenario", name: `Scenario ${nextLetter}`, moves: [] });
                if (res?.scenario?.id) setActiveScenarioId(res.scenario.id);
              }}
              className="px-2 py-1 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
            >
              + NEW
            </button>
          </div>
        </div>

        <div className="divide-y divide-[var(--rule)] border-t border-b border-[var(--rule)]">
          <div className="py-1.5 grid grid-cols-[72px_1fr_90px_90px_28px] font-mono text-[9px] uppercase text-[var(--text-dim)]">
            <span>MOVE</span>
            <span>PLAYER</span>
            <span className="text-right">WAGE / YR</span>
            <span className="text-right">FEE</span>
            <span />
          </div>
          {moves.length === 0 ? (
            <div className="py-6 text-center font-mono text-[11px] text-[var(--text-dim)]">
              No moves yet. Add sign, release, renew or sell moves below.
            </div>
          ) : (
            moves.map((m) => (
              <div key={m.id} className="py-2 grid grid-cols-[72px_1fr_90px_90px_28px] items-center text-[12px]">
                <span className="px-1.5 py-0.5 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text-muted)] w-fit">
                  {m.type}
                </span>
                <span className="text-white font-semibold truncate">{m.playerName}</span>
                <span className="font-mono text-[11px] text-right tabular-nums text-[var(--text)]">
                  {m.wageDelta >= 0 ? `+${fmtEur(m.wageDelta)}` : fmtEur(m.wageDelta)}
                </span>
                <span className="font-mono text-[11px] text-right tabular-nums text-[var(--text-muted)]">
                  {m.feeDelta ? fmtEur(m.feeDelta) : "—"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    activeScenario &&
                    post({
                      action: "saveScenario",
                      id: activeScenario.id,
                      name: activeScenario.name,
                      moves: moves.filter((x) => x.id !== m.id),
                    })
                  }
                  className="text-right font-mono text-xs text-[var(--text-dim)] hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>

        {moveOpen ? (
          <form onSubmit={addMove} className="border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 space-y-2.5">
            <div className="flex flex-wrap gap-1">
              {(["sign", "release", "renew", "sell"] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setMoveType(tp)}
                  className={`px-2 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    moveType === tp ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {tp}
                </button>
              ))}
            </div>

            {moveType === "sign" && data.watchlistCandidates?.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const pl = data.watchlistCandidates.find((x: any) => x.id === e.target.value);
                  if (pl) {
                    setMoveName(pl.name);
                    if (pl.marketValue) setMoveFee(String(pl.marketValue));
                  }
                }}
                className="w-full px-2 py-1 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[10.5px] text-white"
              >
                <option value="">Pick from Watchlist (optional)...</option>
                {data.watchlistCandidates.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}

            {(moveType === "release" || moveType === "renew" || moveType === "sell") && data.rosterForSim?.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const pl = data.rosterForSim.find((x: any) => x.id === e.target.value);
                  if (pl) {
                    setMoveName(pl.name);
                    if (pl.annualWage) setMoveWage(String(pl.annualWage));
                  }
                }}
                className="w-full px-2 py-1 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[10.5px] text-white"
              >
                <option value="">Pick from Roster...</option>
                {data.rosterForSim.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input required value={moveName} onChange={(e) => setMoveName(e.target.value)} placeholder="Player name" className="px-2 py-1 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="number" value={moveWage} onChange={(e) => setMoveWage(e.target.value)} placeholder="Wage €/yr" className="px-2 py-1 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="number" value={moveFee} onChange={(e) => setMoveFee(e.target.value)} placeholder="Fee €" className="px-2 py-1 bg-[var(--panel)] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setMoveOpen(false)} className="px-2 py-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">CANCEL</button>
              <button type="submit" className="px-3 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase">ADD MOVE</button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setMoveOpen(true)}
            className="font-mono text-[10px] uppercase text-[var(--text-dim)] hover:text-white cursor-pointer"
          >
            + ADD A MOVE · SIGN FROM WATCHLIST / RELEASE / RENEW / SELL
          </button>
        )}

        {scenarioTotals && (
          <div className="grid grid-cols-3 gap-4 pt-3 border-t border-[var(--rule)]">
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">PLAYER WAGES AFTER</div>
              <div
                className="font-num text-2xl"
                style={{ color: scenarioTotals.active.wagesOver > 0 ? "#D21F12" : "var(--text)" }}
              >
                {fmtEur(scenarioTotals.active.wagesAfter)}
              </div>
              {scenarioTotals.active.wagesOver > 0 && (
                <div className="font-mono text-[9px] uppercase text-[#D21F12]">
                  {fmtEur(scenarioTotals.active.wagesOver)} OVER
                </div>
              )}
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">TRANSFERS AFTER</div>
              <div
                className="font-num text-2xl"
                style={{ color: scenarioTotals.active.transfersOver > 0 ? "#D21F12" : "var(--text)" }}
              >
                {fmtEur(scenarioTotals.active.transfersAfter)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase text-[var(--text-dim)]">LEFT · WHOLE BUDGET</div>
              <div
                className="font-num text-2xl"
                style={{ color: scenarioTotals.active.wholeLeft < 0 ? "#D21F12" : "var(--text)" }}
              >
                {fmtEur(scenarioTotals.active.wholeLeft)}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => setCompareOpen((v) => !v)}
            className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text)] hover:border-[var(--paper)] cursor-pointer"
          >
            {compareOpen ? "HIDE COMPARISON" : "COMPARE SCENARIOS"}
          </button>
          <span className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
            SCENARIOS NEVER CHANGE REAL DATA
          </span>
        </div>

        {compareOpen && scenarioTotals && (
          <div className="border border-[var(--panel-border)] bg-[#0C0C0C] p-3 space-y-2">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">SIDE-BY-SIDE COMPARISON</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {scenarioTotals.all.map((sc) => (
                <div key={sc.id} className="border border-[var(--rule)] p-2.5 space-y-1 text-[11px] font-mono">
                  <div className="text-white font-bold uppercase">{sc.name}</div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-dim)]">Wages after</span>
                    <span style={{ color: sc.wagesOver > 0 ? "#D21F12" : "var(--text)" }}>{fmtEur(sc.wagesAfter)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-dim)]">Transfers after</span>
                    <span>{fmtEur(sc.transfersAfter)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-dim)]">Whole budget left</span>
                    <span style={{ color: sc.wholeLeft < 0 ? "#D21F12" : "var(--text)" }}>{fmtEur(sc.wholeLeft)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
