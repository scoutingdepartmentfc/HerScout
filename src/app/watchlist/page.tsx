"use client";

import { useScoreMode, formatCompactScore } from "@/context/ScoreModeContext";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Bell, Circle, Download, GitCompare, Maximize2, Minimize2, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { PlayerSearchModal } from "@/components/compare/PlayerSearchModal";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";
import { usePlayersList, PlayerListRow } from "@/lib/playersList";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { useCurrentScout } from "@/lib/useCurrentScout";
import { WatchlistStatus } from "@/lib/watchlistStatuses";
import { Avatar, ChromeStars, ContractText, FormBars, ageFrom, relTime } from "@/components/watchlist/bits";
import { QuickView, QuickPlayer } from "@/components/watchlist/QuickView";
import { StatusDot, useWatchlistStatuses } from "@/components/watchlist/useStatuses";

interface ListSummary {
  id: string;
  name: string;
  description: string | null;
  visibility: "private" | "shared";
  owner: { id: string; name: string } | null;
  members: { scoutId: string; name: string; role: "view" | "edit" }[];
  count: number;
  unreadAlerts: number;
  updatedAt: string;
}

interface Item {
  id: string;
  playerId: string;
  player: {
    name: string;
    photoUrl: string | null;
    position: string | null;
    birthDate: string | null;
    contractUntil: string | null;
    country: string | null;
    teamId: string | null;
    teamName: string | null;
    badgeUrl: string | null;
    clubTier: string | null;
  } | null;
  statusId: string | null;
  order: number;
  addedAt: string;
  report: { rating: number; recommendation: string } | null;
  alert: { kind: string; text: string } | null;
  alertUnread: boolean;
}

interface ListDetail {
  list: { id: string; name: string; visibility: string; updatedAt: string };
  canEdit: boolean;
  rules: { type: string; threshold: number | null; active: boolean }[];
  items: Item[];
  alerts: { id: string; itemId: string; kind: string; text: string; read: boolean; createdAt: string }[];
}

type View = "table" | "board" | "pitch";

const seg = (active: boolean) =>
  `flex items-center gap-1.5 px-3 h-9 font-mono text-[11.5px] uppercase tracking-[0.05em] whitespace-nowrap transition-colors ${
    active ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"
  }`;
const ghostBtn =
  "inline-flex h-10 items-center gap-1.5 border border-[var(--rule-strong)] px-3.5 font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--text)] hover:border-[var(--text-dim)] transition-colors";

function AlertIcon({ alert, unread }: { alert: Item["alert"]; unread: boolean }) {
  if (!alert) return null;
  const common = `inline-flex h-5 w-5 items-center justify-center ${unread ? "" : "opacity-50"}`;
  if (alert.kind === "match_rating")
    return (
      <span className={`${common} text-[var(--s-80)]`} title={alert.text}>
        <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
      </span>
    );
  if (alert.kind === "new_report")
    return (
      <span className={common} title={alert.text}>
        <Circle className="h-2.5 w-2.5 fill-[var(--paper)] text-[var(--paper)]" />
      </span>
    );
  return (
    <span className={`${common} font-mono text-[15px] font-bold text-[var(--alert)]`} title={alert.text}>
      !
    </span>
  );
}

export default function WatchlistPage() {
  const { scoreMode } = useScoreMode();
  const scoreOf = (q: { ovr?: number | null; ovrWorld?: number | null }) => (scoreMode === "world" ? q.ovrWorld : q.ovr) ?? null;
  const { call, orgId, scoutId } = useScopedFetch();
  const { scouts } = useCurrentScout();
  const statuses = useWatchlistStatuses();
  const { players } = usePlayersList();
  const byPlayer = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const [lists, setLists] = useState<{ mine: ListSummary[]; shared: ListSummary[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ListDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("table");
  const [quick, setQuick] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<null | "more" | "share" | "bell" | "rules" | "cols">(null);
  const [posFilter, setPosFilter] = useState<"ALL" | "GK" | "DEF" | "MID" | "ATT">("ALL");
  const [focusMode, setFocusMode] = useState(false);
  const [localNotes, setLocalNotes] = useState<Record<string, string>>({});
  const ALL_COLS = ["pos", "age", "score", "form", "min", "ga", "value", "contract", "report", "status", "lastChange", "note"] as const;
  const [visibleCols, setVisibleCols] = useState<string[]>([...ALL_COLS]);

  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  useEffect(() => {
    if (!activeId) return;
    fetch(`/api/user/prefs?key=watchlist_cols_${activeId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.value?.cols)) setVisibleCols(d.value.cols);
        else setVisibleCols([...ALL_COLS]);
      })
      .catch(() => {});
  }, [activeId]);

  const toggleCol = (col: string) => {
    setVisibleCols((prev) => {
      const next = prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col];
      if (activeId) {
        fetch("/api/user/prefs", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: `watchlist_cols_${activeId}`, value: { cols: next } }),
        }).catch(() => {});
      }
      return next;
    });
  };
  const showCol = (c: string) => visibleCols.includes(c);
  const [creating, setCreating] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const loadLists = useCallback(async () => {
    try {
      const j = await call<{ mine: ListSummary[]; shared: ListSummary[]; pendingMigration?: boolean }>("/api/watchlists");
      setPending(!!j.pendingMigration);
      setLists({ mine: j.mine, shared: j.shared });
      setActiveId((cur) => (cur && [...j.mine, ...j.shared].some((l) => l.id === cur) ? cur : j.mine[0]?.id || j.shared[0]?.id || null));
    } catch (e: any) {
      setError(e.message);
      setLists({ mine: [], shared: [] });
    }
  }, [call]);

  const loadDetail = useCallback(async () => {
    if (!activeId) return setDetail(null);
    try {
      setDetail(await call<ListDetail>(`/api/watchlists/${activeId}`));
    } catch (e: any) {
      setError(e.message);
    }
  }, [call, activeId]);

  useEffect(() => {
    loadLists();
  }, [loadLists, orgId, scoutId]);
  useEffect(() => {
    setStatusFilter("all");
    loadDetail();
  }, [loadDetail]);

  const allLists = useMemo(() => [...(lists?.mine || []), ...(lists?.shared || [])], [lists]);
  const active = allLists.find((l) => l.id === activeId) || null;
  const statusBy = useMemo(() => new Map(statuses.map((s) => [s.id, s])), [statuses]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (detail?.items || []).filter((it) => {
      if (statusFilter !== "all" && it.statusId !== statusFilter) return false;
      if (!q) return true;
      const p = byPlayer.get(it.playerId);
      return [it.player?.name, p?.name, it.player?.teamName, p?.teamName].join(" ").toLowerCase().includes(q);
    });
  }, [detail, statusFilter, search, byPlayer]);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const it of detail?.items || []) if (it.statusId) c.set(it.statusId, (c.get(it.statusId) || 0) + 1);
    return c;
  }, [detail]);

  const quickPlayer = (it: Item): QuickPlayer => {
    const p: PlayerListRow | undefined = byPlayer.get(it.playerId);
    return {
      id: it.playerId,
      name: p?.name || it.player?.name || "—",
      photoUrl: p?.photoUrl || it.player?.photoUrl,
      position: p?.position || it.player?.position,
      birthDate: p?.birthDate || it.player?.birthDate,
      country: p?.country || it.player?.country,
      teamId: p?.teamId || it.player?.teamId,
      teamName: p?.teamName || it.player?.teamName,
      badgeUrl: p?.badgeUrl || it.player?.badgeUrl,
      clubTier: it.player?.clubTier,
      contractUntil: p?.contractUntil || it.player?.contractUntil,
      ovr: p?.notaGlobal ?? null,
      ovrWorld: p?.notaWorld ?? null,
      last5: p?.last5Ratings,
      pillars: [
        { label: "Attack", value: (p?.notaAtaque as number) ?? null },
        { label: "Build-up", value: (p?.notaConstruccion as number) ?? null },
        { label: "Defence", value: (p?.notaDefensa as number) ?? null },
      ]
        .filter((x) => x.value != null)
        .sort((a, b) => (b.value as number) - (a.value as number)),
    };
  };

  // ── Mutations ──────────────────────────────────────────────────────────────────────────────
  const setItemStatus = async (itemId: string, statusId: string) => {
    setDetail((d) => d && { ...d, items: d.items.map((i) => (i.id === itemId ? { ...i, statusId } : i)) });
    try {
      await call(`/api/watchlists/${activeId}`, { method: "PATCH", body: { itemId, statusId } });
    } catch (e: any) {
      setError(e.message);
      loadDetail();
    }
  };
  const removeItem = async (itemId: string) => {
    setDetail((d) => d && { ...d, items: d.items.filter((i) => i.id !== itemId) });
    setQuick(null);
    await call(`/api/watchlists/${activeId}?itemId=${itemId}`, { method: "DELETE" }).catch((e) => setError(e.message));
    loadLists();
  };
  const reorder = async (fromId: string, toId: string) => {
    if (!detail || fromId === toId) return;
    const items = [...detail.items];
    const a = items.findIndex((i) => i.id === fromId);
    const b = items.findIndex((i) => i.id === toId);
    if (a < 0 || b < 0) return;
    const [moved] = items.splice(a, 1);
    items.splice(b, 0, moved);
    setDetail({ ...detail, items });
    await call(`/api/watchlists/${activeId}`, { method: "PATCH", body: { order: items.map((i) => i.id) } }).catch((e) => setError(e.message));
  };
  const addPlayer = async (p: any) => {
    setAdding(false);
    if (!activeId) return;
    try {
      await call(`/api/watchlists/${activeId}`, { method: "POST", body: { playerId: p.id } });
      loadDetail();
      loadLists();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const createList = async () => {
    const name = (creating || "").trim();
    if (!name) return;
    try {
      const j = await call<{ list: { id: string } }>("/api/watchlists", { method: "POST", body: { name } });
      setCreating(null);
      setActiveId(j.list.id);
      loadLists();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const patchList = async (body: Record<string, unknown>) => {
    if (!activeId) return;
    try {
      await call("/api/watchlists", { method: "PATCH", body: { id: activeId, ...body } });
      loadLists();
      loadDetail();
    } catch (e: any) {
      setError(e.message);
    }
  };
  const exportCsv = () => {
    if (!detail || !active) return;
    const head = ["Player", "Club", "Position", "Age", "Ovr", "Contract", "Status"];
    const lines = detail.items.map((it) => {
      const q = quickPlayer(it);
      return [q.name, q.teamName || "", getPositionBadge(q.position).code, ageFrom(q.birthDate) ?? "", q.ovr != null ? Math.round(q.ovr) : "", q.contractUntil || "", statusBy.get(it.statusId || "")?.name || ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${active.name.replace(/[^\w-]+/g, "_")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const quickItem = detail?.items.find((i) => i.id === quick) || null;
  const sharedWith = active ? [active.visibility === "shared" ? "the team" : null, ...active.members.map((m) => m.name)].filter(Boolean) : [];
  const unreadInList = detail?.alerts.filter((a) => !a.read).length || 0;

  // ── Render ─────────────────────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
          <h1 className="page-title">Watchlists</h1>
          <p className="page-subtitle">Your shortlists, shared with the team.</p>
        </div>
        <button type="button" onClick={() => setCreating("")} className={ghostBtn} disabled={pending}>
          <Plus className="h-3.5 w-3.5" /> New watchlist
        </button>
      </div>

      {pending && (
        <div className="pn px-4 py-3 font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
          Watchlists are not set up yet: the v3.8 database migration has to be applied.
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-3 border border-[var(--alert)]/50 px-4 py-2 text-[13px] text-[var(--alert)]">
          {error}
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Full-width lists tabs */}
      <div className={focusMode ? "fixed inset-0 z-50 bg-[var(--bg)] overflow-y-auto p-4 sm:p-6 space-y-4" : "space-y-4"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {allLists.map((l) => {
              const on = l.id === activeId;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setActiveId(l.id)}
                  className={`px-3 py-1.5 border font-mono text-[11px] uppercase tracking-[0.06em] cursor-pointer ${
                    on
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {l.name} · {l.count}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCreating("")}
              disabled={pending}
              className="px-2.5 py-1.5 border border-dashed border-[var(--rule-strong)] font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
            >
              + New
            </button>
          </div>
          {focusMode && (
            <button
              type="button"
              onClick={() => setFocusMode(false)}
              className="px-2.5 py-1 border border-[var(--rule-strong)] font-mono text-[10px] uppercase text-white cursor-pointer"
            >
              ESC · Exit focus
            </button>
          )}
        </div>

        {creating !== null && (
          <div className="flex gap-1.5 max-w-sm">
            <input
              autoFocus
              value={creating}
              onChange={(e) => setCreating(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") createList();
                if (e.key === "Escape") setCreating(null);
              }}
              placeholder="List name"
              className="h-9 flex-1 min-w-0 border border-[var(--rule-strong)] bg-black/40 px-2.5 text-[14px] outline-none focus:border-[var(--text-muted)]"
            />
            <button type="button" onClick={createList} className="h-9 px-2.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase">
              Add
            </button>
          </div>
        )}

        {/* Active list (full width) */}
        <section className="pn min-w-0 p-4 sm:p-6">
          {!active ? (
            <p className="py-16 text-center text-[13px] text-[var(--text-dim)]">{lists ? "Pick or create a watchlist." : "Loading…"}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  {renaming !== null ? (
                    <input
                      autoFocus
                      value={renaming}
                      onChange={(e) => setRenaming(e.target.value)}
                      onBlur={() => {
                        if (renaming.trim() && renaming !== active.name) patchList({ name: renaming });
                        setRenaming(null);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      className="section-title w-full bg-transparent border-b border-[var(--rule-strong)] outline-none"
                    />
                  ) : (
                    <h2 className="font-display text-[34px] sm:text-[40px] font-extrabold uppercase leading-none tracking-[0.01em] break-words">{active.name}</h2>
                  )}
                  <div className="mt-2 font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    {active.count} players
                    {sharedWith.length ? ` · shared with ${sharedWith.join(", ")}` : " · private"}
                    {active.owner && active.owner.id !== scoutId ? ` · by ${active.owner.name}` : ""} · updated {relTime(active.updatedAt)}
                  </div>
                </div>

                <div className="relative flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => setMenu(menu === "bell" ? null : "bell")} className={`${ghostBtn} relative w-10 justify-center px-0`} aria-label="Alerts">
                    <Bell className="h-4 w-4" />
                    {unreadInList > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--alert)] px-1 font-mono text-[10px] font-bold text-white">
                        {unreadInList}
                      </span>
                    )}
                  </button>
                  <button type="button" onClick={() => setMenu(menu === "share" ? null : "share")} className={ghostBtn} disabled={!detail?.canEdit}>
                    Share
                  </button>
                  <Link href={`/lab?view=rankings&players=${(detail?.items || []).map((i) => i.playerId).join(",")}`} className={`${ghostBtn} hidden sm:inline-flex`}>
                    Open in The Lab
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      if (!detail?.items?.length) return;
                      const hdr = "Player,Pos,Age,Club,League,World,Minutes,Goals,Assists,Contract";
                      const lines = detail.items.map((it) => {
                        const q = quickPlayer(it);
                        return [
                          `"${q.name}"`,
                          getPositionBadge(q.position).code,
                          ageFrom(q.birthDate) ?? "",
                          `"${q.teamName || ""}"`,
                          q.ovr ?? "",
                          q.ovrWorld ?? "",
                          (q as any).minutes ?? "",
                          (q as any).goals ?? "",
                          (q as any).assists ?? "",
                          q.contractUntil || "",
                        ].join(",");
                      });
                      const blob = new Blob([[hdr, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${active.name.replace(/\s+/g, "_")}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className={`${ghostBtn} hidden sm:inline-flex`}
                  >
                    <Download className="h-3.5 w-3.5" /> Export
                  </button>
                  <button type="button" onClick={() => setMenu(menu === "more" ? null : "more")} className={`${ghostBtn} w-10 justify-center px-0`} aria-label="More">
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    disabled={!detail?.canEdit}
                    className="inline-flex h-10 items-center gap-1.5 bg-[var(--paper)] px-4 font-mono text-[11.5px] font-bold uppercase tracking-[0.06em] text-[var(--ink)] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add player
                  </button>

                  {menu && <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} />}
                  {menu === "bell" && detail && (
                    <div className="absolute right-0 top-12 z-40 w-[min(360px,90vw)] border border-[var(--rule-strong)] bg-[var(--panel)] shadow-2xl">
                      <div className="flex items-center justify-between border-b border-[var(--rule)] px-3 py-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
                        Alerts
                        <span className="flex gap-3">
                          <button type="button" className="hover:text-[var(--text)]" onClick={() => setMenu("rules")}>
                            Rules
                          </button>
                          <button
                            type="button"
                            className="hover:text-[var(--text)]"
                            onClick={async () => {
                              await call(`/api/watchlists/${activeId}`, { method: "PATCH", body: { markAlertsRead: true } }).catch(() => {});
                              loadDetail();
                              loadLists();
                            }}
                          >
                            Mark all read
                          </button>
                        </span>
                      </div>
                      <div className="max-h-[320px] overflow-y-auto divide-y divide-[var(--rule)]">
                        {detail.alerts.map((a) => {
                          const it = detail.items.find((i) => i.id === a.itemId);
                          return (
                            <button
                              type="button"
                              key={a.id}
                              onClick={() => {
                                setMenu(null);
                                setQuick(a.itemId);
                              }}
                              className={`block w-full px-3 py-2.5 text-left hover:bg-[var(--hi)] ${a.read ? "opacity-60" : ""}`}
                            >
                              <div className="text-[13.5px] text-[var(--text)]">{it ? quickPlayer(it).name : "—"}</div>
                              <div className="text-[12.5px] text-[var(--text-muted)]">
                                {a.text} · {relTime(a.createdAt)}
                              </div>
                            </button>
                          );
                        })}
                        {!detail.alerts.length && <p className="px-3 py-4 text-[12.5px] text-[var(--text-dim)]">No alerts yet.</p>}
                      </div>
                    </div>
                  )}
                  {menu === "rules" && detail && (
                    <RulesPanel
                      rules={detail.rules}
                      canEdit={detail.canEdit}
                      onSave={async (rules) => {
                        await call(`/api/watchlists/${activeId}`, { method: "PATCH", body: { rules } }).catch((e) => setError(e.message));
                        setMenu(null);
                        loadDetail();
                      }}
                    />
                  )}
                  {menu === "share" && (
                    <SharePanel
                      list={active}
                      scouts={scouts.filter((s) => s.id !== active.owner?.id)}
                      onSave={async (visibility, members) => {
                        await patchList({ visibility, members });
                        setMenu(null);
                      }}
                    />
                  )}
                  {menu === "more" && (
                    <div className="absolute right-0 top-12 z-40 w-52 border border-[var(--rule-strong)] bg-[var(--panel)] p-1 shadow-2xl">
                      {[
                        { label: "Rename", on: () => setRenaming(active.name), disabled: !detail?.canEdit },
                        {
                          label: "Duplicate",
                          on: async () => {
                            const j = await call<{ list: { id: string } }>("/api/watchlists", { method: "POST", body: { duplicateOf: active.id } });
                            setActiveId(j.list.id);
                            loadLists();
                          },
                        },
                        { label: "Export CSV", on: exportCsv },
                        { label: "Alert rules", on: () => setMenu("rules") },
                        {
                          label: "Delete",
                          danger: true,
                          disabled: !detail?.canEdit,
                          on: async () => {
                            if (!window.confirm(`Delete “${active.name}”? Its players stay in the database.`)) return;
                            await call(`/api/watchlists?id=${active.id}`, { method: "DELETE" }).catch((e) => setError(e.message));
                            setActiveId(null);
                            loadLists();
                          },
                        },
                      ].map((o) => (
                        <button
                          key={o.label}
                          type="button"
                          disabled={o.disabled}
                          onClick={() => {
                            if (o.label !== "Alert rules") setMenu(null);
                            o.on();
                          }}
                          className={`block w-full px-3 py-2 text-left text-[13.5px] hover:bg-[var(--hi)] disabled:opacity-40 ${o.danger ? "text-[var(--alert)]" : "text-[var(--text)]"}`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Status filter · search · view switch */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                <div className="no-scrollbar flex max-w-full overflow-x-auto border border-[var(--rule-strong)]">
                  <button type="button" onClick={() => setStatusFilter("all")} className={seg(statusFilter === "all")}>
                    All <span className="opacity-60">{detail?.items.length ?? 0}</span>
                  </button>
                  {statuses.map((s) => (
                    <button key={s.id} type="button" onClick={() => setStatusFilter(s.id)} className={`${seg(statusFilter === s.id)} border-l border-[var(--rule-strong)]`}>
                      <StatusDot color={s.color} /> {s.name} <span className="opacity-60">{counts.get(s.id) || 0}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 relative">
                  <select
                    value={posFilter}
                    onChange={(e) => setPosFilter(e.target.value as any)}
                    className="h-9 border border-[var(--rule-strong)] bg-black/30 px-2.5 font-mono text-[11px] uppercase text-[var(--text)] outline-none"
                  >
                    <option value="ALL">Position: All</option>
                    <option value="GK">GK</option>
                    <option value="DEF">DEF</option>
                    <option value="MID">MID</option>
                    <option value="ATT">ATT</option>
                  </select>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search…"
                    className="h-9 w-[180px] max-w-full border border-[var(--rule-strong)] bg-black/30 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
                  />
                  <div className="flex border border-[var(--rule-strong)]">
                    {(["table", "board", "pitch"] as View[]).map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={v === "pitch"}
                        title={v === "pitch" ? "Pitch view: coming next" : undefined}
                        onClick={() => setView(v)}
                        className={`${seg(view === v)} ${v !== "table" ? "border-l border-[var(--rule-strong)]" : ""} disabled:opacity-35`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMenu(menu === "cols" ? null : "cols")}
                    className="h-9 border border-[var(--rule-strong)] px-2.5 font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
                  >
                    Columns ▾
                  </button>
                  {menu === "cols" && (
                    <div className="absolute right-0 top-11 z-40 w-44 border border-[var(--rule-strong)] bg-[var(--panel)] p-2 space-y-1 shadow-xl">
                      {ALL_COLS.map((c) => (
                        <label key={c} className="flex items-center gap-2 font-mono text-[10.5px] uppercase text-[var(--text)] cursor-pointer">
                          <input type="checkbox" checked={showCol(c)} onChange={() => toggleCol(c)} />
                          <span>{c}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setFocusMode((f) => !f)}
                    title="Focus mode (Esc to exit)"
                    className="h-9 border border-[var(--rule-strong)] px-2.5 font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
                  >
                    {focusMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {!detail ? (
                <p className="py-12 text-center font-mono text-[11px] uppercase text-[var(--text-dim)]">Loading…</p>
              ) : view === "table" ? (
                <>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[860px] border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[var(--rule-strong)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-dim)] whitespace-nowrap">
                          <th className="py-2.5 pl-2 w-6 font-normal" />
                          <th className="py-2.5 px-2 font-normal">Player</th>
                          {showCol("pos") && <th className="py-2.5 px-2 font-normal">Pos</th>}
                          {showCol("age") && <th className="py-2.5 px-2 font-normal">Age</th>}
                          {showCol("score") && <th className="py-2.5 px-3 font-normal text-right">League · World</th>}
                          {showCol("form") && <th className="py-2.5 px-2 font-normal">Form</th>}
                          {showCol("min") && <th className="py-2.5 px-2 font-normal text-right">Min</th>}
                          {showCol("ga") && <th className="py-2.5 px-2 font-normal text-right">G / A</th>}
                          {showCol("value") && <th className="py-2.5 px-2 font-normal text-right">Value</th>}
                          {showCol("contract") && <th className="py-2.5 px-2 font-normal">Contract</th>}
                          {showCol("report") && <th className="py-2.5 px-2 font-normal">Report</th>}
                          {showCol("status") && <th className="py-2.5 px-2 font-normal">Status</th>}
                          {showCol("lastChange") && <th className="py-2.5 px-2 font-normal">Last change</th>}
                          {showCol("note") && <th className="py-2.5 px-2 font-normal">Note</th>}
                          <th className="py-2.5 px-2 font-normal w-[130px]" />
                        </tr>
                      </thead>
                      <tbody>
                        {rows
                          .filter((it) => {
                            if (posFilter === "ALL") return true;
                            const code = getPositionBadge(quickPlayer(it).position).code;
                            if (posFilter === "GK") return code === "GK";
                            if (posFilter === "DEF") return ["CB", "LB", "RB", "FB", "LWB", "RWB"].includes(code);
                            if (posFilter === "ATT") return ["ST", "CF", "LW", "RW", "W"].includes(code);
                            return !["GK", "CB", "LB", "RB", "FB", "LWB", "RWB", "ST", "CF", "LW", "RW", "W"].includes(code);
                          })
                          .map((it) => {
                          const q = quickPlayer(it);
                          const lp = byPlayer.get(it.playerId) as any;
                          const st = statusBy.get(it.statusId || "");
                          const faded = !!st?.is_discarded;
                          return (
                            <tr
                              key={it.id}
                              draggable={!!detail.canEdit}
                              onDragStart={() => setDragId(it.id)}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => dragId && reorder(dragId, it.id)}
                              onClick={() => setQuick(it.id)}
                              className={`group h-[60px] cursor-pointer border-b border-[var(--rule)] hover:bg-[#151514] ${faded ? "opacity-45" : ""} ${dragId === it.id ? "opacity-40" : ""}`}
                            >
                              <td className="pl-2 font-mono text-xs text-[var(--text-dim)] cursor-grab">⋮⋮</td>
                              <td className="py-2 pl-2">
                                <div className="flex items-center gap-3 min-w-0">
                                  <Avatar url={q.photoUrl} size={40} />
                                  <div className="min-w-0">
                                    <div className="truncate text-[15px] font-semibold text-[var(--text)]">{q.name}</div>
                                    <div className="flex items-center gap-1.5 font-mono text-[11.5px] uppercase text-[var(--text-muted)] min-w-0">
                                      <EscudoEquipo teamId={q.teamId} badgeUrl={q.badgeUrl} name={q.teamName || ""} size={14} />
                                      <span className="truncate">{[q.teamName, lp?.leagueName].filter(Boolean).join(" · ") || "—"}</span>
                                    </div>
                                  </div>
                                </div>
                              </td>
                              {showCol("pos") && <td className="px-2 font-mono text-[13px] text-[var(--text)] whitespace-nowrap">{getPositionBadge(q.position).code}</td>}
                              {showCol("age") && <td className="px-2 font-mono text-[13px] text-[var(--text)] whitespace-nowrap">{ageFrom(q.birthDate) ?? "—"}</td>}
                              {showCol("score") && (
                                <td className="px-3 text-right font-num text-[17px] whitespace-nowrap">
                                  <span style={{ color: q.ovr != null ? scoreColor(q.ovr, 100) : "var(--text-dim)" }}>
                                    {q.ovr != null ? Math.round(q.ovr) : "—"}
                                  </span>
                                  <span className="mx-1 text-[var(--text-dim)]">·</span>
                                  <span style={{ color: q.ovrWorld != null ? scoreColor(q.ovrWorld, 100) : "var(--text-dim)" }}>
                                    {q.ovrWorld != null ? Math.round(q.ovrWorld) : "—"}
                                  </span>
                                </td>
                              )}
                              {showCol("form") && (
                                <td className="px-2 whitespace-nowrap">
                                  <FormBars ratings={q.last5} />
                                </td>
                              )}
                              {showCol("min") && (
                                <td className="px-2 text-right font-mono text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                                  {lp?.recentMinutes ? `${Number(lp.recentMinutes).toLocaleString()}'` : "—"}
                                </td>
                              )}
                              {showCol("ga") && (
                                <td className="px-2 text-right font-mono text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                                  {lp?.recentGoals != null ? `${lp.recentGoals} / ${lp.recentAssists ?? 0}` : "—"}
                                </td>
                              )}
                              {showCol("value") && (
                                <td className="px-2 text-right font-mono text-[12px] text-[var(--text-muted)] whitespace-nowrap">
                                  {lp?.marketValue ? `€${Math.round(Number(lp.marketValue) / 1000)}k` : lp?.estimatedValue ? `€${Math.round(Number(lp.estimatedValue) / 1000)}k est.` : "—"}
                                </td>
                              )}
                              {showCol("contract") && (
                                <td className="px-2 font-mono text-[13px] whitespace-nowrap">
                                  <ContractText until={q.contractUntil} />
                                </td>
                              )}
                              {showCol("report") && (
                                <td onClick={(e) => e.stopPropagation()}>
                                  {it.report ? (
                                    <ChromeStars rating={it.report.rating} />
                                  ) : (
                                    <Link
                                      href={`/players/${it.playerId}`}
                                      className="px-2 py-0.5 border border-[var(--rule-strong)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white"
                                    >
                                      + Report
                                    </Link>
                                  )}
                                </td>
                              )}
                              {showCol("status") && (
                                <td onClick={(e) => e.stopPropagation()}>
                                  <div className="flex items-center gap-2 text-[14px] text-[var(--text)]">
                                    {st && <StatusDot color={st.color} />}
                                    <select
                                      value={it.statusId || ""}
                                      disabled={!detail.canEdit}
                                      onChange={(e) => setItemStatus(it.id, e.target.value)}
                                      className="bg-transparent outline-none cursor-pointer appearance-none group-hover:underline decoration-dotted"
                                      aria-label="Change status"
                                    >
                                      {statuses.map((s) => (
                                        <option key={s.id} value={s.id} className="bg-[var(--panel)]">
                                          {s.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </td>
                              )}
                              {showCol("lastChange") && (
                                <td className="font-mono text-[11px] text-[var(--text-dim)] whitespace-nowrap">
                                  {it.alert?.text ? it.alert.text : `Added · ${relTime(it.addedAt)}`}
                                </td>
                              )}
                              {showCol("note") && (
                                <td onClick={(e) => e.stopPropagation()}>
                                  <input
                                    value={localNotes[it.id] ?? ""}
                                    onChange={(e) => setLocalNotes((p) => ({ ...p, [it.id]: e.target.value }))}
                                    placeholder="Add note..."
                                    className="w-28 bg-transparent border-b border-transparent focus:border-[var(--rule-strong)] text-[11.5px] text-[var(--text)] outline-none"
                                  />
                                </td>
                              )}
                              <td className="pr-2" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-end gap-1">
                                  <span className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                    <Link
                                      href={`/lab?view=compare&players=${it.playerId}`}
                                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text)]"
                                      title="Compare"
                                    >
                                      <GitCompare className="h-4 w-4" />
                                    </Link>
                                    {detail.canEdit && (
                                      <button type="button" onClick={() => removeItem(it.id)} className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text)]" title="Remove">
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    )}
                                  </span>
                                  <span className="w-6 flex justify-center">
                                    <AlertIcon alert={it.alert} unread={it.alertUnread} />
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {!rows.length && <p className="py-10 text-center text-[13px] text-[var(--text-dim)]">{detail.items.length ? "No players with this filter." : "No players yet. Use + Add player or ☆ anywhere in the app."}</p>}
                  <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-dim)]">
                    Click a row → quick view · drag to reorder · hover → compare, remove
                  </p>
                </>
              ) : (
                <BoardView
                  statuses={statuses}
                  items={rows}
                  canEdit={detail.canEdit}
                  player={quickPlayer}
                  onOpen={setQuick}
                  onMove={setItemStatus}
                />
              )}
            </>
          )}
        </section>
      </div>

      <PlayerSearchModal
        isOpen={adding}
        onClose={() => setAdding(false)}
        onSelectPlayer={addPlayer}
        allPlayers={players}
        alreadySelectedIds={(detail?.items || []).map((i) => i.playerId)}
      />

      {quickItem && active && (
        <QuickView
          key={quickItem.id}
          itemId={quickItem.id}
          listName={active.name}
          player={quickPlayer(quickItem)}
          statusId={quickItem.statusId}
          statuses={statuses}
          onStatus={(s) => setItemStatus(quickItem.id, s)}
          onRemove={() => removeItem(quickItem.id)}
          onClose={() => setQuick(null)}
        />
      )}
    </div>
  );
}

function ListRows({ lists, activeId, onPick }: { lists: ListSummary[]; activeId: string | null; onPick: (id: string) => void }) {
  return (
    <div>
      {lists.map((l) => {
        const active = l.id === activeId;
        return (
          <button
            key={l.id}
            type="button"
            onClick={() => onPick(l.id)}
            className={`flex h-10 w-full items-center justify-between gap-2 border-l-2 px-3 text-left text-[15px] transition-colors ${
              active ? "border-[var(--paper)] bg-[#151514] text-[var(--text)]" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            <span className="truncate">{l.name}</span>
            <span className="flex shrink-0 items-center gap-2 font-mono text-[12px] text-[var(--text-muted)]">
              {l.unreadAlerts > 0 && <span className="h-[7px] w-[7px] rounded-full bg-[var(--alert)]" title={`${l.unreadAlerts} new alerts`} />}
              {l.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function BoardView({
  statuses,
  items,
  canEdit,
  player,
  onOpen,
  onMove,
}: {
  statuses: WatchlistStatus[];
  items: Item[];
  canEdit: boolean;
  player: (it: Item) => QuickPlayer;
  onOpen: (id: string) => void;
  onMove: (itemId: string, statusId: string) => void;
}) {
  const { scoreMode } = useScoreMode();
  const scoreOf = (q: { ovr?: number | null; ovrWorld?: number | null }) => (scoreMode === "world" ? q.ovrWorld : q.ovr) ?? null;
  const [over, setOver] = useState<string | null>(null);
  const drag = useRef<string | null>(null);
  return (
    <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
      {statuses.map((s) => {
        const col = items.filter((i) => i.statusId === s.id);
        return (
          <div
            key={s.id}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(s.id);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={() => {
              setOver(null);
              if (drag.current) onMove(drag.current, s.id);
              drag.current = null;
            }}
            className={`w-[260px] shrink-0 border p-2 ${over === s.id ? "border-[var(--text-muted)] bg-[#151514]" : "border-[var(--rule-strong)]"} ${s.is_discarded ? "opacity-60" : ""}`}
          >
            <div className="flex items-center justify-between px-1.5 pb-2 font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
              <span className="flex items-center gap-2">
                <StatusDot color={s.color} /> {s.name}
              </span>
              <span>{col.length}</span>
            </div>
            <div className="space-y-2 min-h-[80px]">
              {col.map((it) => {
                const q = player(it);
                return (
                  <div
                    key={it.id}
                    draggable={canEdit}
                    onDragStart={() => (drag.current = it.id)}
                    onClick={() => onOpen(it.id)}
                    className="cursor-pointer border border-[var(--rule-strong)] bg-[var(--panel)] p-2.5 hover:border-[var(--text-dim)]"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar url={q.photoUrl} size={34} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold">{q.name}</div>
                        <div className="truncate font-mono text-[11px] uppercase text-[var(--text-muted)]">
                          {getPositionBadge(q.position).code} · {q.teamName || "—"}
                        </div>
                      </div>
                      <span className="font-num text-[17px]" style={{ color: scoreOf(q) != null ? scoreColor(scoreOf(q)!, 100) : "var(--text-dim)" }}>
                        {formatCompactScore(q.ovr, q.ovrWorld, scoreMode)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <ContractText until={q.contractUntil} className="font-mono text-[11.5px]" />
                      <AlertIcon alert={it.alert} unread={it.alertUnread} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RulesPanel({
  rules,
  canEdit,
  onSave,
}: {
  rules: { type: string; threshold: number | null; active: boolean }[];
  canEdit: boolean;
  onSave: (rules: { type: string; threshold: number | null; active: boolean }[]) => void;
}) {
  const [r, setR] = useState(rules);
  const label: Record<string, string> = {
    match_rating: "Match rating ≥",
    contract: "Contract ends within (months)",
    injury: "Injury",
    new_report: "New scouting report",
  };
  return (
    <div className="absolute right-0 top-12 z-40 w-[min(340px,90vw)] border border-[var(--rule-strong)] bg-[var(--panel)] p-3 shadow-2xl">
      <div className="pb-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">Alert rules · this list</div>
      {r.map((rule, i) => (
        <label key={rule.type} className="flex items-center justify-between gap-2 py-1.5 text-[13.5px]">
          <span className="flex items-center gap-2">
            <input type="checkbox" checked={rule.active} disabled={!canEdit} onChange={(e) => setR((p) => p.map((x, k) => (k === i ? { ...x, active: e.target.checked } : x)))} />
            {label[rule.type] || rule.type}
          </span>
          {rule.threshold != null && (
            <input
              type="number"
              value={rule.threshold}
              disabled={!canEdit}
              onChange={(e) => setR((p) => p.map((x, k) => (k === i ? { ...x, threshold: Number(e.target.value) } : x)))}
              className="h-8 w-16 border border-[var(--rule-strong)] bg-black/40 px-2 font-mono text-[12px]"
            />
          )}
        </label>
      ))}
      <p className="pt-1 text-[11.5px] text-[var(--text-dim)]">“Player enters a board” alerts arrive with The Lab boards.</p>
      <button type="button" disabled={!canEdit} onClick={() => onSave(r)} className="mt-2 h-9 w-full bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase disabled:opacity-40">
        Save rules
      </button>
    </div>
  );
}

function SharePanel({
  list,
  scouts,
  onSave,
}: {
  list: ListSummary;
  scouts: { id: string; name: string }[];
  onSave: (visibility: "private" | "shared", members: { scoutId: string; role: "view" | "edit" }[]) => void;
}) {
  const [visibility, setVisibility] = useState(list.visibility);
  const [members, setMembers] = useState(list.members.map((m) => ({ scoutId: m.scoutId, role: m.role })));
  const roleOf = (id: string) => members.find((m) => m.scoutId === id)?.role || "none";
  const setRole = (id: string, role: "none" | "view" | "edit") =>
    setMembers((p) => (role === "none" ? p.filter((m) => m.scoutId !== id) : [...p.filter((m) => m.scoutId !== id), { scoutId: id, role }]));
  return (
    <div className="absolute right-0 top-12 z-40 w-[min(360px,90vw)] border border-[var(--rule-strong)] bg-[var(--panel)] p-3 shadow-2xl">
      <div className="pb-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">Share “{list.name}”</div>
      <div className="flex border border-[var(--rule-strong)]">
        {(["private", "shared"] as const).map((v) => (
          <button key={v} type="button" onClick={() => setVisibility(v)} className={`${seg(visibility === v)} flex-1 justify-center`}>
            {v === "private" ? "Private" : "Whole team can view"}
          </button>
        ))}
      </div>
      <div className="mt-3 pb-1 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">Team members</div>
      <div className="max-h-[220px] overflow-y-auto divide-y divide-[var(--rule)]">
        {scouts.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-2 py-2 text-[13.5px]">
            <span className="truncate">{s.name}</span>
            <select
              value={roleOf(s.id)}
              onChange={(e) => setRole(s.id, e.target.value as any)}
              className="h-8 border border-[var(--rule-strong)] bg-[#0C0C0C] px-1.5 font-mono text-[11px] uppercase"
            >
              <option value="none">No access</option>
              <option value="view">Can view</option>
              <option value="edit">Can edit</option>
            </select>
          </div>
        ))}
        {!scouts.length && <p className="py-2 text-[12px] text-[var(--text-dim)]">Add scouts in “Viewing as” to share with them.</p>}
      </div>
      <button type="button" onClick={() => onSave(visibility, members)} className="mt-3 h-9 w-full bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase">
        Save sharing
      </button>
    </div>
  );
}
