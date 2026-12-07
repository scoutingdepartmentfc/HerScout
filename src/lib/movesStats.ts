/**
 * Moves view aggregates (Clubs & Leagues → Moves) computed from the automatic moves (SPEC v3.8 §6.13).
 * Success % only counts judged moves (success / fail); "in progress" and "no data" moves are listed but
 * never change the percentages.
 */

export interface MoveRow {
  id: string;
  player_id: string;
  season_from: number;
  season_to: number;
  from_team_id: string | null;
  to_team_id: string | null;
  from_competition_id: string | null;
  to_competition_id: string | null;
  from_league_tier: string | null;
  to_league_tier: string | null;
  from_club_tier: string | null;
  to_club_tier: string | null;
  minutes_to: number | null;
  rating_from: number | null;
  rating_to: number | null;
  position_group: "GK" | "DEF" | "MID" | "FWD" | null;
  type: string;
  status: string;
}

export type Scope = "all" | "within" | "between";
export type PosFilter = "ALL" | "GK" | "DEF" | "MID" | "FWD";

export interface MovesFilter {
  scope: Scope;
  leagueId: string | null;
  seasons: number[];
  pos: PosFilter;
  includeLoans: boolean;
  search: string;
}

export interface Cell {
  pct: number;
  n: number;
}

export interface PairRow {
  key: string;
  fromId: string | null;
  toId: string | null;
  fromTier: string;
  toTier: string;
  jump?: string;
  moves: number;
  success: number | null;
  ok: number;
  total: number;
  avgMin: number | null;
  before: number | null;
  after: number | null;
}

export interface DestRow {
  teamId: string;
  tier: string;
  signings: number;
  success: number | null;
  before: number | null;
  after: number | null;
}

const num = (t: string | null) => (t ? Number(t.slice(1)) : null);
const judged = (m: MoveRow) => m.status === "success" || m.status === "fail";
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export const seasonLabel = (y: number) => `${String(y).slice(2)}/${String(y + 1).slice(2)}`;

export function filterMoves(rows: MoveRow[], f: MovesFilter): MoveRow[] {
  return rows.filter((m) => {
    if (f.seasons.length && !f.seasons.includes(m.season_to)) return false;
    if (f.pos !== "ALL" && m.position_group !== f.pos) return false;
    if (!f.includeLoans && (m.type === "loan" || m.type === "return")) return false;
    const same = !!m.from_competition_id && m.from_competition_id === m.to_competition_id;
    if (f.scope === "between" && same) return false;
    if (f.scope === "within" && (!same || m.to_competition_id !== f.leagueId)) return false;
    return true;
  });
}

function summarize(ms: MoveRow[]) {
  const j = ms.filter(judged);
  const ok = j.filter((m) => m.status === "success").length;
  const both = ms.filter((m) => m.rating_from != null && m.rating_to != null);
  const mins = ms.map((m) => m.minutes_to).filter((x): x is number => x != null);
  const avgMin = mean(mins);
  const before = mean(both.map((m) => Number(m.rating_from)));
  const after = mean(both.map((m) => Number(m.rating_to)));
  return {
    moves: ms.length,
    ok,
    total: j.length,
    success: j.length ? Math.round((ok / j.length) * 100) : null,
    avgMin: avgMin == null ? null : Math.round(avgMin / 10) * 10,
    before: before == null ? null : Math.round(before * 10) / 10,
    after: after == null ? null : Math.round(after * 10) / 10,
  };
}

/** 5×5 matrix (rows = from tier, columns = to tier) of success % and judged moves. */
export function tierMatrix(ms: MoveRow[], kind: "league" | "club"): { from: string; cells: (Cell | null)[] }[] {
  const p = kind === "league" ? "L" : "T";
  const key = (m: MoveRow) =>
    kind === "league" ? [num(m.from_league_tier), num(m.to_league_tier)] : [num(m.from_club_tier), num(m.to_club_tier)];
  return [1, 2, 3, 4, 5].map((from) => ({
    from: `${p}${from}`,
    cells: [1, 2, 3, 4, 5].map((to) => {
      const cell = ms.filter((m) => {
        const [a, b] = key(m);
        return a === from && b === to && judged(m);
      });
      if (!cell.length) return null;
      const ok = cell.filter((m) => m.status === "success").length;
      return { pct: Math.round((ok / cell.length) * 100), n: cell.length };
    }),
  }));
}

const jumpOf = (m: MoveRow) => {
  const a = num(m.from_club_tier);
  const b = num(m.to_club_tier);
  return a == null || b == null ? null : a - b; // > 0 = up (T3 → T1 = +2)
};

export function tierJumps(ms: MoveRow[]) {
  const buckets = [
    { label: "Down 2+ tiers", test: (d: number) => d <= -2 },
    { label: "Down 1 tier", test: (d: number) => d === -1 },
    { label: "Same tier", test: (d: number) => d === 0 },
    { label: "Up 1 tier", test: (d: number) => d === 1 },
    { label: "Up 2+ tiers", test: (d: number) => d >= 2 },
  ];
  return buckets.map((b) => {
    const sel = ms.filter((m) => {
      const d = jumpOf(m);
      return d != null && b.test(d);
    });
    const s = summarize(sel);
    return { label: b.label, moves: s.moves, success: s.success };
  });
}

export function pairs(ms: MoveRow[], kind: "league" | "club"): PairRow[] {
  const groups = new Map<string, MoveRow[]>();
  for (const m of ms) {
    const a = kind === "league" ? m.from_competition_id : m.from_team_id;
    const b = kind === "league" ? m.to_competition_id : m.to_team_id;
    if (!a || !b) continue;
    const k = `${a}→${b}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(m);
  }
  return Array.from(groups.entries())
    .map(([k, list]) => {
      const m0 = list[0];
      const s = summarize(list);
      const d = jumpOf(m0);
      return {
        key: k,
        fromId: kind === "league" ? m0.from_competition_id : m0.from_team_id,
        toId: kind === "league" ? m0.to_competition_id : m0.to_team_id,
        fromTier: (kind === "league" ? m0.from_league_tier : m0.from_club_tier) || "—",
        toTier: (kind === "league" ? m0.to_league_tier : m0.to_club_tier) || "—",
        jump: kind === "club" ? (d == null ? "—" : d === 0 ? "SAME" : d > 0 ? `UP ${d}` : `DOWN ${-d}`) : undefined,
        ...s,
      };
    })
    .sort((a, b) => b.moves - a.moves || (b.success ?? -1) - (a.success ?? -1));
}

export function destinations(ms: MoveRow[], limit = 8): DestRow[] {
  const groups = new Map<string, MoveRow[]>();
  for (const m of ms) {
    if (!m.to_team_id) continue;
    if (!groups.has(m.to_team_id)) groups.set(m.to_team_id, []);
    groups.get(m.to_team_id)!.push(m);
  }
  return Array.from(groups.entries())
    .map(([teamId, list]) => {
      const s = summarize(list);
      return { teamId, tier: list[0].to_club_tier || "—", signings: list.length, success: s.success, before: s.before, after: s.after };
    })
    .sort((a, b) => b.signings - a.signings)
    .slice(0, limit);
}
