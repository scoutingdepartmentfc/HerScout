"use client";

import { useScoreMode, formatCompactScore } from "@/context/ScoreModeContext";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, X } from "lucide-react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor, heatScaleStyle } from "@/lib/scorePalette";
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
type Panel = "heat" | "dots";
type HeatColour = "between" | "position" | "score";
const DEFAULTS = { template: "auto", metrics: [] as string[], shape: "radar" as Shape, panel: "heat" as Panel, unit: "pct" as "pct" | "p90" | "total", heatColour: "between" as HeatColour };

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
              <div className="flex flex-wrap items-center gap-2">
                {s.panel === "heat" && (
                  <div className="flex items-center gap-1.5 mr-1">
                    <span className={`${mono} text-[10px] text-[var(--text-dim)]`}>COLOUR</span>
                    <Segmented
                      value={(s.heatColour as string) === "scale" ? "position" : s.heatColour || "between"}
                      options={[
                        { id: "between", label: "Between them" },
                        { id: "position", label: "vs position" },
                        { id: "score", label: "Score" },
                      ]}
                      onChange={(heatColour) => set({ heatColour: heatColour as HeatColour })}
                    />
                  </div>
                )}
                <Segmented
                  value={s.panel === "dots" ? "dots" : "heat"}
                  options={[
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
                    { id: "total", label: "Totals" },
                  ]}
                  onChange={(unit) => set({ unit })}
                />
              </div>
            </div>
            {loading ? (
              <p className={`${mono} py-24 text-center text-[11px] text-[var(--text-dim)]`}>Loading…</p>
            ) : (
              <MetricPanel
                kind={s.panel === "dots" ? "dots" : "heat"}
                unit={s.unit}
                heatColour={(s.heatColour as string) === "scale" ? "position" : s.heatColour || "between"}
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
  heatColour,
  metrics,
  players,
  order,
  pct,
  avgVal: _avgVal,
  onMetric,
}: {
  kind: "heat" | "dots";
  unit: "pct" | "p90" | "total";
  heatColour: HeatColour;
  metrics: string[];
  players: LabPlayer[];
  order: string[];
  pct: PctFn;
  avgVal: Record<string, number | null>;
  onMetric: (k: string) => void;
}) {
  const ps = [...players].sort((a, b) => idx(order, a.id) - idx(order, b.id));
  const rawUnitVal = (p: LabPlayer, k: string) => {
    const v = p.v[k];
    if (v == null) return null;
    return unit === "total" && !metricOf(k).isPct ? (v * p.minutes) / 90 : v;
  };
  const show = (p: LabPlayer, k: string) => {
    if (unit === "pct") return (pct(p.id, k) ?? "—").toString();
    const v = rawUnitVal(p, k);
    if (v == null) return "—";
    if (unit === "total" && !metricOf(k).isPct) {
      const n = Math.round(v).toLocaleString("en-GB");
      return k === "rt_goal_contrib_p90" ? `${n} G+A` : n;
    }
    return fmtMetric(k, v);
  };
  const initialsOf = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };
  const best = (k: string) => {
    if (ps.length <= 1) return null;
    const lowerBetter = Boolean(metricOf(k).invert);
    let b: string | null = null;
    let bv: number | null = null;
    for (const p of ps) {
      const v = unit === "pct" ? pct(p.id, k) : rawUnitVal(p, k);
      if (v == null) continue;
      if (bv == null || (lowerBetter ? v < bv : v > bv)) {
        bv = v;
        b = p.id;
      }
    }
    return b;
  };
  const last = (p: LabPlayer) => p.name.split(" ").slice(-1)[0];

  if (kind === "heat")
    return (
      <div className="mt-4 overflow-x-auto space-y-2">
        <div className="flex items-center justify-end gap-2 font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
          {heatColour === "between" ? (
            <>
              <span className="px-1.5 py-0.5 bg-white text-[#0B0B0B] font-bold">BEST ▲</span>
              <span>SHADED BY % OF BEST SELECTED PLAYER</span>
            </>
          ) : heatColour === "position" ? (
            <>
              <span>LOW</span>
              <span className="h-2 w-16 inline-block" style={{ background: "linear-gradient(90deg, rgb(27,27,26), rgb(228,226,220))" }} />
              <span>HIGH · VS OWN POSITION GROUP</span>
            </>
          ) : (
            <span>SCORE 0–100 BANDS</span>
          )}
        </div>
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
              const lowerBetter = Boolean(metricOf(k).invert);
              const rowVals = ps.map((p) => (unit === "pct" ? pct(p.id, k) : rawUnitVal(p, k))).filter((v): v is number => v != null);
              const bestVal = rowVals.length ? (lowerBetter ? Math.min(...rowVals) : Math.max(...rowVals)) : null;
              const worstVal = rowVals.length ? (lowerBetter ? Math.max(...rowVals) : Math.min(...rowVals)) : null;

              return (
                <tr key={k} className="h-[46px]">
                  <td onClick={() => onMetric(k)} className="cursor-pointer pl-3 text-[14.5px] hover:underline">
                    {metricOf(k).short.replace(" /90", "")}
                  </td>
                  {ps.map((p) => {
                    const pc = pct(p.id, k);
                    const rv = unit === "pct" ? pc : rawUnitVal(p, k);
                    const isBest = b === p.id;
                    let cellStyle: React.CSSProperties;
                    if (heatColour === "between") {
                      if (isBest) {
                        cellStyle = { background: "#FFFFFF", color: "#0B0B0B" };
                      } else if (rv != null && bestVal != null && bestVal !== worstVal) {
                        const ratio = lowerBetter
                          ? Math.max(0, Math.min(1, bestVal > 0 ? bestVal / rv : 1 - (rv - bestVal) / Math.max(1e-6, (worstVal ?? 1) - bestVal)))
                          : Math.max(0, Math.min(1, bestVal > 0 ? rv / bestVal : 0));
                        cellStyle = {
                          background: `rgba(255,255,255,${(0.06 + ratio * 0.34).toFixed(2)})`,
                          color: "var(--text)",
                        };
                      } else {
                        cellStyle = { background: "#161615", color: "var(--text)" };
                      }
                    } else if (heatColour === "position") {
                      cellStyle = pc != null ? heatScaleStyle(pc / 100) : { background: "#161615", color: "var(--text)" };
                    } else {
                      const col = scoreColor(pc, 100);
                      const hot = pc != null && pc >= 60;
                      cellStyle = {
                        background: hot ? `color-mix(in srgb, ${col} 22%, #121211)` : "#161615",
                        color: hot ? col : "var(--text)",
                      };
                    }
                    return (
                      <td
                        key={p.id}
                        className={`text-center font-num text-[16.5px] ${isBest ? "font-bold" : ""}`}
                        style={cellStyle}
                      >
                        {show(p, k)}
                        {heatColour === "between" && isBest ? " ▲" : ""}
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

  const laneStyle = (i: number): React.CSSProperties => {
    if (i === 0) return { background: "#EDEBE6", color: "#111111", border: "1px solid #EDEBE6" };
    if (i === 1) return { background: "#4A4A47", color: "#EDEBE6", border: "1px solid #6E6E6A" };
    if (i === 2) return { background: "#131312", color: "#EDEBE6", border: "1.5px solid #EDEBE6" };
    return { background: "#131312", color: "#EDEBE6", border: "1.5px dashed #BDBBB6" };
  };

  return (
    <div className="mt-5 space-y-4">
      <div className="divide-y divide-[var(--rule)]">
        {metrics.map((k) => {
          const b = best(k);
          return (
            <div key={k} className="grid grid-cols-[145px_minmax(0,1fr)] items-center gap-3 py-2.5">
              <button type="button" onClick={() => onMetric(k)} className="truncate text-left text-[13.5px] hover:underline">
                {metricOf(k).short.replace(" /90", "")}
              </button>
              <div className="relative space-y-1.5 py-0.5">
                <div className="absolute inset-y-0 left-1/2 border-l border-dotted border-[#5A5A57] pointer-events-none" title="Position average (P50)" />
                {ps.map((p) => {
                  const pc = pct(p.id, k);
                  if (pc == null) return null;
                  const i = idx(order, p.id);
                  const posPct = Math.max(4, Math.min(92, pc));
                  return (
                    <div key={p.id} className="relative h-5 flex items-center">
                      <div className="absolute inset-x-0 top-1/2 h-px bg-[#222220]" />
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex items-center gap-1.5"
                        style={{ left: `${posPct}%` }}
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[8.5px] font-bold shrink-0 ${
                            b === p.id ? "ring-1 ring-[var(--paper)]/70" : ""
                          }`}
                          style={laneStyle(i)}
                        >
                          {initialsOf(p.name)}
                        </span>
                        <span className={`font-num text-[11.5px] tabular-nums whitespace-nowrap ${b === p.id ? "font-bold text-white" : "text-[var(--text-muted)]"}`}>
                          {show(p, k)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2 border-t border-[var(--rule)] flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase text-[var(--text-muted)]">
        {ps.map((p) => {
          const i = idx(order, p.id);
          return (
            <span key={p.id} className="inline-flex items-center gap-1.5">
              <Avatar url={p.photoUrl} size={18} />
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full font-mono text-[8px] font-bold" style={laneStyle(i)}>
                {initialsOf(p.name)}
              </span>
              <span className="text-[var(--text)]">{p.name}</span>
            </span>
          );
        })}
        <span className="ml-auto text-[var(--text-dim)]">│ = POSITION AVERAGE</span>
      </div>
    </div>
  );
}
