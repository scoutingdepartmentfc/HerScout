"use client";

import { useEffect, useMemo, useState } from "react";
import { GOALKEEPER_HIERARCHY, METRICS_HIERARCHY } from "@/lib/metricsHierarchy";
import { PlayerListRow, usePlayersList } from "@/lib/playersList";
import { exactPercentile, median as medianOf, minMaxScore } from "@/lib/positionalScoring";
import { formatCompactScore, pickScore, useScoreMode } from "@/context/ScoreModeContext";

// ── Metric catalogue ──────────────────────────────────────────────────────────────────────────────
export interface LabMetric {
  key: string;
  name: string;
  short: string;
  group: string;
  isPct?: boolean;
  /** lower is better (goals conceded…) */
  invert?: boolean;
  /** stored metric this one is derived from */
  source?: string;
  transform?: (v: number) => number;
  /** player-list field (not a season metric) */
  field?: "ovr" | "minutes" | "age" | "value";
}

const short = (name: string, isPct?: boolean) => {
  const n = name.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+%$/, "").trim();
  return isPct ? `${n} %` : `${n} /90`;
};

const INVERTED = new Set(["def_goles_encajados_p90", "def_xg_contra_p90", "def_goles_menos_xgc_p90", "def_errores_p90", "def_centros_no_blocados_p90", "comp_disciplina_malus"]);
const NOT_P90 = new Set(["disp_partidos", "comp_minutos", "comp_regularidad", "comp_regularidad_min90", "comp_capitan", "comp_disciplina_malus", "comp_polivalencia_demarcacion", "of_polivalencia", "of_regular_polivalencia", "of_saque_banda_largo_max"]);

function buildCatalogue(): LabMetric[] {
  const out = new Map<string, LabMetric>();
  for (const cat of [...METRICS_HIERARCHY, ...GOALKEEPER_HIERARCHY]) {
    if (cat.id === "disponibilidad") continue;
    for (const sub of cat.subcategories)
      for (const m of sub.metrics) {
        if (out.has(m.key)) continue;
        const isPct = m.isPct || m.key.endsWith("_pct");
        out.set(m.key, {
          key: m.key,
          name: m.name,
          short: NOT_P90.has(m.key) ? m.name : short(m.name, isPct),
          group: cat.name,
          isPct,
          invert: INVERTED.has(m.key),
        });
      }
  }
  return Array.from(out.values());
}

export const DERIVED_METRICS: LabMetric[] = [
  {
    key: "@goals_prevented",
    name: "Goals prevented (xGOT faced − goals conceded)",
    short: "Goals prevented /90",
    group: "Goalkeeping",
    source: "def_goles_prevenidos_p90|def_xgot_contra_p90-def_goles_encajados_p90|def_goles_menos_xgc_p90",
    transform: (v) => -v,
  },
  { key: "@xg_xa", name: "xG + xA", short: "xG + xA /90", group: "Attack", source: "of_xG_p90+of_xA_p90" },
];

export const PLAYER_FIELDS: LabMetric[] = [
  { key: "@ovr", name: "Overall", short: "Overall", group: "Player", field: "ovr" },
  { key: "@minutes", name: "Minutes played", short: "Minutes", group: "Player", field: "minutes" },
  { key: "@age", name: "Age", short: "Age", group: "Player", field: "age", invert: true },
  { key: "@value", name: "Market value", short: "Value", group: "Player", field: "value", invert: true },
];

// Category notes 0–100 stored as radar_data.metricas._cat_<id> = [note0_100, note0_10]
export const CATEGORY_METRICS: LabMetric[] = [
  ["_cat_ataque", "Attack"],
  ["_cat_construccion", "Build-up"],
  ["_cat_defensa", "Defence"],
  ["_cat_balon_parado", "Set pieces"],
  ["_cat_disponibilidad", "Availability"],
].map(([key, n]) => ({ key, name: `${n} rating`, short: `${n} OVR`, group: "Categories" }));

export const LAB_METRICS: LabMetric[] = [...PLAYER_FIELDS, ...CATEGORY_METRICS, ...DERIVED_METRICS, ...buildCatalogue()];
export const METRIC_BY_KEY = new Map(LAB_METRICS.map((m) => [m.key, m]));
export const metricOf = (key: string): LabMetric =>
  METRIC_BY_KEY.get(key) || { key, name: key, short: key, group: "Other" };

/** Stored season-metric keys a set of lab keys needs. */
export function storedKeys(keys: string[]): string[] {
  const s = new Set<string>();
  for (const k of keys) {
    const m = METRIC_BY_KEY.get(k);
    if (m?.field) continue;
    if (m?.source) m.source.split(/[+|-]/).filter(Boolean).forEach((x) => s.add(x));
    else if (k && !k.startsWith("@")) s.add(k);
  }
  return Array.from(s).sort();
}

export function fmtMetric(key: string, v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const cleanZero = (n: number, dec: number) => {
    const r = Number(n.toFixed(dec));
    const fixed = r === 0 ? 0 : r;
    return dec === 0 ? String(fixed) : fixed.toFixed(dec);
  };
  const m = metricOf(key);
  if (m.field === "value") return v >= 1e6 ? `€${(v / 1e6).toFixed(1)}m` : v >= 1e3 ? `€${Math.round(v / 1e3)}k` : `€${v}`;
  if (m.field === "minutes") return `${Math.round(v).toLocaleString("en-GB")}'`;
  if (m.field === "age" || m.field === "ovr") return String(Math.round(v));
  if (m.group === "Categories") return String(Math.round(v));
  if (m.isPct) return `${cleanZero(v, Math.abs(v) >= 10 ? 0 : 1)}%`;
  return cleanZero(v, Math.abs(v) >= 10 ? 1 : 2);
}

// ── Positions ─────────────────────────────────────────────────────────────────────────────────────
export const POSITION_GROUPS: { id: string; code: string; label: string }[] = [
  { id: "Porteros", code: "GK", label: "Goalkeepers" },
  { id: "Centrales", code: "CB", label: "Centre-backs" },
  { id: "Laterales", code: "FB", label: "Full-backs" },
  { id: "Medios", code: "CM", label: "Midfielders" },
  { id: "Mediapuntas", code: "AM", label: "Attacking mids" },
  { id: "Extremos", code: "W", label: "Wingers" },
  { id: "Delanteros", code: "CF", label: "Forwards" },
];
export const groupCode = (g?: string | null) => POSITION_GROUPS.find((p) => p.id === g)?.code || "—";

// ── Joined dataset ────────────────────────────────────────────────────────────────────────────────
export interface LabPlayer {
  id: string;
  name: string;
  photoUrl?: string | null;
  country?: string | null;
  teamId?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  leagueName?: string | null;
  leagueTier?: string | null;
  /** L1–L5 (Clubs & Leagues → Tiers) */
  compTier: string | null;
  /** summer | winter | calendar (v3.8), null = not set */
  compWindow: string | null;
  /** T1–T7 of the club she played for */
  clubTier: string | null;
  compId: string;
  compName: string;
  compCountry: string | null;
  grupo: string;
  position: string;
  minutes: number;
  age: number | null;
  /** The score the League | World | Both switch picks (Both: League); sorts, colours and "@ovr" use it */
  ovr: number | null;
  ovrLeague: number | null;
  ovrWorld: number | null;
  /** "95" or, in Both, "95 / 79" */
  ovrText: string;
  contractUntil: string | null;
  marketValue: number | null;
  last5?: number[];
  /** right | left | both */
  foot: string | null;
  /** cm */
  height: number | null;
  row: PlayerListRow;
  /** lab key → value */
  v: Record<string, number | null>;
}

function ageOf(b?: string | null) {
  if (!b) return null;
  const d = new Date(b);
  if (isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / (365.25 * 864e5));
}

type Wire = { keys: string[]; comps: { id: string; name: string; country: string | null; tier: string | null; window: string | null }[]; rows: any[][] };
const wireCache = new Map<string, Promise<Wire>>();

function fetchWire(keys: string[]): Promise<Wire> {
  const ck = keys.join(",");
  if (!wireCache.has(ck)) {
    const p = fetch(`/api/lab/data?keys=${encodeURIComponent(ck)}`).then(async (r) => {
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not load the Lab data");
      return j as Wire;
    });
    p.catch(() => wireCache.delete(ck));
    wireCache.set(ck, p);
  }
  return wireCache.get(ck)!;
}

/**
 * Players of the current season with the requested lab keys. Season rows come from /api/lab/data (one per
 * player, her main domestic competition); identity, overall, contract… from the cached players list.
 */
export function useLabData(keys: string[]) {
  const { players, loading: listLoading } = usePlayersList();
  const { scoreMode } = useScoreMode();
  const need = useMemo(() => storedKeys(keys), [keys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [wire, setWire] = useState<Wire | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    fetchWire(need)
      // One silent second try: the server keeps what it had already read
      .catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => fetchWire(need)))
      .then((w) => alive && setWire(w))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [need.join(","), attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = useMemo<LabPlayer[]>(() => {
    if (!wire || !players.length) return [];
    const byId = new Map(players.map((p) => [p.id, p]));
    const out: LabPlayer[] = [];
    for (const r of wire.rows) {
      const p = byId.get(r[0]);
      if (!p) continue;
      const comp = wire.comps[r[1]];
      const raw: Record<string, number | null> = {};
      wire.keys.forEach((k, i) => (raw[k] = r[5 + i]));
      const lp: LabPlayer = {
        id: p.id,
        name: (p.matchName as string) || p.name,
        photoUrl: p.photoUrl,
        country: p.country,
        teamId: p.teamId,
        teamName: p.teamName,
        badgeUrl: p.badgeUrl,
        leagueName: p.leagueName,
        leagueTier: p.leagueTier,
        compTier: comp?.tier || null,
        compWindow: comp?.window || null,
        clubTier: r[4] || null,
        compId: comp?.id || "",
        compName: comp?.name || p.leagueName || "—",
        compCountry: comp?.country || p.leagueCountry || null,
        grupo: r[3] || p.grupoDemarcacion,
        position: p.position,
        minutes: r[2],
        age: ageOf(p.birthDate),
        ovr: pickScore(p.notaGlobal, p.notaWorld, scoreMode),
        ovrLeague: p.notaGlobal ?? null,
        ovrWorld: p.notaWorld ?? null,
        ovrText: formatCompactScore(p.notaGlobal, p.notaWorld, scoreMode),
        contractUntil: p.contractUntil ?? null,
        marketValue: p.marketValue ?? null,
        last5: p.last5Ratings,
        foot: typeof p.preferredFoot === "string" ? p.preferredFoot.toLowerCase() : null,
        height: Number(p.height) > 100 ? Number(p.height) : null,
        row: p,
        v: {},
      };
      for (const k of keys) lp.v[k] = valueOf(k, lp, raw);
      out.push(lp);
    }
    return out;
  }, [wire, players, scoreMode, keys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The rows on screen do not have the metric just picked yet */
  const refreshing = !!wire && !error && need.some((k) => !wire.keys.includes(k));
  const retry = () => setAttempt((n) => n + 1);
  return { data, loading: (listLoading && !players.length) || (!wire && !error), refreshing, error, retry, total: players.length };
}

function valueOf(key: string, p: LabPlayer, raw: Record<string, number | null>): number | null {
  const m = METRIC_BY_KEY.get(key);
  if (m?.field === "ovr") return p.ovr;
  if (m?.field === "minutes") return p.minutes;
  if (m?.field === "age") return p.age;
  if (m?.field === "value") return p.marketValue;
  if (key === "@goals_prevented") {
    if (raw.def_goles_prevenidos_p90 != null) return raw.def_goles_prevenidos_p90;
    if (raw.def_xgot_contra_p90 != null && raw.def_goles_encajados_p90 != null) {
      return raw.def_xgot_contra_p90 - raw.def_goles_encajados_p90;
    }
    return raw.def_goles_menos_xgc_p90 != null ? -raw.def_goles_menos_xgc_p90 : null;
  }
  if (m?.source) {
    const parts = m.source.split("+").map((s) => raw[s]);
    if (parts.some((x) => x == null)) return null;
    const sum = parts.reduce((a, b) => (a as number) + (b as number), 0) as number;
    return m.transform ? m.transform(sum) : sum;
  }
  return raw[key] ?? null;
}

// ── Scores vs position (P5–P95 min-max) ──────────────────────────────────────────────────────────
export const PCT_MIN_MINUTES = 450;

/** Score (0–100, P5–P95 min-max) of each player's value within her position group (pool: ≥ 450'), inverted metrics flipped. */
export function percentiles(data: LabPlayer[], keys: string[]): Map<string, Record<string, number | null>> {
  const out = new Map<string, Record<string, number | null>>();
  for (const p of data) out.set(p.id, {});
  const byGroup = new Map<string, LabPlayer[]>();
  for (const p of data) byGroup.set(p.grupo, [...(byGroup.get(p.grupo) || []), p]);
  for (const k of keys) {
    const inv = !!metricOf(k).invert;
    for (const [, ps] of Array.from(byGroup.entries())) {
      let pool = ps.filter((p) => p.minutes >= PCT_MIN_MINUTES && p.v[k] != null).map((p) => p.v[k] as number);
      if (pool.length < 10) {
        pool = ps.filter((p) => p.v[k] != null).map((p) => p.v[k] as number);
      }
      pool.sort((a, b) => a - b);
      for (const p of ps) {
        const v = p.v[k];
        if (v == null || !pool.length) {
          out.get(p.id)![k] = null;
          continue;
        }
        out.get(p.id)![k] = minMaxScore(pool, v, inv);
      }
    }
  }
  return out;
}

export const median = (xs: number[]) => medianOf(xs);
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
