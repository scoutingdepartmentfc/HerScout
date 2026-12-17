"use client";

import { useScoreMode, formatCompactScore } from "@/context/ScoreModeContext";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, X } from "lucide-react";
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
import { METRIC_SETS } from "./RankingsView";
import { AddPlayerModal, NamedBars, OverlayRadar, SideBySide, surname } from "./CompareParts";
import { Avatar } from "@/components/watchlist/bits";

// v3.9 §6: metrics start from a template per position (the radar templates of the profile)
const TEMPLATE_LABEL: Record<string, string> = { GK: "GK", CB: "CB", FB: "LB / RB", DMF: "CDM", CMF: "CM", AMF: "CAM", W: "LW / RW", CF: "ST" };
const TEMPLATE_NAME: Record<string, string> = { GK: "Goalkeeper", CB: "Centre-back", FB: "Full-back", DMF: "Defensive mid", CMF: "Central mid", AMF: "Attacking mid", W: "Winger", CF: "Striker" };
const TEMPLATES = METRIC_SETS.map((m) => ({ id: m.id, label: TEMPLATE_LABEL[m.id] || m.id, name: TEMPLATE_NAME[m.id] || m.label, metrics: m.keys }));
const TEMPLATE_BY_GRUPO: Record<string, string> = { Porteros: "GK", Centrales: "CB", Laterales: "FB", Medios: "CMF", Mediapuntas: "AMF", Extremos: "W", Delanteros: "CF" };
const templateMetrics = (id: string) => TEMPLATES.find((t) => t.id === id)?.metrics || TEMPLATES.find((t) => t.id === "AMF")!.metrics;

/** "My template", per user (user_view_prefs 'app'.compare_template, cached in localStorage). */
const MY_TEMPLATE_STORE = "herscout:compare-template";
function useMyTemplate(): [string[] | null, (m: string[]) => void] {
  const [mine, setMine] = useState<string[] | null>(null);
  useEffect(() => {
    try {
      const l = JSON.parse(localStorage.getItem(MY_TEMPLATE_STORE) || "null");
      if (Array.isArray(l)) setMine(l);
    } catch {}
    fetch("/api/user/prefs?key=compare_template")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!Array.isArray(j?.value?.metrics)) return;
        setMine(j.value.metrics);
        try {
          localStorage.setItem(MY_TEMPLATE_STORE, JSON.stringify(j.value.metrics));
        } catch {}
      })
      .catch(() => {});
  }, []);
  const save = useCallback((m: string[]) => {
    setMine(m);
    try {
      localStorage.setItem(MY_TEMPLATE_STORE, JSON.stringify(m));
    } catch {}
    fetch("/api/user/prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "compare_template", value: { metrics: m } }) }).catch(() => {});
  }, []);
  return [mine, save];
}

/** Players are told apart by line style, not colour (DESIGN v3.7 §8c). */
export const P_STYLE = [
  { stroke: "var(--paper)", dash: "", fill: "var(--paper)", label: "solid" },
  { stroke: "var(--paper)", dash: "7 5", fill: "#BDBDB8", label: "dashed" },
  { stroke: "#8A8A86", dash: "", fill: "#8A8A86", label: "grey" },
  { stroke: "#8A8A86", dash: "2 4", fill: "#5A5A57", label: "dotted grey" },
];

type Shape = "radar" | "side" | "bars";
type Panel = "bars" | "columns" | "heat" | "dots";
const DEFAULTS = { template: "auto", metrics: [] as string[], shape: "radar" as Shape, panel: "heat" as Panel, unit: "pct" as "pct" | "p90" };

/** The Lab · Compare (SPEC v3.7 §5d · 10f). Up to 4 players; the first one is the reference. */
export function CompareView() {
  const { scoreMode } = useScoreMode();
  const router = useRouter();
  const { filters, setTray } = useLab();
  const [s, set] = useViewState("compare", DEFAULTS);
  const { players: allPlayers } = usePlayersList();
  const [ids, setIds] = useState<string[]>([]);
  const [slotModal, setSlotModal] = useState<number | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [myTemplate, saveMyTemplate] = useMyTemplate();
  const [savedNote, setSavedNote] = useState(false);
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

  const shape: Shape = (s.shape as string) === "pizza" ? "side" : s.shape;
  const refGrupo = useMemo(() => {
    const r = allPlayers.find((p) => p.id === ids[0]);
    return r?.grupoDemarcacion || null;
  }, [allPlayers, ids]);
  const autoTemplate = TEMPLATE_BY_GRUPO[refGrupo || ""] || "AMF";
  // First visit (or old presets): the template of the reference player's position
  const usesTemplate = s.template !== "auto" && (s.template === "custom" || s.template === "mine" || TEMPLATES.some((t) => t.id === s.template));
  const metrics: string[] = usesTemplate && s.metrics?.length >= 3 ? s.metrics : templateMetrics(autoTemplate);
  const templateId = usesTemplate ? s.template : autoTemplate;
  const baseTemplate = templateId === "mine" ? myTemplate || templateMetrics(autoTemplate) : templateId === "custom" ? templateMetrics((s as any).base || autoTemplate) : templateMetrics(templateId);
  const setMetrics = (m: string[]) => set({ template: "custom", metrics: m, base: templateId === "custom" ? (s as any).base || autoTemplate : templateId } as any);
  const { data, loading } = useLabData(Array.from(new Set([...metrics, ...filters.metrics.map((m) => m.key)])));
  const pcts = useMemo(() => percentiles(data, Array.from(new Set([...metrics, ...filters.metrics.map((m) => m.key)]))), [data, metrics, filters.metrics]);
  const byId = useMemo(() => new Map(data.map((p) => [p.id, p])), [data]);
  const listById = useMemo(() => new Map(allPlayers.map((p) => [p.id, p])), [allPlayers]);
  const chosen = ids.map((id) => ({ id, lab: byId.get(id) || null, row: listById.get(id) || null }));
  const ref = chosen[0]?.lab || null;

  // Search candidates follow the filter bar
  const pass = useMemo(() => applyFilters(data, pcts, filters), [data, pcts, filters]);
  const candidates = useMemo(() => {
    const anyFilter = filters.players?.length || filters.positions.length || filters.comps.length || filters.metrics.length || filters.age || filters.contractMonths != null;
    return anyFilter ? allPlayers.filter((p) => pass.has(p.id)) : allPlayers;
  }, [allPlayers, pass, filters]);

  const pctOf = useCallback((id: string, k: string) => pcts.get(id)?.[k] ?? null, [pcts]);
  // Similarity = cosine of percentile vectors (centred at 50) on the chosen metrics
  const similarity = useCallback((a: LabPlayer, b: LabPlayer) => {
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
  }, [metrics, pctOf]);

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
  const selected = sel && ids.includes(sel) ? sel : ids[0] || null;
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
          return (
            <div
              key={c.id}
              onClick={() => setSel(c.id)}
              className={`relative flex cursor-pointer gap-3 border bg-[var(--panel)] p-3 ${selected === c.id ? "border-[var(--text-muted)]" : "border-[var(--rule-strong)]"}`}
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
                  <button type="button" onClick={(e) => (e.stopPropagation(), setSlotModal(i))} className="min-w-0 truncate text-left text-[17px] font-semibold hover:underline" title="Change player">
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
              <button type="button" onClick={(e) => (e.stopPropagation(), updateIds(ids.filter((x) => x !== c.id)))} className="absolute right-1.5 top-1.5 p-1 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Remove">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Metrics: template per position, ✕ to remove, + Metric, Reset to template, Save as "My template" */}
      <div className="pn flex flex-wrap items-center gap-2 px-4 py-3">
        <span className={`${mono} mr-1 text-[11px] text-[var(--text-dim)]`}>Metrics</span>
        <Dropdown
          label="Template"
          value={templateId === "mine" ? "My template" : `${TEMPLATES.find((t) => t.id === (templateId === "custom" ? (s as any).base || autoTemplate : templateId))?.label || ""}${templateId === "custom" ? " · edited" : ` · ${TEMPLATES.find((t) => t.id === templateId)?.name || ""}`}`}
          active
          width={420}
        >
          {(close) => (
            <div>
              <div className={`${mono} pb-2 text-[10.5px] text-[var(--text-dim)]`}>Templates · our positions</div>
              <div className="grid grid-cols-4 gap-1.5">
                {TEMPLATES.map((t) => {
                  const on = templateId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      title={t.name}
                      onClick={() => {
                        set({ template: t.id, metrics: t.metrics });
                        close();
                      }}
                      className={`${mono} h-10 border text-[11.5px] ${on ? "border-[var(--paper)] bg-[var(--paper)] font-bold text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              {myTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    set({ template: "mine", metrics: myTemplate });
                    close();
                  }}
                  className={`${mono} mt-1.5 h-10 w-full border text-[11.5px] ${templateId === "mine" ? "border-[var(--paper)] bg-[var(--paper)] font-bold text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                >
                  My template · {myTemplate.length} metrics
                </button>
              )}
              <p className="mt-3 text-[13px] text-[var(--text-muted)]">Start from a template, then add or remove metrics. Save as &quot;My template&quot;.</p>
            </div>
          )}
        </Dropdown>
        {metrics.map((k) => (
          <span key={k} className={`${mono} inline-flex h-8 items-center gap-1.5 border border-[var(--rule-strong)] pl-3 pr-2 text-[11px] text-[var(--text-muted)]`}>
            {metricOf(k).short.replace(" /90", "")}
            <button type="button" disabled={metrics.length <= 3} onClick={() => setMetrics(metrics.filter((x) => x !== k))} className="text-[var(--text-dim)] hover:text-[var(--text)] disabled:opacity-30" aria-label="Remove metric">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {metrics.length < 12 && (
          <span className="[&>div>button]:h-8 [&>div>button]:border-dashed">
            <Dropdown value={<span className={`${mono} text-[11px]`}>+ Metric</span>} pill={false} width={340}>
              {(close) => (
                <MetricPicker
                  exclude={[...metrics, "@minutes", "@age", "@value", "@ovr"]}
                  onPick={(k) => {
                    setMetrics([...metrics, k]);
                    close();
                  }}
                />
              )}
            </Dropdown>
          </span>
        )}
        <span className="ml-auto flex items-center gap-3">
          {templateId === "custom" && (
            <button type="button" onClick={() => set({ template: (s as any).base || autoTemplate, metrics: baseTemplate })} className={`${mono} flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
              <RotateCcw className="h-3 w-3" /> Reset to template
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              saveMyTemplate(metrics);
              set({ template: "mine", metrics });
              setSavedNote(true);
              setTimeout(() => setSavedNote(false), 1800);
            }}
            className={`${mono} text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]`}
          >
            {savedNote ? "Saved ✓" : "Save as My template"}
          </button>
        </span>
      </div>

      {!ids.length ? (
        <p className="py-16 text-center text-[13px] text-[var(--text-dim)]">Add a player to compare.</p>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,0.82fr)_minmax(0,1fr)] gap-4 items-start">
          {/* Overlay · Side by side · Bars (v3.9 §6) */}
          <div className="pn p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className={`${mono} text-[12px]`}>
                {shape === "radar"
                  ? `${selected ? surname((chosen.find((c) => c.id === selected)?.row?.matchName as string) || chosen.find((c) => c.id === selected)?.lab?.name || "") : ""} selected`
                  : shape === "side"
                    ? "Side by side"
                    : "Bars · every bar named"}
                <span className="text-[var(--text-dim)]"> · percentile vs {refCode}</span>
              </span>
              <Segmented
                value={shape}
                options={[
                  { id: "radar", label: "Overlay" },
                  { id: "side", label: "Side by side" },
                  { id: "bars", label: "Bars" },
                ]}
                onChange={(v) => set({ shape: v })}
              />
            </div>
            {shape !== "side" && (
              <div className="mt-3 flex flex-wrap gap-2">
                {chosen.map((c) => {
                  const on = c.id === selected;
                  const nm = (c.row?.matchName as string) || c.row?.name || c.lab?.name || "—";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSel(c.id)}
                      className={`flex h-10 items-center gap-2 rounded-[20px] border pl-1.5 pr-4 text-[14.5px] ${on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-dim)]"}`}
                    >
                      <Avatar url={c.row?.photoUrl || c.lab?.photoUrl} size={28} />
                      {nm}
                    </button>
                  );
                })}
              </div>
            )}
            {loading ? (
              <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading…</p>
            ) : shape === "radar" ? (
              <>
                <OverlayRadar metrics={metrics} players={labPlayers} pct={pctOf} selected={selected} onSelect={setSel} />
                <p className={`${mono} mt-1 text-center text-[10.5px] text-[var(--text-dim)]`}>Click a photo or a name to highlight her line · hover a grey line to see whose it is</p>
              </>
            ) : shape === "side" ? (
              <SideBySide metrics={metrics} players={labPlayers} pct={pctOf} />
            ) : (
              <NamedBars metrics={metrics} players={labPlayers} pct={pctOf} selected={selected} />
            )}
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
        <AddPlayerModal
          rows={candidates}
          labById={byId}
          chosen={ids}
          replacing={slotModal < ids.length ? slotModal : null}
          similarity={similarity}
          onAdd={(id) => {
            const replace = slotModal < ids.length;
            const next = [...ids];
            if (replace) next[slotModal] = id;
            else next.push(id);
            const clean = Array.from(new Set(next)).slice(0, 4);
            updateIds(clean);
            if (replace || clean.length >= 4) setSlotModal(null);
            else setSlotModal(clean.length);
          }}
          onClose={() => setSlotModal(null)}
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
                    <Avatar url={p.photoUrl} size={20} />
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
