"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { seasonLabel } from "@/lib/movesStats";

const TYPES = ["permanent", "loan", "free", "return", "unknown"] as const;
const STATUS_LABEL: Record<string, string> = {
  success: "Success",
  fail: "Did not work",
  in_progress: "In progress",
  no_data: "No data",
  ignored: "Ignored",
};

interface ReviewMove {
  id: string;
  player_id: string;
  season_from: number;
  season_to: number;
  move_date: string | null;
  from_team_id: string | null;
  to_team_id: string | null;
  from_league_tier: string | null;
  to_league_tier: string | null;
  from_club_tier: string | null;
  to_club_tier: string | null;
  untagged: boolean;
  minutes_to: number | null;
  rating_to: number | null;
  type: string;
  status: string;
  detected_by: string;
  reviewed_by: string | null;
  player?: { name: string } | null;
}

/** Admin: Clubs → Moves → "Detected moves". Fix a move's type or ignore it (bad source data). */
export function DetectedMovesReview() {
  const [moves, setMoves] = useState<ReviewMove[]>([]);
  const [teams, setTeams] = useState<Record<string, { name: string; badgeUrl: string | null }>>({});
  const [state, setState] = useState<"loading" | "ready" | "pending" | "error">("loading");
  const [filter, setFilter] = useState<"all" | "untagged" | "ignored">("all");
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/moves?review=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j.pendingMigration) return setState("pending");
        if (j.error) return setState("error");
        setMoves(j.moves || []);
        setTeams(j.teams || {});
        setState("ready");
      })
      .catch(() => setState("error"));
  }, []);

  const patch = async (id: string, body: Record<string, unknown>) => {
    setSaving(id);
    try {
      const r = await fetch("/api/moves", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...body }),
      });
      const j = await r.json();
      if (j.move) setMoves((prev) => prev.map((m) => (m.id === id ? { ...m, ...j.move } : m)));
    } finally {
      setSaving(null);
    }
  };

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return moves.filter((m) => {
      if (filter === "untagged" && !m.untagged) return false;
      if (filter === "ignored" && m.status !== "ignored") return false;
      if (!s) return true;
      const hay = [m.player?.name, teams[m.from_team_id || ""]?.name, teams[m.to_team_id || ""]?.name].join(" ").toLowerCase();
      return hay.includes(s);
    });
  }, [moves, teams, filter, q]);

  const seg = (active: boolean) =>
    `px-3 py-1.5 border font-mono text-[10px] uppercase tracking-[0.1em] ${
      active ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)]"
    }`;

  if (state === "loading") return <div className="pn p-6 font-mono text-[11px] uppercase text-[var(--text-dim)]">Loading detected moves…</div>;
  if (state === "pending")
    return (
      <div className="pn p-6 font-mono text-[11px] uppercase text-[var(--text-muted)]">
        Apply the v3.8 database migration to start detecting moves.
      </div>
    );
  if (state === "error") return <div className="pn p-6 text-[12px] text-[var(--alert)]">Could not load the detected moves.</div>;

  const club = (id: string | null, tier: string | null) => {
    const t = id ? teams[id] : null;
    return (
      <span className="inline-flex items-center gap-2 min-w-0">
        <EscudoEquipo teamId={id || undefined} badgeUrl={t?.badgeUrl ?? null} name={t?.name || "—"} size={18} />
        <span className="truncate text-[var(--text)]">{t?.name || "—"}</span>
        <span className="border border-[var(--panel-border)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">{tier || "—"}</span>
      </span>
    );
  };

  return (
    <div className="pn overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[var(--rule)]">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">Detected moves · admin review</div>
          <p className="text-[12px] text-[var(--text-dim)] mt-0.5">
            Created automatically from each player&apos;s club history. Fix the type or ignore a move with bad source data; the next import keeps your choice.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex">
            {(["all", "untagged", "ignored"] as const).map((f) => (
              <button key={f} type="button" className={seg(filter === f)} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search player or club…"
            className="w-48 border border-[var(--panel-border)] bg-[#0C0C0C] px-2.5 py-1 text-[11px] text-[var(--text)] outline-none focus:border-[var(--text)]"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-[var(--rule)] font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)] bg-[#0E0E0D]">
              <th className="px-4 py-2.5 font-normal">Player</th>
              <th className="px-3 py-2.5 font-normal">Season</th>
              <th className="px-3 py-2.5 font-normal">From</th>
              <th className="px-3 py-2.5 font-normal">To</th>
              <th className="px-3 py-2.5 font-normal">Type</th>
              <th className="px-3 py-2.5 font-normal">Outcome</th>
              <th className="px-4 py-2.5 text-right font-normal">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rule)]">
            {shown.map((m) => (
              <tr key={m.id} className={m.status === "ignored" ? "opacity-45" : "hover:bg-[var(--hi)]/50"}>
                <td className="px-4 py-2 whitespace-nowrap">
                  <Link href={`/players/${m.player_id}`} className="text-[var(--text)] hover:underline">
                    {m.player?.name || m.player_id}
                  </Link>
                  {m.detected_by === "squad_diff" && (
                    <span className="ml-2 font-mono text-[9px] uppercase text-[var(--text-dim)]" title="No minutes: detected from squad lists">
                      squad
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  {m.season_from === m.season_to ? `${seasonLabel(m.season_to)} · mid-season` : seasonLabel(m.season_to)}
                </td>
                <td className="px-3 py-2 max-w-[220px]">{club(m.from_team_id, m.from_club_tier)}</td>
                <td className="px-3 py-2 max-w-[220px]">{club(m.to_team_id, m.to_club_tier)}</td>
                <td className="px-3 py-2">
                  <select
                    value={m.type}
                    disabled={saving === m.id}
                    onChange={(e) => patch(m.id, { type: e.target.value })}
                    className="border border-[var(--panel-border)] bg-[#0C0C0C] px-2 py-1 font-mono text-[10.5px] uppercase text-[var(--text)]"
                  >
                    {TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  {STATUS_LABEL[m.status] || m.status}
                  {m.untagged && <span className="ml-2 text-[var(--text-dim)]" title="A club or league has no tier for that season">· untagged</span>}
                </td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    disabled={saving === m.id}
                    onClick={() => patch(m.id, { ignored: m.status !== "ignored" })}
                    className="border border-[var(--panel-border)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--text-dim)]"
                  >
                    {m.status === "ignored" ? "Restore" : "Ignore"}
                  </button>
                </td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-[12px] text-[var(--text-dim)]">
                  No moves here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
