"use client";

// v3.9 §6: Compare · Add player modal, Overlay radar (same line for everyone, photo on the line), Side by side
// (replaces Pizza) and named Bars.
import React, { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Avatar } from "@/components/watchlist/bits";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";
import { formatCompactScore, pickScore, useScoreMode } from "@/context/ScoreModeContext";
import type { PlayerListRow } from "@/lib/playersList";
import { Dropdown, mono } from "./controls";
import { LabPlayer, metricOf } from "./labData";

type PctFn = (id: string, k: string) => number | null;

export const surname = (name: string) => name.trim().split(/\s+/).slice(-1)[0] || name;
const shortLabel = (k: string) => metricOf(k).short.replace(" /90", "").replace(" OVR", "").replace(/ %$/, " %");

/** Short codes for the side-by-side radars: "Key passes" → KP, "xA" → XA; unique within the set. */
export function abbreviations(metrics: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const k of metrics) {
    const words = shortLabel(k).replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
    let a = words.length > 1 ? words.slice(0, 3).map((w) => w[0]).join("") : (words[0] || k).slice(0, 3);
    a = a.toUpperCase();
    let b = a;
    for (let n = 2; used.has(b); n++) b = `${a}${n}`;
    used.add(b);
    out.set(k, b);
  }
  return out;
}

// ── Overlay radar ─────────────────────────────────────────────────────────────────────────────────────
export function OverlayRadar({
  metrics,
  players,
  pct,
  selected,
  onSelect,
}: {
  metrics: string[];
  players: LabPlayer[];
  pct: PctFn;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const S = 620;
  const c = S / 2;
  const R = S * 0.3;
  const n = metrics.length;
  const ang = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const at = (a: number, v: number): [number, number] => [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)];
  const pt = (i: number, v: number) => at(ang(i), v);
  const poly = (vals: (number | null)[]) => vals.map((v, i) => pt(i, v ?? 0).join(",")).join(" ");
  const sel = players.find((p) => p.id === selected) || null;

  // Photo pinned to each player's strongest metric; players sharing it fan out a little
  const pins = useMemo(() => {
    const byMetric = new Map<number, number>();
    return players.map((p) => {
      let best = 0;
      let bv = -1;
      metrics.forEach((k, i) => {
        const v = pct(p.id, k) ?? -1;
        if (v > bv) {
          bv = v;
          best = i;
        }
      });
      const nth = byMetric.get(best) || 0;
      byMetric.set(best, nth + 1);
      const spread = nth === 0 ? 0 : (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 0.2;
      return { p, i: best, v: Math.max(0, bv), a: ang(best) + spread };
    });
  }, [players, metrics, pct]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto mt-2 w-full max-w-[620px]" onMouseLeave={() => setHover(null)}>
        <defs>
          {players.map((p) => (
            <clipPath key={p.id} id={`clip-${p.id}`} clipPathUnits="objectBoundingBox">
              <circle cx={0.5} cy={0.5} r={0.5} />
            </clipPath>
          ))}
        </defs>
        {[20, 40, 60, 80, 100].map((r) => (
          <polygon key={r} points={poly(metrics.map(() => r))} fill={r === 100 ? "#141413" : "none"} stroke="#262624" />
        ))}
        {metrics.map((k, i) => {
          const [x, y] = pt(i, 100);
          const [lx, ly] = pt(i, 138);
          return (
            <g key={k}>
              <line x1={c} y1={c} x2={x} y2={y} stroke="#262624" />
              <text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 20 ? "middle" : lx > c ? "start" : "end"} dominantBaseline="middle" className="fill-[#9C9C98] font-mono text-[12.5px] uppercase">
                {shortLabel(k).slice(0, 22)}
              </text>
            </g>
          );
        })}
        {/* Every line the same: thin grey */}
        {players.map((p) => {
          const vals = metrics.map((k) => pct(p.id, k));
          return (
            <g key={p.id}>
              <polygon points={poly(vals)} fill="none" stroke="#8A8A86" strokeWidth={1.4} strokeOpacity={0.85} />
              <polygon
                points={poly(vals)}
                fill="none"
                stroke="transparent"
                strokeWidth={12}
                className="cursor-pointer"
                onClick={() => onSelect(p.id)}
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setHover({ id: p.id, x: e.clientX - box.left, y: e.clientY - box.top });
                }}
                onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
        {/* The selected one: white, thick, with her values */}
        {sel && (
          <g pointerEvents="none">
            <polygon points={poly(metrics.map((k) => pct(sel.id, k)))} fill="rgba(244,244,241,0.06)" stroke="var(--paper)" strokeWidth={3} />
            {metrics.map((k, i) => {
              const v = pct(sel.id, k);
              const [x, y] = pt(i, v ?? 0);
              return (
                <g key={k}>
                  <circle cx={x} cy={y} r={13} fill="#0C0C0C" stroke="var(--paper)" strokeWidth={1.5} />
                  <text x={x} y={y + 0.5} textAnchor="middle" dominantBaseline="middle" className="font-num text-[11.5px]" fill={scoreColor(v, 100)}>
                    {v ?? "—"}
                  </text>
                </g>
              );
            })}
          </g>
        )}
        {/* Photos on the lines */}
        {pins.map(({ p, i, v, a }) => {
          const on = p.id === selected;
          const r = on ? 21 : 16;
          const [x0, y0] = pt(i, v);
          const [x, y] = at(a, Math.min(118, v + 22));
          return (
            <g key={p.id} className="cursor-pointer" onClick={() => onSelect(p.id)}>
              <line x1={x0} y1={y0} x2={x} y2={y} stroke={on ? "var(--paper)" : "#8A8A86"} strokeWidth={on ? 1.5 : 1} />
              <circle cx={x} cy={y} r={r + (on ? 3 : 1.5)} fill={on ? "var(--paper)" : "#3A3A38"} />
              {p.photoUrl ? (
                <image href={p.photoUrl} x={x - r} y={y - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMin slice" clipPath={`url(#clip-${p.id})`} style={{ filter: "grayscale(1)" }} />
              ) : (
                <>
                  <circle cx={x} cy={y} r={r} fill="#1C1C1B" />
                  <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="middle" className="fill-[#8A8A86] font-mono text-[11px]">
                    {surname(p.name).slice(0, 2).toUpperCase()}
                  </text>
                </>
              )}
              <title>{p.name}</title>
            </g>
          );
        })}
      </svg>
      {hover && hover.id !== selected && (
        (() => {
          const p = players.find((x) => x.id === hover.id);
          if (!p) return null;
          return (
            <div
              className="pointer-events-none absolute z-20 flex items-center gap-2 border border-[var(--rule-strong)] bg-[var(--panel)] px-2 py-1 shadow-xl"
              style={{ left: hover.x + 14, top: hover.y + 10 }}
            >
              <Avatar url={p.photoUrl} size={22} />
              <span className="whitespace-nowrap text-[13px]">{p.name}</span>
            </div>
          );
        })()
      )}
    </div>
  );
}

// ── Side by side (replaces Pizza) ─────────────────────────────────────────────────────────────────────
export function SideBySide({ metrics, players, pct }: { metrics: string[]; players: LabPlayer[]; pct: PctFn }) {
  const ab = abbreviations(metrics);
  const S = 240;
  const c = S / 2;
  const R = S * 0.3;
  const n = metrics.length;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)];
  };
  const poly = (vals: (number | null)[]) => vals.map((v, i) => pt(i, v ?? 0).join(",")).join(" ");
  return (
    <div className="mt-3">
      <p className={`${mono} text-[10.5px] leading-relaxed text-[var(--text-dim)]`}>
        {metrics.map((k) => `${ab.get(k)} ${shortLabel(k)}`).join(" · ")}
      </p>
      <div className={`mt-3 grid gap-2 ${players.length > 2 ? "grid-cols-2 2xl:grid-cols-4" : players.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {players.map((p) => (
          <div key={p.id} className="text-center">
            <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto w-full max-w-[260px]">
              {[50, 100].map((r) => (
                <polygon key={r} points={poly(metrics.map(() => r))} fill={r === 100 ? "#161615" : "none"} stroke="#2A2A28" />
              ))}
              <polygon points={poly(metrics.map((k) => pct(p.id, k)))} fill="rgba(244,244,241,0.08)" stroke="var(--paper)" strokeWidth={1.5} />
              {metrics.map((k, i) => {
                const [lx, ly] = pt(i, 132);
                const v = pct(p.id, k);
                const anchor = Math.abs(lx - c) < 12 ? "middle" : lx > c ? "start" : "end";
                return (
                  <text key={k} x={lx} y={ly} textAnchor={anchor} className="font-mono text-[10px]">
                    <tspan x={lx} dy="-0.2em" fill="#8A8A86">
                      {ab.get(k)}
                    </tspan>
                    <tspan x={lx} dy="1.15em" fill={scoreColor(v, 100)}>
                      {v ?? "—"}
                    </tspan>
                    <title>{`${metricOf(k).short}: P${v ?? "—"}`}</title>
                  </text>
                );
              })}
            </svg>
            <div className="mt-1 flex items-center justify-center gap-2 text-[14px]">
              <Avatar url={p.photoUrl} size={22} />
              {surname(p.name)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Bars: every bar named ─────────────────────────────────────────────────────────────────────────────
export function NamedBars({ metrics, players, pct, selected }: { metrics: string[]; players: LabPlayer[]; pct: PctFn; selected: string | null }) {
  return (
    <div className="mt-4 space-y-5">
      {metrics.map((k) => (
        <div key={k}>
          <div className="mb-1.5 flex items-baseline gap-2">
            <span className="text-[15px] text-[var(--text)]">{metricOf(k).short}</span>
            <span className={`${mono} text-[10.5px] text-[var(--text-dim)]`}>Percentile</span>
          </div>
          <div className="space-y-1.5">
            {players.map((p) => {
              const v = pct(p.id, k);
              return (
                <div key={p.id} className="grid grid-cols-[132px_minmax(0,1fr)_36px] items-center gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar url={p.photoUrl} size={20} />
                    <span className={`${mono} truncate text-[11.5px] ${p.id === selected ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{surname(p.name)}</span>
                  </span>
                  <span className="relative h-[10px] bg-[#1A1A19]">
                    <span className="absolute inset-y-0 left-0" style={{ width: `${v ?? 0}%`, background: p.id === selected ? "var(--paper)" : "#A8A8A4" }} />
                  </span>
                  <span className="text-right font-num text-[15px]" style={{ color: scoreColor(v, 100) }}>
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

// ── Add player modal ──────────────────────────────────────────────────────────────────────────────────
const POS_TABS: { id: string; label: string; grupos: string[] }[] = [
  { id: "ALL", label: "All", grupos: [] },
  { id: "GK", label: "GK", grupos: ["Porteros"] },
  { id: "DEF", label: "DEF", grupos: ["Centrales", "Laterales"] },
  { id: "MID", label: "MID", grupos: ["Medios", "Mediapuntas"] },
  { id: "ATT", label: "ATT", grupos: ["Extremos", "Delanteros"] },
];
const AGES: { id: string; label: string; min?: number; max?: number }[] = [
  { id: "all", label: "All" },
  { id: "u19", label: "Under 19", max: 18 },
  { id: "u21", label: "Under 21", max: 20 },
  { id: "u23", label: "Under 23", max: 22 },
  { id: "23-28", label: "23–28", min: 23, max: 28 },
  { id: "28+", label: "28+", min: 28 },
];
const LEVELS = ["L1", "L2", "L3", "L4", "L5"];
const fold = (s?: string | null) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ageOf = (b?: string | null) => (b ? Math.floor((Date.now() - new Date(b).getTime()) / (365.25 * 864e5)) : null);

function MultiList({ options, value, onChange, search = true }: { options: string[]; value: string[]; onChange: (v: string[]) => void; search?: boolean }) {
  const [q, setQ] = useState("");
  const shown = options.filter((o) => !q || fold(o).includes(fold(q))).slice(0, 80);
  return (
    <div>
      {search && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="mb-2 h-8 w-full border border-[var(--rule-strong)] bg-black/30 px-2 text-[13px] outline-none" />}
      <div className="max-h-[280px] overflow-y-auto">
        {shown.map((o) => {
          const on = value.includes(o);
          return (
            <button key={o} type="button" onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])} className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${on ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
              {on ? "✓ " : ""}
              {o}
            </button>
          );
        })}
      </div>
      {value.length > 0 && (
        <button type="button" onClick={() => onChange([])} className={`${mono} mt-2 text-[10.5px] text-[var(--text-muted)] hover:text-[var(--text)]`}>
          Clear
        </button>
      )}
    </div>
  );
}

export function AddPlayerModal({
  rows,
  labById,
  chosen,
  replacing,
  similarity,
  onAdd,
  onClose,
}: {
  rows: PlayerListRow[];
  labById: Map<string, LabPlayer>;
  /** ids already in the comparison */
  chosen: string[];
  /** slot being replaced (click on a card's name), else null = add to the next free slot */
  replacing: number | null;
  similarity: (a: LabPlayer, b: LabPlayer) => number | null;
  onAdd: (id: string) => void;
  onClose: () => void;
}) {
  const { scoreMode } = useScoreMode();
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("ALL");
  const [levels, setLevels] = useState<string[]>([]);
  const [leagues, setLeagues] = useState<string[]>([]);
  const [clubs, setClubs] = useState<string[]>([]);
  const [nats, setNats] = useState<string[]>([]);
  const [age, setAge] = useState("all");
  const [simTo, setSimTo] = useState<string | null>(chosen[0] || null);

  const opts = useMemo(() => {
    const uniq = (f: (r: PlayerListRow) => string | null | undefined) => Array.from(new Set(rows.map(f).filter((x): x is string => !!x && x !== "—"))).sort((a, b) => a.localeCompare(b));
    return { leagues: uniq((r) => r.leagueName), clubs: uniq((r) => r.teamName), nats: uniq((r) => r.country) };
  }, [rows]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const simRef = simTo ? labById.get(simTo) || null : null;

  const list = useMemo(() => {
    const grupos = POS_TABS.find((t) => t.id === pos)!.grupos;
    const a = AGES.find((x) => x.id === age)!;
    const fq = fold(q.trim());
    const out: { r: PlayerListRow; sim: number | null; age: number | null }[] = [];
    for (const r of rows) {
      if (fq && !fold(r.name).includes(fq) && !fold(r.matchName as string).includes(fq)) continue;
      if (grupos.length && !grupos.includes(r.grupoDemarcacion)) continue;
      if (levels.length && !levels.includes((r.leagueLevel || "").toUpperCase())) continue;
      if (leagues.length && !leagues.includes(r.leagueName || "")) continue;
      if (clubs.length && !clubs.includes(r.teamName)) continue;
      if (nats.length && !nats.includes(r.country || "")) continue;
      const ag = ageOf(r.birthDate);
      if ((a.min != null || a.max != null) && (ag == null || (a.min != null && ag < a.min) || (a.max != null && ag > a.max))) continue;
      const lp = labById.get(r.id);
      out.push({ r, age: ag, sim: simRef && lp && lp.id !== simRef.id ? similarity(simRef, lp) : null });
    }
    const sc = (r: PlayerListRow) => pickScore(r.notaGlobal, r.notaWorld, scoreMode) ?? -1;
    if (simRef) out.sort((x, y) => (y.sim ?? -1) - (x.sim ?? -1) || sc(y.r) - sc(x.r));
    else out.sort((x, y) => sc(y.r) - sc(x.r));
    return out.slice(0, 80);
  }, [rows, q, pos, levels, leagues, clubs, nats, age, simRef, labById, similarity, scoreMode]);

  const used = chosen.length;
  const simName = simTo ? ((rowById.get(simTo)?.matchName as string) || rowById.get(simTo)?.name || "—") : "None";
  const pillValue = (xs: string[], none = "All") => (xs.length ? (xs.length > 2 ? `${xs.slice(0, 2).join(", ")} +${xs.length - 2}` : xs.join(", ")) : none);

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/75 px-4 pb-4 pt-14 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[calc(100vh-5rem)] w-full max-w-[1100px] flex-col border border-[var(--rule-strong)] bg-[var(--panel)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-7 pt-6">
          <div>
            <h3 className="font-display text-[38px] font-extrabold uppercase leading-none tracking-[0.01em]">{replacing != null ? "Change player" : "Add player to compare"}</h3>
            <p className={`${mono} mt-2 text-[11.5px] text-[var(--text-muted)]`}>{used} of 4 slots used</p>
          </div>
          <button type="button" onClick={onClose} className={`${mono} flex h-10 items-center gap-1.5 border border-[var(--rule-strong)] px-3 text-[11.5px] hover:text-[var(--text)]`}>
            <X className="h-3.5 w-3.5" /> Close
          </button>
        </div>
        <div className="space-y-3 px-7 pt-4">
          <div className="flex h-12 items-center gap-2 border border-[var(--rule-strong)] bg-black/30 px-3">
            <Search className="h-4 w-4 text-[var(--text-muted)]" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name… (optional)" className="h-full flex-1 bg-transparent text-[16px] outline-none placeholder:text-[var(--text-dim)]" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-[var(--rule-strong)]">
              {POS_TABS.map((t) => (
                <button key={t.id} type="button" onClick={() => setPos(t.id)} className={`${mono} h-[34px] px-3.5 text-[11.5px] ${pos === t.id ? "bg-[var(--paper)] font-bold text-[var(--ink)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <Dropdown label="Level" value={levels.length ? levels.join("–") : "All"} active={!!levels.length} onClear={levels.length ? () => setLevels([]) : undefined} width={200}>
              {() => <MultiList options={LEVELS} value={levels} onChange={setLevels} search={false} />}
            </Dropdown>
            <Dropdown label="League" value={pillValue(leagues)} active={!!leagues.length} onClear={leagues.length ? () => setLeagues([]) : undefined} width={300}>
              {() => <MultiList options={opts.leagues} value={leagues} onChange={setLeagues} />}
            </Dropdown>
            <Dropdown label="Club" value={pillValue(clubs, "Any")} active={!!clubs.length} onClear={clubs.length ? () => setClubs([]) : undefined} width={300}>
              {() => <MultiList options={opts.clubs} value={clubs} onChange={setClubs} />}
            </Dropdown>
            <Dropdown label="Nationality" value={pillValue(nats, "Any")} active={!!nats.length} onClear={nats.length ? () => setNats([]) : undefined} width={280}>
              {() => <MultiList options={opts.nats} value={nats} onChange={setNats} />}
            </Dropdown>
            <Dropdown label="Age" value={AGES.find((a) => a.id === age)!.label} active={age !== "all"} onClear={age !== "all" ? () => setAge("all") : undefined} width={180}>
              {(close) => (
                <div>
                  {AGES.map((a) => (
                    <button key={a.id} type="button" onClick={() => (setAge(a.id), close())} className={`block w-full px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${age === a.id ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
            </Dropdown>
            <Dropdown label="Similar to" value={simName} active={!!simTo} onClear={simTo ? () => setSimTo(null) : undefined} width={260}>
              {(close) => (
                <div>
                  {chosen.map((id) => (
                    <button key={id} type="button" onClick={() => (setSimTo(id), close())} className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${simTo === id ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>
                      <Avatar url={rowById.get(id)?.photoUrl} size={20} />
                      {(rowById.get(id)?.matchName as string) || rowById.get(id)?.name || id}
                    </button>
                  ))}
                  {!chosen.length && <p className="px-2 py-1.5 text-[13px] text-[var(--text-dim)]">Add a player first</p>}
                </div>
              )}
            </Dropdown>
          </div>
          <p className={`${mono} text-right text-[10.5px] text-[var(--text-muted)]`}>{simTo ? "Sorted by similarity ↓" : "Sorted by League score ↓"}</p>
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-7 pb-6">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-[var(--panel)]">
              <tr className={`${mono} border-b border-[var(--rule-strong)] text-[10.5px] text-[var(--text-dim)]`}>
                <th className="py-2.5 text-left font-normal">Player</th>
                <th className="py-2.5 text-left font-normal">Club</th>
                <th className="py-2.5 text-center font-normal">Pos</th>
                <th className="py-2.5 text-center font-normal">LGE</th>
                <th className="py-2.5 text-center font-normal">Similar</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {list.map(({ r, sim, age: ag }) => {
                const added = chosen.includes(r.id);
                const name = (r.matchName as string) || r.name;
                return (
                  <tr key={r.id} className={`h-[62px] border-b border-[var(--rule)] ${added ? "opacity-40" : ""}`}>
                    <td className="pr-3">
                      <span className="flex items-center gap-3">
                        <Avatar url={r.photoUrl} size={38} />
                        <span className="min-w-0">
                          <span className="block truncate text-[15.5px] font-semibold">{name}</span>
                          <span className={`${mono} flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]`}>
                            <Bandera country={r.country} size="xs" />
                            {ag != null ? `${ag} yrs` : "—"}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="pr-3">
                      <span className="flex items-center gap-2.5">
                        <EscudoEquipo teamId={r.teamId} badgeUrl={r.badgeUrl} name={r.teamName} size={26} />
                        <span className="min-w-0">
                          <span className="block truncate text-[14.5px]">{r.teamName}</span>
                          <span className={`${mono} flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]`}>
                            <span className="truncate">{r.leagueName || "—"}</span>
                            {r.leagueLevel && <span className="border border-[#5A5A57] px-1 text-[9.5px] font-bold text-[var(--text)]">{r.leagueLevel}</span>}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="text-center font-mono text-[12.5px] font-bold">{getPositionBadge(r.position).code}</td>
                    <td className="text-center font-num text-[19px] whitespace-nowrap" style={{ color: pickScore(r.notaGlobal, r.notaWorld, scoreMode) != null ? scoreColor(Math.round(pickScore(r.notaGlobal, r.notaWorld, scoreMode)!), 100) : "#5A5A57" }}>
                      {formatCompactScore(r.notaGlobal, r.notaWorld, scoreMode)}
                    </td>
                    <td className="text-center font-mono text-[12.5px] text-[var(--text-muted)]">{sim != null ? `${sim}%` : ""}</td>
                    <td className="text-right">
                      {added ? (
                        <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Added ✓</span>
                      ) : (
                        <button
                          type="button"
                          disabled={replacing == null && used >= 4}
                          onClick={() => onAdd(r.id)}
                          className={`${mono} h-9 border border-[var(--rule-strong)] px-3 text-[11px] hover:border-[var(--text-muted)] disabled:opacity-30`}
                        >
                          + Add
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!list.length && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[13.5px] text-[var(--text-dim)]">
                    No players match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
