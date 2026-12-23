/**
 * Scoring v2 §3.2 — data checks, run with every recompute. A failed metric is left out of the scores of that league
 * and season (goalkeepers and outfield players apart) until the check passes again; nothing is stored by hand, so it
 * comes back on its own. Pure.
 */
import { RATING_METRICS, type Provider } from "../ratingCatalogue.ts";
import { median } from "../positionalScoring.ts";

export type Scope = "GK" | "OUT";
export type CheckKind = "goals_prevented" | "ratio" | "zero_runs" | "not_available" | "player_league" | "world_rule";

export interface CheckResult {
  kind: CheckKind;
  metric: string | null;
  label: string;
  pos: string;
  comp: string | null;
  season: string | null;
  result: string;
  rule: string;
  pass: boolean;
  action: string;
  /** Of the current season (the older ones matter only for the older scores) */
  current: boolean;
}

/**
 * Mean of a league's goalkeepers, per 90. The spec said ±0.10, but one xGOT model for every league leaves real gaps of
 * ±0.10–0.22 (NWSL keepers save more than the average, both seasons), and with 10–20 keepers chance alone gives as much.
 * A broken source is much further away: −0.55 Liga F and −0.71 Première Ligue with the old field.
 * The gap moves no score: League compares inside the league and World centres each league first (deviation.ts).
 */
export const GP_RANGE: [number, number] = [-0.25, 0.25];

/**
 * Plausible range of a league's median, per provider. Set from the real medians of the 78 league-seasons stored on
 * 23-12-2026 (in brackets: lowest–highest seen, Opta / Wyscout) with some room on each side. The providers do not
 * count crosses, keeper passes or keeper long passes alike. Goal conversion has none: many players are at 0.
 */
export const RATIO_RANGES: Record<Scope, Record<string, Record<Provider, [number, number]>>> = {
  OUT: {
    rt_aerial_pct: { opta: [35, 60], wyscout: [35, 60] }, // 43–64 / 40–50
    rt_duels_pct: { opta: [45, 55], wyscout: [45, 55] }, // 49–54 / 49–53
    rt_pass_pct: { opta: [65, 85], wyscout: [60, 80] }, // 66–81 / 65–77
    rt_long_pass_pct: { opta: [30, 50], wyscout: [30, 50] }, // 33–48 / 36–47
    rt_cross_pct: { opta: [10, 28], wyscout: [18, 38] }, // 13–25 / 19–33
    rt_sot_pct: { opta: [25, 45], wyscout: [28, 48] }, // 27–46 / 33–44
  },
  GK: {
    rt_save_pct: { opta: [58, 82], wyscout: [60, 80] }, // 59–80 / 64–76
    rt_pass_pct: { opta: [60, 85], wyscout: [70, 90] }, // 57–79 / 74–86
    rt_long_pass_pct: { opta: [28, 48], wyscout: [42, 66] }, // 31–45 / 45–63
    rt_aerial_pct: { opta: [60, 100], wyscout: [60, 100] }, // 65–100 / 0 (NCAA)–100
  },
};

export const MIN_KEEPERS = 4;
export const MIN_PLAYERS = 15;
/** Empty for a whole league: 90 % without a value… */
export const EMPTY_SHARE = 0.9;
/** …or 60 % at exactly 0 in a metric that in that provider's other leagues is 0 for 20 % at most. */
export const ZERO_SHARE = 0.6;
export const TYPICAL_ZERO_SHARE = 0.2;

export interface LeagueValues {
  comp: string;
  season: string;
  provider: Provider;
  scope: Scope;
  current: boolean;
  /** metric → raw values of the players over the reference minimum (null = missing) */
  values: Map<string, (number | null)[]>;
}

export const exclusionKey = (comp: string, season: string, scope: Scope) => `${comp}|${season}|${scope}`;
export type Exclusions = Map<string, Map<string, "check" | "not_available">>;

const f2 = (x: number) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(2);
const label = (key: string) => RATING_METRICS[key]?.label ?? key;

export function runLeagueChecks(leagues: LeagueValues[]): { results: CheckResult[]; excluded: Exclusions } {
  const results: CheckResult[] = [];
  const excluded: Exclusions = new Map();
  const exclude = (l: LeagueValues, key: string, why: "check" | "not_available") => {
    const k = exclusionKey(l.comp, l.season, l.scope);
    if (!excluded.has(k)) excluded.set(k, new Map());
    excluded.get(k)!.set(key, why);
  };

  // How often each metric is 0 in a normal league of each provider
  const zeroShares = new Map<string, number[]>();
  const zeroShare = (vals: (number | null)[]) => {
    const have = vals.filter((v): v is number => v != null);
    return have.length ? have.filter((v) => v === 0).length / have.length : 1;
  };
  for (const l of leagues)
    for (const [key, vals] of Array.from(l.values.entries())) {
      if (vals.length < (l.scope === "GK" ? MIN_KEEPERS : MIN_PLAYERS)) continue;
      const k = `${l.provider}|${l.scope}|${key}`;
      zeroShares.set(k, [...(zeroShares.get(k) || []), zeroShare(vals)]);
    }

  for (const l of leagues) {
    const base = { comp: l.comp, season: l.season, current: l.current };
    const min = l.scope === "GK" ? MIN_KEEPERS : MIN_PLAYERS;
    const pos = l.scope === "GK" ? "GK" : "All";
    for (const [key, vals] of Array.from(l.values.entries())) {
      if (vals.length < min) continue;
      const have = vals.filter((v): v is number => v != null);
      const typical = median(zeroShares.get(`${l.provider}|${l.scope}|${key}`) || []) ?? 1;
      const zeros = zeroShare(vals);
      if (have.length <= (1 - EMPTY_SHARE) * vals.length || (zeros >= ZERO_SHARE && typical <= TYPICAL_ZERO_SHARE)) {
        exclude(l, key, "not_available");
        const empty = vals.length - have.length;
        results.push({ ...base, kind: "not_available", metric: key, label: label(key), pos, pass: false, rule: "The league has the data",
          result: empty >= EMPTY_SHARE * vals.length ? `Empty for ${empty} of ${vals.length} players` : `0 for ${Math.round(zeros * 100)} % of ${vals.length} players`,
          action: "Not available: excluded" });
        continue;
      }
      if (key === "rt_goals_prevented_p90") {
        const mean = Math.round((100 * have.reduce((a, b) => a + b, 0)) / have.length) / 100; // as shown
        const pass = mean >= GP_RANGE[0] && mean <= GP_RANGE[1];
        const neg = have.filter((v) => v < 0).length;
        if (!pass) exclude(l, key, "check");
        results.push({ ...base, kind: "goals_prevented", metric: key, label: label(key), pos, pass,
          result: `Mean ${f2(mean)} (${neg} of ${have.length} negative)`, rule: `Mean between ${f2(GP_RANGE[0])} and ${f2(GP_RANGE[1])}`,
          action: pass ? "OK" : "Hidden from scores" });
        continue;
      }
      const range = RATIO_RANGES[l.scope][key]?.[l.provider];
      if (!range) continue;
      const med = Math.round(median(have)!); // as shown
      const pass = med >= range[0] && med <= range[1];
      if (!pass) exclude(l, key, "check");
      results.push({ ...base, kind: "ratio", metric: key, label: label(key), pos, pass, result: `Median ${med} %`,
        rule: `Median ${range[0]}–${range[1]} %`, action: pass ? "OK" : "Excluded" });
    }
  }
  return { results, excluded };
}
