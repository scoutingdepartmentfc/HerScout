import { normalizeSearchText } from "./textNormalize";

export type BoardScoreMode = "league" | "world" | "both";
export type BoardViewMode = "n1" | "top10";

export interface BoardFilters {
  ageMin: number | null;
  ageMax: number | null;
  nationalities: string[];
  leagues: string[];
  clubs: string[];
  valueMin: number | null; // in €
  valueMax: number | null; // in €
  includeEstValue: boolean;
  contractMaxMonths: number | null; // e.g. 6, 12, 24
  foot: "any" | "left" | "right" | "both";
  minMinutes: number | null;
  positionGroup: "all" | "GK" | "DEF" | "MID" | "ATT";
  bargainsOnly: boolean;
  autoFillFiltered?: boolean;
}

export const EMPTY_BOARD_FILTERS: BoardFilters = {
  ageMin: null,
  ageMax: null,
  nationalities: [],
  leagues: [],
  clubs: [],
  valueMin: null,
  valueMax: null,
  includeEstValue: true,
  contractMaxMonths: null,
  foot: "any",
  minMinutes: null,
  positionGroup: "all",
  bargainsOnly: false,
  autoFillFiltered: false,
};

export interface BoardHistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  summary: string;
  snapshot: {
    formation: string;
    team: Record<string, any[]>;
    filters: BoardFilters;
    scoreMode: BoardScoreMode;
  };
}

export interface BoardShareEntry {
  scoutId: string;
  scoutName: string;
  access: "view" | "edit";
}

export interface BoardStateMeta {
  filters: BoardFilters;
  scoreMode: BoardScoreMode;
  viewMode: BoardViewMode;
  displayByView?: Record<string, Record<string, boolean>>;
  showScope?: string;
  pickBy?: string;
  note?: string;
  pinned?: boolean;
  archived?: boolean;
  lastOpenedAt?: string;
  shares?: BoardShareEntry[];
  history?: BoardHistoryEntry[];
}

export interface BuilderBoard {
  id: string;
  name: string;
  formation: string;
  team: Record<string, any[]>;
  notes: Record<string, string>;
  teamNote: string;
  colors: Record<string, string>;
  boardState: BoardStateMeta;
  createdByName?: string | null;
  createdByEmail?: string | null;
  updatedByName?: string | null;
  createdAt: string;
  savedAt: string;
  lastOpenedAt: string;
}

export function normalizeBoardFilters(raw?: Partial<BoardFilters> | null): BoardFilters {
  return {
    ageMin: raw?.ageMin ?? null,
    ageMax: raw?.ageMax ?? null,
    nationalities: Array.isArray(raw?.nationalities) ? raw!.nationalities : [],
    leagues: Array.isArray(raw?.leagues) ? raw!.leagues : [],
    clubs: Array.isArray(raw?.clubs) ? raw!.clubs : [],
    valueMin: raw?.valueMin ?? null,
    valueMax: raw?.valueMax ?? null,
    includeEstValue: raw?.includeEstValue ?? true,
    contractMaxMonths: raw?.contractMaxMonths ?? null,
    foot: raw?.foot || "any",
    minMinutes: raw?.minMinutes ?? null,
    positionGroup: raw?.positionGroup || "all",
    bargainsOnly: !!raw?.bargainsOnly,
    autoFillFiltered: !!raw?.autoFillFiltered,
  };
}

export function countActiveBoardFilters(raw?: Partial<BoardFilters> | null): number {
  const f = normalizeBoardFilters(raw);
  let n = 0;
  if (f.ageMin != null || f.ageMax != null) n++;
  if (f.nationalities.length > 0) n++;
  if (f.leagues.length > 0) n++;
  if (f.clubs.length > 0) n++;
  if (f.valueMin != null || f.valueMax != null) n++;
  if (f.contractMaxMonths != null) n++;
  if (f.foot !== "any") n++;
  if (f.minMinutes != null && f.minMinutes > 0) n++;
  if (f.positionGroup !== "all") n++;
  if (f.bargainsOnly) n++;
  return n;
}

export function filterChipsOf(raw?: Partial<BoardFilters> | null): string[] {
  const f = normalizeBoardFilters(raw);
  const chips: string[] = [];
  if (f.ageMin != null && f.ageMax != null) chips.push(`AGE ${f.ageMin}–${f.ageMax}`);
  else if (f.ageMax != null) chips.push(`AGE ≤ ${f.ageMax}`);
  else if (f.ageMin != null) chips.push(`AGE ≥ ${f.ageMin}`);
  if (f.leagues.length > 0) chips.push(f.leagues.slice(0, 2).join(" · ") + (f.leagues.length > 2 ? ` +${f.leagues.length - 2}` : ""));
  if (f.clubs.length > 0) chips.push(`CLUB: ${f.clubs[0]}${f.clubs.length > 1 ? ` +${f.clubs.length - 1}` : ""}`);
  if (f.nationalities.length > 0) chips.push(f.nationalities.slice(0, 2).join(", ") + (f.nationalities.length > 2 ? ` +${f.nationalities.length - 2}` : ""));
  if (f.valueMax != null) {
    const k = f.valueMax >= 1_000_000 ? `€${(f.valueMax / 1_000_000).toFixed(1)}M` : `€${Math.round(f.valueMax / 1000)}K`;
    chips.push(`≤ ${k}`);
  } else if (f.valueMin != null) {
    const k = f.valueMin >= 1_000_000 ? `€${(f.valueMin / 1_000_000).toFixed(1)}M` : `€${Math.round(f.valueMin / 1000)}K`;
    chips.push(`≥ ${k}`);
  }
  if (f.contractMaxMonths != null) chips.push(`CONTRACT ≤ ${f.contractMaxMonths} M`);
  if (f.foot !== "any") chips.push(`${f.foot.toUpperCase()} FOOT`);
  if (f.minMinutes != null && f.minMinutes > 0) chips.push(`≥ ${f.minMinutes}'`);
  if (f.positionGroup !== "all") chips.push(f.positionGroup);
  if (f.bargainsOnly) chips.push("BARGAINS ONLY");
  return chips;
}

export function playerMatchesBoardFilters(p: any, raw?: Partial<BoardFilters> | null, nowMs = Date.now()): boolean {
  const f = normalizeBoardFilters(raw);
  if (f.ageMin != null || f.ageMax != null) {
    const age = p.age ?? (p.birthDate ? Math.floor((nowMs - new Date(p.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000)) : null);
    if (age == null) return false;
    if (f.ageMin != null && age < f.ageMin) return false;
    if (f.ageMax != null && age > f.ageMax) return false;
  }
  if (f.nationalities.length > 0) {
    const c = normalizeSearchText(p.country);
    if (!f.nationalities.some((n) => c === normalizeSearchText(n))) return false;
  }
  if (f.leagues.length > 0) {
    const aliasLeague = (s: string) => {
      const n = normalizeSearchText(s);
      if (n === "national womens soccer league" || n === "national women s soccer league") return "nwsl";
      return n;
    };
    const lg = aliasLeague(p.leagueName || "");
    const comps = Array.isArray(p.competitions)
      ? p.competitions.map((x: any) => aliasLeague(typeof x === "string" ? x : x?.name || ""))
      : [];
    if (!f.leagues.some((l) => {
      const nl = aliasLeague(l);
      return lg === nl || comps.includes(nl);
    })) return false;
  }
  if (f.clubs.length > 0) {
    const tn = normalizeSearchText(p.teamName);
    if (!f.clubs.some((c) => tn === normalizeSearchText(c))) return false;
  }
  if (f.valueMin != null || f.valueMax != null) {
    const rawVal = p.marketValue ?? p.estimatedValue ?? null;
    if (rawVal == null) return false;
    if (!f.includeEstValue && p.marketValue == null) return false;
    if (f.valueMin != null && rawVal < f.valueMin) return false;
    if (f.valueMax != null && rawVal > f.valueMax) return false;
  }
  if (f.contractMaxMonths != null) {
    if (!p.contractUntil) return false;
    const diffMonths = (new Date(p.contractUntil).getTime() - nowMs) / (30.44 * 24 * 3600 * 1000);
    if (!Number.isFinite(diffMonths) || diffMonths < 0 || diffMonths > f.contractMaxMonths) return false;
  }
  if (f.foot !== "any") {
    const pf = (p.preferredFoot || "").toLowerCase();
    if (!pf || !pf.includes(f.foot)) return false;
  }
  if (f.minMinutes != null && f.minMinutes > 0) {
    if ((p.recentMinutes ?? p.minutesPlayed ?? 0) < f.minMinutes) return false;
  }
  if (f.positionGroup !== "all") {
    const pos = String(p.position || p.grupoDemarcacion || "").toUpperCase();
    if (f.positionGroup === "GK" && !pos.includes("GK") && !pos.includes("PORTER")) return false;
    if (f.positionGroup === "DEF" && !/(CB|LB|RB|WB|DEF|LATERAL|CENTRAL)/.test(pos)) return false;
    if (f.positionGroup === "MID" && !/(DM|CM|AM|MF|MEDIO)/.test(pos)) return false;
    if (f.positionGroup === "ATT" && !/(CF|ST|LW|RW|WIN|DEL|STRIKER|WINGER)/.test(pos)) return false;
  }
  if (f.bargainsOnly && !p.isBargain) return false;
  return true;
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "just now";
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "yesterday";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
