"use client";

import { useScoreMode, formatCompactScore } from "@/context/ScoreModeContext";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, X } from "lucide-react";
import { PlayerSearchModal } from "@/components/compare/PlayerSearchModal";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";
import { usePlayersList, PlayerListRow } from "@/lib/playersList";
import { Dropdown, MetricPicker, Segmented, mono } from "./controls";
import { FilterBar } from "./FilterBar";
import { LabPlayer, fmtMetric, groupCode, mean, metricOf, percentiles, useLabData } from "./labData";
import { LabMetricDrawer } from "./MetricDrawer";
import { applyFilters, useLab, useViewState } from "./labState";

// Quick presets for fast radar configuration (kept from the original Comparison page)
const PRESETS: { id: string; label: string; metrics: string[] }[] = [
  { id: "categories", label: "Main Categories OVR", metrics: ["_cat_ataque", "_cat_construccion", "_cat_defensa", "_cat_balon_parado", "_cat_disponibilidad"] },
  {
    id: "attacking_mid",
    label: "Creative / Attacking Mids",
    metrics: ["of_asistencias_p90", "of_xA_p90", "of_pase_filtrado_avanzado_p90", "of_pases_dentro_area_p90", "of_progresivos_p90", "of_regates_z4_p90", "of_tiros_p90", "of_xG_p90"],
  },
  {
    id: "strikers",
    label: "Strikers & Finishers",
    metrics: ["of_goles_p90", "of_xG_p90", "of_tiros_p90", "of_tiros_dentro_pct", "of_grandes_ocasiones_p90", "of_1vs1_portero_p90", "of_remates_primeras_p90", "of_asistencias_p90"],
  },
  {
    id: "wingers",
    label: "Wingers & 1v1 Threat",
    metrics: ["of_regates_p90", "of_regates_pct", "of_centros_buenos_p90", "of_centros_buenos_pct", "of_pases_dentro_area_p90", "of_conduccion_pase_p90", "of_aparecer_campo_rival_p90", "of_tiros_p90"],
  },
  {
    id: "midfield_engine",
    label: "Box-to-Box & Playmakers",
    metrics: ["of_pases_buenos_p90", "of_pases_pct", "of_progresivos_p90", "of_cambios_ori_p90", "def_recuperaciones_p90", "def_intercepciones_p90", "def_duelos_ganados_pct", "of_participacion_pct"],
  },
  {
    id: "defenders",
    label: "Defenders & Full-Backs",
    metrics: ["def_entradas_p90", "def_entradas_pct", "def_intercepciones_p90", "def_recuperaciones_p90", "def_aereos_ganados_pct", "def_despejes_propio_p90", "of_pases_buenos_p90", "of_progresivos_p90"],
  },
];

/** Players are told apart by line style, not colour (DESIGN v3.7 §8c). */
export const P_STYLE = [
  { stroke: "var(--paper)", dash: "", fill: "var(--paper)", label: "solid" },
  { stroke: "var(--paper)", dash: "7 5", fill: "#BDBDB8", label: "dashed" },
  { stroke: "#8A8A86", dash: "", fill: "#8A8A86", label: "grey" },
  { stroke: "#8A8A86", dash: "2 4", fill: "#5A5A57", label: "dotted grey" },
];

function LineKey({ i, avg = false }: { i: number; avg?: boolean }) {
  const s = avg ? { stroke: "#5A5A57", dash: "1 3" } : P_STYLE[i];
  return (
    <svg width="28" height="8" className="shrink-0">
      <line x1="0" x2="28" y1="4" y2="4" stroke={s.stroke} strokeWidth={2} strokeDasharray={s.dash} />
    </svg>
  );
}

type Shape = "radar" | "bars" | "pizza";
type Panel = "bars" | "columns" | "heat" | "dots";
const DEFAULTS = { preset: "categories", metrics: PRESETS[0].metrics, shape: "radar" as Shape, panel: "heat" as Panel, unit: "pct" as "pct" | "p90" };

/** The Lab · Compare (SPEC v3.7 §5d · 10f). Up to 4 players; the first one is the reference. */
export function CompareView() {
  const { scoreMode } = useScoreMode();
  const router = useRouter();
  const { filters, setTray } = useLab();
  const [s, set] = useViewState("compare", DEFAULTS);
  const { players: allPlayers } = usePlayersList();
  const [ids, setIds] = useState<string[]>([]);
  const [slotModal, setSlotModal] = useState<number | null>(null);
  const [hl, setHl] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ p: LabPlayer; k: string } | null>(null);
  const [metricsOpen, setMetricsOpen] = useState(false);

  // ?players=a,b,c (from the tray, watchlists, profiles…)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("players");
    if (q) setIds(q.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 4));
  }, []);
  // Without players, start with the two best of the list (as the original page did)
  useEffect(() => {
    if (!ids.length && allPlayers.length >= 2 && !new URLSearchParams(window.location.search).get("players")) setIds([allPlayers[0].id, allPlayers[1].id]);
  }, [allPlayers]); // eslint-disable-line react-hooks/exhaustive-deps
  const updateIds = (next: string[]) => {
    setIds(next);
    setTray(next);
    const p = new URLSearchParams(window.location.search);
    p.set("view", "compare");
    if (next.length) p.set("players", next.join(","));
    else p.delete("players");
    router.replace(`/lab?${p.toString()}`, { scroll: false });
  };

  const metrics: string[] = s.metrics?.length >= 3 ? s.metrics : DEFAULTS.metrics;
  const { data, loading } = useLabData(Array.from(new Set([...metrics, ...filters.metrics.map((m) => m.key)])));
  const pcts = useMemo(() => percentiles(data, metrics), [data, metrics]);
  const byId = useMemo(() => new Map(data.map((p) => [p.id, p])), [data]);
  const listById = useMemo(() => new Map(allPlayers.map((p) => [p.id, p])), [allPlayers]);
  const chosen = ids.map((id) => ({ id, lab: byId.get(id) || null, row: listById.get(id) || null }));
  const ref = chosen[0]?.lab || null;

  // Search candidates follow the filter bar
  const pass = useMemo(() => applyFilters(data, percentiles(data, filters.metrics.map((m) => m.key)), filters), [data, filters]);
  const candidates = useMemo(() => {
    const anyFilter = filters.positions.length || filters.comps.length || filters.metrics.length || filters.age || filters.contractMonths != null;
    return anyFilter ? allPlayers.filter((p) => pass.has(p.id)) : allPlayers;
  }, [allPlayers, pass, filters]);

  const pctOf = (id: string, k: string) => pcts.get(id)?.[k] ?? null;
  // Similarity = cosine of percentile vectors (centred at 50) on the chosen metrics
  const similarity = (a: LabPlayer, b: LabPlayer) => {
    let dot = 0, na = 0, nb = 0;
    for (const k of metrics) {
      const x = pctOf(a.id, k);
      const y = pctOf(b.id, k);
      if (x == null || y == null) continue;
      dot += (x - 50) * (y - 50);
      na += (x - 50) ** 2;
      nb += (y - 50) ** 2;
    }
    if (!na || !nb) return null;
    return Math.round(((dot / Math.sqrt(na * nb) + 1) / 2) * 100);
  };

  // Position average (dotted) = mean percentile of the reference's position group
  const avgPct = useMemo(() => {
    const g = ref?.grupo;
    const out: Record<string, number | null> = {};
    for (const k of metrics) out[k] = g ? mean(data.filter((p) => p.grupo === g && p.minutes >= 450).map((p) => pctOf(p.id, k)).filter((v): v is number => v != null)) : null;
    return out;
  }, [ref?.grupo, data, metrics, pcts]); // eslint-disable-line react-hooks/exhaustive-deps
  const avgVal = useMemo(() => {
    const g = ref?.grupo;
    const out: Record<string, number | null> = {};
    for (const k of metrics) out[k] = g ? mean(data.filter((p) => p.grupo === g && p.minutes >= 450 && p.v[k] != null).map((p) => p.v[k] as number)) : null;
    return out;
  }, [ref?.grupo, data, metrics]);

  const labPlayers = chosen.map((c) => c.lab).filter((p): p is LabPlayer => !!p);
  const refCode = ref ? groupCode(ref.grupo) : "position";

  return (
    <div className="space-y-4 pb-6">
      <FilterBar pool={data} pcts={pcts} count={pass.size} />

      {/* Player cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => {
          const c = chosen[i];
          if (!c)
            return (
              <button
                key={i}
                type="button"
                onClick={() => setSlotModal(i)}
                className="flex min-h-[132px] flex-col items-center justify-center gap-3 border border-dashed border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <span className={`${mono} flex items-center gap-1.5 text-[11.5px]`}>
                  <Plus className="h-3.5 w-3.5" /> Add player
                </span>
                <span className={`${mono} text-[10.5px] text-[var(--text-dim)]`}>Search or pick from Explore</span>
              </button>
            );
          const r: PlayerListRow | null = c.row;
          const lp = c.lab;
          const name = (r?.matchName as string) || r?.name || lp?.name || "—";
          const sim = i > 0 && ref && lp ? similarity(ref, lp) : null;
          const st = P_STYLE[i];
          return (
            <div
              key={c.id}
              onMouseEnter={() => setHl(c.id)}
              onMouseLeave={() => setHl(null)}
              className="relative flex gap-3 border border-[var(--rule-strong)] bg-[var(--panel)] p-3"
              style={{ borderTop: `3px ${st.dash ? (st.dash.startsWith("2") ? "dotted" : "dashed") : "solid"} ${st.stroke}` }}
            >
              <div className="flex h-[96px] w-[80px] shrink-0 items-end justify-center overflow-hidden bg-[#1C1C1B]">
                {r?.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.photoUrl} alt="" className="mono-photo h-full w-full object-cover" />
                ) : (
                  <PlayerSilhouette className="h-[90%] w-[90%] text-[#5A5A57]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => setSlotModal(i)} className="min-w-0 truncate text-left text-[17px] font-semibold hover:underline" title="Change player">
                    {name}
                  </button>
                  <div className="shrink-0 text-right">
                    <div className="chrome-text font-num text-[32px] font-black leading-none">{formatCompactScore(r?.notaGlobal, r?.notaWorld, scoreMode)}</div>
                    <div className={`${mono} text-[10.5px] text-[var(--text-muted)]`}>{scoreMode === "both" ? "Lge / Wld" : scoreMode === "world" ? "Wld" : "Lge"}</div>
                  </div>
                </div>
                <div className={`${mono} mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]`}>
                  <Bandera country={r?.country} size="xs" />
                  {lp?.age != null && <span>{lp.age} yrs</span>}
                  <span>· {getPositionBadge(r?.position).code}</span>
                </div>
                <div className={`${mono} mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]`}>
                  <EscudoEquipo teamId={r?.teamId} badgeUrl={r?.badgeUrl} name={r?.teamName || ""} size={14} />
                  <span className="truncate">{r?.teamName || "—"}</span>
                </div>
                <div className={`${mono} mt-1.5 text-[11px] text-[var(--text-muted)]`}>
                  {i === 0 ? (
                    "Reference"
                  ) : (
                    <>
                      Similarity <span style={{ color: scoreColor(sim, 100) }}>{sim != null ? `${sim}%` : "—"}</span>
                    </>
                  )}
                  {!lp && !loading && <span className="ml-1 normal-case text-[var(--text-dim)]">· no current-season data</span>}
                </div>
              </div>
              <button type="button" onClick={() => updateIds(ids.filter((x) => x !== c.id))} className="absolute right-1.5 top-1.5 p-1 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Remove">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Metric set */}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${mono} text-[11px] text-[var(--text-dim)]`}>Presets</span>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => set({ preset: p.id, metrics: p.metrics })}
            className={`h-8 border px-3 text-[13px] ${s.preset === p.id ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
          >
            {p.label}
          </button>
        ))}
        <button type="button" onClick={() => setMetricsOpen((o) => !o)} className={`${mono} h-8 border border-[var(--rule-strong)] px-3 text-[11px] ${metricsOpen ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
          Customize metrics ({metrics.length})
        </button>
        <button type="button" onClick={() => set({ preset: "categories", metrics: PRESETS[0].metrics })} className={`${mono} flex h-8 items-center gap-1 px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>
      {metricsOpen && (
        <div className="pn grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_340px] gap-5 p-4">
          <div>
            <div className={`${mono} pb-2 text-[11px] text-[var(--text-muted)]`}>Chosen · 3 to 12</div>
            <div className="flex flex-wrap gap-1.5">
              {metrics.map((k) => (
                <span key={k} className="inline-flex h-8 items-center gap-1.5 rounded-[16px] border border-[var(--rule-strong)] pl-3 pr-2 text-[13px]">
                  {metricOf(k).short}
                  <button
                    type="button"
                    disabled={metrics.length <= 3}
                    onClick={() => set({ preset: "custom", metrics: metrics.filter((x) => x !== k) })}
                    className="text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-30"
                    aria-label="Remove metric"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </div>
          <MetricPicker exclude={[...metrics, "@minutes", "@age", "@value", "@ovr"]} onPick={(k) => metrics.length < 12 && set({ preset: "custom", metrics: [...metrics, k] })} />
        </div>
      )}

      {!ids.length ? (
        <p className="py-16 text-center text-[13px] text-[var(--text-dim)]">Add a player to compare.</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)] gap-4 items-start">
          {/* Radar · Bars · Pizza */}
          <div className="pn p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className={`${mono} text-[12px]`}>
                {s.shape} · percentile vs {refCode}
              </span>
              <Segmented
                value={s.shape}
                options={[
                  { id: "radar", label: "Radar" },
                  { id: "bars", label: "Bars" },
                  { id: "pizza", label: "Pizza" },
                ]}
                onChange={(shape) => set({ shape })}
              />
            </div>
            {loading ? (
              <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading…</p>
            ) : s.shape === "radar" ? (
              <Radar metrics={metrics} players={labPlayers} order={ids} pct={pctOf} avg={avgPct} hl={hl} onHl={setHl} />
            ) : s.shape === "bars" ? (
              <PctBars metrics={metrics} players={labPlayers} order={ids} pct={pctOf} avg={avgPct} />
            ) : (
              <Pizzas metrics={metrics} players={labPlayers} order={ids} pct={pctOf} />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
              {chosen.map((c, i) => (
                <span key={c.id} className="flex items-center gap-2" onMouseEnter={() => setHl(c.id)} onMouseLeave={() => setHl(null)}>
                  <LineKey i={i} />
                  {((c.row?.matchName as string) || c.row?.name || "—").split(" ").slice(-1)[0]}
                </span>
              ))}
              {ref && (
                <span className="flex items-center gap-2 text-[var(--text-muted)]">
                  <LineKey i={0} avg /> {refCode} avg
                </span>
              )}
            </div>
          </div>

          {/* Metric by metric */}
          <div className="pn p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className={`${mono} text-[12px]`}>Metric by metric</span>
              <div className="flex flex-wrap gap-2">
                <Segmented
                  value={s.panel}
                  options={[
                    { id: "bars", label: "Bars" },
                    { id: "columns", label: "Columns" },
                    { id: "heat", label: "Heat table" },
                    { id: "dots", label: "Dots" },
                  ]}
                  onChange={(panel) => set({ panel })}
                />
                <Segmented
                  value={s.unit}
                  options={[
                    { id: "pct", label: "Percentile" },
                    { id: "p90", label: "Per 90" },
                  ]}
                  onChange={(unit) => set({ unit })}
                />
              </div>
            </div>
            {loading ? (
              <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading…</p>
            ) : (
              <MetricPanel
                kind={s.panel}
                unit={s.unit}
                metrics={metrics}
                players={labPlayers}
                order={ids}
                pct={pctOf}
                avgVal={avgVal}
                onMetric={(k) => ref && setDrawer({ p: ref, k })}
              />
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className={`${mono} text-[11px] text-[var(--text-muted)]`}>Click a metric → ranking of all players in the drawer · best value of each row in bold</p>
              <button
                type="button"
                disabled
                title="Comparisons inside reports arrive with the next reports update"
                className={`${mono} h-10 border border-[var(--rule-strong)] px-4 text-[11.5px] opacity-40`}
              >
                Add to report
              </button>
            </div>
          </div>
        </div>
      )}

      {slotModal != null && (
        <PlayerSearchModal
          isOpen
          onClose={() => setSlotModal(null)}
          onSelectPlayer={(raw: any) => {
            const next = [...ids];
            if (slotModal < next.length) next[slotModal] = raw.id;
            else next.push(raw.id);
            updateIds(Array.from(new Set(next)).slice(0, 4));
            setSlotModal(null);
          }}
          allPlayers={candidates}
          alreadySelectedIds={ids}
        />
      )}
      {drawer && <LabMetricDrawer metric={drawer.k} player={drawer.p} rows={data} pcts={pcts} onClose={() => setDrawer(null)} onToggle={() => {}} />}
    </div>
  );
}

// ── Charts ────────────────────────────────────────────────────────────────────────────────────────
type PctFn = (id: string, k: string) => number | null;
const idx = (order: string[], id: string) => Math.max(0, order.indexOf(id));
const shortLabel = (k: string) => metricOf(k).short.replace(" /90", "").replace(" OVR", "");

function Radar({ metrics, players, order, pct, avg, hl, onHl }: { metrics: string[]; players: LabPlayer[]; order: string[]; pct: PctFn; avg: Record<string, number | null>; hl: string | null; onHl: (id: string | null) => void }) {
  const S = 560;
  const c = S / 2;
  const R = S * 0.33;
  const n = metrics.length;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)];
  };
  const poly = (vals: (number | null)[]) => vals.map((v, i) => pt(i, v ?? 0).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto mt-2 w-full max-w-[560px]">
      {[25, 50, 75, 100].map((r) => (
        <polygon key={r} points={poly(metrics.map(() => r))} fill={r === 100 ? "#121211" : "none"} stroke="#1E1E1C" />
      ))}
      {metrics.map((k, i) => {
        const [x, y] = pt(i, 100);
        const [lx, ly] = pt(i, 122);
        return (
          <g key={k}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="#1E1E1C" />
            <text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 20 ? "middle" : lx > c ? "start" : "end"} dominantBaseline="middle" className="fill-[#8A8A86] font-mono text-[12px] uppercase">
              {shortLabel(k).slice(0, 18)}
            </text>
          </g>
        );
      })}
      <polygon points={poly(metrics.map((k) => avg[k]))} fill="none" stroke="#5A5A57" strokeDasharray="1 4" strokeWidth={1.5} />
      {players.map((p) => {
        const st = P_STYLE[idx(order, p.id)];
        const vals = metrics.map((k) => pct(p.id, k));
        const dim = hl && hl !== p.id;
        return (
          <g key={p.id} opacity={dim ? 0.25 : 1} onMouseEnter={() => onHl(p.id)} onMouseLeave={() => onHl(null)}>
            <polygon points={poly(vals)} fill={idx(order, p.id) === 0 ? "rgba(237,235,230,0.06)" : "none"} stroke={st.stroke} strokeDasharray={st.dash} strokeWidth={2} />
            {idx(order, p.id) === 0 &&
              vals.map((v, i) => {
                const [x, y] = pt(i, v ?? 0);
                return <circle key={i} cx={x} cy={y} r={5} fill={scoreColor(v, 100)} stroke="#0C0C0C" strokeWidth={1.5} />;
              })}
            <title>{p.name}</title>
          </g>
        );
      })}
    </svg>
  );
}

function PctBars({ metrics, players, order, pct, avg }: { metrics: string[]; players: LabPlayer[]; order: string[]; pct: PctFn; avg: Record<string, number | null> }) {
  return (
    <div className="mt-4 space-y-3">
      {metrics.map((k) => (
        <div key={k}>
          <div className="mb-1 text-[13px] text-[var(--text-muted)]">{metricOf(k).short}</div>
          <div className="relative space-y-1">
            {avg[k] != null && <div className="absolute inset-y-0 z-10 border-l border-dotted border-[#8A8A86]" style={{ left: `${avg[k]}%` }} />}
            {players.map((p) => {
              const v = pct(p.id, k);
              return (
                <div key={p.id} className="flex items-center gap-2">
                  <div className="relative h-[10px] flex-1 bg-[#1A1A19]">
                    <div className="absolute inset-y-0 left-0" style={{ width: `${v ?? 0}%`, background: P_STYLE[idx(order, p.id)].fill }} />
                  </div>
                  <span className="w-8 text-right font-num text-[12.5px]" style={{ color: scoreColor(v, 100) }}>
                    {v ?? "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Pizzas({ metrics, players, order, pct }: { metrics: string[]; players: LabPlayer[]; order: string[]; pct: PctFn }) {
  const S = 260;
  const c = S / 2;
  const R = S * 0.42;
  const n = metrics.length;
  const arc = (i: number, r: number) => {
    const a0 = (Math.PI * 2 * i) / n - Math.PI / 2 + 0.02;
    const a1 = (Math.PI * 2 * (i + 1)) / n - Math.PI / 2 - 0.02;
    const p = (a: number) => `${c + Math.cos(a) * r},${c + Math.sin(a) * r}`;
    return `M${c},${c} L${p(a0)} A${r},${r} 0 0 1 ${p(a1)} Z`;
  };
  return (
    <div className={`mt-4 grid gap-4 ${players.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
      {players.map((p) => (
        <div key={p.id} className="text-center">
          <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[280px]">
            {metrics.map((k, i) => (
              <path key={`bg${k}`} d={arc(i, R)} fill="#161615" />
            ))}
            {metrics.map((k, i) => {
              const v = pct(p.id, k);
              return (
                <path key={k} d={arc(i, Math.max(4, (R * (v ?? 0)) / 100))} fill={scoreColor(v, 100)} fillOpacity={0.85}>
                  <title>{`${metricOf(k).short}: P${v ?? "—"}`}</title>
                </path>
              );
            })}
            <circle cx={c} cy={c} r={3} fill="#0C0C0C" />
          </svg>
          <div className="mt-1 flex items-center justify-center gap-2 text-[13.5px]">
            <LineKey i={idx(order, p.id)} /> {p.name}
          </div>
        </div>
      ))}
    </div>
  );
}

function MetricPanel({
  kind,
  unit,
  metrics,
  players,
  order,
  pct,
  avgVal,
  onMetric,
}: {
  kind: Panel;
  unit: "pct" | "p90";
  metrics: string[];
  players: LabPlayer[];
  order: string[];
  pct: PctFn;
  avgVal: Record<string, number | null>;
  onMetric: (k: string) => void;
}) {
  const ps = [...players].sort((a, b) => idx(order, a.id) - idx(order, b.id));
  const val = (p: LabPlayer, k: string) => (unit === "pct" ? pct(p.id, k) : p.v[k]);
  const show = (p: LabPlayer, k: string) => (unit === "pct" ? (pct(p.id, k) ?? "—").toString() : fmtMetric(k, p.v[k]));
  // best = highest percentile (inverted metrics are already flipped)
  const best = (k: string) => {
    let b: string | null = null;
    let bv = -1;
    for (const p of ps) {
      const v = pct(p.id, k);
      if (v != null && v > bv) {
        bv = v;
        b = p.id;
      }
    }
    return ps.length > 1 ? b : null;
  };
  const last = (p: LabPlayer) => p.name.split(" ").slice(-1)[0];

  if (kind === "heat")
    return (
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[480px] border-separate border-spacing-[2px]">
          <thead>
            <tr className={`${mono} text-[11px] text-[var(--text-dim)]`}>
              <th className="py-2 pl-3 text-left font-normal">Metric</th>
              {ps.map((p) => (
                <th key={p.id} className="py-2 text-center font-normal">
                  <span className="inline-flex items-center gap-1.5">
                    <LineKey i={idx(order, p.id)} />
                    {last(p)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map((k) => {
              const b = best(k);
              return (
                <tr key={k} className="h-[48px]">
                  <td onClick={() => onMetric(k)} className="cursor-pointer pl-3 text-[15px] hover:underline">
                    {metricOf(k).short.replace(" /90", "")}
                  </td>
                  {ps.map((p) => {
                    const pc = pct(p.id, k);
                    const col = scoreColor(pc, 100);
                    const hot = pc != null && pc >= 60;
                    return (
                      <td
                        key={p.id}
                        className={`text-center font-num text-[17px] ${b === p.id ? "font-bold" : ""}`}
                        style={{ background: hot ? `color-mix(in srgb, ${col} 22%, #121211)` : "#161615", color: hot ? col : "var(--text)" }}
                      >
                        {show(p, k)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  if (kind === "dots")
    return (
      <div className="mt-5 space-y-4">
        {metrics.map((k) => {
          const vals = ps.map((p) => val(p, k)).filter((v): v is number => v != null);
          const lo = unit === "pct" ? 0 : Math.min(0, ...vals, avgVal[k] ?? 0);
          const hi = unit === "pct" ? 100 : Math.max(...vals, avgVal[k] ?? 0) * 1.1 || 1;
          const x = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
          const b = best(k);
          return (
            <div key={k} className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
              <button type="button" onClick={() => onMetric(k)} className="truncate text-left text-[14px] hover:underline">
                {metricOf(k).short.replace(" /90", "")}
              </button>
              <div className="relative h-6">
                <div className="absolute inset-x-0 top-1/2 h-px bg-[#2A2A28]" />
                {unit === "p90" && avgVal[k] != null && <div className="absolute inset-y-0 border-l border-dotted border-[#8A8A86]" style={{ left: `${x(avgVal[k] as number)}%` }} title="Position average" />}
                {ps.map((p) => {
                  const v = val(p, k);
                  if (v == null) return null;
                  const i = idx(order, p.id);
                  return (
                    <span
                      key={p.id}
                      title={`${p.name}: ${show(p, k)}`}
                      className={`absolute top-1/2 flex h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-mono text-[9.5px] font-bold ${b === p.id ? "ring-2 ring-[var(--paper)]" : ""}`}
                      style={{ left: `${x(v)}%`, background: P_STYLE[i].fill, color: i < 2 ? "var(--ink)" : "#0C0C0C" }}
                    >
                      {i + 1}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );

  if (kind === "columns")
    return (
      <div className="mt-4 overflow-x-auto">
        <div className="flex min-w-[520px] items-end gap-4" style={{ height: 260 }}>
          {metrics.map((k) => {
            const vals = ps.map((p) => val(p, k) ?? 0);
            const hi = unit === "pct" ? 100 : Math.max(...vals, 1e-9);
            const b = best(k);
            return (
              <button key={k} type="button" onClick={() => onMetric(k)} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                <div className="flex flex-1 items-end justify-center gap-[3px]">
                  {ps.map((p) => {
                    const v = val(p, k);
                    return (
                      <div key={p.id} className="flex w-full max-w-[20px] flex-col items-center justify-end" style={{ height: "100%" }}>
                        <span className={`mb-0.5 font-num text-[10.5px] ${b === p.id ? "font-bold text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{show(p, k)}</span>
                        <div className="w-full" style={{ height: `${((v ?? 0) / hi) * 82}%`, background: P_STYLE[idx(order, p.id)].fill }} />
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 h-8 truncate text-center font-mono text-[10.5px] uppercase text-[var(--text-muted)]" title={metricOf(k).name}>
                  {shortLabel(k)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );

  // bars
  return (
    <div className="mt-4 space-y-3">
      {metrics.map((k) => {
        const vals = ps.map((p) => val(p, k) ?? 0);
        const hi = unit === "pct" ? 100 : Math.max(...vals, avgVal[k] ?? 0, 1e-9);
        const b = best(k);
        return (
          <div key={k}>
            <button type="button" onClick={() => onMetric(k)} className="mb-1 text-[13.5px] text-[var(--text-muted)] hover:underline">
              {metricOf(k).short}
            </button>
            <div className="relative space-y-1">
              {unit === "p90" && avgVal[k] != null && <div className="absolute inset-y-0 z-10 border-l border-dotted border-[#8A8A86]" style={{ left: `calc((100% - 56px) * ${(avgVal[k] as number) / hi})` }} />}
              {ps.map((p) => {
                const v = val(p, k);
                return (
                  <div key={p.id} className="flex items-center gap-2">
                    <div className="relative h-[12px] flex-1 bg-[#1A1A19]">
                      <div className="absolute inset-y-0 left-0" style={{ width: `${((v ?? 0) / hi) * 100}%`, background: P_STYLE[idx(order, p.id)].fill }} />
                    </div>
                    <span className={`w-12 text-right font-num text-[13px] ${b === p.id ? "font-bold" : "text-[var(--text-muted)]"}`}>{show(p, k)}</span>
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
