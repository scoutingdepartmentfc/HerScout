/** Why a player is not playing (SPEC_REPORTS §4.1). Only "Injured" is shown in red, and only when confirmed. */
export const ABSENCE_REASONS = ["Injured", "Not selected", "Loan", "Maternity", "Other"] as const;
export type AbsenceReason = (typeof ABSENCE_REASONS)[number];

export interface Absence {
  reason: AbsenceReason;
  since?: string | null;
  until?: string | null;
}
interface InjuryLike {
  from_date: string;
  until_date?: string | null;
}
export interface AbsenceStatus {
  label: string;
  injured: boolean;
  since: string | null;
  until: string | null;
  byScout: boolean;
}

const DAY = 86400_000;
/** An injury with no end date and no match since: past this, the data is taken as never closed. */
const OPEN_INJURY_MAX_DAYS = 450;

/**
 * The scout's reason first; then an open injury of the injury data (no end, or an end still to come) if she has not
 * played since; then "No minutes in 26/27", never "injured" just because she is not playing.
 */
export function absenceStatus(a: {
  absence?: Absence | null;
  injuries?: InjuryLike[];
  lastPlayed?: string | null;
  currentMinutes: number;
  currentSeason: string | null;
  now?: number;
}): AbsenceStatus | null {
  const now = a.now ?? Date.now();
  const time = (d?: string | null) => (d ? new Date(d).getTime() : NaN);
  if (a.absence?.reason && !(time(a.absence.until) < now - DAY)) {
    return {
      label: a.absence.reason,
      injured: a.absence.reason === "Injured",
      since: a.absence.since || null,
      until: a.absence.until || null,
      byScout: true,
    };
  }
  const open = [...(a.injuries || [])]
    .sort((x, y) => String(y.from_date).localeCompare(String(x.from_date)))
    .find((i) => {
      const from = time(i.from_date);
      if (!(from <= now)) return false;
      if (i.until_date) return time(i.until_date) >= now - DAY;
      return from >= now - OPEN_INJURY_MAX_DAYS * DAY && !(time(a.lastPlayed) > from + DAY);
    });
  if (open) return { label: "Injured", injured: true, since: open.from_date, until: open.until_date || null, byScout: false };
  if (a.currentMinutes === 0 && a.currentSeason) {
    return { label: `No minutes in ${a.currentSeason}`, injured: false, since: null, until: null, byScout: false };
  }
  return null;
}
