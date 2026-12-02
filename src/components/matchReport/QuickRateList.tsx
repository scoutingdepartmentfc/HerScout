"use client";

import React, { useEffect, useState } from "react";
import { snapMatchRating } from "@/lib/matchReportLogic";
import { scoreColor } from "@/lib/scorePalette";
import { RatingBar, Stars } from "./controls";
import { rowStatus, type Draft, type MatchContext, type Participant, type Tri } from "./types";

export type ListFilter = "all" | "targets" | "not_rated";

/** Text input that accepts "7.5", "7,5" or "75" (→ 7.5); commits on blur/Enter, snaps to .5 */
function RatingInput({ value, onCommit }: { value: number | null; onCommit: (v: number | null) => void }) {
  const [text, setText] = useState(value != null ? value.toFixed(1) : "");
  useEffect(() => setText(value != null ? value.toFixed(1) : ""), [value]);
  const commit = () => {
    const t = text.trim().replace(",", ".");
    if (!t) return onCommit(null);
    let n = Number(t);
    if (!Number.isFinite(n)) return setText(value != null ? value.toFixed(1) : "");
    if (n > 10 && n <= 100 && /^\d{2,3}$/.test(t)) n = n / 10;
    const v = snapMatchRating(n);
    onCommit(v);
    setText(v.toFixed(1));
  };
  return (
    <input
      value={text}
      inputMode="decimal"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => e.stopPropagation()}
      data-rating-input
      placeholder="—"
      className="w-10 bg-transparent px-1 py-0.5 text-center font-mono text-[12px] font-bold tabular-nums outline-none focus:bg-[#1C1C1B]"
      style={{ color: value != null ? scoreColor(value, 10) : "var(--text-dim)" }}
    />
  );
}

const STATUS_LABEL: Record<string, string> = {
  to_rate: "TO RATE",
  rated: "✓ RATED",
  published: "✓ PUBLISHED",
  editing: "EDITING",
};

function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return name;
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

export function QuickRateList({
  ctx,
  drafts,
  onChange,
  onOpen,
  filter,
  selectedId,
}: {
  ctx: MatchContext;
  drafts: Record<string, Draft>;
  onChange: (playerId: string, patch: Partial<Draft>) => void;
  onOpen: (playerId: string) => void;
  filter: ListFilter;
  selectedId: string | null;
}) {
  const visible = (p: Participant) => {
    if (filter === "targets") return p.watchlist;
    if (filter === "not_rated") return !p.report && drafts[p.id]?.matchRating == null;
    return true;
  };

  const cycleVsLast = (p: Participant, d: Draft | undefined) => {
    const cur = d?.vsLast.overall;
    const nextVal: Tri | undefined = cur === undefined ? 1 : cur === 1 ? 0 : cur === 0 ? -1 : undefined;
    const next = { ...(d?.vsLast || {}) };
    if (nextVal === undefined) delete next.overall;
    else next.overall = nextVal;
    onChange(p.id, { vsLast: next });
  };

  const teamRows = (side: "home" | "away") => {
    const t = side === "home" ? ctx.match.home : ctx.match.away;
    const ps = ctx.players.filter((p) => p.side === side && visible(p));
    if (!ps.length) return null;
    const first = ps.find((p) => p.starter) || ps[0];
    const d0 = drafts[first.id];
    const sysStart = d0?.systemStart || t.formation;
    const sysEnd = d0?.systemEnd;

    return (
      <React.Fragment key={side}>
        <tr>
          <td
            colSpan={11}
            className="px-4 py-2.5 border-b border-[var(--rule)] font-mono text-[10.5px] text-[var(--text-muted)] bg-[#0E0E0D]"
          >
            {t.name} · {t.tier || "T?"} · {sysStart || "—"}
            {sysEnd && sysEnd !== sysStart ? ` → ${sysEnd}` : ""}
          </td>
        </tr>
        {ps.map((p) => {
          const d = drafts[p.id];
          const status = rowStatus(p, d, p.id === selectedId);
          const goals = p.events.filter((e) => e.type === "goal").length;
          const assists = p.eventing?.assists || 0;
          const yellows = p.events.filter((e) => e.type === "yellow").length;
          const reds = p.events.filter((e) => e.type === "red").length;

          const eventParts: string[] = [];
          if (goals > 0) eventParts.push(`G ${goals}`);
          if (assists > 0) eventParts.push(`A ${assists}`);
          if (yellows > 0) eventParts.push(yellows > 1 ? `YC ${yellows}` : "YC");
          if (reds > 0) eventParts.push("RC");

          const vsVal = d?.vsLast.overall;

          return (
            <tr
              key={p.id}
              onClick={() => p.inDatabase && onOpen(p.id)}
              className={`border-b border-[var(--rule)] text-[12.5px] transition-colors ${
                p.inDatabase ? "cursor-pointer hover:bg-[var(--hi)]/60" : "opacity-40"
              } ${status === "editing" ? "bg-[var(--hi)]/40" : ""}`}
            >
              {/* # */}
              <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-dim)] tabular-nums">
                {p.shirt ?? "—"}
              </td>

              {/* PLAYER */}
              <td className="px-2 py-3 font-semibold text-[var(--text)] whitespace-nowrap">
                {shortName(p.name)}
                {p.watchlist && <span className="ml-1.5 text-[var(--text)]">★</span>}
                {!p.inDatabase && (
                  <span className="ml-2 font-mono text-[9.5px] font-normal uppercase text-[var(--text-dim)]">
                    NOT IN DB
                  </span>
                )}
              </td>

              {/* POS */}
              <td className="px-2 py-3 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                {d?.positionStart || p.positionStart || "—"}
                {d?.positionEnd && d.positionEnd !== d.positionStart ? `→${d.positionEnd}` : ""}
              </td>

              {/* MIN */}
              <td className="px-2 py-3 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                {p.minutes != null ? `${p.minutes}'` : "—"}
              </td>

              {/* EVENTS */}
              <td className="px-2 py-3 font-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                {eventParts.length ? eventParts.join(" · ") : ""}
              </td>

              {/* OPTA */}
              <td
                className="px-2 py-3 font-mono text-[11.5px] font-bold tabular-nums"
                style={{ color: p.optaRating != null ? scoreColor(p.optaRating, 10) : "var(--text-dim)" }}
              >
                {p.optaRating != null ? p.optaRating.toFixed(1) : "—"}
              </td>

              {/* SCOUT RATING */}
              <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                {p.inDatabase && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onChange(p.id, { matchRating: snapMatchRating((d?.matchRating ?? 6) - 0.5) })}
                      className="w-5 h-5 border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text-muted)] hover:border-[var(--rule-strong)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer"
                    >
                      −
                    </button>
                    <RatingBar
                      size="sm"
                      value={d?.matchRating ?? null}
                      onChange={(v) => onChange(p.id, { matchRating: v })}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onChange(p.id, { matchRating: snapMatchRating((d?.matchRating ?? 6) + 0.5) })}
                      className="w-5 h-5 border border-[var(--panel-border)] font-mono text-[11px] text-[var(--text-muted)] hover:border-[var(--rule-strong)] hover:text-[var(--text)] flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                    <RatingInput value={d?.matchRating ?? null} onCommit={(v) => onChange(p.id, { matchRating: v })} />
                  </div>
                )}
              </td>

              {/* NOW */}
              <td className="px-2 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                <Stars value={d?.ratingNow ?? null} size={12} onChange={(v) => onChange(p.id, { ratingNow: v })} />
              </td>

              {/* POT */}
              <td className="px-2 py-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                <Stars value={d?.ratingPotential ?? null} size={12} onChange={(v) => onChange(p.id, { ratingPotential: v })} />
              </td>

              {/* VS LAST */}
              <td className="px-2 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                {p.history.seenBefore ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => cycleVsLast(p, d)}
                    title="Click to cycle: Better / Same / Worse"
                    className={`font-mono text-[11px] px-1.5 py-0.5 cursor-pointer transition-colors ${
                      vsVal === 1
                        ? "text-[var(--text)] font-bold"
                        : vsVal === 0
                        ? "text-[var(--text-muted)]"
                        : vsVal === -1
                        ? "text-[#D21F12] font-bold"
                        : "text-[var(--text-dim)] hover:text-[var(--text)]"
                    }`}
                  >
                    {vsVal === 1 ? "▲" : vsVal === 0 ? "=" : vsVal === -1 ? "▼" : "—"}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--text-dim)]">—</span>
                )}
              </td>

              {/* STATUS */}
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <span
                  className={`font-mono text-[10px] uppercase tracking-[0.1em] ${
                    status === "published" || status === "rated"
                      ? "text-[var(--text)]"
                      : status === "editing"
                      ? "text-[var(--text)] font-bold"
                      : "text-[var(--text-dim)]"
                  }`}
                >
                  {STATUS_LABEL[status]}
                </span>
              </td>
            </tr>
          );
        })}
      </React.Fragment>
    );
  };

  const th =
    "px-2 py-2.5 text-left font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] whitespace-nowrap font-normal";

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse min-w-[1040px]">
        <thead>
          <tr className="border-b border-[var(--rule)]">
            <th className={`${th} pl-4`}>#</th>
            <th className={th}>PLAYER</th>
            <th className={th}>POS</th>
            <th className={th}>MIN</th>
            <th className={th}>EVENTS</th>
            <th className={th}>OPTA</th>
            <th className={th}>
              <span className="border-b border-[var(--text-muted)] pb-0.5 text-[var(--text-muted)]">
                SCOUT RATING
              </span>
            </th>
            <th className={th}>NOW</th>
            <th className={th}>POT</th>
            <th className={`${th} text-center`}>VS LAST</th>
            <th className={`${th} pr-4 text-right`}>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {teamRows("home")}
          {teamRows("away")}
        </tbody>
      </table>
    </div>
  );
}
