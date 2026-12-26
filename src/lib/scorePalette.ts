/**
 * Sponda Mono v3.6 score palette & colour tokens.
 * Golden rule: if a colour does not communicate a rating (or contract <= 12m), it is not used.
 */

export const SCORE_ON_TEXT = "#111111";

/**
 * Grey → white heat gradient for Rankings & Compare (SPEC_LAB_UPDATES §2.1).
 * ratio01 in [0, 1] where 1 = best. Exponent ~1.15 separates top values.
 */
export function heatScaleStyle(ratio01: number | null | undefined): { background: string; color: string } {
  if (ratio01 == null || !Number.isFinite(ratio01)) {
    return { background: "transparent", color: "#EDEBE6" };
  }
  const t = Math.pow(Math.max(0, Math.min(1, ratio01)), 1.15);
  const r = Math.round(27 + (228 - 27) * t);
  const g = Math.round(27 + (226 - 27) * t);
  const b = Math.round(26 + (220 - 26) * t);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return {
    background: `rgb(${r}, ${g}, ${b})`,
    color: lum > 0.52 ? "#111111" : "#EDEBE6",
  };
}
export const LEAGUE_AVG_COLOR = "#EDEBE6";
export const ALERT_COLOR = "#D21F12";
export const PRIMARY_BLUE = "#EDEBE6";
export const PRIMARY_BLUE_LIGHT = "#EDEBE6";
export const DECISION_SIGN_COLOR = "#EDEBE6";
export const DECISION_MONITOR_COLOR = "#8A8A86";
export const DECISION_DECLINE_COLOR = "#8A8A86";

export type Tier = "s-90" | "s-80" | "s-72" | "s-60" | "s-00" | "none";

export function tierFromPercentile(p?: number | null): Tier {
  if (p == null || Number.isNaN(p)) return "none";
  if (p >= 90) return "s-90";
  if (p >= 80) return "s-80";
  if (p >= 72) return "s-72";
  if (p >= 60) return "s-60";
  return "s-00";
}

export const tierFromRating = (r?: number | null): Tier =>
  r == null ? "none" : tierFromPercentile(r * 10);

/** Default Mono scale (90+, 80–89, 72–79, 60–71, <60). Organisations can change it in Settings (§5f). */
export const DEFAULT_SCALE_COLORS = ["#7369F0", "#6EE891", "#55B862", "#F4C35C", "#FFFFFF"] as const;
/** Reserved for alerts (contracts, cons, weaknesses): never a scale colour. */
export const RESERVED_RED = ALERT_COLOR;

const SCALE_TIERS: Tier[] = ["s-90", "s-80", "s-72", "s-60", "s-00"];
const SCALE_CACHE_KEY = "sp_scale_colors";

// Mutable on purpose: applyScaleColors() swaps the values in place so every importer sees the
// organisation's colours (some components append alpha to these hex strings, so CSS vars alone won't do).
export const TIER_COLORS: Record<Tier, string> = {
  "s-90": DEFAULT_SCALE_COLORS[0],
  "s-80": DEFAULT_SCALE_COLORS[1],
  "s-72": DEFAULT_SCALE_COLORS[2],
  "s-60": DEFAULT_SCALE_COLORS[3],
  "s-00": DEFAULT_SCALE_COLORS[4],
  none: "#5A5A57",
};

export const SCORE_BANDS: { min: number; max: number; label: string; color: string; name: string }[] = [
  { min: 90, max: 100, label: "90–100", color: DEFAULT_SCALE_COLORS[0], name: "Purple" },
  { min: 80, max: 89, label: "80–89", color: DEFAULT_SCALE_COLORS[1], name: "Light green" },
  { min: 72, max: 79, label: "72–79", color: DEFAULT_SCALE_COLORS[2], name: "Green" },
  { min: 60, max: 71, label: "60–71", color: DEFAULT_SCALE_COLORS[3], name: "Amber" },
  { min: 0, max: 59, label: "0–59", color: DEFAULT_SCALE_COLORS[4], name: "White" },
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
export const isValidScale = (c: unknown): c is string[] =>
  Array.isArray(c) && c.length === 5 && c.every((x) => typeof x === "string" && HEX_RE.test(x));

export const currentScaleColors = () => SCALE_TIERS.map((t) => TIER_COLORS[t]);

/** Apply an organisation's scale colours: palette values, CSS variables --s-90 … --s-00 and a local cache. */
export function applyScaleColors(colors: readonly string[] | null | undefined): boolean {
  const next = isValidScale(colors) ? colors.map((c) => c.toUpperCase()) : [...DEFAULT_SCALE_COLORS];
  const changed = next.some((c, i) => TIER_COLORS[SCALE_TIERS[i]].toUpperCase() !== c);
  next.forEach((c, i) => {
    TIER_COLORS[SCALE_TIERS[i]] = c;
    SCORE_BANDS[i].color = c;
  });
  if (typeof document !== "undefined") {
    const root = document.documentElement.style;
    SCALE_TIERS.forEach((t, i) => root.setProperty(`--${t}`, next[i]));
    try {
      localStorage.setItem(SCALE_CACHE_KEY, JSON.stringify(next));
    } catch {}
  }
  return changed;
}

// Browser: start with the last colours seen, so the first render already uses them
if (typeof window !== "undefined") {
  try {
    const cached = JSON.parse(localStorage.getItem(SCALE_CACHE_KEY) || "null");
    if (isValidScale(cached)) applyScaleColors(cached);
  } catch {}
}

export function scoreColor(v: number | null | undefined, scale: 100 | 10 = 100): string {
  if (v == null || !Number.isFinite(Number(v))) return "#5A5A57";
  const tier = scale === 10 ? tierFromRating(Number(v)) : tierFromPercentile(Number(v));
  return TIER_COLORS[tier];
}

/** Contract-until colour per DESIGN_MONO §5: red #D21F12 only when <= 12 months or expired. */
export function getContractStatus(contractUntil?: string | null): {
  monthsLeft: number | null;
  color: string;
  label: string;
} {
  if (!contractUntil) return { monthsLeft: null, color: "#8A8A86", label: "" };
  const target = new Date(contractUntil);
  if (isNaN(target.getTime())) return { monthsLeft: null, color: "#8A8A86", label: "" };
  const now = new Date();
  const monthsLeft = Math.round(
    (target.getTime() - now.getTime()) / (30.4375 * 24 * 3600 * 1000)
  );
  if (monthsLeft < 0) {
    return { monthsLeft, color: "#D21F12", label: "· Expired" };
  }
  if (monthsLeft <= 12) {
    return { monthsLeft, color: "#D21F12", label: `· ${monthsLeft} months left` };
  }
  return { monthsLeft, color: "#8A8A86", label: `· ${monthsLeft} months left` };
}

/** Pillar bar (1-10) -> score (0-100) per SPEC §6.1 */
export const PILLAR_BLOCKS_TO_SCORE: Record<number, number> = {
  1: 15,
  2: 30,
  3: 42,
  4: 52,
  5: 62,
  6: 70,
  7: 78,
  8: 85,
  9: 92,
  10: 98,
};
