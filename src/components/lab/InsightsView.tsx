"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Eye, EyeOff, Gem, Hand, MoreHorizontal, Pencil, Plus, Sparkles, Star, Target, Trash2, TrendingUp, LucideIcon } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { WorldMap } from "@/components/maps/WorldMap";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { scoreColor } from "@/lib/scorePalette";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { Dropdown, MetricPicker, Segmented, mono } from "./controls";
import { LabPlayer, POSITION_GROUPS, fmtMetric, groupCode, metricOf, percentiles, useLabData } from "./labData";
import { Question, Shortcut, answer, answerable } from "./insightsQuestions";
import { useLab } from "./labState";

const ICONS: Record<string, LucideIcon> = { star: Star, hand: Hand, "trending-up": TrendingUp, gem: Gem, calendar: Calendar, target: Target, sparkles: Sparkles };

let riseCache: Promise<Map<string, number>> | null = null;
function useRise() {
  const [rise, setRise] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    if (!riseCache)
      riseCache = fetch("/api/lab/rise")
        .then((r) => r.json())
        .then((j) => new Map<string, number>((j.rows || []).map((r: any[]) => [r[0], r[1]])))
        .catch(() => {
          riseCache = null;
          return new Map<string, number>();
        });
    riseCache.then(setRise);
  }, []);
  return rise;
}

export function describe(q: Question): string {
  const parts: string[] = [];
  parts.push(q.positions?.length ? q.positions.map(groupCode).join(" · ") : "Players");
  if (q.ageMin != null || q.ageMax != null) parts.push(q.ageMin != null && q.ageMax != null ? `aged ${q.ageMin}–${q.ageMax}` : q.ageMax != null ? `aged ${q.ageMax} or younger` : `aged ${q.ageMin}+`);
  if (q.clubTiers?.length) parts.push(`at ${q.clubTiers[0]}–${q.clubTiers[q.clubTiers.length - 1]} clubs`);
  if (q.likeTier) parts.push(`playing like ${q.likeTier} (${metricOf(q.metric).short} ≥ ${q.likeTier} median)`);
  if (q.topPct != null) parts.push(`in the top ${q.topPct}% for ${metricOf(q.metric).short}${q.peers === "age" ? " for their age" : ""}`);
  if (q.rise != null) parts.push(`whose rating rose ≥ ${q.rise} in 6 months`);
  if (q.freeNextWindow) parts.push("whose contract ends before her league's next main window");
  if (q.minMinutes) parts.push(`with ${q.minMinutes}'+`);
  return parts.join(" ");
}

export function InsightsView() {
  const { call } = useScopedFetch();
  const { tray, toggleTray } = useLab();
  const rise = useRise();
  const [shortcuts, setShortcuts] = useState<Shortcut[] | null>(null);
  const [builtin, setBuiltin] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const [custom, setCustom] = useState<Question | null>(null);
  const [editing, setEditing] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [mode, setMode] = useState<"cards" | "table" | "scatter">("cards");
  const [all, setAll] = useState(false);
  const [groupBy, setGroupBy] = useState<"none" | "league" | "country" | "club">("none");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    call<{ shortcuts: Shortcut[]; builtin?: boolean }>("/api/lab/shortcuts")
      .then((j) => {
        setShortcuts(j.shortcuts);
        setBuiltin(!!j.builtin);
      })
      .catch((e) => setMsg(e.message));
  }, [call]);
  useEffect(() => load(), [load]);

  const keys = useMemo(
    () => Array.from(new Set([...(shortcuts || []).map((s) => s.question.metric), ...(custom ? [custom.metric] : []), "@ovr"])),
    [shortcuts, custom]
  );
  const { data, loading, error } = useLabData(keys);
  const pcts = useMemo(() => percentiles(data, keys), [data, keys]);
  const riseMap = rise || new Map<string, number>();

  const visible = (shortcuts || []).filter((s) => !s.hidden && answerable(s.question, data, rise));
  const hidden = (shortcuts || []).filter((s) => s.hidden);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of shortcuts || []) m.set(s.id, answer(s.question, data, pcts, riseMap).players.length);
    return m;
  }, [shortcuts, data, pcts, riseMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = custom ? { id: "custom", name: "Your question", icon: "sparkles", question: custom } : visible.find((s) => s.id === active) || visible[0];
  const result = useMemo(() => (current ? answer(current.question, data, pcts, riseMap) : null), [current, data, pcts, riseMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const players = result?.players || [];

  const patch = async (body: any) => {
    try {
      await call("/api/lab/shortcuts", { method: "PATCH", body });
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const editShortcut = (s: Shortcut) => {
    setEditId(s.id);
    setCustom({ ...s.question });
    setBuilderOpen(true);
  };
  // v3.9 §4: ⋯ menu actions
  const duplicate = async (s: Shortcut) => {
    try {
      const { builtin: _b, ...question } = s.question as Question & { builtin?: string };
      const j = await call<{ shortcut: Shortcut }>("/api/lab/shortcuts", {
        method: "POST",
        body: { name: `${s.name} (copy)`.slice(0, 80), icon: s.icon, question },
      });
      // Place the copy right after the original
      const fresh = await call<{ shortcuts: Shortcut[] }>("/api/lab/shortcuts");
      const ids = fresh.shortcuts.map((x) => x.id).filter((x) => x !== j.shortcut.id);
      const at = fresh.shortcuts.findIndex((x) => x.id === s.id || (x.question as any)?.builtin === s.id);
      ids.splice(at >= 0 ? at + 1 : ids.length, 0, j.shortcut.id);
      await call("/api/lab/shortcuts", { method: "PATCH", body: { order: ids } });
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const remove = async (s: Shortcut) => {
    try {
      await call(`/api/lab/shortcuts?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
      if (editId === s.id) {
        setEditId(null);
        setCustom(null);
      }
      if (active === s.id) setActive(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };
  const move = (id: string, dir: -1 | 1) => {
    const ids = (shortcuts || []).map((s) => s.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setShortcuts((prev) => (prev ? ids.map((x) => prev.find((s) => s.id === x)!) : prev));
    patch({ order: ids });
  };

  return (
    <div className="space-y-4">
      {/* Shortcuts row */}
      <div className="flex flex-wrap items-center gap-2">
        {!shortcuts && <span className={`${mono} text-[11px] text-[var(--text-dim)]`}>Loading shortcuts…</span>}
        {visible.map((s, idx) => {
          const Icon = ICONS[s.icon] || Sparkles;
          const on = !custom && current?.id === s.id;
          return (
            <div key={s.id} className="flex items-center">
              {editing && (
                <button type="button" onClick={() => move(s.id, -1)} className="px-1 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Move left">
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                title={describe(s.question)}
                onClick={() => {
                  setCustom(null);
                  setActive(s.id);
                  setAll(false);
                }}
                className={`flex h-11 items-center gap-2.5 border px-4 font-display text-[17px] font-extrabold uppercase tracking-[0.03em] transition-colors ${
                  on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-dim)]"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} fill={s.icon === "star" && on ? "currentColor" : "none"} />
                {s.name}
                <span className="font-num text-[12px] font-normal opacity-60">{loading ? "" : counts.get(s.id) ?? 0}</span>
              </button>
              <ShortcutMenu
                name={s.name}
                first={idx === 0}
                last={idx === visible.length - 1}
                onEdit={() => editShortcut(s)}
                onDuplicate={() => duplicate(s)}
                onHide={() => patch({ id: s.id, hidden: true })}
                onMove={(d) => move(s.id, d)}
                onDelete={() => remove(s)}
              />
              {editing && (
                <button type="button" onClick={() => move(s.id, 1)} className="px-1 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Move right">
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setEditId(null);
            setCustom({ metric: "@ovr", topPct: 10, minMinutes: 900 });
            setBuilderOpen(true);
          }}
          className={`${mono} flex h-11 items-center gap-1.5 border border-dashed border-[var(--rule-strong)] px-4 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}
        >
          <Plus className="h-3.5 w-3.5" /> New shortcut
        </button>
      </div>
      <div className={`${mono} flex flex-wrap items-center justify-end gap-3 text-[11px] text-[var(--text-muted)]`}>
        {editing && hidden.length > 0 && (
          <span className="flex flex-wrap items-center gap-2">
            Hidden:
            {hidden.map((s) => (
              <button key={s.id} type="button" onClick={() => patch({ id: s.id, hidden: false })} className="inline-flex items-center gap-1 text-[var(--text)]">
                <Eye className="h-3 w-3" /> {s.name}
              </button>
            ))}
          </span>
        )}
        <button type="button" onClick={() => setEditing((e) => !e)} className="hover:text-[var(--text)]">
          {editing ? "Done" : hidden.length ? `Shortcuts = saved questions · ${hidden.length} hidden · Show / reorder` : "Shortcuts = saved questions · Reorder"}
        </button>
      </div>
      {msg && <p className="text-[12.5px] text-[var(--alert)]">{msg}</p>}
      {builtin && editing && <p className="text-[12px] text-[var(--text-dim)]">These are the default shortcuts; your first change saves a copy for your organisation.</p>}

      {error ? (
        <p className="py-16 text-center text-[13px] text-[var(--alert)]">{error}</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] gap-4 items-start">
          <div className="space-y-4 min-w-0">
            <div className="pn p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className={`${mono} text-[12px] text-[var(--text)]`} title={current ? describe(current.question) : ""}>
                  {current?.name || "—"} · {loading ? "…" : `${players.length} players`}
                </div>
                <div className="flex items-center gap-2">
                  <Segmented
                    value={mode}
                    options={[
                      { id: "cards", label: "Cards" },
                      { id: "table", label: "Table" },
                      { id: "scatter", label: "Scatter" },
                    ]}
                    onChange={setMode}
                  />
                  {players.length > 6 && (
                    <button type="button" onClick={() => setAll((a) => !a)} className={`${mono} px-1 text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
                      {all ? "Show less" : "See all →"}
                    </button>
                  )}
                </div>
              </div>
              {current && <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">{describe(current.question)}.</p>}
              {loading ? (
                <p className={`${mono} py-16 text-center text-[11px] text-[var(--text-dim)]`}>Loading players…</p>
              ) : !players.length ? (
                <p className="py-12 text-center text-[13px] text-[var(--text-dim)]">No player answers this question right now.</p>
              ) : mode === "cards" ? (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3">
                  {players.slice(0, all ? 60 : 6).map((p) => (
                    <PlayerCard key={p.id} p={p} selected={tray.includes(p.id)} onToggle={() => toggleTray(p.id)} extra={current?.question.rise != null ? `+${(riseMap.get(p.id) ?? 0).toFixed(2)} rating` : undefined} />
                  ))}
                </div>
              ) : mode === "table" ? (
                <ResultTable players={players.slice(0, all ? 200 : 15)} metric={current!.question.metric} pcts={pcts} rise={current?.question.rise != null ? riseMap : null} tray={tray} onToggle={toggleTray} />
              ) : (
                <MiniScatter players={players} metric={current!.question.metric} pcts={pcts} tray={tray} onToggle={toggleTray} />
              )}
            </div>
            {!loading && players.length > 0 && <Spotted players={players} all={data} rise={current?.question.rise != null ? riseMap : null} />}
          </div>

          <WhereTheyAre players={players} />
        </div>
      )}

      {/* Build your own question */}
      <div className="pn">
        <button type="button" onClick={() => setBuilderOpen((o) => !o)} className="flex w-full items-center justify-between px-5 py-4">
          <span className={`${mono} flex items-center gap-2 text-[12px] text-[var(--text)]`}>
            <Plus className="h-3.5 w-3.5" /> {editId ? "Edit shortcut" : "Build your own question"}
          </span>
          <span className={`${mono} flex items-center gap-2 text-[11px] text-[var(--text-muted)]`}>
            Position · Age · Metric · Group by {builderOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </span>
        </button>
        {builderOpen && (
          <Builder
            initial={custom || { metric: "@ovr", topPct: 10, minMinutes: 900 }}
            groupBy={groupBy}
            onGroupBy={setGroupBy}
            editing={editId ? (shortcuts || []).find((s) => s.id === editId) || null : null}
            onRun={(q) => {
              setCustom(q);
              setAll(false);
            }}
            onSave={async (name, q) => {
              try {
                if (editId) await call("/api/lab/shortcuts", { method: "PATCH", body: { id: editId, name, question: q } });
                else await call("/api/lab/shortcuts", { method: "POST", body: { name, icon: "sparkles", question: q } });
                setEditId(null);
                setCustom(null);
                setBuilderOpen(false);
                load();
              } catch (e: any) {
                setMsg(e.message);
              }
            }}
            onDelete={
              editId
                ? async () => {
                    await call(`/api/lab/shortcuts?id=${encodeURIComponent(editId)}`, { method: "DELETE" }).catch((e) => setMsg(e.message));
                    setEditId(null);
                    setCustom(null);
                    load();
                  }
                : undefined
            }
          />
        )}
        {builderOpen && custom && groupBy !== "none" && !loading && <Grouped players={players} by={groupBy} />}
      </div>
    </div>
  );
}

// ── Result pieces ─────────────────────────────────────────────────────────────────────────────────
/** v3.9 §4: ⋯ menu of a shortcut: Edit question · Duplicate · Hide from the bar · Reorder · Delete (with confirm). */
function ShortcutMenu({
  name,
  first,
  last,
  onEdit,
  onDuplicate,
  onHide,
  onMove,
  onDelete,
}: {
  name: string;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onHide: () => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const d = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setConfirm(false);
      }
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setConfirm(false);
      }
    };
    document.addEventListener("mousedown", d);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", d);
      document.removeEventListener("keydown", k);
    };
  }, [open]);
  const run = (fn: () => void) => () => {
    setOpen(false);
    setConfirm(false);
    fn();
  };
  const item = "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13.5px] text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)] disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-7 items-center justify-center text-[var(--text-dim)] hover:text-[var(--text)]"
        aria-label={`${name}: more actions`}
        title="More actions"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-50 w-[220px] border border-[var(--rule-strong)] bg-[var(--panel)] py-1 shadow-2xl">
          <button type="button" className={item} onClick={run(onEdit)}>
            <Pencil className="h-3.5 w-3.5" /> Edit question
          </button>
          <button type="button" className={item} onClick={run(onDuplicate)}>
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </button>
          <button type="button" className={item} onClick={run(onHide)}>
            <EyeOff className="h-3.5 w-3.5" /> Hide from the bar
          </button>
          <div className="flex items-center">
            <button type="button" className={item} disabled={first} onClick={run(() => onMove(-1))}>
              <ChevronLeft className="h-3.5 w-3.5" /> Move left
            </button>
            <button type="button" className={item} disabled={last} onClick={run(() => onMove(1))}>
              Move right <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="my-1 border-t border-[var(--rule)]" />
          {confirm ? (
            <div className="px-3 py-2">
              <p className="text-[12.5px] text-[var(--text)]">Delete “{name}”? This can’t be undone.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={run(onDelete)} className="h-7 bg-[#D21F12] px-3 font-mono text-[11px] font-bold uppercase text-white hover:bg-[#b01a0f]">
                  Delete
                </button>
                <button type="button" onClick={() => setConfirm(false)} className="h-7 border border-[var(--rule-strong)] px-3 font-mono text-[11px] uppercase text-[var(--text-muted)] hover:text-[var(--text)]">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={`${item} !text-[#D21F12]`} onClick={() => setConfirm(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function PlayerCard({ p, selected, onToggle, extra }: { p: LabPlayer; selected: boolean; onToggle: () => void; extra?: string }) {
  return (
    <div className={`flex gap-3 border p-3 ${selected ? "border-[var(--paper)]" : "border-[var(--rule-strong)]"}`}>
      <Link href={`/players/${p.id}`} className="flex h-[100px] w-[82px] shrink-0 items-end justify-center overflow-hidden bg-[#1C1C1B]">
        {p.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.photoUrl} alt="" className="mono-photo h-full w-full object-cover" loading="lazy" />
        ) : (
          <PlayerSilhouette className="h-[90%] w-[90%] text-[#5A5A57]" />
        )}
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/players/${p.id}`} className="min-w-0 font-display text-[24px] font-extrabold uppercase leading-[0.95] hover:underline">
            {p.name}
          </Link>
          <button type="button" onClick={onToggle} className="shrink-0 text-right" title={selected ? "Remove from compare" : "Add to compare"}>
            <div className="chrome-text font-num text-[34px] font-black leading-none">{p.ovr != null ? Math.round(p.ovr) : "—"}</div>
            <div className={`${mono} text-[10.5px] text-[var(--text-muted)]`}>Ovr</div>
          </button>
        </div>
        <div className={`${mono} mt-1.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]`}>
          <Bandera country={p.country} size="xs" />
          {p.age != null && <span>{p.age} yrs</span>}
          <span>· {groupCode(p.grupo)}</span>
          <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={14} />
        </div>
        <div className={`${mono} mt-1 truncate text-[11.5px] text-[var(--text-muted)]`}>{p.teamName}</div>
        {extra && <div className="mt-1 font-mono text-[11.5px] text-[var(--s-80)]">{extra}</div>}
      </div>
    </div>
  );
}

function ResultTable({
  players,
  metric,
  pcts,
  rise,
  tray,
  onToggle,
}: {
  players: LabPlayer[];
  metric: string;
  pcts: Map<string, Record<string, number | null>>;
  rise: Map<string, number> | null;
  tray: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-[14px]">
        <thead>
          <tr className={`${mono} border-b border-[var(--rule-strong)] text-[11px] text-[var(--text-dim)]`}>
            <th className="py-2 text-left font-normal">Player</th>
            <th className="py-2 text-left font-normal">Club</th>
            <th className="py-2 text-center font-normal">Age</th>
            <th className="py-2 text-center font-normal">Ovr</th>
            <th className="py-2 text-right font-normal">{metricOf(metric).short}</th>
            {rise && <th className="py-2 text-right font-normal">Rise</th>}
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.id} onClick={() => onToggle(p.id)} className={`h-11 cursor-pointer border-b border-[var(--rule)] ${tray.includes(p.id) ? "bg-[#151514]" : "hover:bg-[#121211]"}`}>
              <td className="font-semibold">{p.name}</td>
              <td className="text-[var(--text-muted)]">
                <span className="flex items-center gap-1.5">
                  <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={14} />
                  <span className="truncate">{p.teamName}</span>
                </span>
              </td>
              <td className="text-center font-mono">{p.age ?? "—"}</td>
              <td className="text-center font-num" style={{ color: scoreColor(p.ovr, 100) }}>
                {p.ovr != null ? Math.round(p.ovr) : "—"}
              </td>
              <td className="text-right font-num" style={{ color: scoreColor(pcts.get(p.id)?.[metric] ?? null, 100) }}>
                {fmtMetric(metric, p.v[metric])}
              </td>
              {rise && <td className="text-right font-num text-[var(--s-80)]">+{(rise.get(p.id) ?? 0).toFixed(2)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MiniScatter({
  players,
  metric,
  pcts,
  tray,
  onToggle,
}: {
  players: LabPlayer[];
  metric: string;
  pcts: Map<string, Record<string, number | null>>;
  tray: string[];
  onToggle: (id: string) => void;
}) {
  const xKey = metric === "@ovr" ? "@age" : metric;
  const pts = players.filter((p) => p.ovr != null && (xKey === "@age" ? p.age != null : p.v[xKey] != null));
  const xv = (p: LabPlayer) => (xKey === "@age" ? (p.age as number) : (p.v[xKey] as number));
  const xs = pts.map(xv);
  const ys = pts.map((p) => p.ovr as number);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys) - 2, Math.max(...ys) + 2];
  const W = 760;
  const H = 300;
  const sx = (v: number) => 40 + ((v - x0) / (x1 - x0 || 1)) * (W - 60);
  const sy = (v: number) => H - 30 - ((v - y0) / (y1 - y0 || 1)) * (H - 50);
  const top = new Set(pts.slice(0, 6).map((p) => p.id));
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <line x1={40} x2={W - 20} y1={H - 30} y2={H - 30} stroke="#1E1E1C" />
        <text x={W - 20} y={H - 10} textAnchor="end" className="fill-[#8A8A86] font-mono text-[11px] uppercase">
          {xKey === "@age" ? "Age" : metricOf(xKey).short} →
        </text>
        <text x={40} y={14} className="fill-[#8A8A86] font-mono text-[11px] uppercase">
          ↑ Overall
        </text>
        {pts.map((p) => (
          <g key={p.id} onClick={() => onToggle(p.id)} className="cursor-pointer">
            <circle cx={sx(xv(p))} cy={sy(p.ovr as number)} r={5} fill={scoreColor(xKey === "@age" ? p.ovr : pcts.get(p.id)?.[xKey] ?? null, 100)} stroke={tray.includes(p.id) ? "var(--paper)" : "none"} strokeWidth={2} />
            {top.has(p.id) && (
              <text x={sx(xv(p)) + 8} y={sy(p.ovr as number) + 4} className="fill-[var(--text)] text-[12.5px] font-semibold" style={{ paintOrder: "stroke", stroke: "#0C0C0C", strokeWidth: 3 }}>
                {p.name}
              </text>
            )}
            <title>{`${p.name} · ${p.teamName}`}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}

function WhereTheyAre({ players }: { players: LabPlayer[] }) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of players) if (p.compCountry) m.set(p.compCountry, (m.get(p.compCountry) || 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [players]);
  return (
    <div className="pn p-4 sm:p-5">
      <div className={`${mono} flex items-center justify-between text-[12px]`}>
        <span>Where they are</span>
        <span className="text-[11px] text-[var(--text-muted)]">By league</span>
      </div>
      <WorldMap
        className="mt-3"
        highlight={counts.map(([c]) => c)}
        points={players.slice(0, 120).map((p) => ({ id: p.id, country: p.compCountry, label: p.name, color: scoreColor(p.ovr, 100) }))}
      />
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
        {counts.slice(0, 8).map(([c, n]) => (
          <span key={c} className="flex items-center gap-1.5 font-num text-[14px]" title={c}>
            <Bandera country={c} size="sm" /> {n}
          </span>
        ))}
        {!counts.length && <span className="text-[12.5px] text-[var(--text-dim)]">No players to place.</span>}
      </div>
    </div>
  );
}

/** "Sponda spotted": 3 automatic patterns, one big number + one short line each (with the sample). */
function Spotted({ players, all, rise }: { players: LabPlayer[]; all: LabPlayer[]; rise: Map<string, number> | null }) {
  const cards: { big: string; line: string }[] = [];
  const n = players.length;

  const byCountry = new Map<string, number>();
  for (const p of players) if (p.compCountry) byCountry.set(p.compCountry, (byCountry.get(p.compCountry) || 0) + 1);
  const topC = Array.from(byCountry.entries()).sort((a, b) => b[1] - a[1])[0];
  if (topC) cards.push({ big: `${topC[1]} of ${n}`, line: `play in ${topC[0]}` });

  if (rise) {
    const top5 = players.slice(0, 5).map((p) => rise.get(p.id)).filter((v): v is number => v != null);
    if (top5.length) cards.push({ big: `+${(top5.reduce((a, b) => a + b, 0) / top5.length).toFixed(1)}`, line: `avg rating rise of the top ${top5.length} in 3 months` });
  } else {
    const ages = players.map((p) => p.age).filter((a): a is number => a != null);
    if (ages.length) cards.push({ big: `${(ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1)} yrs`, line: `average age of the ${ages.length} with a birth date` });
  }

  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[s.length >> 1] : null;
  };
  const vals = players.map((p) => p.marketValue).filter((v): v is number => v != null && v > 0);
  const grupos = new Set(players.map((p) => p.grupo));
  const t1 = all.filter((p) => p.clubTier === "T1" && grupos.has(p.grupo) && p.marketValue).map((p) => p.marketValue as number);
  const mv = med(vals);
  const mt1 = med(t1);
  if (mv != null && vals.length >= 3) {
    const fmt = mv >= 1e6 ? `€${(mv / 1e6).toFixed(1)}m` : `€${Math.round(mv / 1e3)}k`;
    const ratio = mt1 && mt1 > mv ? ` · ${Math.round(mt1 / mv)}× cheaper than T1` : "";
    cards.push({ big: fmt, line: `median value of ${vals.length} with a value${ratio}` });
  } else {
    const ovr = players.map((p) => p.ovr).filter((v): v is number => v != null);
    if (ovr.length) cards.push({ big: `${Math.round(ovr.reduce((a, b) => a + b, 0) / ovr.length)}`, line: `average overall of the ${ovr.length}` });
  }

  if (!cards.length) return null;
  return (
    <div className="pn p-4 sm:p-5">
      <div className={`${mono} flex items-center justify-between text-[12px]`}>
        <span>Sponda spotted</span>
        <span className="text-[11px] text-[var(--text-muted)]">{cards.length} patterns</span>
      </div>
      <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
        {cards.slice(0, 3).map((c) => (
          <div key={c.line} className="border border-[var(--rule-strong)] p-4">
            <div className="font-num text-[30px] leading-none">{c.big}</div>
            <div className="mt-2.5 text-[14.5px] text-[var(--text-muted)]">{c.line}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Grouped({ players, by }: { players: LabPlayer[]; by: "league" | "country" | "club" }) {
  const rows = useMemo(() => {
    const m = new Map<string, LabPlayer[]>();
    for (const p of players) {
      const k = by === "league" ? p.compName : by === "country" ? p.compCountry || "—" : p.teamName;
      m.set(k, [...(m.get(k) || []), p]);
    }
    return Array.from(m.entries()).sort((a, b) => b[1].length - a[1].length).slice(0, 20);
  }, [players, by]);
  return (
    <div className="border-t border-[var(--rule)] px-5 py-4">
      <div className={`${mono} pb-2 text-[11px] text-[var(--text-muted)]`}>Grouped by {by}</div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
        {rows.map(([k, ps]) => (
          <div key={k} className="flex items-center justify-between border-b border-[var(--rule)] py-2 text-[14px]">
            <span className="truncate">{k}</span>
            <span className="font-mono text-[12.5px] text-[var(--text-muted)]">
              {ps.length} · avg ovr {Math.round(ps.reduce((a, p) => a + (p.ovr || 0), 0) / ps.length)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Sentence builder ──────────────────────────────────────────────────────────────────────────────
function Builder({
  initial,
  groupBy,
  onGroupBy,
  editing,
  onRun,
  onSave,
  onDelete,
}: {
  initial: Question;
  groupBy: "none" | "league" | "country" | "club";
  onGroupBy: (g: "none" | "league" | "country" | "club") => void;
  editing: Shortcut | null;
  onRun: (q: Question) => void;
  onSave: (name: string, q: Question) => void;
  onDelete?: () => void;
}) {
  const [q, setQ] = useState<Question>(initial);
  const [name, setName] = useState(editing?.name || "");
  useEffect(() => {
    setQ(initial);
    setName(editing?.name || "");
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (v: number | undefined, on: (n: number | undefined) => void, w = "w-14", ph = "") => (
    <input
      type="number"
      value={v ?? ""}
      placeholder={ph}
      onChange={(e) => on(e.target.value === "" ? undefined : Number(e.target.value))}
      className={`${w} h-9 border-b border-[var(--text-dim)] bg-transparent text-center font-num text-[16px] outline-none focus:border-[var(--paper)]`}
    />
  );
  const tiers = ["T1", "T2", "T3", "T4", "T5", "T6", "T7"];
  return (
    <div className="space-y-4 border-t border-[var(--rule)] px-5 py-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3 text-[17px] leading-relaxed">
        <span>Show</span>
        <Dropdown value={q.positions?.length ? q.positions.map(groupCode).join(" · ") : "every position"} pill width={240}>
          {() => (
            <div>
              {POSITION_GROUPS.map((g) => {
                const on = !!q.positions?.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setQ({ ...q, positions: on ? q.positions!.filter((x) => x !== g.id) : [...(q.positions || []), g.id] })}
                    className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${on ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}
                  >
                    {on ? "✓ " : ""}
                    {g.label}
                  </button>
                );
              })}
            </div>
          )}
        </Dropdown>
        <span>aged</span>
        {num(q.ageMin, (n) => setQ({ ...q, ageMin: n }), "w-12", "15")}
        <span>–</span>
        {num(q.ageMax, (n) => setQ({ ...q, ageMax: n }), "w-12", "40")}
        <span>in the top</span>
        {num(q.topPct, (n) => setQ({ ...q, topPct: n }), "w-12", "all")}
        <span>% for</span>
        <Dropdown value={metricOf(q.metric).short} pill width={340}>
          {(close) => (
            <MetricPicker
              value={q.metric}
              onPick={(k) => {
                setQ({ ...q, metric: k });
                close();
              }}
            />
          )}
        </Dropdown>
        <span>with at least</span>
        {num(q.minMinutes, (n) => setQ({ ...q, minMinutes: n }), "w-16", "0")}
        <span>minutes.</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <label className="flex items-center gap-2 text-[14px] text-[var(--text-muted)]">
          <input type="checkbox" checked={!!q.freeNextWindow} onChange={(e) => setQ({ ...q, freeNextWindow: e.target.checked || undefined })} />
          Contract ends before the next window
        </label>
        <label className="flex items-center gap-2 text-[14px] text-[var(--text-muted)]">
          <input type="checkbox" checked={q.peers === "age"} onChange={(e) => setQ({ ...q, peers: e.target.checked ? "age" : undefined })} />
          Top % for her age
        </label>
        <span className="flex items-center gap-1.5">
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Club tier</span>
          {tiers.map((t) => {
            const on = !!q.clubTiers?.includes(t);
            return (
              <button
                key={t}
                type="button"
                onClick={() => setQ({ ...q, clubTiers: on ? q.clubTiers!.filter((x) => x !== t) : [...(q.clubTiers || []), t].sort() })}
                className={`h-7 w-8 border font-mono text-[11px] font-bold ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)]"}`}
              >
                {t}
              </button>
            );
          })}
        </span>
        <span className="flex items-center gap-2">
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Group by</span>
          <Segmented
            value={groupBy}
            options={[
              { id: "none", label: "None" },
              { id: "league", label: "League" },
              { id: "country", label: "Country" },
              { id: "club", label: "Club" },
            ]}
            onChange={onGroupBy}
          />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onRun(q)} className={`${mono} h-10 bg-[var(--paper)] px-5 text-[11.5px] font-bold text-[var(--ink)]`}>
          Show players
        </button>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Shortcut name"
          className="h-10 w-48 border border-[var(--rule-strong)] bg-black/30 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
        />
        <button type="button" disabled={!name.trim()} onClick={() => onSave(name.trim(), q)} className={`${mono} h-10 border border-[var(--rule-strong)] px-4 text-[11.5px] disabled:opacity-40`}>
          {editing ? "Save changes" : "Save as shortcut"}
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} className={`${mono} h-10 px-3 text-[11.5px] text-[var(--alert)]`}>
            Delete shortcut
          </button>
        )}
      </div>
    </div>
  );
}
