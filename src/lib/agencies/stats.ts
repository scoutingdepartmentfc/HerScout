import type { PlayerListRow } from "@/lib/playersList";

export interface AgencyStats {
  players: number;
  avgLeague: number | null;
  /** League names, the one with most players first. */
  leagues: string[];
  contracts12m: number;
}

/** Contract already expired or with 12 months or less left, as the red alert in the players table. */
export const contractSoon = (until: string | null | undefined, now = Date.now()) => {
  const end = until ? Date.parse(until) : NaN;
  return !isNaN(end) && end - now <= 365 * 86_400_000;
};

export function agencyStats(ids: string[], byId: Map<string, Pick<PlayerListRow, "notaGlobal" | "leagueName" | "contractUntil">>, now = Date.now()): AgencyStats {
  const rows = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const scores = rows.map((p) => p.notaGlobal).filter((n): n is number => n != null);
  const n = new Map<string, number>();
  for (const p of rows) if (p.leagueName) n.set(p.leagueName, (n.get(p.leagueName) || 0) + 1);
  return {
    players: ids.length,
    avgLeague: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    leagues: Array.from(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l]) => l),
    contracts12m: rows.filter((p) => contractSoon(p.contractUntil, now)).length,
  };
}
