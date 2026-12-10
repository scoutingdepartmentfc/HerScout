"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";
import { formatCompactScore, useScoreMode } from "@/context/ScoreModeContext";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { useCurrentScout } from "@/lib/useCurrentScout";
import { WatchlistStatus } from "@/lib/watchlistStatuses";
import { Avatar, ChromeStars, ContractText, ageFrom, monthsLeft, relTime, shortDate } from "./bits";
import { StatusDot } from "./useStatuses";

export interface QuickPlayer {
  id: string;
  name: string;
  photoUrl?: string | null;
  position?: string | null;
  birthDate?: string | null;
  country?: string | null;
  teamId?: string | null;
  teamName?: string | null;
  badgeUrl?: string | null;
  clubTier?: string | null;
  contractUntil?: string | null;
  ovr?: number | null;
  ovrWorld?: number | null; // v3.9 World score
  last5?: number[];
  pillars?: { label: string; value: number | null }[];
}

interface Detail {
  canEdit: boolean;
  notes: { id: string; text: string; author: string; mentions: string[]; createdAt: string }[];
  history: { id: string; type: string; payload: any; by: string | null; createdAt: string }[];
  report: { rating: number; recommendation: string; createdAt: string; by: string | null } | null;
  nextMatch: { id: string; date: string; home: string; away: string; assignedTo: string | null } | null;
}

const REC: Record<string, string> = { sign: "To sign", monitor: "Monitor", pass: "Pass" };

/** Watchlist quick view (SPEC v3.7 §5e, mockup 11b): 500 px right drawer over a dim page. */
export function QuickView({
  itemId,
  listName,
  player,
  statusId,
  statuses,
  onStatus,
  onRemove,
  onClose,
}: {
  itemId: string;
  listName: string;
  player: QuickPlayer;
  statusId: string | null;
  statuses: WatchlistStatus[];
  onStatus: (statusId: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { call } = useScopedFetch();
  const { scouts, scout } = useCurrentScout();
  const { scoreMode } = useScoreMode();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [note, setNote] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    call<Detail>(`/api/watchlists/items/${itemId}`).then(setDetail).catch((e) => setMsg(e.message));
  }, [call, itemId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const addNote = async () => {
    if (!note.trim()) return;
    try {
      await call(`/api/watchlists/items/${itemId}`, { method: "POST", body: { text: note, mentions } });
      setNote("");
      setMentions([]);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const scoutNext = async () => {
    if (!detail?.nextMatch) return;
    if (!scout) return setMsg("Choose who you are in “Viewing as” first.");
    try {
      await fetch(`/api/players/${player.id}/assignments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId: detail.nextMatch.id, scoutName: scout.name, mode: "live" }),
      });
      setMsg(`${scout.name} will scout ${detail.nextMatch.home} – ${detail.nextMatch.away}.`);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const pos = getPositionBadge(player.position);
  const age = ageFrom(player.birthDate);
  const m = monthsLeft(player.contractUntil);
  const statusName = (id: string) => statuses.find((s) => s.id === id)?.name || "—";
  const last5Avg = player.last5?.length ? player.last5.reduce((a, b) => a + b, 0) / player.last5.length : null;

  const historyRows = (detail?.history || [])
    .filter((h) => h.type !== "note")
    .map((h) => {
      const by = h.by ? ` by ${h.by}` : "";
      const text =
        h.type === "added"
          ? `Added${by}${h.payload?.statusId ? ` · ${statusName(h.payload.statusId)}` : ""}`
          : h.type === "status"
          ? `Moved to ${statusName(h.payload?.to)}${by}`
          : h.payload?.text || "Alert";
      const dot = h.type === "alert" ? (h.payload?.kind === "match_rating" ? "var(--s-80)" : h.payload?.kind === "new_report" ? "var(--paper)" : "var(--alert)") : h.type === "status" ? "var(--paper)" : "#8A8A86";
      return { id: h.id, when: shortDate(h.createdAt), text, dot };
    });

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={`Quick view: ${player.name}`}>
      <div className="absolute inset-0 bg-black/60 sp-fade-in" onClick={onClose} />
      <aside className="sp-drawer-in absolute inset-y-0 right-0 flex w-full max-w-[500px] flex-col border-l border-[var(--rule-strong)] bg-[#141413]">
        <div className="flex-1 overflow-y-auto px-6 pb-6">
          <div className="flex items-center justify-between gap-3 pt-5 pb-4 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            <span className="truncate">Quick view · {listName}</span>
            <span className="flex shrink-0 items-center gap-3">
              <Link href={`/players/${player.id}`} className="inline-flex items-center gap-1 hover:text-[var(--text)]">
                <ArrowUpRight className="h-3.5 w-3.5" /> Full profile
              </Link>
              <button type="button" onClick={onClose} aria-label="Close" className="hover:text-[var(--text)]">
                <X className="h-4 w-4" />
              </button>
            </span>
          </div>

          {/* Identity */}
          <div className="flex gap-4">
            <div className="h-[124px] w-[100px] shrink-0 overflow-hidden bg-[#1C1C1B] flex items-center justify-center">
              {player.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={player.photoUrl} alt="" className="mono-photo h-full w-full" />
              ) : (
                <Avatar size={90} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-[34px] font-extrabold uppercase leading-[0.95] tracking-[0.01em] text-[var(--text)]">{player.name}</h2>
                {player.ovr != null && (
                  <div className="text-right shrink-0">
                    <div className={`chrome-text font-num ${scoreMode === "both" ? "text-[30px]" : "text-[40px]"} font-black leading-none whitespace-nowrap`}>
                      {formatCompactScore(player.ovr, player.ovrWorld, scoreMode)}
                    </div>
                    <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{scoreMode === "both" ? "Lge / Wld" : scoreMode === "world" ? "World" : "League"}</div>
                  </div>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2 font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
                <Bandera country={player.country} size="xs" />
                {age != null && <span>{age} yrs</span>}
                <span>· {pos.code}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 font-mono text-[11.5px] uppercase text-[var(--text-muted)] min-w-0">
                <EscudoEquipo teamId={player.teamId} badgeUrl={player.badgeUrl} name={player.teamName || ""} size={16} />
                <span className="truncate">{player.teamName || "—"}</span>
                {player.clubTier && <span className="bg-[var(--paper)] px-1 text-[10px] font-bold text-[var(--ink)]">{player.clubTier}</span>}
              </div>
              {player.contractUntil && (
                <div className="mt-1.5 font-mono text-[11.5px] uppercase">
                  <span className={m != null && m <= 12 ? "text-[var(--alert)]" : "text-[var(--text-muted)]"}>
                    Contract <ContractText until={player.contractUntil} className="!text-inherit" />
                    {m != null && ` · ${m < 0 ? "expired" : `${m} months left`}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Status */}
          <div className="mt-5 flex flex-wrap border border-[var(--rule-strong)] w-fit max-w-full">
            {statuses.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!detail?.canEdit}
                onClick={() => onStatus(s.id)}
                className={`flex items-center gap-1.5 px-3 h-9 font-mono text-[11px] uppercase tracking-[0.04em] ${
                  statusId === s.id ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <StatusDot color={s.color} /> {s.name}
              </button>
            ))}
          </div>

          {/* Key numbers */}
          <div className="mt-6 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Key numbers · vs {pos.code}</div>
          <div className="mt-2 grid grid-cols-3 gap-2.5">
            {[
              ...(player.pillars || []).slice(0, 2).map((p) => ({ label: p.label, value: p.value, scale: 100 as const, sub: p.value != null ? `P${Math.round(p.value)}` : "No data" })),
              { label: "Rating · last 5", value: last5Avg, scale: 10 as const, sub: player.last5?.length ? `${player.last5.length} matches` : "No matches" },
            ].map((k) => (
              <div key={k.label} className="border border-[var(--rule-strong)] p-3">
                <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)] truncate">{k.label}</div>
                <div className="mt-2 font-num text-[24px] leading-none" style={{ color: k.value == null ? "var(--text-dim)" : scoreColor(k.value, k.scale) }}>
                  {k.value == null ? "—" : k.scale === 10 ? k.value.toFixed(2) : Math.round(k.value)}
                </div>
                <div className="mt-2 font-mono text-[11px] text-[var(--text-dim)]">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Latest report */}
          <div className="mt-6 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Latest report</div>
          {detail?.report ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display text-[30px] font-extrabold uppercase leading-none">{REC[detail.report.recommendation] || detail.report.recommendation}</span>
              <ChromeStars rating={detail.report.rating} size={18} />
              <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                {detail.report.by ? `${detail.report.by} · ` : ""}
                {shortDate(detail.report.createdAt)}
              </span>
            </div>
          ) : (
            <p className="mt-1.5 text-[13px] text-[var(--text-dim)]">No report yet.</p>
          )}

          {/* Notes */}
          <div className="mt-6 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Notes · team</div>
          <div className="mt-2 divide-y divide-[var(--rule)]">
            {(detail?.notes || []).map((n) => (
              <div key={n.id} className="flex gap-3 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1C1C1B] font-mono text-[11px] font-bold">
                  {n.author.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] leading-snug text-[var(--text)] whitespace-pre-wrap">
                    {n.mentions.length > 0 && <span className="text-[var(--text-muted)]">{n.mentions.map((x) => `@${x} `)}</span>}
                    {n.text}
                  </p>
                  <div className="mt-1 font-mono text-[11px] uppercase text-[var(--text-dim)]">
                    {n.author} · {relTime(n.createdAt)}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="relative mt-2 flex items-center border border-[var(--rule-strong)]">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addNote()}
              placeholder="Add a note…"
              className="h-11 flex-1 min-w-0 bg-transparent px-3 text-[15px] outline-none"
            />
            <button type="button" onClick={() => setMentionOpen((o) => !o)} className="px-3 font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-[var(--text)]">
              @ {mentions.length ? `${mentions.length} mentioned` : "to mention"}
            </button>
            {mentionOpen && (
              <div className="absolute right-0 top-full z-10 mt-1 w-56 border border-[var(--rule-strong)] bg-[var(--panel)] p-1 shadow-xl">
                {scouts.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-[13px] hover:bg-[var(--hi)]">
                    <input
                      type="checkbox"
                      checked={mentions.includes(s.id)}
                      onChange={() => setMentions((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}
                    />
                    {s.name}
                  </label>
                ))}
                {!scouts.length && <p className="px-2 py-1.5 text-[12px] text-[var(--text-dim)]">No scouts yet.</p>}
              </div>
            )}
          </div>

          {/* History */}
          <div className="mt-6 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">History</div>
          <div className="mt-2 space-y-2.5">
            {historyRows.map((h) => (
              <div key={h.id} className="grid grid-cols-[14px_64px_1fr] items-center gap-2 text-[14px]">
                <span className="h-2 w-2 rounded-full" style={{ background: h.dot }} />
                <span className="font-mono text-[11.5px] text-[var(--text-muted)]">{h.when}</span>
                <span className="text-[var(--text)]">{h.text}</span>
              </div>
            ))}
            {detail?.nextMatch && (
              <div className="grid grid-cols-[14px_64px_1fr] items-center gap-2 text-[14px]">
                <span className="h-2 w-2 rounded-full bg-[var(--s-80)]" />
                <span className="font-mono text-[11.5px] text-[var(--text-muted)]">NEXT</span>
                <span className="text-[var(--text)]">
                  {new Date(detail.nextMatch.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} · {detail.nextMatch.home} – {detail.nextMatch.away} ·{" "}
                  {detail.nextMatch.assignedTo ? `${detail.nextMatch.assignedTo}` : "not assigned"}
                </span>
              </div>
            )}
          </div>
          {msg && <p className="mt-4 text-[12.5px] text-[var(--text-muted)]">{msg}</p>}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[var(--rule)] px-6 py-4">
          <Link href={`/players/${player.id}`} className="h-10 px-4 inline-flex items-center bg-[var(--paper)] text-[var(--ink)] font-mono text-[11.5px] font-bold uppercase tracking-[0.06em]">
            Open profile
          </Link>
          <button
            type="button"
            disabled={!detail?.nextMatch}
            onClick={scoutNext}
            className="h-10 px-3 border border-[var(--rule-strong)] font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--text)] disabled:opacity-40"
            title={detail?.nextMatch ? "" : "No upcoming match"}
          >
            + Scout next match
          </button>
          <Link href={`/lab?view=compare&players=${player.id}`} className="h-10 px-3 inline-flex items-center border border-[var(--rule-strong)] font-mono text-[11.5px] uppercase tracking-[0.06em]">
            Compare
          </Link>
          {detail?.canEdit && (
            <button type="button" onClick={onRemove} className="h-10 px-3 border border-[var(--rule-strong)] font-mono text-[11.5px] uppercase tracking-[0.06em]">
              Remove
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
