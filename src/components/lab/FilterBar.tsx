"use client";

import React, { useMemo, useState } from "react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { CLUB_TIERS } from "@/lib/clubTiers";
import { Check, Plus } from "lucide-react";
import { Dropdown, HistSlider, MetricPicker, Segmented, Toggle, mono } from "./controls";
import { LabPlayer, POSITION_GROUPS, fmtMetric, metricOf } from "./labData";
import { DEFAULT_DISPLAY, DEFAULT_FILTERS, LabDisplay, LabFilters, MetricFilter, applyFilters, monthsLeft, useLab } from "./labState";

const TIER_LABEL: Record<string, string> = { L1: "L1", L2: "L2", L3: "L3", L4: "L4", L5: "L5" };

function Check2({ on }: { on: boolean }) {
  return (
    <span className={`flex h-4 w-4 shrink-0 items-center justify-center border ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--text-dim)]"}`}>
      {on && <Check className="h-3 w-3" strokeWidth={3} />}
    </span>
  );
}

/** The extras of "+ Filter": a pill shows while it is open or has a value. */
type Extra = "players" | "countries" | "clubs" | "clubTiers" | "feet" | "height" | "value";
const EXTRAS: { id: Extra; label: string }[] = [
  { id: "players", label: "Player" },
  { id: "countries", label: "Nationality" },
  { id: "clubs", label: "Club" },
  { id: "clubTiers", label: "Club tier" },
  { id: "value", label: "Market value" },
  { id: "feet", label: "Preferred foot" },
  { id: "height", label: "Height" },
];
const FEET = [
  { id: "right", label: "Right" },
  { id: "left", label: "Left" },
  { id: "both", label: "Both" },
];
const VALUE_MAX = 2_000_000;
const euro = (v: number) => (v >= 1e6 ? `€${(v / 1e6).toFixed(v % 1e6 ? 1 : 0)}m` : `€${Math.round(v / 1e3)}k`);

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

interface PickOption {
  id: string;
  /** sort weight, shown on the right unless there is a `note` */
  n: number;
  icon?: React.ReactNode;
  /** text shown (default: the id) */
  label?: string;
  note?: string;
  /** text searched (default: the label) */
  search?: string;
}

/** Searchable checklist (accents ignored, every word must match): picked first, then by `n`. */
function PickList({ options, value, onChange, placeholder }: { options: PickOption[]; value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [q, setQ] = useState("");
  const words = plain(q).split(/\s+/).filter(Boolean);
  const matches = (o: PickOption) => {
    const text = plain(o.search || o.label || o.id);
    return words.every((w) => text.includes(w));
  };
  const shown = options.filter((o) => !words.length || matches(o)).sort((a, b) => Number(value.includes(b.id)) - Number(value.includes(a.id)) || b.n - a.n);
  return (
    <div>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full border border-[var(--rule-strong)] bg-black/40 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
      />
      <div className="mt-2 max-h-[280px] overflow-y-auto">
        {shown.slice(0, 120).map((o) => {
          const on = value.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
              className="flex w-full items-center gap-2.5 px-1 py-1.5 text-left text-[13px] hover:bg-[var(--hi)]"
            >
              <Check2 on={on} />
              {o.icon}
              <span className="flex-1 truncate">{o.label || o.id}</span>
              <span className="max-w-[45%] truncate font-mono text-[11px] text-[var(--text-dim)]">{o.note ?? o.n}</span>
            </button>
          );
        })}
        {!shown.length && <p className="px-1 py-3 text-[12.5px] text-[var(--text-dim)]">Nothing matches.</p>}
        {shown.length > 120 && <p className="px-1 py-2 text-[12px] text-[var(--text-dim)]">{shown.length - 120} more: type to search.</p>}
      </div>
    </div>
  );
}

/** Players that pass the other filters. The ones already picked stay in the list (marked) so they can be unticked. */
function PlayerPick({ pool, pcts, filters, onChange }: { pool: LabPlayer[]; pcts: Map<string, Record<string, number | null>>; filters: LabFilters; onChange: (v: string[]) => void }) {
  const value = filters.players || [];
  const options = useMemo<PickOption[]>(() => {
    const pass = applyFilters(pool, pcts, { ...filters, players: [] });
    const picked = new Set(filters.players || []);
    return pool
      .filter((p) => pass.has(p.id) || picked.has(p.id))
      .map((p) => ({
        id: p.id,
        n: p.ovr ?? 0,
        label: p.name,
        note: pass.has(p.id) ? p.teamName : "Outside the filters",
        search: `${p.name} ${p.row.name} ${p.teamName}`,
        icon: <EscudoEquipo badgeUrl={p.badgeUrl} name={p.teamName} size={16} />,
      }));
  }, [pool, pcts, filters]);
  return (
    <>
      <PickList options={options} value={value} onChange={onChange} placeholder="Search player or club…" />
      <p className="mt-2 text-[11.5px] text-[var(--text-dim)]">Only players that pass the other filters ({options.length.toLocaleString("en-GB")}).</p>
    </>
  );
}

function ChipRow({ options, value, onChange }: { options: { id: string; label: string; title?: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            title={o.title}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={`h-8 border px-2.5 font-mono text-[11.5px] ${on ? "border-[var(--paper)] bg-[var(--paper)] font-bold text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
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

  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pool) if (p.country) m.set(p.country, (m.get(p.country) || 0) + 1);
    return Array.from(m.entries()).map(([id, n]) => ({ id, n, icon: <Bandera country={id} size="xs" className="shrink-0" /> }));
  }, [pool]);
  const clubs = useMemo(() => {
    const m = new Map<string, { n: number; p: LabPlayer }>();
    for (const p of pool) {
      if (!p.teamName || p.teamName === "Without club") continue;
      const c = m.get(p.teamName);
      if (c) c.n++;
      else m.set(p.teamName, { n: 1, p });
    }
    return Array.from(m.entries()).map(([id, { n, p }]) => ({ id, n, icon: <EscudoEquipo badgeUrl={p.badgeUrl} name={id} size={16} /> }));
  }, [pool]);
  const [opened, setOpened] = useState<Extra[]>([]);
  const hasValue = (x: Extra) => {
    const v = f[x];
    return Array.isArray(v) && v.length > 0;
  };
  const extras = EXTRAS.filter((x) => opened.includes(x.id) || hasValue(x.id));
  const removeExtra = (x: Extra) => {
    setOpened((o) => o.filter((y) => y !== x));
    set({ [x]: x === "height" || x === "value" ? null : [] });
  };
  const listLabel = (v: string[] | undefined, many: string) => (!v?.length ? "Any" : v.length === 1 ? v[0] : `${v.length} ${many}`);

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

      {extras.map(({ id, label }) => {
        const common = { label, active: hasValue(id), onClear: () => removeExtra(id), startOpen: opened.includes(id) && !hasValue(id) };
        if (id === "players")
          return (
            <Dropdown key={id} {...common} value={f.players?.length === 1 ? pool.find((p) => p.id === f.players![0])?.name || "1 player" : listLabel(f.players, "players")} width={340}>
              {() => <PlayerPick pool={pool} pcts={pcts} filters={f} onChange={(v) => set({ players: v })} />}
            </Dropdown>
          );
        if (id === "countries")
          return (
            <Dropdown key={id} {...common} value={listLabel(f.countries, "countries")} width={300}>
              {() => <PickList options={countries} value={f.countries || []} onChange={(v) => set({ countries: v })} placeholder="Search country…" />}
            </Dropdown>
          );
        if (id === "clubs")
          return (
            <Dropdown key={id} {...common} value={listLabel(f.clubs, "clubs")} width={320}>
              {() => <PickList options={clubs} value={f.clubs || []} onChange={(v) => set({ clubs: v })} placeholder="Search club…" />}
            </Dropdown>
          );
        if (id === "clubTiers")
          return (
            <Dropdown key={id} {...common} value={f.clubTiers?.length ? [...f.clubTiers].sort().join("·") : "Any"} width={340}>
              {() => <ChipRow options={CLUB_TIERS.map((t) => ({ id: t.id, label: t.id, title: t.name }))} value={f.clubTiers || []} onChange={(v) => set({ clubTiers: v })} />}
            </Dropdown>
          );
        if (id === "feet")
          return (
            <Dropdown key={id} {...common} value={f.feet?.length ? FEET.filter((x) => f.feet!.includes(x.id)).map((x) => x.label).join("·") : "Any"} width={240}>
              {() => <ChipRow options={FEET} value={f.feet || []} onChange={(v) => set({ feet: v })} />}
            </Dropdown>
          );
        if (id === "height")
          return (
            <Dropdown key={id} {...common} value={f.height ? `${f.height[0]}–${f.height[1]} cm` : "Any"} width={320}>
              {() => (
                <HistSlider
                  values={pool.map((p) => p.height).filter((h): h is number => h != null)}
                  min={145}
                  max={195}
                  value={f.height ? [f.height[0], f.height[1]] : [null, null]}
                  onChange={([a, b]) => set({ height: a == null && b == null ? null : [a ?? 145, b ?? 195] })}
                  fmt={(v) => `${v} cm`}
                />
              )}
            </Dropdown>
          );
        const [lo, hi] = f.value || [null, null];
        return (
          <Dropdown key={id} {...common} value={lo != null && hi != null ? `${euro(lo)}–${euro(hi)}` : lo != null ? `≥ ${euro(lo)}` : hi != null ? `≤ ${euro(hi)}` : "Any"} width={340}>
            {() => (
              <HistSlider
                values={pool.map((p) => p.marketValue).filter((v): v is number => v != null && v > 0)}
                min={0}
                max={VALUE_MAX}
                step={10_000}
                value={[lo, hi]}
                // The right end means "no limit": a few players are worth more
                onChange={([a, b]) => set({ value: !a && (b == null || b >= VALUE_MAX) ? null : [a || null, b != null && b < VALUE_MAX ? b : null] })}
                fmt={euro}
              />
            )}
          </Dropdown>
        );
      })}

      {!hide.includes("metrics") && (
        <AddFilter
          extras={EXTRAS.filter((x) => !extras.includes(x))}
          onExtra={(x) => setOpened((o) => [...o, x])}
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
        <button
          type="button"
          onClick={() => {
            setOpened([]);
            setFilters(DEFAULT_FILTERS);
          }} className={`${mono} text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

function AddFilter({
  onMetric,
  onContract,
  exclude,
  extras,
  onExtra,
}: {
  onMetric: (k: string) => void;
  onContract: () => void;
  exclude: string[];
  extras: { id: Extra; label: string }[];
  onExtra: (x: Extra) => void;
}) {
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
              className="block w-full px-2 py-1.5 text-left text-[13.5px] text-[var(--text)] hover:bg-[var(--hi)]"
            >
              Contract left ≤ …
            </button>
            {extras.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => {
                  onExtra(x.id);
                  close();
                }}
                className="block w-full px-2 py-1.5 text-left text-[13.5px] text-[var(--text)] hover:bg-[var(--hi)]"
              >
                {x.label}
              </button>
            ))}
            <div className={`${mono} mt-2 border-t border-[var(--rule-strong)] px-2 pt-2.5 pb-1.5 text-[10.5px] text-[var(--text-dim)]`}>Any metric</div>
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
