/**
 * Step-up model (SPEC v3.8 §5d · 6): will a player succeed at a destination?
 *
 * Comparable moves = same position group, similar age band (±3 years at the move), similar percentile profile
 * (cosine ≥ 0.8 when the mover's profile is known) and the same kind of tier jump.
 * Chance = success rate shrunk pair → tier jump → global (position group) with k = 5.
 * Only judged moves count (success = ≥ 900' and avg rating ≥ 6.5 in the first season; fail otherwise).
 * Pure functions: no imports, so `node --test` can run them.
 */

export type PosGroup = "GK" | "DEF" | "MID" | "FWD";

export interface StepMove {
  id: string;
  player_id: string;
  season_to: number;
  from_league_tier: string | null;
  to_league_tier: string | null;
  from_club_tier: string | null;
  to_club_tier: string | null;
  from_competition_id?: string | null;
  to_competition_id?: string | null;
  position_group: PosGroup | null;
  status: string;
  /** age at the move (season_to − birth year), null when unknown */
  age?: number | null;
  /** note profile at the origin (0–10 per metric, same order as the target's) */
  profile?: (number | null)[] | null;
}

export interface StepTarget {
  group: PosGroup;
  age: number | null;
  leagueTier: string | null;
  clubTier: string | null;
  profile: (number | null)[];
}

export interface StepDest {
  leagueTier: string | null;
  clubTier: string | null;
}

export const K = 5;
export const MIN_SAMPLE = 10;
export const PROFILE_MIN_COSINE = 0.8;
export const AGE_BAND = 3;

export function groupOf(grupo?: string | null): PosGroup | null {
  const g = (grupo || "").toLowerCase();
  if (!g) return null;
  if (g.includes("port") || g.includes("goalkeep")) return "GK";
  if (g.includes("central") || g.includes("lateral") || g.includes("defens") || g.includes("carriler")) return "DEF";
  if (g.includes("delanter") || g.includes("extrem") || g.includes("forward")) return "FWD";
  if (g.includes("medi") || g.includes("interior") || g.includes("pivot") || g.includes("midfield")) return "MID";
  return null;
}

/** "T3" → 3, "L2" → 2 */
export const tierNum = (t?: string | null): number | null => {
  const m = /(\d+)/.exec(t || "");
  return m ? Number(m[1]) : null;
};

/** Cosine of two note profiles centred at 5 (0–10 notes), on the metrics both have. */
export function profileCosine(a: (number | null)[], b: (number | null)[]): number | null {
  let dot = 0;
  let na = 0;
  let nb = 0;
  let n = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x == null || y == null) continue;
    const cx = x - 5;
    const cy = y - 5;
    dot += cx * cy;
    na += cx * cx;
    nb += cy * cy;
    n++;
  }
  if (n < 3 || !na || !nb) return null;
  return dot / Math.sqrt(na * nb);
}

const judged = (m: StepMove) => m.status === "success" || m.status === "fail";
const ok = (ms: StepMove[]) => ms.filter((m) => m.status === "success").length;

export function similarMover(m: StepMove, t: StepTarget): boolean {
  if (m.position_group !== t.group) return false;
  if (t.age != null && m.age != null && Math.abs(m.age - t.age) > AGE_BAND) return false;
  if (m.profile && t.profile.length) {
    const c = profileCosine(t.profile, m.profile);
    if (c != null && c < PROFILE_MIN_COSINE) return false;
  }
  return true;
}

/** Same tier change: club tier delta and league tier delta equal (unknown tiers never match). */
export function sameJump(m: StepMove, t: StepTarget, d: StepDest): boolean {
  const dc = (tierNum(d.clubTier) ?? NaN) - (tierNum(t.clubTier) ?? NaN);
  const dl = (tierNum(d.leagueTier) ?? NaN) - (tierNum(t.leagueTier) ?? NaN);
  const mc = (tierNum(m.to_club_tier) ?? NaN) - (tierNum(m.from_club_tier) ?? NaN);
  const ml = (tierNum(m.to_league_tier) ?? NaN) - (tierNum(m.from_league_tier) ?? NaN);
  const clubOk = Number.isNaN(dc) ? true : mc === dc;
  const leagueOk = Number.isNaN(dl) ? true : ml === dl;
  // at least one known delta must be compared
  if (Number.isNaN(dc) && Number.isNaN(dl)) return false;
  return clubOk && leagueOk;
}

/** Same pair: exactly the same tiers from and to. */
export function samePair(m: StepMove, t: StepTarget, d: StepDest): boolean {
  const eq = (a: string | null | undefined, b: string | null | undefined) => !b || a === b;
  return (
    !!(t.clubTier || t.leagueTier) &&
    eq(m.from_club_tier, t.clubTier) &&
    eq(m.to_club_tier, d.clubTier) &&
    eq(m.from_league_tier, t.leagueTier) &&
    eq(m.to_league_tier, d.leagueTier)
  );
}

export interface StepResult {
  chance: number | null;
  label: "Likely" | "Possible" | "Unlikely" | null;
  /** comparable moves shown to the user (the most specific level with data) */
  cases: StepMove[];
  success: number;
  level: "pair" | "jump" | "global";
  lowSample: boolean;
  rates: { pair: [number, number]; jump: [number, number]; global: [number, number] };
}

export function labelFor(chance: number | null): StepResult["label"] {
  if (chance == null) return null;
  return chance >= 70 ? "Likely" : chance >= 50 ? "Possible" : "Unlikely";
}

export function stepUp(moves: StepMove[], t: StepTarget, d: StepDest): StepResult {
  const pool = moves.filter((m) => judged(m) && m.position_group === t.group);
  const similar = pool.filter((m) => similarMover(m, t));
  const jump = similar.filter((m) => sameJump(m, t, d));
  const pair = jump.filter((m) => samePair(m, t, d));

  const g = pool.length ? ok(pool) / pool.length : null;
  if (g == null) {
    return { chance: null, label: null, cases: [], success: 0, level: "global", lowSample: true, rates: { pair: [0, 0], jump: [0, 0], global: [0, 0] } };
  }
  const j = (ok(jump) + K * g) / (jump.length + K);
  const p = (ok(pair) + K * j) / (pair.length + K);
  const level: StepResult["level"] = pair.length ? "pair" : jump.length ? "jump" : "global";
  const cases = level === "pair" ? pair : level === "jump" ? jump : similar;
  const chance = Math.round(p * 100);
  return {
    chance,
    label: labelFor(chance),
    cases,
    success: ok(cases),
    level,
    lowSample: cases.length < MIN_SAMPLE,
    rates: { pair: [ok(pair), pair.length], jump: [ok(jump), jump.length], global: [ok(pool), pool.length] },
  };
}
