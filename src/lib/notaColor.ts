// Scoring scale palette:
// 90-100: Indigo / Purple (#6366F1 / #7068FF)
// 80-89:  Bright Mint / Green (#00E676 / #10B981)
// 72-79:  Medium / Emerald Green (#00C853 / #059669)
// 60-71:  Amber / Yellow-Orange (#FFB300 / #F59E0B)
// 0-59:   White / Neutral (#FFFFFF / #F8FAFC)
export type NotaTono = "purple" | "mint" | "green" | "amber" | "white" | "nulo";

export function notaTono(v: number | null | undefined): NotaTono {
  if (v == null || Number.isNaN(v)) return "nulo";
  const r = Math.round(v);
  if (r >= 90) return "purple";
  if (r >= 80) return "mint";
  if (r >= 72) return "green";
  if (r >= 60) return "amber";
  return "white";
}

const CLASES: Record<NotaTono, { text: string; bar: string; box: string; badge: string }> = {
  purple: {
    text: "text-score-purple",
    bar: "bg-score-purple",
    box: "border-[var(--rule-strong)] bg-[var(--panel)]",
    badge: "bg-transparent text-score-purple border-[var(--rule-strong)]",
  },
  mint: {
    text: "text-score-mint",
    bar: "bg-score-mint",
    box: "border-[var(--rule-strong)] bg-[var(--panel)]",
    badge: "bg-transparent text-score-mint border-[var(--rule-strong)]",
  },
  green: {
    text: "text-score-green",
    bar: "bg-score-green",
    box: "border-[var(--rule-strong)] bg-[var(--panel)]",
    badge: "bg-transparent text-score-green border-[var(--rule-strong)]",
  },
  amber: {
    text: "text-score-amber",
    bar: "bg-score-amber",
    box: "border-[var(--rule-strong)] bg-[var(--panel)]",
    badge: "bg-transparent text-score-amber border-[var(--rule-strong)]",
  },
  white: {
    text: "text-white",
    bar: "bg-white",
    box: "border-[var(--rule-strong)] bg-[var(--panel)]",
    badge: "bg-transparent text-white border-[var(--rule-strong)]",
  },
  nulo: {
    text: "text-[var(--text-dim)]",
    bar: "bg-[var(--track)]",
    box: "border-[var(--rule)]",
    badge: "bg-transparent text-[var(--text-dim)] border-[var(--rule)]",
  },
};

export function notaClases(v: number | null | undefined) {
  return CLASES[notaTono(v)];
}

