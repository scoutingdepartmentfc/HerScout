"use client";

/**
 * RATING_SPEC «Cuadro de pesos editable» (mockup 14a_rating_weights).
 * - Official weights (admin only): versions with comment, restore, reset to Sponda default; saving recomputes scores.
 * - "Try for me only": the user's own weights, shown only to her with a "Custom weights" notice across the app.
 * - Display order (By weight | Custom, drag ⠿): per user and position, display only (the rating does not change).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, Unlock, GripVertical, RotateCcw, Search } from "lucide-react";
import { rebalance, RATING_POSITIONS, type PositionWeights, type RatingMetricDef, type RatingPosition, type WeightedMetric } from "@/lib/ratingCatalogue";
import { scoreColor } from "@/lib/scorePalette";
import { useMetricOrder, orderMetrics } from "@/lib/metricOrder";
import { notifyWeightsChanged } from "@/lib/customWeights";

type WeightsSet = Record<RatingPosition, PositionWeights>;
type Mode = "official" | "test";

const POS_LABEL: Record<RatingPosition, string> = { GK: "GK", CB: "CB", FB: "FB", DMF: "CDM", CMF: "CM", AMF: "CAM", W: "W", CF: "ST" };
const POS_NAME: Record<RatingPosition, string> = {
  GK: "Goalkeeper", CB: "Centre-back", FB: "Full-back", DMF: "Defensive midfielder", CMF: "Midfielder",
  AMF: "Attacking midfielder", W: "Winger", CF: "Striker",
};
const BONUS_DEFAULT: RatingPosition[] = ["CB", "FB", "DMF"];

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const mono = "font-mono uppercase tracking-[0.08em]";

interface Version {
  id: string | null;
  version: number;
  position: string | null;
  comment: string | null;
  created_by: string | null;
  created_at: string | null;
  is_current: boolean;
}

interface PreviewRow {
  playerId: string;
  name: string;
  photoUrl: string | null;
  team: string | null;
  now: number | null;
  next: number | null;
  rankNow: number | null;
  rankNew: number | null;
}

export function RatingWeightsManager({ canEditOfficial = false }: { canEditOfficial?: boolean }) {
  const [mode, setMode] = useState<Mode>(canEditOfficial ? "official" : "test");
  const [official, setOfficial] = useState<WeightsSet | null>(null);
  const [defaults, setDefaults] = useState<WeightsSet | null>(null);
  const [catalogue, setCatalogue] = useState<RatingMetricDef[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [tableMissing, setTableMissing] = useState(false);
  const [test, setTest] = useState<{ active: boolean; weights: WeightsSet | null }>({ active: false, weights: null });
  const [draft, setDraft] = useState<WeightsSet | null>(null);
  const [pos, setPos] = useState<RatingPosition>("CF");
  const [msg, setMsg] = useState<React.ReactNode>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const base: WeightsSet | null = mode === "official" ? official : test.weights || official;
  const label = useCallback((key: string) => catalogue.find((c) => c.key === key)?.label || key, [catalogue]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/rating-weights", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to load weights");
      setOfficial(j.official);
      setDefaults(j.defaults);
      setCatalogue(j.catalogue || []);
      setTest(j.test || { active: false, weights: null });
      if (canEditOfficial) {
        const a = await fetch("/api/admin/rating-weights", { cache: "no-store" });
        const aj = await a.json();
        if (a.ok) {
          setVersions(aj.versions || []);
          setTableMissing(!!aj.tableMissing);
        }
      }
      return j;
    } catch (e: any) {
      setError(e.message);
      return null;
    }
  }, [canEditOfficial]);

  useEffect(() => {
    load().then((j) => {
      if (!j) return;
      setDraft(clone(canEditOfficial ? j.official : j.test?.weights || j.official));
    });
  }, [load, canEditOfficial]);

  // Switching between official and "try for me only" starts from that set
  const switchMode = (m: Mode) => {
    setMode(m);
    setMsg(null);
    setDraft(clone(m === "official" ? official! : test.weights || official!));
  };

  // ── editing ──
  const cur = draft?.[pos];
  const was = base?.[pos];
  const total = cur ? cur.metrics.reduce((a, m) => a + m.weight, 0) : 0;
  const dirty = !!(draft && base && JSON.stringify(draft) !== JSON.stringify(base));

  const update = (pw: PositionWeights) => setDraft((d) => (d ? { ...d, [pos]: pw } : d));

  const setWeight = (key: string, value: number) => {
    if (!cur) return;
    const metrics = rebalance(cur.metrics, key, value);
    const locked = metrics.filter((m) => m.locked && m.key !== key);
    const newW = metrics.find((m) => m.key === key)!.weight;
    const oldW = cur.metrics.find((m) => m.key === key)!.weight;
    update({ ...cur, metrics });
    if (newW === oldW) return;
    setMsg(
      <>
        You {newW > oldW ? "raised" : "lowered"} <b className="text-[var(--text)]">{label(key)}</b> to {newW} %. The unlocked metrics went{" "}
        {newW > oldW ? "down" : "up"} in proportion
        {locked.length ? (
          <>
            ; {locked.map((m, i) => (
              <React.Fragment key={m.key}>
                {i ? ", " : ""}
                <b className="text-[var(--text)]">{label(m.key)}</b>
              </React.Fragment>
            ))}{" "}
            {locked.length > 1 ? "are" : "is"} locked and stayed.
          </>
        ) : (
          "."
        )}
      </>
    );
  };

  const toggleLock = (key: string) =>
    cur && update({ ...cur, metrics: cur.metrics.map((m) => (m.key === key ? { ...m, locked: !m.locked } : m)) });

  const swapMetric = (oldKey: string, newKey: string) => {
    if (!cur || oldKey === newKey) return;
    update({ ...cur, metrics: cur.metrics.map((m) => (m.key === oldKey ? { ...m, key: newKey } : m)) });
    setMsg(
      <>
        <b className="text-[var(--text)]">{label(newKey)}</b> replaces {label(oldKey)} with the same weight.
      </>
    );
  };

  // ── display order (per user and position; the rating does not change) ──
  const { order, setPositionOrder, setOrderMode } = useMetricOrder();
  const shown: WeightedMetric[] = cur ? orderMetrics(cur.metrics, order, pos) : [];
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [orderToast, setOrderToast] = useState<{ name: string; place: number; prev: string[] | null } | null>(null);
  const onDrop = (targetKey: string) => {
    if (!dragKey || dragKey === targetKey) return;
    const keys = shown.map((m) => m.key);
    const prev = order.custom?.[pos] || null;
    const from = keys.indexOf(dragKey);
    const to = keys.indexOf(targetKey);
    keys.splice(to, 0, keys.splice(from, 1)[0]);
    setPositionOrder(pos, keys);
    setOrderToast({ name: label(dragKey), place: to + 1, prev });
    setDragKey(null);
  };

  // ── save ──
  const nextVersion = (versions.reduce((a, v) => Math.max(a, v.version), 0) || 0) + 1;
  const saveOfficial = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/rating-weights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", weights: draft, position: pos, comment }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to save");
      setComment("");
      notifyWeightsChanged();
      setNotice(`Saved as version ${j.saved?.version}. Player profiles use it now; lists and rankings update in 2–3 minutes.`);
      const fresh = await load();
      if (fresh) setDraft(clone(fresh.official));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveTest = async (active: boolean) => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rating-weights", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active, weights: draft }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed to save");
      setTest({ active, weights: clone(draft) });
      notifyWeightsChanged();
      setNotice(active ? "Custom weights on: player profiles use your weights, only for you." : "Custom weights off: you see the official scores.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (v: Version) => {
    if (!window.confirm(v.id ? `Restore version ${v.version}? Every score will be recomputed.` : "Reset to the Sponda default? Every score will be recomputed.")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/rating-weights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v.id ? { action: "restore", id: v.id } : { action: "reset" }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      notifyWeightsChanged();
      setNotice(
        `${v.id ? `Version ${v.version} is current.` : "Back to the Sponda default."} Player profiles use it now; lists and rankings update in 2–3 minutes.`
      );
      const fresh = await load();
      if (fresh) setDraft(clone(fresh.official));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const resetToDefault = () => {
    if (!defaults || !draft) return;
    if (mode === "official" && canEditOfficial) return restore({ id: null } as Version);
    setDraft({ ...draft, [pos]: clone(defaults[pos]) });
    setMsg(<>{POS_LABEL[pos]} back to the Sponda default (not saved yet).</>);
  };

  if (error && !draft) return <div className="text-xs text-rose-400 py-2">{error}</div>;
  if (!draft || !cur || !was) return <div className="text-xs text-[var(--text-muted)] py-6">Loading rating weights…</div>;

  return (
    <section className="space-y-4">
      {/* Title + editing mode */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="page-title">Rating weights</h2>
          <p className="page-subtitle">Choose how much each metric counts in the rating of each position. Always 100 %.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Editing</span>
          <div className="flex border border-[var(--rule)]">
            {canEditOfficial && (
              <button
                onClick={() => switchMode("official")}
                className={`${mono} text-[11px] px-3 py-1.5 ${mode === "official" ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
              >
                Organisation · Official
              </button>
            )}
            <button
              onClick={() => switchMode("test")}
              className={`${mono} text-[11px] px-3 py-1.5 ${mode === "test" ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
            >
              Try for me only
            </button>
          </div>
        </div>
      </div>

      {tableMissing && mode === "official" && (
        <div className="border border-[var(--alert)] px-3 py-2 text-xs text-[var(--text)]">
          The rating_weights table is not in the database yet (migration 20261214120000_rating_weights.sql): you can try
          weights, but saving official versions needs the migration.
        </div>
      )}
      {notice && <div className="border border-[var(--rule)] px-3 py-2 text-xs text-[var(--text)]">{notice}</div>}
      {error && <div className="text-xs text-rose-400">{error}</div>}

      <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)_340px]">
        {/* Positions */}
        <nav className="border border-[var(--rule)] p-2 h-fit">
          {RATING_POSITIONS.map((p) => {
            const changed = JSON.stringify(draft[p]) !== JSON.stringify(base![p]);
            return (
              <button
                key={p}
                onClick={() => {
                  setPos(p);
                  setMsg(null);
                }}
                className={`w-full flex items-center justify-between px-3 py-3 ${pos === p ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text)] hover:bg-white/5"}`}
              >
                <span className="font-mono text-sm font-semibold">
                  {POS_LABEL[p]}
                  {changed && <span className="ml-1 text-[var(--text-muted)]">•</span>}
                </span>
                <span className={`font-mono text-[11px] ${pos === p ? "text-[var(--ink)]/70" : "text-[var(--text-muted)]"}`}>8 metrics</span>
              </button>
            );
          })}
        </nav>

        {/* Editor */}
        <div className="border border-[var(--rule)] p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h3 className="font-[family-name:var(--f-head)] text-3xl uppercase text-[var(--text)]">
                {POS_LABEL[pos]} · {POS_NAME[pos]}
              </h3>
              <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>8 metrics · common to Opta and Wyscout</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Total</span>
              <span className="font-[family-name:var(--f-num)] text-3xl text-[var(--text)] tabular-nums">{total}</span>
              <span className="text-[var(--text-muted)]">%</span>
              <span className={`${mono} text-[10px] px-2 py-0.5 border ${total === 100 ? "border-[var(--paper)] text-[var(--text)]" : "border-[var(--alert)] text-[var(--alert)]"}`}>
                {total === 100 ? "✓ Balanced" : "Not 100"}
              </span>
            </div>
          </div>

          {/* Stacked bar */}
          <div className="flex h-12 w-full gap-px">
            {shown.map((m, i) => (
              <div
                key={m.key}
                style={{ width: `${m.weight}%`, background: `color-mix(in srgb, var(--paper) ${Math.max(14, 92 - i * 10)}%, transparent)` }}
                className="min-w-0 px-1.5 py-1 text-[var(--ink)] overflow-hidden"
                title={`${label(m.key)} · ${m.weight} %`}
              >
                <div className="font-mono text-sm leading-none">{m.weight}</div>
                <div className="font-mono text-[9px] uppercase truncate mt-1">{RATING_SHORT(catalogue, m.key)}</div>
              </div>
            ))}
          </div>
          {msg && <p className="text-sm text-[var(--text-muted)]">{msg}</p>}

          {/* Order */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {orderToast ? (
              <div className="flex items-center gap-3 border border-[var(--rule)] px-3 py-1.5 text-sm">
                <GripVertical className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                <span>
                  <b>{orderToast.name}</b> moved to {ordinal(orderToast.place)} · display order saved for you · rating unchanged
                </span>
                <button
                  className={`${mono} text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}
                  onClick={() => {
                    setPositionOrder(pos, orderToast.prev);
                    setOrderToast(null);
                  }}
                >
                  Undo
                </button>
              </div>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">Drag ⠿ to change the order you see the metrics in (profile, Positional stats, Compare).</span>
            )}
            <div className="flex items-center gap-2">
              <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Order</span>
              <div className="flex border border-[var(--rule)]">
                {(["weight", "custom"] as const).map((o) => (
                  <button
                    key={o}
                    onClick={() => setOrderMode(o, o === "custom" && !order.custom?.[pos] ? { [pos]: shown.map((m) => m.key) } : undefined)}
                    className={`${mono} text-[11px] px-3 py-1 ${order.mode === o ? "bg-[var(--paper)] text-[var(--ink)]" : "text-[var(--text-muted)]"}`}
                  >
                    {o === "weight" ? "By weight" : "Custom"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Rows */}
          <div className="divide-y divide-[var(--rule)]">
            {shown.map((m, i) => {
              const before = was.metrics.find((x) => x.key === m.key)?.weight;
              const used = new Set(cur.metrics.map((x) => x.key));
              return (
                <div
                  key={m.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDrop(m.key)}
                  className={`grid grid-cols-[16px_12px_minmax(110px,190px)_minmax(80px,1fr)_28px_58px_32px] items-center gap-2 py-2.5 ${dragKey === m.key ? "opacity-40" : ""}`}
                >
                  <span
                    draggable
                    onDragStart={() => setDragKey(m.key)}
                    onDragEnd={() => setDragKey(null)}
                    className="cursor-grab text-[var(--text-muted)]"
                    title="Drag to reorder (display only)"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="font-mono text-xs text-[var(--text-muted)]">{i + 1}</span>
                  <select
                    value={m.key}
                    onChange={(e) => swapMetric(m.key, e.target.value)}
                    className="bg-[var(--panel)] border border-[var(--rule)] px-2 py-1.5 text-sm text-[var(--text)] min-w-0"
                    title={catalogue.find((c) => c.key === m.key)?.approx || undefined}
                  >
                    {catalogue
                      .filter((c) => c.key === m.key || !used.has(c.key))
                      .map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                          {c.approx ? " *" : ""}
                        </option>
                      ))}
                  </select>
                  <div className={`relative h-[14px] min-w-[80px] ${m.locked ? "opacity-40" : ""}`}>
                    <div className="absolute inset-x-0 top-[6px] h-[2px] bg-[var(--rule-strong)]" />
                    <div className="absolute left-0 top-[6px] h-[2px] bg-[var(--paper)]" style={{ width: `${m.weight}%` }} />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={m.weight}
                      disabled={m.locked}
                      onChange={(e) => setWeight(m.key, Number(e.target.value))}
                      className="sp-range absolute inset-0 w-full"
                      aria-label={`${label(m.key)} weight`}
                    />
                  </div>
                  <span className="font-mono text-[10px] leading-tight text-[var(--text-muted)] text-right">
                    {before != null && before !== m.weight ? (
                      <>
                        was
                        <br />
                        {before}
                      </>
                    ) : before == null ? (
                      "new"
                    ) : null}
                  </span>
                  <span className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={m.weight}
                      disabled={m.locked}
                      onChange={(e) => setWeight(m.key, Number(e.target.value))}
                      className="w-12 bg-transparent border border-[var(--rule)] px-1 py-1 text-center font-mono text-sm text-[var(--text)] disabled:opacity-60"
                    />
                    <span className="text-[var(--text-muted)] text-xs">%</span>
                  </span>
                  <button
                    onClick={() => toggleLock(m.key)}
                    className={`h-8 w-8 flex items-center justify-center border ${m.locked ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]" : "border-[var(--rule)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                    title={m.locked ? "Locked: auto-balance never moves it" : "Lock this weight"}
                  >
                    {m.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Goal bonus */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={cur.bonusEnabled}
                onChange={(e) => update({ ...cur, bonusEnabled: e.target.checked })}
                className="accent-[var(--paper)]"
              />
              <span className="text-sm text-[var(--text)]">Goal bonus</span>
              <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>
                {cur.bonusEnabled ? "On" : "Off"} for {POS_LABEL[pos]} · default on for {BONUS_DEFAULT.map((p) => POS_LABEL[p]).join(", ")} · max +
              </span>
              <input
                type="number"
                min={0}
                max={10}
                value={cur.bonusMax}
                onChange={(e) => update({ ...cur, bonusMax: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })}
                className="w-10 bg-transparent border border-[var(--rule)] px-1 py-0.5 text-center font-mono text-xs text-[var(--text)]"
              />
            </label>
            <span className={`${mono} text-[10.5px] text-[var(--text-muted)]`}>Drag in steps of 5 · auto-balance rounds to 1 % · * approximate in one provider</span>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--rule)] pt-4">
            <button onClick={resetToDefault} disabled={busy} className={`${mono} text-[11px] flex items-center gap-2 border border-[var(--rule)] px-3 py-2 text-[var(--text)] hover:bg-white/5`}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset to Sponda default
            </button>
            {mode === "official" ? (
              <div className="flex items-center gap-2">
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Comment: more weight to xG…"
                  className="w-64 bg-transparent border border-[var(--rule)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)]"
                />
                <button
                  onClick={saveOfficial}
                  disabled={busy || !dirty || tableMissing}
                  className={`${mono} text-[11px] px-4 py-2 bg-[var(--paper)] text-[var(--ink)] disabled:opacity-40`}
                >
                  Save as version {nextVersion}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {test.active && (
                  <button onClick={() => saveTest(false)} disabled={busy} className={`${mono} text-[11px] px-3 py-2 border border-[var(--rule)] text-[var(--text)]`}>
                    Stop trying · back to official
                  </button>
                )}
                <button onClick={() => saveTest(true)} disabled={busy} className={`${mono} text-[11px] px-4 py-2 bg-[var(--paper)] text-[var(--ink)] disabled:opacity-40`}>
                  {test.active ? "Update my custom weights" : "Try these weights for me"}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Preview + versions */}
        <aside className="space-y-4 min-w-0">
          <Preview position={pos} draft={cur} base={was} />
          {mode === "official" && canEditOfficial && (
            <div className="border border-[var(--rule)] p-4">
              <div className={`${mono} text-[11px] text-[var(--text-muted)] mb-2`}>Versions</div>
              <div className="divide-y divide-[var(--rule)]">
                {versions.map((v) => (
                  <div key={v.id ?? "default"} className="flex items-center gap-3 py-2">
                    <span className="font-mono text-xs border border-[var(--rule)] px-1.5 py-0.5">{v.id ? `V${v.version}` : "SD"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-[var(--text)] truncate">{v.comment || (v.position ? `${POS_LABEL[v.position as RatingPosition] || v.position} weights` : "Weights")}</div>
                      <div className={`${mono} text-[10px] text-[var(--text-muted)]`}>
                        {v.created_by || "—"}
                        {v.created_at ? ` · ${new Date(v.created_at).toLocaleDateString("en-GB")}` : ""}
                      </div>
                    </div>
                    {v.is_current ? (
                      <span className={`${mono} text-[10.5px] text-[var(--text)]`}>● Current</span>
                    ) : (
                      <button onClick={() => restore(v)} disabled={busy} className={`${mono} text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function RATING_SHORT(catalogue: RatingMetricDef[], key: string) {
  return catalogue.find((c) => c.key === key)?.shortLabel || key;
}

function ordinal(n: number) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

/** Live preview (no writes): one player now → new, and the top 10 of the position in a chosen league. */
function Preview({ position, draft, base }: { position: RatingPosition; draft: PositionWeights; base: PositionWeights }) {
  const [player, setPlayer] = useState<{ id: string; name: string } | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<any[]>([]);
  const [leagues, setLeagues] = useState<any[]>([]);
  const [leagueId, setLeagueId] = useState<string>("");
  const [data, setData] = useState<{ player: PreviewRow | null; top: PreviewRow[]; leaves: PreviewRow[]; league: any } | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    fetch("/api/rating-weights/lookup?type=leagues")
      .then((r) => r.json())
      .then((j) => {
        setLeagues(j.items || []);
        const ligaF = (j.items || []).find((l: any) => /Primera Divisi/.test(l.name)) || (j.items || [])[0];
        if (ligaF) setLeagueId(ligaF.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return setHits([]);
    const t = setTimeout(() => {
      fetch(`/api/rating-weights/lookup?type=players&q=${encodeURIComponent(q.trim())}`)
        .then((r) => r.json())
        .then((j) => setHits(j.items || []))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const key = useMemo(() => JSON.stringify({ position, draft, base, player: player?.id, leagueId }), [position, draft, base, player, leagueId]);
  useEffect(() => {
    if (!leagueId && !player) return;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      setErr(null);
      try {
        const res = await fetch("/api/rating-weights/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ position, draft, base, playerId: player?.id, competitionId: player ? undefined : leagueId }),
        });
        const j = await res.json();
        if (my !== seq.current) return;
        if (!res.ok) throw new Error(j.error || "Preview failed");
        setData(j);
      } catch (e: any) {
        if (my === seq.current) setErr(e.message);
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const Score = ({ v, big }: { v: number | null | undefined; big?: boolean }) => (
    <span className={`font-[family-name:var(--f-num)] tabular-nums ${big ? "text-4xl" : "text-sm"}`} style={{ color: v == null ? "var(--text-muted)" : scoreColor(v) }}>
      {v == null ? "—" : Math.round(v)}
    </span>
  );

  return (
    <>
      <div className="border border-[var(--rule)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Preview · one player</span>
          {player && (
            <button onClick={() => setPlayer(null)} className={`${mono} text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
              Clear
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-[var(--text-muted)]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a player…"
            className="w-full bg-transparent border border-[var(--rule)] pl-7 pr-2 py-1.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)]"
          />
          {hits.length > 0 && (
            <div className="absolute z-10 mt-1 w-full border border-[var(--rule)] bg-[var(--panel)]">
              {hits.map((h) => (
                <button
                  key={h.id}
                  onClick={() => {
                    setPlayer({ id: h.id, name: h.match_name || h.name });
                    setQ("");
                    setHits([]);
                  }}
                  className="block w-full text-left px-2 py-1.5 text-sm hover:bg-white/5"
                >
                  {h.name} <span className="text-[var(--text-muted)] text-xs">{h.current_league_name || ""}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {player && data?.player ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-base font-semibold text-[var(--text)] truncate">{data.player.name}</div>
              <div className={`${mono} text-[10.5px] text-[var(--text-muted)] truncate`}>
                {data.player.team || ""} · {data.league?.name || ""}
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="text-center">
                <Score v={data.player.now} big />
                <div className={`${mono} text-[10px] text-[var(--text-muted)]`}>Now</div>
              </div>
              <span className="text-[var(--text-muted)] pb-5">→</span>
              <div className="text-center">
                <Score v={data.player.next} big />
                <div className={`${mono} text-[10px] text-[var(--text-muted)]`}>New</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-[var(--text-muted)]">{player ? (loading ? "Calculating…" : "No data for her in this position.") : "Pick a player to see her score before → after."}</div>
        )}
      </div>

      <div className="border border-[var(--rule)] p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Preview · top 10 {data?.league?.name && player ? `· ${data.league.name}` : ""}</span>
          <select
            value={leagueId}
            onChange={(e) => {
              setLeagueId(e.target.value);
              setPlayer(null);
            }}
            className="max-w-[150px] bg-[var(--panel)] border border-[var(--rule)] px-1.5 py-0.5 text-xs text-[var(--text)]"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.tier} · {l.name}
              </option>
            ))}
          </select>
        </div>
        {err && <div className="text-xs text-rose-400">{err}</div>}
        <div className={`grid grid-cols-[18px_minmax(0,1fr)_36px_36px_34px] gap-2 ${mono} text-[10px] text-[var(--text-muted)]`}>
          <span>#</span>
          <span>Player</span>
          <span className="text-right">Now</span>
          <span className="text-right">New</span>
          <span />
        </div>
        <div className={loading ? "opacity-50" : ""}>
          {(data?.top || []).map((r, i) => {
            const moved = r.rankNow ? r.rankNow - (i + 1) : null;
            return (
              <div key={r.playerId} className="grid grid-cols-[18px_minmax(0,1fr)_36px_36px_34px] gap-2 items-center py-1.5 border-t border-[var(--rule)]">
                <span className="font-mono text-xs text-[var(--text-muted)]">{i + 1}</span>
                <span className="text-sm text-[var(--text)] truncate">{r.name}</span>
                <span className="text-right">
                  <Score v={r.now} />
                </span>
                <span className="text-right">
                  <Score v={r.next} />
                </span>
                <span className="font-mono text-[10.5px] text-right text-[var(--text-muted)]">
                  {!r.rankNow || r.rankNow > 10 ? "new" : moved ? (moved > 0 ? `▲${moved}` : `▼${-moved}`) : "="}
                </span>
              </div>
            );
          })}
        </div>
        {!!data?.leaves?.length && (
          <p className="text-xs text-[var(--text-muted)]">
            Leaves the top 10:{" "}
            {data.leaves.map((r, i) => (
              <React.Fragment key={r.playerId}>
                {i ? ", " : ""}
                <b className="text-[var(--text)]">{r.name}</b> ({r.rankNow}th → {r.rankNew ? `${r.rankNew}th` : "—"})
              </React.Fragment>
            ))}
            .
          </p>
        )}
      </div>
    </>
  );
}
