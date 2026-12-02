/**
 * Sponda Mono v3.6 score palette & colour tokens.
 * Golden rule: if a colour does not communicate a rating (or contract <= 12m), it is not used.
 */

export const SCORE_ON_TEXT = "#111111";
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

export const TIER_COLORS: Record<Tier, string> = {
  "s-90": "#7369F0",
  "s-80": "#6EE891",
  "s-72": "#55B862",
  "s-60": "#F4C35C",
  "s-00": "#FFFFFF",
  none: "#5A5A57",
};

export const SCORE_BANDS = [
  { min: 90, max: 100, label: "90–100", color: "#7369F0", name: "Purple" },
  { min: 80, max: 89, label: "80–89", color: "#6EE891", name: "Light green" },
  { min: 72, max: 79, label: "72–79", color: "#55B862", name: "Green" },
  { min: 60, max: 71, label: "60–71", color: "#F4C35C", name: "Amber" },
  { min: 0, max: 59, label: "0–59", color: "#FFFFFF", name: "White" },
] as const;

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
