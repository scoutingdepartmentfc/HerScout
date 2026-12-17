/**
 * League level (L1–L5) of a player's current league. Levels live in competitions.tier (Administration › League tiers);
 * players carry a Soccerdonna league code and name, and sd_leagues links each code to an Opta competition.
 *
 * Two traps this file handles for everyone (Player Database, market values):
 *  - Some second divisions are linked to the FIRST division's competition (WSL 2, 2. Bundesliga): they must not take its level.
 *  - Some players keep a code of another league (Kansallinen Liiga players with the code of the Ykkönen): their league name decides.
 * Pure: scripts/recompute_values.mjs runs it with node directly.
 */
export interface LevelCompetition {
  id: string;
  name?: string | null;
  tier?: string | null;
}
export interface LevelSdLeague {
  code: string;
  name?: string | null;
  level?: string | null;
  opta_competition_id?: string | null;
}

const LEVEL_RE = /^L[1-5]$/;
const norm = (s?: string | null) => (s || "").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

/** Leagues without a level of their own in Administration, by Soccerdonna code. A level set there wins. */
export const SD_LEVEL_FALLBACK: Record<string, string> = {
  BL2: "L3", // 2. Bundesliga
  IRL1: "L4", // Women's Premier Division (Ireland)
  NIR1: "L5", // Women's Premiership (Northern Ireland)
  NYKK: "L5", // Kansallinen Ykkönen (Finland)
};

export interface LevelResolver {
  (sdCode?: string | null, leagueName?: string | null): string | null;
}

export function leagueLevelResolver(comps: LevelCompetition[], sdLeagues: LevelSdLeague[]): LevelResolver {
  const byId = new Map<string, string>();
  const byName = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const c of comps) {
    if (!LEVEL_RE.test(c.tier || "")) continue;
    byId.set(c.id, c.tier!);
    const k = norm(c.name);
    if (!k) continue;
    if (byName.has(k) && byName.get(k) !== c.tier) ambiguous.add(k);
    byName.set(k, c.tier!);
  }
  ambiguous.forEach((k) => byName.delete(k));

  // The highest division linked to each competition ("Tier 1" < "Tier 2"): only that one takes its level
  const top = new Map<string, string>();
  for (const l of sdLeagues) {
    const id = l.opta_competition_id;
    if (!id) continue;
    const lvl = l.level || "~";
    if (!top.has(id) || lvl < top.get(id)!) top.set(id, lvl);
  }
  const byCode = new Map<string, string>();
  const codeName = new Map<string, string>();
  for (const l of sdLeagues) {
    codeName.set(l.code, norm(l.name));
    const id = l.opta_competition_id;
    const own = id && (l.level || "~") === top.get(id) ? byId.get(id) : undefined;
    const lvl = own || byName.get(norm(l.name)) || SD_LEVEL_FALLBACK[l.code];
    if (lvl) byCode.set(l.code, lvl);
  }

  return (sdCode, leagueName) => {
    const name = norm(leagueName);
    const named = name ? byName.get(name) : undefined;
    if (sdCode) {
      if (named && codeName.has(sdCode) && codeName.get(sdCode) !== name) return named;
      const lvl = byCode.get(sdCode);
      if (lvl) return lvl;
    }
    return named ?? null;
  };
}
