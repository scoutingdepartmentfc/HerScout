/** How a market value is shown everywhere: €180k EST, €1.60m SD, grey when the Soccerdonna value is over a year old. */
export type ValueSource = "SD" | "EST" | "EDITED";

export interface ValueFields {
  /** Soccerdonna's value, or the one typed by hand. Never an estimate. */
  marketValue?: number | null;
  valueDate?: string | null;
  valueEdited?: boolean;
  valueEst?: number | null;
  valueLow?: number | null;
  valueHigh?: number | null;
  perfValue?: number | null;
  /** performance ÷ market value, only when she is a Bargain. */
  bargain?: number | null;
}

export const fmtMoney = (v?: number | null): string =>
  !v ? "—" : v >= 999_500 ? `€${(v / 1_000_000).toFixed(2)}m` : `€${Math.round(v / 1000)}k`;

export function shownValue(p: ValueFields): { value: number | null; source: ValueSource | null } {
  if (p.marketValue) return { value: p.marketValue, source: p.valueEdited ? "EDITED" : "SD" };
  if (p.valueEst) return { value: p.valueEst, source: "EST" };
  return { value: null, source: null };
}

const STALE_MS = 365.25 * 24 * 3600 * 1000;
export const isStaleValue = (p: ValueFields, now = Date.now()): boolean =>
  shownValue(p).source === "SD" && !!p.valueDate && now - Date.parse(p.valueDate) > STALE_MS;

const monthYear = (iso?: string | null) => (iso && /^\d{4}-\d{2}/.test(iso) ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);

/** Grey line under a value: where it comes from. */
export function valueSourceText(p: ValueFields): string {
  const { source } = shownValue(p);
  if (source === "EST") return `Estimated: no Soccerdonna value · range ${fmtMoney(p.valueLow)}–${fmtMoney(p.valueHigh)} · 10 comparable players`;
  if (source === "EDITED") return "Value typed by hand in Sponda";
  if (source !== "SD") return "No Soccerdonna value, and not enough data to estimate one";
  const my = monthYear(p.valueDate);
  if (isStaleValue(p)) return `SD value from ${my}`;
  return my ? `Soccerdonna value · ${my}` : "Soccerdonna value · date not given";
}

export const fmtRatio = (r: number) => `${r.toFixed(1)}×`;
