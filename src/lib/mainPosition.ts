/**
 * A player's position: the same everywhere (Player Database, profile, club squad) and the one her rating uses.
 *
 * Fixed by hand in /players → that one. Otherwise the position with most minutes over everything she has played:
 * match by match, plus the season rows of competitions without match data (Wyscout).
 *
 * scripts/recompute_scores.mjs works it out and saves it in players.primary_position together with the scores.
 * The web only READS players.primary_position (knownPosition): never work it out again in a page or a route, or the
 * position shown and the one behind the stored rating can differ.
 */
export const POSITION_GROUPS: Record<string, string> = {
  Portero: "Porteros",
  "Lateral Derecho": "Laterales",
  "Lateral Izquierdo": "Laterales",
  "Central Derecho": "Centrales",
  "Central Izquierdo": "Centrales",
  Mediocentro: "Medios",
  "Mediocentro Defensivo": "Medios",
  Mediapunta: "Mediapuntas",
  "Extremo Derecho": "Extremos",
  "Extremo Izquierdo": "Extremos",
  Delantero: "Delanteros",
};

interface PlayedRow {
  competition_id?: string | null;
  season_id?: string | null;
  demarcacion?: string | null;
  minutes_played?: number | string | null;
}

/** The saved position, or null when it is missing or unknown ("Desconocida"). */
export function knownPosition(position: string | null | undefined): string | null {
  return position && position !== "Desconocida" ? position : null;
}

export function mainPosition(
  matches: PlayedRow[],
  seasonRows: PlayedRow[],
  opts: { manual?: string | null; current?: string | null } = {}
): string | null {
  if (opts.manual) return opts.manual;
  const minutes = new Map<string, number>();
  const add = (r: PlayedRow) => {
    const m = Number(r.minutes_played) || 0;
    if (r.demarcacion && POSITION_GROUPS[r.demarcacion] && m > 0) {
      minutes.set(r.demarcacion, (minutes.get(r.demarcacion) || 0) + m);
    }
  };
  const key = (r: PlayedRow) => `${r.competition_id}|${r.season_id}`;
  const withMatches = new Set(matches.map(key));
  matches.forEach(add);
  seasonRows.filter((r) => !withMatches.has(key(r))).forEach(add);

  // Tie: the one she already has, so it does not flip between updates
  const current = knownPosition(opts.current);
  const best = Array.from(minutes.entries()).sort(
    (a, b) => b[1] - a[1] || Number(b[0] === current) - Number(a[0] === current) || a[0].localeCompare(b[0])
  )[0];
  return best ? best[0] : current;
}
