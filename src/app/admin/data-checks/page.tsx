"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { bumpPlayersVersion } from "@/lib/playersList";
import type { CheckResult } from "@/lib/scoringV2/checks";

type Check = CheckResult & { compName: string | null; seasonName: string | null };
interface Data {
  settings: { on: boolean; displayMin: number };
  limits: [number, number];
  run: { at: string; weightsVersion: number; displayMin: number } | null;
  recalculating: boolean;
  checks: Check[];
}
type View = "fail" | "pass" | "all";

const mono = "font-mono text-[11.5px] uppercase tracking-[0.04em]";
const th = "whitespace-nowrap border-b border-[var(--rule-strong)] px-2.5 py-[9px] text-left font-mono text-[11px] font-normal uppercase tracking-[0.05em] text-[var(--text-muted)]";
const td = "border-b border-[var(--rule)] px-2.5 py-[11px] text-left text-[14.5px]";
const chip = (on: boolean) =>
  `rounded-[2px] border px-2.5 py-[5px] ${mono} ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`;

/** SPEC_SCORING_V2 §3.2 (mockup 28b): checks run after every data update, and what they left out of the scores. */
export default function DataChecksPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("fail");
  const [older, setOlder] = useState(false);
  const [league, setLeague] = useState("");
  const [min, setMin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () =>
    fetch("/api/admin/data-checks", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load the data checks");
        setData(j);
        setMin(String(j.settings.displayMin));
        setError(null);
      })
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  const save = async (body: { displayMin?: number; on?: boolean }) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/admin/data-checks", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not save");
      bumpPlayersVersion();
      await load();
      setMsg(j.warning || (body.displayMin != null ? "Saved. Recalculating the scores…" : "Saved."));
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const inSeason = useMemo(() => (data?.checks || []).filter((c) => older || c.current), [data, older]);
  const leagues = useMemo(() => Array.from(new Set(inSeason.map((c) => c.compName).filter((n): n is string => !!n))).sort(), [inSeason]);
  const inLeague = inSeason.filter((c) => !league || c.compName === league);
  const failing = inLeague.filter((c) => !c.pass);
  const shown = [...(view === "fail" ? failing : view === "pass" ? inLeague.filter((c) => c.pass) : inLeague)].sort(
    (a, b) => Number(a.pass) - Number(b.pass) || a.label.localeCompare(b.label) || String(a.compName).localeCompare(String(b.compName))
  );
  const minValue = Number(min);
  const minOk = !!data && Number.isInteger(minValue) && minValue >= data.limits[0] && minValue <= data.limits[1];

  return (
    <div className="space-y-[18px]">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="font-display text-[52px] font-extrabold uppercase leading-[0.9] tracking-[-0.01em] text-[var(--text)]">Data checks</h1>
        <span className={`${mono} text-[var(--text-muted)]`}>
          <Link href="/admin" className="hover:text-[var(--text)]">Administration</Link> · scoring · run after every data update
        </span>
        <span className={`${mono} ml-auto text-[var(--text-muted)]`}>
          {data?.recalculating ? "Recalculating…" : data?.run ? `Last run ${new Date(data.run.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}` : data ? "Never run" : ""}
        </span>
      </div>

      {error && <p className="text-[14px] text-[var(--alert)]">{error}</p>}
      {!data && !error && <p className={`${mono} text-[var(--text-muted)]`}>Loading…</p>}

      {data && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={chip(view === "fail")} onClick={() => setView("fail")}>Fail {failing.length}</button>
            <button type="button" className={chip(view === "pass")} onClick={() => setView("pass")}>Pass {inLeague.length - failing.length}</button>
            <button type="button" className={chip(view === "all")} onClick={() => setView("all")}>All</button>
            <select
              value={league}
              onChange={(e) => setLeague(e.target.value)}
              aria-label="League"
              className={`h-[30px] rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-2 ${mono} text-[var(--text)]`}
            >
              <option value="">All leagues</option>
              {leagues.map((l) => <option key={l}>{l}</option>)}
            </select>
            <label className={`${mono} ml-1 flex items-center gap-2 text-[var(--text-muted)]`}>
              <input type="checkbox" checked={older} onChange={(e) => setOlder(e.target.checked)} className="accent-[#EDEBE6]" />
              Past seasons
            </label>
          </div>

          <div className="overflow-x-auto rounded-[4px] border border-[var(--panel-border,#232321)] bg-[var(--panel)]">
            <table className="w-full border-collapse">
              <thead>
                <tr>{["Check", "Pos", "League", "Result", "Rule", "Status", "Action"].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {shown.map((c, i) => (
                  <tr key={i}>
                    <td className={`${td} font-semibold`}>{c.label}</td>
                    <td className={`${td} ${mono}`}>{c.pos}</td>
                    <td className={td}>{c.compName ? <>{c.compName} <span className="text-[var(--text-muted)]">{c.seasonName}</span></> : "All"}</td>
                    <td className={td}>{c.result}</td>
                    <td className={`${td} text-[var(--text-muted)]`}>{c.rule}</td>
                    <td className={td}>
                      <span
                        className="inline-flex border px-2 py-[3px] font-mono text-[11px] font-bold uppercase"
                        style={{ borderColor: c.pass ? "#6EE891" : "var(--alert)", color: c.pass ? "#6EE891" : "var(--alert)" }}
                      >
                        {c.pass ? "Pass" : "Fail"}
                      </span>
                    </td>
                    <td className={`${td} ${mono} ${c.pass ? "text-[var(--text-muted)]" : ""}`}>{c.action}</td>
                  </tr>
                ))}
                {!shown.length && (
                  <tr><td colSpan={7} className={`${td} text-[var(--text-muted)]`}>{data.run ? "Nothing here." : "The checks run with the next data update."}</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Note title="Fail → automatic action">
              the metric is excluded from the scores of that league (its weight is shared among the others) until the check passes. The profile shows “1 metric excluded · data check”.
            </Note>
            <Note title="Goals prevented">
              every league’s keepers should average close to 0. The drawer shows xGOT faced and goals conceded separately, so anyone can see where the gap comes from.
            </Note>
            <Note title="Ranges">
              Opta and Wyscout count some metrics differently, so each has its own range, set from the real medians of its leagues.
            </Note>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[4px] border border-[var(--rule-strong)] bg-[var(--panel)] p-4">
              <div className={`${mono} text-[var(--text)]`}>Minutes to show a score</div>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="number"
                  value={min}
                  min={data.limits[0]}
                  max={data.limits[1]}
                  step={10}
                  onChange={(e) => setMin(e.target.value)}
                  aria-label="Minutes to show a score"
                  aria-invalid={!minOk}
                  className={`h-[34px] w-[84px] rounded-[2px] border bg-transparent px-2.5 font-mono text-[13px] text-[var(--text)] outline-none focus:border-[var(--paper)] ${minOk ? "border-[var(--rule-strong)]" : "border-[var(--alert)]"}`}
                />
                <span className="font-mono text-[11px] text-[var(--text-muted)]">′</span>
                <button
                  type="button"
                  disabled={busy || !minOk || minValue === data.settings.displayMin}
                  onClick={() => save({ displayMin: minValue })}
                  className="h-[32px] rounded-[2px] bg-[var(--paper)] px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-[var(--ink)] hover:bg-white disabled:opacity-40"
                >
                  Save
                </button>
              </div>
              <p className="mt-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                Under it: “Not enough minutes”. From it up to 450′ she has a score and a rank with the tag Low sample, but does not set the scale.
              </p>
            </div>
            <div className="rounded-[4px] border border-[var(--rule-strong)] bg-[var(--panel)] p-4">
              <div className={`${mono} text-[var(--text)]`}>New score scale · {data.settings.on ? "On for everyone" : "Off"}</div>
              <button
                type="button"
                disabled={busy || (!data.settings.on && !data.run)}
                onClick={() => {
                  const text = data.settings.on ? "Go back to the old scores for everyone?" : "Show the new scores to everyone?";
                  if (window.confirm(text)) save({ on: !data.settings.on });
                }}
                className={`mt-2.5 h-[32px] rounded-[2px] border border-[var(--rule-strong)] px-3.5 ${mono} text-[var(--text)] hover:border-[var(--paper)] disabled:opacity-40`}
              >
                {data.settings.on ? "Turn off" : "Turn on"}
              </button>
              <p className="mt-2 text-[12.5px] leading-snug text-[var(--text-muted)]">
                Changes Player Database, profiles, clubs, The Lab and 11 Builder at once. The old scores are kept, so it can be undone.
              </p>
            </div>
          </div>
          {msg && <p className="text-[13px] text-[var(--text)]">{msg}</p>}
        </>
      )}
    </div>
  );
}

function Note({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border border-dashed border-[#5A5A57] px-3.5 py-2.5 font-mono text-[12.5px] leading-[1.55] text-[var(--text-muted)]">
      <b className="text-[var(--text)]">{title}</b>: {children}
    </div>
  );
}
