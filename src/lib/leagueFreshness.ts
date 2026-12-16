/** Administration › Ligas a descargar: colour of the last downloaded match, from green (recent) to red (old). */

const DAY_MS = 86_400_000;
const GREEN_DAYS = 4; // up to here, full green (a normal week: last match at the weekend)
const YELLOW_DAYS = 21;
const RED_DAYS = 60; // from here, full red
const GREEN = 145;
const YELLOW = 48;

/** Whole days between two dates (calendar days, UTC); never negative. */
export function daysSince(iso: string, now = Date.now()): number {
  const day = (t: number) => Math.floor(t / DAY_MS);
  return Math.max(0, day(now) - day(new Date(iso).getTime()));
}

/** Hue (HSL) for a number of days: 145 green → 48 yellow → 0 red, without steps. */
export function freshnessHue(days: number): number {
  if (days <= GREEN_DAYS) return GREEN;
  if (days >= RED_DAYS) return 0;
  if (days <= YELLOW_DAYS) return Math.round(GREEN - ((GREEN - YELLOW) * (days - GREEN_DAYS)) / (YELLOW_DAYS - GREEN_DAYS));
  return Math.round(YELLOW - (YELLOW * (days - YELLOW_DAYS)) / (RED_DAYS - YELLOW_DAYS));
}

export type Freshness = "green" | "yellow" | "red";

/** Group for the summary counts: recent (≤ 10 days), middle (≤ 40) or old; same limits the eye sees in the hue. */
export function freshnessGroup(days: number): Freshness {
  return days <= 10 ? "green" : days <= 40 ? "yellow" : "red";
}
