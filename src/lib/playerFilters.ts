/** v3.9 §2: Player Database filters (pure, shared by the Player Database and the club squad). */

export const LEVELS = ["L1", "L2", "L3", "L4", "L5"] as const;

export const CONTRACT_OPTIONS = [
  { id: "expired", label: "Expired" },
  { id: "6", label: "≤ 6 m" },
  { id: "12", label: "≤ 12 m" },
  { id: "24", label: "≤ 24 m" },
  { id: "gt24", label: "> 24 m" },
] as const;
export type ContractBucket = (typeof CONTRACT_OPTIONS)[number]["id"];

export type ContractFilter = {
  bucket: ContractBucket | null;
  /** ISO date (yyyy-mm-dd): contract ends on or before it. Used when no bucket is chosen. */
  before: string;
  /** Keep players with no contract date. */
  includeNoData: boolean;
};

export const EMPTY_CONTRACT: ContractFilter = { bucket: null, before: "", includeNoData: false };

export const contractActive = (f: ContractFilter) => f.bucket != null || f.before !== "";

const DAY = 86_400_000;

/** Months are counted as 30.44 days, like the "≤ 12 m" alert in the table (365 days). */
export function matchesContract(until: string | null | undefined, f: ContractFilter, now = Date.now()): boolean {
  if (!contractActive(f)) return true;
  const end = until ? Date.parse(until) : NaN;
  if (isNaN(end)) return f.includeNoData;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((end - today.getTime()) / DAY);
  if (f.bucket) {
    if (f.bucket === "expired") return days < 0;
    if (f.bucket === "gt24") return days > 730;
    const max = f.bucket === "6" ? 183 : f.bucket === "12" ? 365 : 730;
    return days >= 0 && days <= max;
  }
  const before = Date.parse(f.before);
  return isNaN(before) || end <= before;
}

export function contractLabel(f: ContractFilter): string {
  if (f.bucket) return CONTRACT_OPTIONS.find((o) => o.id === f.bucket)?.label ?? "Any";
  if (f.before) {
    const d = new Date(f.before);
    return isNaN(d.getTime()) ? "Any" : `≤ ${d.toLocaleDateString("en-GB")}`;
  }
  return "Any";
}

/** URL form: "12", "12+nd", "d2027-06-30", "d2027-06-30+nd". */
export function contractToParam(f: ContractFilter): string {
  if (!contractActive(f)) return "";
  return `${f.bucket ?? `d${f.before}`}${f.includeNoData ? "+nd" : ""}`;
}

export function contractFromParam(v: string | null | undefined): ContractFilter {
  if (!v) return EMPTY_CONTRACT;
  const includeNoData = v.endsWith("+nd");
  const core = includeNoData ? v.slice(0, -3) : v;
  if (core.startsWith("d")) return { bucket: null, before: core.slice(1), includeNoData };
  const bucket = CONTRACT_OPTIONS.find((o) => o.id === core)?.id ?? null;
  return bucket ? { bucket, before: "", includeNoData } : EMPTY_CONTRACT;
}

export const matchesLevel = (level: string | null | undefined, wanted: string[]) =>
  wanted.length === 0 || (level != null && wanted.includes(level));

export const matchesNationality = (country: string | null | undefined, wanted: string[]) =>
  wanted.length === 0 || (country != null && wanted.some((w) => w.toLowerCase() === country.toLowerCase()));

/** "L1", "L1–L2", "L1, L3" */
export function levelsLabel(levels: string[]): string {
  if (levels.length === 0) return "All";
  const idx = levels.map((l) => LEVELS.indexOf(l as (typeof LEVELS)[number])).filter((i) => i >= 0).sort((a, b) => a - b);
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (idx.length > 1 && contiguous) return `${LEVELS[idx[0]]}–${LEVELS[idx[idx.length - 1]]}`;
  return idx.map((i) => LEVELS[i]).join(", ");
}
