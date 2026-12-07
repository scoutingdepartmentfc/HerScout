"use client";

import React, { useMemo } from "react";
import { Check, Plus } from "lucide-react";
import { Dropdown, HistSlider, MetricPicker, Segmented, Toggle, mono } from "./controls";
import { LabPlayer, POSITION_GROUPS, fmtMetric, metricOf } from "./labData";
import { DEFAULT_DISPLAY, DEFAULT_FILTERS, LabDisplay, MetricFilter, monthsLeft, useLab } from "./labState";

const TIER_LABEL: Record<string, string> = { L1: "L1", L2: "L2", L3: "L3", L4: "L4", L5: "L5" };

function Check2({ on }: { on: boolean }) {
  return (
    <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--text-dim)]"}`}>
      {on && <Check className="h-3 w-3" strokeWidth={3} />}
    </span>
  );
}

/** One-line filter bar of The Lab (SPEC v3.7 §5d). `pool` = every player of the dataset. */
export function FilterBar({
  pool,
  pcts,
  count,
  hide = [],
}: {
  pool: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  count: number;
  hide?: ("position" | "metrics")[];
}) {
  const { filters: f, setFilters } = useLab();
  const set = (p: Partial<typeof f>) => setFilters((prev) => ({ ...prev, ...p }));

  const comps = useMemo(() => {
    const m = new Map<string, { id: string; name: string; country: string | null; tier: string | null; n: number }>();
    for (const p of pool) {
      const c = m.get(p.compId) || { id: p.compId, name: p.compName, country: p.compCountry, tier: p.compTier, n: 0 };
      c.n++;
      m.set(p.compId, c);
    }
    return Array.from(m.values()).sort((a, b) => b.n - a.n);
  }, [pool]);
  const tiers = useMemo(() => Array.from(new Set(pool.map((p) => p.compTier).filter((t): t is string => !!t && !!TIER_LABEL[t]))).sort(), [pool]);
  const ages = useMemo(() => pool.map((p) => p.age).filter((a): a is number => a != null), [pool]);
  const minutes = useMemo(() => pool.map((p) => p.minutes), [pool]);
  const maxMin = useMemo(() => Math.max(900, ...minutes.slice(0, 5000)), [minutes]);

  const posLabel = f.positions.length ? f.positions.map((g) => POSITION_GROUPS.find((x) => x.id === g)?.code).join("·") : "All";
  const leagueLabel =
    f.comps.length || f.tiers.length
      ? [f.comps.length ? `${f.comps.length}` : "", f.tiers.map((t) => TIER_LABEL[t]).join("–")].filter(Boolean).join(" · ")
      : "All";

  const updateMetric = (i: number, mf: Partial<MetricFilter>) => set({ metrics: f.metrics.map((x, k) => (k === i ? { ...x, ...mf } : x)) });

  return (
    <div className="pn flex flex-wrap items-center gap-2 px-3 py-2.5">
      {!hide.includes("position") && (
        <Dropdown label="Position" value={posLabel} active={!!f.positions.length} width={260}>
          {() => (
            <div className="space-y-0.5">
              {POSITION_GROUPS.map((g) => {
                const on = f.positions.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => set({ positions: on ? f.positions.filter((x) => x !== g.id) : [...f.positions, g.id] })}
                    className="flex w-full items-center gap-2.5 px-1 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)]"
                  >
                    <Check2 on={on} />
                    <span className="w-8 font-mono text-[11.5px] text-[var(--text-muted)]">{g.code}</span>
                    {g.label}
                  </button>
                );
              })}
            </div>
          )}
        </Dropdown>
      )}

      <Dropdown label="Leagues" value={leagueLabel} active={!!(f.comps.length || f.tiers.length)} width={340}>
        {() => (
          <div>
            {!!tiers.length && (
              <div className="flex items-center gap-1.5 pb-2">
                <span className={`${mono} mr-1 text-[10.5px] text-[var(--text-dim)]`}>League tier</span>
                {tiers.map((t) => {
                  const on = f.tiers.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => set({ tiers: on ? f.tiers.filter((x) => x !== t) : [...f.tiers, t] })}
                      className={`h-7 w-9 border font-mono text-[11px] font-bold ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)]"}`}
                    >
                      {TIER_LABEL[t]}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="max-h-[300px] overflow-y-auto">
              {comps.map((c) => {
                const on = f.comps.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => set({ comps: on ? f.comps.filter((x) => x !== c.id) : [...f.comps, c.id] })}
                    className="flex w-full items-center gap-2.5 px-1 py-1.5 text-left text-[13px] hover:bg-[var(--hi)]"
                  >
                    <Check2 on={on} />
                    <span className="flex-1 truncate">{c.name}</span>
                    {c.tier && TIER_LABEL[c.tier] && <span className="font-mono text-[10.5px] text-[var(--text-dim)]">{TIER_LABEL[c.tier]}</span>}
                    <span className="w-10 text-right font-mono text-[11px] text-[var(--text-dim)]">{c.n}</span>
                  </button>
                );
              })}
            </div>
            {!!f.comps.length && (
              <button type="button" onClick={() => set({ comps: [] })} className={`${mono} mt-2 text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
                Clear leagues
              </button>
            )}
          </div>
        )}
      </Dropdown>

      <Dropdown label="Age" value={f.age ? `${f.age[0]}–${f.age[1]}` : "All"} active={!!f.age} width={320}>
        {() => (
          <HistSlider
            values={ages}
            min={15}
            max={40}
            value={f.age ? [f.age[0], f.age[1]] : [null, null]}
            onChange={([a, b]) => set({ age: a == null && b == null ? null : [a ?? 15, b ?? 40] })}
          />
        )}
      </Dropdown>

      <Dropdown label="Min." value={`${f.minMinutes}'`} active={f.minMinutes !== DEFAULT_FILTERS.minMinutes} width={320}>
        {() => (
          <HistSlider
            values={minutes}
            min={0}
            max={Math.min(maxMin, 4000)}
            step={45}
            single="min"
            value={[f.minMinutes, null]}
            onChange={([a]) => set({ minMinutes: a ?? 0 })}
            fmt={(v) => `${v}'`}
          />
        )}
      </Dropdown>

      {!hide.includes("metrics") &&
        f.metrics.map((mf, i) => (
          <MetricFilterPill key={`${mf.key}-${i}`} mf={mf} pool={pool} pcts={pcts} onChange={(p) => updateMetric(i, p)} onRemove={() => set({ metrics: f.metrics.filter((_, k) => k !== i) })} />
        ))}

      {f.contractMonths != null && (
        <Dropdown
          value={
            <span>
              Contract ≤ <span className="text-[var(--alert)]">{f.contractMonths} m</span>
            </span>
          }
          active
          onClear={() => set({ contractMonths: null })}
          width={300}
        >
          {() => (
            <HistSlider
              values={pool.map((p) => monthsLeft(p.contractUntil)).filter((m): m is number => m != null && m >= 0 && m <= 48)}
              min={0}
              max={48}
              single="max"
              value={[null, f.contractMonths]}
              onChange={([, b]) => set({ contractMonths: b ?? 48 })}
              fmt={(v) => `${v} m`}
            />
          )}
        </Dropdown>
      )}

      {!hide.includes("metrics") && (
        <AddFilter
          onMetric={(key) => set({ metrics: [...f.metrics, { key, mode: "pct", min: 80, max: null }] })}
          onContract={() => set({ contractMonths: 12 })}
          exclude={f.metrics.map((m) => m.key)}
        />
      )}

      <div className="ml-auto flex items-center gap-3">
        <span className="whitespace-nowrap">
          <span className="font-num text-[18px] text-[var(--text)]">{count.toLocaleString("en-GB")}</span>
          <span className={`${mono} text-[11px] text-[var(--text-muted)]`}> / {pool.length.toLocaleString("en-GB")} players</span>
        </span>
        <DisplayMenu />
        <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className={`${mono} text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
          Reset
        </button>
      </div>
    </div>
  );
}

function AddFilter({ onMetric, onContract, exclude }: { onMetric: (k: string) => void; onContract: () => void; exclude: string[] }) {
  return (
    <div className="[&>div>button]:border-dashed">
      <Dropdown value={<span className="inline-flex items-center gap-1 text-[var(--text-muted)]"><Plus className="h-3.5 w-3.5" />Filter</span>} width={340}>
        {(close) => (
          <div>
            <button
              type="button"
              onClick={() => {
                onContract();
                close();
              }}
              className="mb-1 block w-full px-2 py-1.5 text-left text-[13.5px] text-[var(--text)] hover:bg-[var(--hi)]"
            >
              Contract left ≤ …
            </button>
            <MetricPicker
              exclude={[...exclude, "@minutes", "@age"]}
              onPick={(k) => {
                onMetric(k);
                close();
              }}
            />
          </div>
        )}
      </Dropdown>
    </div>
  );
}

function MetricFilterPill({
  mf,
  pool,
  pcts,
  onChange,
  onRemove,
}: {
  mf: MetricFilter;
  pool: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  onChange: (p: Partial<MetricFilter>) => void;
  onRemove: () => void;
}) {
  const m = metricOf(mf.key);
  const vals = useMemo(
    () => pool.map((p) => (mf.mode === "pct" ? pcts.get(p.id)?.[mf.key] : p.v[mf.key])).filter((v): v is number => v != null && Number.isFinite(v)),
    [pool, pcts, mf.key, mf.mode]
  );
  const lo = mf.mode === "pct" ? 0 : Math.min(...vals.slice(0, 20000), 0);
  const hi = mf.mode === "pct" ? 100 : Math.max(...vals.slice(0, 20000), 1);
  const step = mf.mode === "pct" ? 1 : hi - lo > 50 ? 1 : 0.01;
  const show = (v: number) => (mf.mode === "pct" ? `P${Math.round(v)}` : fmtMetric(mf.key, v));
  const txt =
    mf.min != null && mf.max != null ? `${show(mf.min)}–${show(mf.max)}` : mf.min != null ? `≥ ${show(mf.min)}` : mf.max != null ? `≤ ${show(mf.max)}` : "any";
  return (
    <Dropdown
      value={
        <span>
          {m.short} <span className={mf.mode === "pct" ? "text-[var(--s-80)]" : ""}>{txt}</span>
        </span>
      }
      active
      onClear={onRemove}
      width={340}
    >
      {() => (
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="truncate text-[13px] text-[var(--text-muted)]">{m.name}</span>
            <Segmented
              value={mf.mode}
              options={[
                { id: "pct", label: "Percentile" },
                { id: "raw", label: m.isPct ? "%" : "Per 90" },
              ]}
              onChange={(mode) => onChange({ mode, min: mode === "pct" ? 80 : null, max: null })}
            />
          </div>
          <HistSlider values={vals} min={lo} max={hi} step={step} value={[mf.min, mf.max]} onChange={([a, b]) => onChange({ min: a, max: b })} fmt={show} />
          <p className="mt-2 text-[11.5px] text-[var(--text-dim)]">Percentile = rank against players of the same position (0 worst, 100 best).</p>
        </div>
      )}
    </Dropdown>
  );
}

function DisplayMenu() {
  const { display: d, setDisplay } = useLab();
  const t = (k: keyof LabDisplay, label: string) => <Toggle label={label} on={!!d[k]} onChange={(v) => setDisplay({ ...d, [k]: v })} />;
  return (
    <Dropdown value="Display" width={250} align="right">
      {() => (
        <div>
          {t("photos", "Photos")}
          {t("crests", "Crests")}
          {t("flags", "Flags")}
          {t("overall", "Overall")}
          {t("names", "Names on chart")}
          {t("values", "Values")}
          {t("leagueAvg", "League avg")}
          {t("watchlist", "Watchlist highlight")}
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[13.5px]">Density</span>
            <Segmented
              value={d.density}
              options={[
                { id: "compact", label: "Compact" },
                { id: "comfortable", label: "Comfy" },
              ]}
              onChange={(density) => setDisplay({ ...d, density })}
            />
          </div>
          <button type="button" onClick={() => setDisplay(DEFAULT_DISPLAY)} className={`${mono} mt-3 text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
            Default display
          </button>
        </div>
      )}
    </Dropdown>
  );
}
