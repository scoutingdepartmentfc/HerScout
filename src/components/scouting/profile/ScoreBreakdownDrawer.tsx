"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { ModalPortal } from "./ModalPortal";
import { scoreColor } from "@/lib/scorePalette";
import { LOW_END_SCORE, finalScore, lowEndOf, type Scale } from "@/lib/scoringV2/scale";
import { shortSeason } from "@/lib/currentSeason";
import { EXCLUDED_TEXT } from "@/lib/scoringV2/missing";
import { topShare, type BreakdownMetric, type ScoreBreakdown } from "@/lib/scoringV2/breakdown";

const n1 = (v: number) => v.toFixed(1);
const pctText = (v: number) => `${Number.isInteger(Math.round(v * 10) / 10) ? Math.round(v) : n1(v)}%`;
const valueText = (v: number | null, isPct: boolean) => (v == null ? "—" : isPct ? `${Math.round(v)}%` : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

/** The final step with her numbers: P95 → 90, the best of the group → 100, under 10 in proportion to her average. */
function formula(c: number, s: Scale): string {
  if (s.T == null) return `100 × (${n1(c)} − ${n1(s.L)}) / (${n1(s.H)} − ${n1(s.L)})`;
  if (c >= s.T - 1e-9) return "best of the group";
  if (c > s.H) return `90 + 10 × (${n1(c)} − ${n1(s.H)}) / (${n1(s.T)} − ${n1(s.H)})`;
  if (c < lowEndOf(s)) return `${LOW_END_SCORE} × ${n1(c)} / ${n1(lowEndOf(s))}`;
  return `90 × (${n1(c)} − ${n1(s.L)}) / (${n1(s.H)} − ${n1(s.L)})`;
}

/** "Raw 40 % · adjusted 52 %" only when the small-sample adjustment moves the value on screen. */
const adjustedText = (m: BreakdownMetric) => {
  const a = valueText(m.raw, m.isPct);
  const b = valueText(m.adj, m.isPct);
  return m.raw != null && m.adj != null && a !== b ? `Raw ${a} · adjusted ${b}` : null;
};

function Step({ n, last = false, children }: { n: number; last?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid grid-cols-[30px_1fr] gap-3 sm:gap-4 py-3.5 ${last ? "" : "border-b border-[var(--rule)]"}`}>
      <span className="w-[30px] h-[30px] border border-[var(--rule-strong)] flex items-center justify-center font-num text-[13px] font-bold">{n}</span>
      <div className="min-w-0 text-[13.5px] leading-snug pt-1">{children}</div>
    </div>
  );
}

const Chip = ({ alert = false, title, children }: { alert?: boolean; title?: string; children: React.ReactNode }) => (
  <span
    title={title}
    className={`border px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.04em] ${
      alert ? "border-[var(--alert)] text-[var(--alert)]" : "border-[var(--rule-strong)] text-[var(--text-muted)]"
    }`}
  >
    {children}
  </span>
);

const Score = ({ v }: { v: number | null }) => (
  <b className="font-num text-[22px]" style={{ color: v == null ? "var(--text-dim)" : scoreColor(v, 100) }}>
    {v ?? "—"}
  </b>
);

/** Scoring v2 §4 (mockup 28a): how her score is built, with the numbers it was really worked out from. */
export function ScoreBreakdownDrawer({ playerName, b, onClose }: { playerName: string; b: ScoreBreakdown; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const excluded = b.metrics.filter((m) => m.excluded);
  const byCheck = excluded.filter((m) => m.excluded === "check" || m.excluded === "not_available");
  const group = b.widened || b.position;
  const league = b.league || "her league";
  const season = shortSeason(b.season);
  const { scale } = b;
  const noScore = b.few || b.score == null;

  // Strip: from the lowest to the highest average, hers included, with some air on both sides
  const marks = [...b.strip, ...(b.c == null ? [] : [b.c]), ...(scale ? [scale.L, scale.H, ...(scale.T != null ? [scale.T] : [])] : [])];
  const lo = Math.min(...marks);
  const hi = Math.max(...marks);
  const x = (v: number) => (hi - lo < 1e-9 ? 50 : 4 + (92 * (v - lo)) / (hi - lo));
  const top = topShare(b.world.rank, b.world.total);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/75 flex justify-end" onClick={onClose}>
        <div
          role="dialog"
          aria-label="How this score is built"
          className="w-full max-w-[1080px] h-full bg-[var(--bg)] border-l border-[var(--rule-strong)] flex flex-col shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 p-5 pb-4 border-b border-[var(--rule-strong)]">
            <div className="min-w-0">
              <div className="font-display text-[30px] font-extrabold uppercase leading-none text-[var(--text)] truncate">{playerName}</div>
              <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] mt-2">
                {[b.position, b.team, b.league, season].filter(Boolean).join(" · ")}
              </div>
            </div>
            <div className="flex items-start gap-3 sm:gap-6 shrink-0">
              {(
                [
                  ["League", b.score],
                  ["World", b.world.score],
                ] as const
              ).map(([label, v]) => (
                <div key={label} className="text-center">
                  <div className="font-num text-[32px] sm:text-[44px] leading-none tabular-nums" style={{ color: v == null || b.incomplete ? "var(--text-dim)" : scoreColor(v, 100) }}>
                    {v ?? "—"}
                  </div>
                  <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)] mt-1">
                    {label} · {b.position}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-[2px] border border-[var(--rule-strong)] hover:border-[var(--text-dim)] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 sm:p-5 grid gap-4 grid-cols-1 lg:grid-cols-[1.35fr_1fr] items-start">
            {/* League */}
            <section className="border border-[var(--rule-strong)] p-3 sm:p-5 min-w-0">
              <div className="flex justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.04em]">
                <span>How this score is built · League</span>
                {b.recalculating && <span className="text-[var(--text-muted)]">Recalculating…</span>}
              </div>
              <Step n={1} last>
                <b>Metric scores</b>{" "}
                <span className="text-[var(--text-muted)]">
                  · each metric 0–100 vs {group} in {league} (P5 = 0, P95 = 100)
                </span>
              </Step>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-[var(--text-muted)] border-y border-[var(--rule-strong)]">
                      <th className="py-2 pr-2 text-left font-normal">Metric</th>
                      <th className="py-2 px-1 sm:px-2 text-right font-normal">Value</th>
                      <th className="py-2 px-1 sm:px-2 text-right font-normal">Score</th>
                      <th className="py-2 px-1 sm:px-2 text-right font-normal">Weight</th>
                      <th className="py-2 pl-2 text-right font-normal">Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.metrics.map((m) => (
                      <tr key={m.key} className="border-b border-[var(--rule)]">
                        <td className={`py-2 pr-2 ${m.score == null ? "text-[var(--text-dim)]" : ""}`}>
                          {m.label}
                          {adjustedText(m) && <div className="font-mono text-[10px] text-[var(--text-muted)] mt-0.5">{adjustedText(m)}</div>}
                          {m.parts && (
                            <div className="font-mono text-[10px] text-[var(--text-muted)] mt-0.5">
                              xGOT faced {m.parts.xgot.toFixed(2)} · Goals conceded {m.parts.goals.toFixed(2)}
                            </div>
                          )}
                        </td>
                        <td className={`py-2 px-1 sm:px-2 text-right font-num tabular-nums ${m.score == null ? "text-[var(--text-dim)]" : ""}`}>{valueText(m.raw, m.isPct)}</td>
                        <td className="py-2 px-1 sm:px-2 text-right">
                          {m.score == null ? (
                            <span className="font-mono text-[10.5px] uppercase text-[var(--alert)]" title={m.excluded ? EXCLUDED_TEXT[m.excluded] : undefined}>
                              Excluded
                            </span>
                          ) : (
                            <b className="font-num" style={{ color: scoreColor(m.score, 100) }}>{m.score}</b>
                          )}
                        </td>
                        <td className="py-2 px-1 sm:px-2 text-right font-mono text-[12px]">
                          {m.effective == null ? <s className="text-[var(--text-dim)]">{pctText(m.weight)}</s> : pctText(m.effective)}
                        </td>
                        <td className="py-2 pl-2 text-right font-num tabular-nums">{m.points == null ? "—" : n1(m.points)}</td>
                      </tr>
                    ))}
                    {b.bonus > 0 && (
                      <tr className="border-b border-[var(--rule)]">
                        <td className="py-2 pr-2" colSpan={4}>
                          Goal bonus <span className="text-[var(--text-muted)]">· top 25 % in NP goals and NP xG /90</span>
                        </td>
                        <td className="py-2 pl-2 text-right font-num tabular-nums">+{n1(b.bonus)}</td>
                      </tr>
                    )}
                    <tr>
                      <td className="py-2.5 pr-2 font-bold" colSpan={3}>
                        Weighted average{b.bonus > 0 ? " + bonus" : ""}
                      </td>
                      <td className="py-2.5 px-1 sm:px-2 text-right font-mono text-[12px]">{b.c == null ? "—" : "100%"}</td>
                      <td className="py-2.5 pl-2 text-right font-num font-bold text-[18px] tabular-nums">{b.c == null ? "—" : n1(b.c)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {excluded.length > 0 && (
                <div className="text-[12px] text-[var(--text-muted)] mt-1 space-y-0.5">
                  {excluded.map((m) => (
                    <p key={m.key}>
                      {m.label} excluded: {m.reason}.
                    </p>
                  ))}
                  <p>The weight of what is excluded is shared out among the other metrics.</p>
                </div>
              )}

              <div className="mt-2 border-t border-[var(--rule)]">
                <Step n={2}>
                  <b>Scale the average inside her group</b>{" "}
                  <span className="text-[var(--text-muted)]">
                    · {b.widened ? group : `all ${group}`} in {league} ≥ {b.refMin}′ ({b.strip.length} players){b.sourceLabel ? ` · scale: ${b.sourceLabel}` : ""}
                  </span>
                  {scale && (
                    <div className="mt-3">
                      <div className="relative h-[46px] border border-[var(--rule-strong)]">
                        {[scale.L, scale.H, ...(scale.T != null ? [scale.T] : [])].map((v) => (
                          <div key={v} className="absolute top-0 bottom-0 border-l border-dashed border-[#5A5A57]" style={{ left: `${x(v)}%` }} />
                        ))}
                        {b.strip.map((v, i) => (
                          <i key={i} className="absolute top-1/2 w-2 h-2 -ml-1 -mt-1 rounded-full bg-[#686864]" style={{ left: `${x(v)}%` }} title={n1(v)} />
                        ))}
                        {b.c != null && (
                          <i
                            className="absolute top-1/2 w-4 h-4 -ml-2 -mt-2 rounded-full bg-[var(--paper)] border-2 border-[var(--bg)]"
                            style={{ left: `${x(b.c)}%` }}
                            title={`${playerName}: ${n1(b.c)}`}
                          />
                        )}
                      </div>
                      <div className="flex justify-between font-mono text-[10px] text-[var(--text-muted)] mt-1.5">
                        <span>P5 · {n1(scale.L)} → {finalScore(scale.L, scale)}</span>
                        <span>P95 · {n1(scale.H)} → {scale.T != null ? 90 : 100}</span>
                        {scale.T != null && <span>Best · {n1(scale.T)} → 100</span>}
                      </div>
                    </div>
                  )}
                </Step>
                <Step n={3} last>
                  <b>League score</b>{" "}
                  {noScore || !scale || b.c == null ? (
                    <span className="text-[var(--text-muted)]">
                      — · {b.few ? `Not enough minutes: ${b.minutes}′ of ${b.displayMin}′` : "Not enough metrics with data"}
                    </span>
                  ) : (
                    <>
                      <span className="text-[var(--text-muted)]">
                        = {formula(b.c, scale)} ={" "}
                      </span>
                      <Score v={b.score} />{" "}
                      <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                        · rank #{b.rank ?? "—"} / {b.total}
                        {b.low ? " · low sample" : ""}
                      </span>
                      {b.c < (scale.T == null ? scale.L : lowEndOf(scale)) && (
                        <div className="text-[12px] text-[var(--text-muted)] mt-1">
                          {scale.T == null
                            ? "Under the P5 of her group: the score stops at 0."
                            : `Low end of her group: under ${LOW_END_SCORE} the score goes down in proportion to her average.`}
                        </div>
                      )}
                    </>
                  )}
                </Step>
              </div>
            </section>

            <div className="flex flex-col gap-4 min-w-0">
              {/* World */}
              <section className="border border-[var(--rule-strong)] p-3 sm:p-5">
                <div className="font-mono text-[11px] uppercase tracking-[0.04em]">World</div>
                <Step n={1}>
                  <b>Adjust her real values</b> by league level{" "}
                  <span className="text-[var(--text-muted)]">
                    ({league} ×{b.coef.toFixed(2)}
                    {Math.abs(b.coef - 1) < 0.005 ? " → unchanged" : ""})
                  </span>
                  , after putting every league on one common scale.
                </Step>
                <Step n={2}>
                  <b>Same 3 steps</b> vs all {b.position} worldwide{" "}
                  <span className="text-[var(--text-muted)]">
                    ({b.world.n.toLocaleString("en-GB")} players, {/^\d{4}$/.test(b.world.season) ? `${b.world.season} and ${b.world.season}/${String(Number(b.world.season) + 1).slice(2)} seasons` : b.world.season})
                  </span>
                </Step>
                <Step n={3} last>
                  <b>World score</b> <Score v={b.world.score} />{" "}
                  {top != null && <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">· top {top} %</span>}
                  {b.world.score != null && b.world.scale && b.world.c != null && (
                    <div className="text-[12px] text-[var(--text-muted)] mt-1">
                      {formula(b.world.c, b.world.scale)}
                    </div>
                  )}
                </Step>
              </section>

              {/* Flags */}
              <section className="border border-[var(--rule-strong)] p-3 sm:p-5">
                <div className="font-mono text-[11px] uppercase tracking-[0.04em] mb-3">Flags</div>
                <div className="flex flex-wrap gap-2">
                  {byCheck.length > 0 && (
                    <Chip alert title={byCheck.map((m) => `${m.label}: ${m.reason}`).join(" · ")}>
                      {byCheck.length} metric{byCheck.length > 1 ? "s" : ""} excluded · data check
                    </Chip>
                  )}
                  {b.incomplete && <Chip alert>Incomplete data</Chip>}
                  {b.few ? <Chip>Not enough minutes · {b.minutes}′</Chip> : b.low ? <Chip>Low sample · {b.minutes}′</Chip> : <Chip>Sample {b.minutes}′ · OK</Chip>}
                  <Link href="/admin#rating-weights" className="hover:[&>span]:border-[var(--text-dim)] hover:[&>span]:text-[var(--text)]">
                    <Chip>{b.customWeights ? "Custom weights · only you" : `Weights · ${b.position} (Administration)`}</Chip>
                  </Link>
                  <Chip>{b.provider === "opta" ? "Opta" : "Wyscout"} data</Chip>
                </div>
                <p className="text-[12px] text-[var(--text-muted)] mt-3">
                  {noScore ? "Data" : "Score"} from {[b.league, b.season].filter(Boolean).join(" ")}
                  {b.team ? ` · ${b.team}` : ""}.{b.low && !b.few ? ` Under ${b.refMin}′ she is scored but does not set the scale.` : ""}
                </p>
              </section>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
