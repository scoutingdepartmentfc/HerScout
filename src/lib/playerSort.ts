import type { PlayerListItem, PlayerListSortKey } from "@/components/players/PlayerListRow";
import { fewMinutesLast } from "@/lib/sampleSize";
import { shownValue } from "@/lib/valueDisplay";

const time = (v?: string | null) => {
  const t = v ? Date.parse(v) : NaN;
  return isNaN(t) ? null : t;
};
const VALUE: Record<PlayerListSortKey, (p: PlayerListItem) => number | null | undefined> = {
  age: (p) => (time(p.birthDate) == null ? null : -time(p.birthDate)!),
  nota_global: (p) => p.notaGlobal,
  nota_world: (p) => p.notaWorld,
  market_value: (p) => shownValue(p).value,
  contract: (p) => time(p.contractUntil),
  recent_matches: (p) => p.recentMatches,
  recent_minutes: (p) => p.recentMinutes,
  recent_goals: (p) => p.recentGoals,
};

/** Same League score (every league and position has its own 100): the World score decides, and the other way round. */
export function scoreTie(a: { notaGlobal?: number | null; notaWorld?: number | null }, b: typeof a, key: string, order: string): number {
  if (key !== "nota_global" && key !== "nota_world") return 0;
  const other = (p: typeof a) => (key === "nota_world" ? p.notaGlobal : p.notaWorld) ?? -1;
  return order === "asc" ? other(a) - other(b) : other(b) - other(a);
}

/** Same order as Player Database: no data last; by score, players with few minutes after the rest. */
export function sortPlayers<P extends PlayerListItem>(list: P[], key: PlayerListSortKey, order: "asc" | "desc"): P[] {
  const of = VALUE[key];
  return list.slice().sort((a, b) => {
    if (key.startsWith("nota_")) {
      const few = fewMinutesLast(a, b);
      if (few) return few;
    }
    const x = of(a);
    const y = of(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    if (x === y) return scoreTie(a, b, key, order);
    return order === "asc" ? x - y : y - x;
  });
}
