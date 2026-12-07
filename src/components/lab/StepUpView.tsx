"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlayerSearchModal } from "@/components/compare/PlayerSearchModal";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { RADAR_TEMPLATES } from "@/lib/positionRadar";
import { scoreColor } from "@/lib/scorePalette";
import { usePlayersList } from "@/lib/playersList";
import { mono } from "./controls";
import { LabPlayer, METRIC_BY_KEY, metricOf, percentiles, useLabData } from "./labData";
import { useLab, useViewState } from "./labState";

export interface Destination {
  kind: "club" | "league";
  id: string;
  label: string;
  badgeUrl?: string | null;
  leagueTier?: string | null;
  clubTier?: string | null;
}

export const destQuery = (d: Destination) => (d.kind === "club" ? `club=${encodeURIComponent(d.id)}` : `league=${encodeURIComponent(d.id)}${d.clubTier ? `&tier=${d.clubTier}` : ""}`);

const TierChip = ({ t, dark = false }: { t?: string | null; dark?: boolean }) =>
  t ? <span className={`px-1 font-mono text-[10.5px] font-bold ${dark ? "bg-[#3A3A38] text-[var(--text)]" : "bg-[var(--paper)] text-[var(--ink)]"}`}>{t}</span> : null;

/** Destination = any club, or a league + club tier (SPEC v3.8: "Use my club" is not shown for now). */
export function DestinationPicker({ data, value, onChange, compact = false }: { data: LabPlayer[]; value: Destination | null; onChange: (d: Destination) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [leagueTier, setLeagueTier] = useState<Record<string, string>>({});
  const { clubs, leagues } = useMemo(() => {
    const c = new Map<string, Destination & { n: number; comp: string }>();
    const l = new Map<string, Destination & { n: number; country: string | null }>();
    for (const p of data) {
      if (p.teamId) {
        const x = c.get(p.teamId) || { kind: "club" as const, id: p.teamId, label: p.teamName, badgeUrl: p.badgeUrl, clubTier: p.clubTier, leagueTier: p.compTier, n: 0, comp: p.compName };
        x.n++;
        c.set(p.teamId, x);
      }
      const y = l.get(p.compId) || { kind: "league" as const, id: p.compId, label: p.compName, leagueTier: p.compTier, n: 0, country: p.compCountry };
      y.n++;
      l.set(p.compId, y);
    }
    return { clubs: Array.from(c.values()).sort((a, b) => b.n - a.n), leagues: Array.from(l.values()).sort((a, b) => b.n - a.n) };
  }, [data]);
  const s = q.trim().toLowerCase();
  const fc = clubs.filter((c) => !s || `${c.label} ${c.comp}`.toLowerCase().includes(s)).slice(0, 30);
  const fl = leagues.filter((c) => !s || `${c.label} ${c.country}`.toLowerCase().includes(s)).slice(0, 12);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2.5 border-b-2 border-[var(--text-muted)] pb-1 hover:border-[var(--paper)] ${compact ? "text-[15px]" : "text-[30px] sm:text-[36px]"}`}
      >
        {value ? (
          <>
            {value.kind === "club" && <EscudoEquipo badgeUrl={value.badgeUrl} name={value.label} size={compact ? 16 : 26} />}
            <span>{value.label}</span>
            <TierChip t={value.leagueTier} />
            <TierChip t={value.clubTier} />
          </>
        ) : (
          <span className="text-[var(--text-muted)]">pick a club or league</span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-[min(460px,90vw)] border border-[var(--rule-strong)] bg-[var(--panel)] p-3 shadow-2xl">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search a club or a league…"
              className="h-9 w-full border border-[var(--rule-strong)] bg-black/40 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
            />
            <div className="mt-2 max-h-[380px] overflow-y-auto">
              <div className={`${mono} px-1 pb-1 pt-2 text-[10.5px] text-[var(--text-dim)]`}>Clubs</div>
              {fc.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onChange({ kind: "club", id: c.id, label: c.label, badgeUrl: c.badgeUrl, clubTier: c.clubTier, leagueTier: c.leagueTier });
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-1 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)]"
                >
                  <EscudoEquipo badgeUrl={c.badgeUrl} name={c.label} size={16} />
                  <span className="flex-1 truncate">{c.label}</span>
                  <span className="truncate text-[11.5px] text-[var(--text-dim)]">{c.comp}</span>
                  <TierChip t={c.clubTier} dark />
                </button>
              ))}
              <div className={`${mono} px-1 pb-1 pt-3 text-[10.5px] text-[var(--text-dim)]`}>League + club tier</div>
              {fl.map((l) => (
                <div key={l.id} className="flex items-center gap-2 px-1 py-1.5 text-[13.5px]">
                  <Bandera country={l.country} size="xs" />
                  <span className="flex-1 truncate">{l.label}</span>
                  <TierChip t={l.leagueTier} dark />
                  <span className="flex gap-0.5">
                    {["T1", "T2", "T3", "T4", "T5", "T6", "T7"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setLeagueTier({ ...leagueTier, [l.id]: t });
                          onChange({ kind: "league", id: l.id, label: l.label, leagueTier: l.leagueTier, clubTier: t });
                          setOpen(false);
                        }}
                        className="h-6 w-6 border border-[var(--rule-strong)] font-mono text-[9.5px] text-[var(--text-muted)] hover:border-[var(--paper)] hover:text-[var(--text)]"
                      >
                        {t}
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface Answer {
  destination: { label: string; leagueTier: string | null; clubTier: string | null };
  chance: number | null;
  label: string | null;
  n: number;
  success: number;
  level: "pair" | "jump" | "global";
  lowSample: boolean;
  target: { leagueTier: string | null; clubTier: string | null; age: number | null };
  cases: { id: string; playerId: string; player: string; from: string; to: string; fromTier: string; toTier: string; season: number; minutes: number | null; rating: number | null; age: number | null; status: string }[];
  why: [number | null, number | null, number][];
  betterFits: { competitionId: string; name: string; country: string | null; leagueTier: string | null; clubTier: string; chance: number }[];
  error?: string;
  pendingMigration?: boolean;
}

const KEY_ALIAS: Record<string, string> = { goal_conversion_pct: "of_conversion_pct" };
const templateKeys = (grupo?: string) => {
  const t = Object.values(RADAR_TEMPLATES).find((x) => x.grupo === grupo);
  return t ? Array.from(new Set(t.stats.map((s) => KEY_ALIAS[s.key] || s.key))).filter((k) => METRIC_BY_KEY.has(k)) : [];
};

/** Step-up (SPEC v3.8 §5d · 10h): answer, why, better fits. Nothing else on the screen. */
export function StepUpView() {
  const { tray } = useLab();
  const [s, set] = useViewState<{ player: string; dest: Destination | null }>("stepup", { player: "", dest: null });
  const { players } = usePlayersList();
  const [pick, setPick] = useState(false);
  const [ans, setAns] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCases, setShowCases] = useState(false);

  const playerId = s.player || tray[0] || "";
  const row = players.find((p) => p.id === playerId);
  const keys = useMemo(() => templateKeys(row?.grupoDemarcacion), [row?.grupoDemarcacion]);
  const { data } = useLabData(keys);
  const pcts = useMemo(() => percentiles(data, keys), [data, keys]);
  const me = data.find((p) => p.id === playerId) || null;

  useEffect(() => {
    if (!playerId || !s.dest) return;
    let alive = true;
    setBusy(true);
    setShowCases(false);
    fetch(`/api/lab/stepup?players=${encodeURIComponent(playerId)}&${destQuery(s.dest)}`)
      .then((r) => r.json())
      .then((j) => alive && setAns(j))
      .catch((e) => alive && setAns({ error: e.message } as any))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [playerId, s.dest]);

  // ── Why: at most 3 reasons in plain words ──
  const reasons = useMemo(() => {
    if (!ans || ans.chance == null || !me) return [];
    const out: { sign: "+" | "−"; text: string; w: number }[] = [];
    const rate = (xs: [number | null, number | null, number][]) => (xs.length ? xs.filter((x) => x[2]).length / xs.length : null);
    const age = me.age;
    if (age != null) {
      const band = ans.why.filter((x) => x[0] != null && Math.abs((x[0] as number) - age) <= 2);
      const rest = ans.why.filter((x) => x[0] != null && Math.abs((x[0] as number) - age) > 2);
      const a = rate(band);
      const b = rate(rest);
      if (a != null && b != null && band.length >= 5 && rest.length >= 5 && Math.abs(a - b) >= 0.08)
        out.push(
          a > b
            ? { sign: "+", text: `She is ${age} — players her age did well more often on this jump (${Math.round(a * 100)}% vs ${Math.round(b * 100)}%)`, w: Math.abs(a - b) }
            : { sign: "−", text: `At ${age}, players her age struggled more on this jump (${Math.round(a * 100)}% vs ${Math.round(b * 100)}%)`, w: Math.abs(a - b) }
        );
    }
    const last = me.last5 || [];
    if (last.length >= 3) {
      const mine = last.reduce((x, y) => x + y, 0) / last.length;
      const okR = ans.why.filter((x) => x[2] && x[1] != null).map((x) => x[1] as number).sort((x, y) => x - y);
      if (okR.length >= 5) {
        const med = okR[okR.length >> 1];
        if (mine >= med) out.push({ sign: "+", text: `Her match rating (${mine.toFixed(1)}) is at the level of players who did well on this jump`, w: 0.1 + (mine - med) / 5 });
        else if (med - mine >= 0.3) out.push({ sign: "−", text: `Her match rating (${mine.toFixed(1)}) is below most players who did well on this jump (${med.toFixed(1)})`, w: 0.1 + (med - mine) / 5 });
      }
    }
    // metrics vs players of the destination level, same position
    const dest = s.dest!;
    let peers = data.filter((p) => p.grupo === me.grupo && p.id !== me.id && (dest.kind === "club" ? p.teamId === dest.id : p.compId === dest.id && (!dest.clubTier || p.clubTier === dest.clubTier)));
    if (peers.length < 5 && dest.kind === "club") peers = data.filter((p) => p.grupo === me.grupo && p.compTier === dest.leagueTier && p.clubTier === dest.clubTier);
    if (peers.length >= 5) {
      const gaps = keys
        .map((k) => {
          const mineP = pcts.get(me.id)?.[k];
          const ps = peers.map((p) => pcts.get(p.id)?.[k]).filter((v): v is number => v != null).sort((a, b) => a - b);
          if (mineP == null || ps.length < 5) return null;
          return { k, gap: mineP - ps[ps.length >> 1] };
        })
        .filter((x): x is { k: string; gap: number } => !!x)
        .sort((a, b) => b.gap - a.gap);
      const where = `${dest.label}${dest.clubTier ? ` ${dest.clubTier}` : ""}`;
      const best = gaps[0];
      const worst = gaps[gaps.length - 1];
      if (best && best.gap >= 10) out.push({ sign: "+", text: `Her ${metricOf(best.k).short.replace(" /90", "").toLowerCase()} already matches ${where} players`, w: best.gap / 100 });
      if (worst && worst !== best && worst.gap <= -10) out.push({ sign: "−", text: `${metricOf(worst.k).short.replace(" /90", "")} is below what ${where} teams need`, w: -worst.gap / 100 });
    }
    return out.sort((a, b) => b.w - a.w).slice(0, 3);
  }, [ans, me, data, pcts, keys, s.dest]);

  const jumpText = ans
    ? [
        ans.target.clubTier && ans.destination.clubTier ? `${ans.target.clubTier} → ${ans.destination.clubTier}` : null,
        ans.target.leagueTier && ans.destination.leagueTier ? `${ans.target.leagueTier} → ${ans.destination.leagueTier}` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : "";

  return (
    <div className="space-y-4">
      <div className="pn flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-7">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className={`${mono} text-[13px] text-[var(--text-muted)]`}>Will</span>
          <button type="button" onClick={() => setPick(true)} className="border-b-2 border-[var(--text-muted)] pb-1 text-[30px] hover:border-[var(--paper)] sm:text-[36px]">
            {row ? (row.matchName as string) || row.name : <span className="text-[var(--text-muted)]">pick a player</span>}
          </button>
          <span className={`${mono} text-[13px] text-[var(--text-muted)]`}>succeed at</span>
          <DestinationPicker data={data} value={s.dest} onChange={(dest) => set({ dest })} />
          <span className="text-[24px] text-[var(--text-muted)]">?</span>
        </div>
        <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Destination: any club, or a league + tier</span>
      </div>

      {!playerId || !s.dest ? (
        <p className="py-16 text-center text-[14px] text-[var(--text-dim)]">Pick a player and a destination to see her chance.</p>
      ) : busy && !ans ? (
        <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Looking at past moves…</p>
      ) : ans?.error ? (
        <p className="py-16 text-center text-[14px] text-[var(--text-muted)]">{ans.error}</p>
      ) : ans ? (
        <div className={`grid grid-cols-1 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-4 ${busy ? "opacity-60" : ""}`}>
          <div className="pn p-6 sm:p-8">
            <div className={`${mono} text-[12px] text-[var(--text-muted)]`}>Answer</div>
            {ans.chance == null ? (
              <p className="mt-6 text-[18px] text-[var(--text-muted)]">Not enough past moves of her position to answer yet.</p>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
                  <span className="font-num text-[72px] font-black leading-none sm:text-[96px]" style={{ color: scoreColor(ans.chance, 100) }}>
                    {ans.chance}%
                  </span>
                  <span className="pb-2 font-display text-[36px] font-extrabold uppercase leading-none sm:text-[44px]">{ans.label}</span>
                  {ans.lowSample && <span className={`${mono} mb-3 border border-[var(--rule-strong)] px-2 py-1 text-[11px] text-[var(--text-muted)]`}>Low sample</span>}
                </div>
                <p className="mt-6 max-w-[720px] text-[18px] leading-snug">
                  {ans.success} of {ans.n} players with her profile who made a {ans.level === "global" ? "move in her position" : "similar jump"}
                  {jumpText && ans.level !== "global" && <span className="text-[var(--text-muted)]"> ({jumpText})</span>} did well in their first season.
                </p>
                {ans.n > 0 && (
                  <>
                    <div className="mt-6 flex flex-wrap gap-[5px]">
                      {ans.cases.slice(0, 120).map((c) => (
                        <span key={c.id} className="h-[26px] w-[22px]" style={{ background: c.status === "success" ? "var(--paper)" : "#2A2A28" }} title={`${c.player}: ${c.from} → ${c.to}`} />
                      ))}
                    </div>
                    <div className={`${mono} mt-3 flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)]`}>
                      <span className="flex gap-6">
                        <span>■ Did well · {ans.success}</span>
                        <span className="text-[var(--text-dim)]">■ Didn&apos;t · {ans.n - ans.success}</span>
                      </span>
                      <button type="button" onClick={() => setShowCases((v) => !v)} className="underline decoration-dotted hover:text-[var(--text)]">
                        {showCases ? "Hide the moves" : `See the ${ans.n} moves →`}
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>

          <div className="pn p-6 sm:p-8">
            <div className={`${mono} text-[12px] text-[var(--text-muted)]`}>Why</div>
            <div className="mt-3 divide-y divide-[var(--rule)]">
              {reasons.map((r) => (
                <div key={r.text} className="flex items-start gap-4 py-4 text-[17px] leading-snug">
                  <span className={`w-4 shrink-0 text-[22px] font-bold leading-none ${r.sign === "+" ? "text-[var(--s-80)]" : "text-[var(--alert)]"}`}>{r.sign}</span>
                  {r.text}
                </div>
              ))}
              {!reasons.length && <p className="py-4 text-[14px] text-[var(--text-dim)]">Not enough data for clear reasons.</p>}
            </div>
            {ans.betterFits?.length > 0 && (
              <>
                <div className={`${mono} mt-5 text-[11.5px] text-[var(--text-muted)]`}>Better fits for her right now</div>
                <div className="mt-2 divide-y divide-[var(--rule)]">
                  {ans.betterFits.map((f) => (
                    <button
                      key={`${f.competitionId}${f.clubTier}`}
                      type="button"
                      onClick={() => set({ dest: { kind: "league", id: f.competitionId, label: f.name, leagueTier: f.leagueTier, clubTier: f.clubTier } })}
                      className="grid w-full grid-cols-[minmax(0,1fr)_minmax(80px,1.2fr)_48px] items-center gap-4 py-2.5 text-left text-[16px] hover:bg-[#121211]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Bandera country={f.country} size="sm" />
                        <span className="truncate">{f.name}</span>
                        <TierChip t={f.clubTier} />
                      </span>
                      <span className="relative h-[10px] bg-[#1A1A19]">
                        <span className="absolute inset-y-0 left-0" style={{ width: `${f.chance}%`, background: scoreColor(f.chance, 100) }} />
                      </span>
                      <span className="text-right font-num text-[14px]" style={{ color: scoreColor(f.chance, 100) }}>
                        {f.chance}%
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {showCases && ans?.cases?.length ? (
        <div className="pn overflow-x-auto p-4">
          <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
            <thead>
              <tr className={`${mono} border-b border-[var(--rule-strong)] text-[11px] text-[var(--text-dim)]`}>
                <th className="py-2 text-left font-normal">Player</th>
                <th className="py-2 text-left font-normal">Move</th>
                <th className="py-2 text-center font-normal">Season</th>
                <th className="py-2 text-center font-normal">Age</th>
                <th className="py-2 text-center font-normal">Min.</th>
                <th className="py-2 text-center font-normal">Rating</th>
                <th className="py-2 text-right font-normal">Result</th>
              </tr>
            </thead>
            <tbody>
              {ans.cases.map((c) => (
                <tr key={c.id} className="h-10 border-b border-[var(--rule)]">
                  <td>
                    <Link href={`/players/${c.playerId}`} className="hover:underline">
                      {c.player}
                    </Link>
                  </td>
                  <td className="text-[var(--text-muted)]">
                    {c.from} <span className="text-[var(--text-dim)]">({c.fromTier || "—"})</span> → {c.to} <span className="text-[var(--text-dim)]">({c.toTier || "—"})</span>
                  </td>
                  <td className="text-center font-mono">{c.season}</td>
                  <td className="text-center font-mono">{c.age ?? "—"}</td>
                  <td className="text-center font-mono">{c.minutes ?? "—"}</td>
                  <td className="text-center font-num" style={{ color: scoreColor(c.rating, 10) }}>
                    {c.rating != null ? Number(c.rating).toFixed(2) : "—"}
                  </td>
                  <td className={`text-right ${mono} text-[11px] ${c.status === "success" ? "text-[var(--text)]" : "text-[var(--text-dim)]"}`}>{c.status === "success" ? "Did well" : "Didn't"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <p className={`${mono} text-[11px] leading-relaxed text-[var(--text-muted)]`}>
        Based on every club change detected since our data starts (national-team games are not club changes) · success = ≥ 900&apos; and avg rating ≥ 6.5 in the first season
      </p>

      <PlayerSearchModal
        isOpen={pick}
        onClose={() => setPick(false)}
        onSelectPlayer={(p: any) => {
          set({ player: p.id });
          setPick(false);
        }}
        allPlayers={players}
        alreadySelectedIds={playerId ? [playerId] : []}
      />
    </div>
  );
}
