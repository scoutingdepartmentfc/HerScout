export interface InjuryRiskSettings {
  daysPerPoint: number;
  maxDaysPoints: number;
  perInjuryPoints: number;
  serious12mPoints: number;
  recurrencePoints: number;
  currentlyInjuredPoints: number;
  mediumThreshold: number;
  highThreshold: number;
}

export const DEFAULT_INJURY_RISK_SETTINGS: InjuryRiskSettings = {
  daysPerPoint: 30,
  maxDaysPoints: 6,
  perInjuryPoints: 1,
  serious12mPoints: 2,
  recurrencePoints: 1,
  currentlyInjuredPoints: 2,
  mediumThreshold: 3,
  highThreshold: 6,
};

export interface InjuryBreakdownItem {
  label: string;
  points: number;
}

export interface InjuryRiskResult {
  level: "low" | "medium" | "high";
  points: number;
  breakdown: InjuryBreakdownItem[];
  historyNotes: string[];
}

export function isIllness(injuryName?: string | null): boolean {
  const s = (injuryName || "").toLowerCase();
  return /\bill\b|illness|flu|fever|virus|covid|sick|cold|gastro/.test(s);
}

export function isSeriousInjury(injuryName?: string | null, days?: number | null): boolean {
  if ((days || 0) > 60) return true;
  const s = (injuryName || "").toLowerCase();
  return /acl|cruciate|achilles|fracture|broken|rupture/.test(s);
}

export function bodyAreaOf(injuryName?: string | null): string {
  const s = (injuryName || "").toLowerCase();
  if (/head|concussion|nose|face/.test(s)) return "head";
  if (/shoulder|collarbone|arm/.test(s)) return "shoulder";
  if (/groin|hip|abductor|pubis/.test(s)) return "hip";
  if (/hamstring|thigh|quad/.test(s)) return "thigh";
  if (/knee|acl|cruciate|meniscus/.test(s)) return "knee";
  if (/calf|shin/.test(s)) return "calf";
  if (/ankle|foot|sprain|achilles/.test(s)) return "ankle";
  return "other";
}

export function computeInjuryRisk(
  injuries: Array<{ injury: string; from_date: string; until_date?: string | null; days?: number | null }>,
  currentlyInjured = false,
  settings: InjuryRiskSettings = DEFAULT_INJURY_RISK_SETTINGS,
  nowMs: number = Date.now()
): InjuryRiskResult {
  const ms24m = 24 * 30.4375 * 86400_000;
  const ms12m = 12 * 30.4375 * 86400_000;
  const ms36m = 36 * 30.4375 * 86400_000;

  let days24m = 0;
  let injuryCount24m = 0;
  const areaCounts24m = new Map<string, number>();
  const serious12mLabels: string[] = [];
  const historyNotes: string[] = [];

  for (const inj of injuries) {
    const dt = new Date(inj.from_date).getTime();
    if (Number.isNaN(dt)) continue;
    const ageMs = nowMs - dt;
    const ill = isIllness(inj.injury);
    const serious = !ill && isSeriousInjury(inj.injury, inj.days);

    if (ageMs > ms36m) {
      if (serious) {
        const yr = new Date(dt).getFullYear();
        historyNotes.push(`${inj.injury} ${yr}`);
      }
      continue;
    }

    if (ageMs <= ms24m) {
      days24m += Math.max(0, Number(inj.days) || 0);
      if (!ill) {
        injuryCount24m += 1;
        const area = bodyAreaOf(inj.injury);
        if (area !== "other") {
          areaCounts24m.set(area, (areaCounts24m.get(area) || 0) + 1);
        }
      }
    }

    if (ageMs <= ms12m && serious) {
      const mStr = new Date(dt).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
      serious12mLabels.push(`${inj.injury} (${mStr})`);
    }
  }

  const breakdown: InjuryBreakdownItem[] = [];
  const dayPts = Math.min(settings.maxDaysPoints, Math.floor(days24m / settings.daysPerPoint));
  if (dayPts > 0) breakdown.push({ label: `${days24m} days out`, points: dayPts });

  const injPts = injuryCount24m * settings.perInjuryPoints;
  if (injPts > 0) breakdown.push({ label: `${injuryCount24m} ${injuryCount24m === 1 ? "injury" : "injuries"}`, points: injPts });

  const hasSerious12m = serious12mLabels.length > 0;
  if (hasSerious12m) {
    breakdown.push({
      label: `Serious in last 12 months · ${serious12mLabels[0]}`,
      points: settings.serious12mPoints,
    });
  }

  const hasRecurrence = Array.from(areaCounts24m.values()).some((c) => c >= 2);
  if (hasRecurrence) {
    breakdown.push({ label: "Recurrence in same body area", points: settings.recurrencePoints });
  }

  if (currentlyInjured) {
    breakdown.push({ label: "Currently injured", points: settings.currentlyInjuredPoints });
  }

  const points = breakdown.reduce((s, b) => s + b.points, 0);
  const level: "low" | "medium" | "high" =
    points >= settings.highThreshold ? "high" : points >= settings.mediumThreshold ? "medium" : "low";

  return { level, points, breakdown, historyNotes };
}
