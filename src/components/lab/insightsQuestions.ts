import type { LabPlayer } from "./labData";
import { nextWindowStart, passesAsked, standOutFilter } from "./askKeywords";
import { ABOVE_TEAM_GAP, aboveTeamGap, teamMeans } from "@/lib/ratingTags";

export { nextWindowStart };

/**
 * Insights shortcuts are saved questions (SPEC v3.8 §5d), not fixed labels. A question is plain data so it can be
 * stored in insight_shortcuts.question_json, edited, and rebuilt by the sentence builder.
 */
export interface Question {
  positions?: string[];
  ageMin?: number;
  ageMax?: number;
  minMinutes?: number;
  /** metric the players are ranked by (lab key) */
  metric: string;
  /** keep only the top N % for the metric */
  topPct?: number;
  /** who the top % is measured against: same position (default) or same age */
  peers?: "position" | "age";
  clubTiers?: string[];
  /** at least the median of the players of this club tier, same position */
  likeTier?: string;
  /** contract ends before the next main transfer window of her league */
  freeNextWindow?: boolean;
  /** rating rise in 6 months (last 3 months vs the 3 before), in rating points */
  rise?: number;
  /** built-in id when it came from the defaults */
  builtin?: string;
  // ── v3.9 §5: Ask a question (askKeywords.ts) ──
  /** the words the user wrote; reopening the question shows them again */
  text?: string;
  foot?: "left" | "right";
  /** STANDS_OUT ids: top 20 % of her league (same position group) in each of its metrics */
  standsOut?: string[];
  scoreMin?: number;
  scoreMax?: number;
  scoreScope?: "league" | "world";
  /** average rating 7.0+ over her last 5 matches */
  inForm?: boolean;
  /** league levels L1–L5 */
  levels?: string[];
  leagueCountries?: string[];
  compNames?: string[];
  clubs?: string[];
  nationalities?: string[];
  /** contract already ended or ends before her league's next window */
  freeAgent?: boolean;
  /** contract ends within N months */
  contractMonths?: number;
  maxValue?: number;
  /** RATING_SPEC "Above her team": League score at least N points over her team's average (≥ 450′ players) */
  aboveTeam?: number;
  /** SPEC_AGENCIES_VALUE §2.4: only bargains, ranked by performance ÷ market value */
  bargain?: boolean;
}

export interface Shortcut {
  id: string;
  name: string;
  icon: string;
  question: Question;
  hidden?: boolean;
  order?: number;
}

export const DEFAULT_SHORTCUTS: { id: string; name: string; icon: string; question: Question }[] = [
  { id: "wonderkids", name: "Wonderkids", icon: "star", question: { ageMax: 19, metric: "@ovr", topPct: 10, peers: "age", minMinutes: 450 } },
  { id: "best_gk", name: "Best GK", icon: "hand", question: { positions: ["Porteros"], metric: "@goals_prevented", topPct: 15, minMinutes: 900 } },
  { id: "emerging", name: "Emerging", icon: "trending-up", question: { metric: "@ovr", rise: 0.5, minMinutes: 450 } },
  { id: "hidden_gems", name: "Hidden gems", icon: "gem", question: { clubTiers: ["T4", "T5", "T6", "T7"], metric: "@ovr", likeTier: "T1", minMinutes: 900 } },
  { id: "free_window", name: "Free next window", icon: "calendar", question: { freeNextWindow: true, metric: "@ovr", minMinutes: 900 } },
  { id: "long_range", name: "Long-range", icon: "target", question: { metric: "of_disparos_fuera_area_p90", topPct: 10, minMinutes: 900 } },
  { id: "overperformers", name: "Overperformers", icon: "trending-up", question: { metric: "@ovr", aboveTeam: ABOVE_TEAM_GAP, minMinutes: 450 } },
  { id: "bargains", name: "Bargains", icon: "gem", question: { metric: "@ovr", bargain: true } },
];

/** Gap of each player to her team's average League score (same team and competition, ≥ 450′). */
export function aboveTeamGaps(data: LabPlayer[]): Map<string, number> {
  const key = (p: LabPlayer) => (p.teamId ? `${p.teamId}|${p.compId}` : null);
  const means = teamMeans(data.map((p) => ({ playerId: p.id, teamId: key(p), score: p.ovrLeague, minutes: p.minutes })));
  const out = new Map<string, number>();
  for (const p of data) {
    const k = key(p);
    const g = k ? aboveTeamGap(p.ovrLeague, p.minutes, means.get(k)) : null;
    if (g != null) out.set(p.id, g);
  }
  return out;
}

export function freeNextWindow(p: LabPlayer, now = new Date()): boolean {
  if (!p.contractUntil) return false;
  const end = new Date(p.contractUntil);
  if (isNaN(end.getTime()) || end < now) return false;
  return end.getTime() <= nextWindowStart(p.compWindow, now).getTime() + 864e5;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface Answer {
  players: LabPlayer[];
  /** players the question was asked over (after the base filters) */
  scope: number;
}

/**
 * Runs a question. `pcts` = percentiles vs position of the question metric, `rise` = rating rise per player.
 * Returns the players ranked by the metric (or by rise for rise questions).
 */
export function answer(q: Question, data: LabPlayer[], pcts: Map<string, Record<string, number | null>>, rise: Map<string, number>): Answer {
  const k = q.metric;
  let base = data.filter((p) => {
    if (q.positions?.length && !q.positions.includes(p.grupo)) return false;
    if (q.ageMin != null && (p.age == null || p.age < q.ageMin)) return false;
    if (q.ageMax != null && (p.age == null || p.age > q.ageMax)) return false;
    if (q.minMinutes != null && p.minutes < q.minMinutes) return false;
    if (q.clubTiers?.length && !q.clubTiers.includes(p.clubTier || "")) return false;
    if (q.freeNextWindow && !freeNextWindow(p)) return false;
    if (q.rise != null && !((rise.get(p.id) ?? -99) >= q.rise)) return false;
    if (!passesAsked(q, p)) return false; // v3.9 §5
    return p.v[k] != null;
  });
  if (q.standsOut?.length) base = base.filter(standOutFilter(q.standsOut, data, q.minMinutes ?? 450));
  const gaps = q.aboveTeam != null ? aboveTeamGaps(data) : null;
  if (gaps) base = base.filter((p) => (gaps.get(p.id) ?? -99) >= q.aboveTeam!);
  const scope = base.length;

  if (q.likeTier) {
    const med = new Map<string, number | null>();
    for (const g of Array.from(new Set(base.map((p) => p.grupo))))
      med.set(g, median(data.filter((p) => p.grupo === g && p.clubTier === q.likeTier && p.v[k] != null && p.minutes >= (q.minMinutes ?? 0)).map((p) => p.v[k] as number)));
    base = base.filter((p) => {
      const m = med.get(p.grupo);
      return m != null && (p.v[k] as number) >= m;
    });
  }

  if (q.topPct != null) {
    if (q.peers === "age") {
      // top N % among players of the same age (every position), on the metric value
      const byAge = new Map<number, number[]>();
      for (const p of data) if (p.age != null && p.v[k] != null && p.minutes >= (q.minMinutes ?? 0)) byAge.set(p.age, [...(byAge.get(p.age) || []), p.v[k] as number]);
      Array.from(byAge.values()).forEach((v) => v.sort((a, b) => a - b));
      base = base.filter((p) => {
        const arr = byAge.get(p.age as number) || [];
        if (!arr.length) return false;
        const cut = arr[Math.min(arr.length - 1, Math.floor(arr.length * (1 - q.topPct! / 100)))];
        return (p.v[k] as number) >= cut;
      });
    } else base = base.filter((p) => (pcts.get(p.id)?.[k] ?? 0) >= 100 - q.topPct!);
  }

  const players = q.bargain
    ? base.sort((a, b) => (b.row.bargain ?? 0) - (a.row.bargain ?? 0))
    : gaps
    ? base.sort((a, b) => (gaps.get(b.id) ?? 0) - (gaps.get(a.id) ?? 0))
    : q.rise != null
      ? base.sort((a, b) => (rise.get(b.id) ?? 0) - (rise.get(a.id) ?? 0))
      : base.sort((a, b) => (pcts.get(b.id)?.[k] ?? -1) - (pcts.get(a.id)?.[k] ?? -1) || (b.ovr ?? 0) - (a.ovr ?? 0));
  return { players, scope };
}

/** Can our data answer it? (hidden otherwise — e.g. no contracts, no rating history, metric not collected) */
export function answerable(q: Question, data: LabPlayer[], rise: Map<string, number> | null): boolean {
  if (!data.length) return true; // still loading: keep the button
  if (!data.some((p) => p.v[q.metric] != null)) return false;
  if (q.rise != null && (!rise || !rise.size)) return false;
  if (q.bargain && !data.some((p) => p.row.bargain)) return false;
  if (q.freeNextWindow && !data.some((p) => p.contractUntil)) return false;
  if ((q.clubTiers?.length || q.likeTier) && !data.some((p) => p.clubTier)) return false;
  return true;
}
