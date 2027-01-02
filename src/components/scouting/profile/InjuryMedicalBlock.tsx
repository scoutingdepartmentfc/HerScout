"use client";

import React, { useMemo, useState } from "react";
import { ExpandableCard } from "./ExpandableCard";
import { InjuryAnatomy, InjuryItem } from "@/components/scouting/InjuryAnatomy";
import { computeInjuryRisk } from "@/lib/injuryRisk";

interface InjuryMedicalBlockProps {
  injuries: InjuryItem[];
  availabilityNote?: number | null;
  seasonLabel?: string;
  /** confirmed injury (lib/absence), the same as in the header */
  injured?: boolean;
}

function classifyShortZone(name: string, index: number): { cx: number; cy: number; key: string } {
  const s = name.toLowerCase();
  if (s.includes("head") || s.includes("concussion") || s.includes("nose") || s.includes("face")) {
    return { cx: 35, cy: 14, key: "head" };
  }
  if (s.includes("shoulder") || s.includes("collarbone") || s.includes("arm")) {
    return { cx: s.includes("left") ? 13 : 57, cy: 36, key: "shoulder" };
  }
  if (s.includes("groin") || s.includes("hip") || s.includes("abductor") || s.includes("pubis")) {
    return { cx: 35, cy: 72, key: "hip" };
  }
  if (s.includes("hamstring") || s.includes("thigh") || s.includes("quad")) {
    const left = s.includes("left") || (!s.includes("right") && index % 2 === 1);
    return { cx: left ? 27 : 43, cy: 92, key: left ? "thigh_l" : "thigh_r" };
  }
  if (s.includes("knee") || s.includes("acl") || s.includes("cruciate") || s.includes("meniscus")) {
    const left = s.includes("left") || (!s.includes("right") && index % 2 === 1);
    return { cx: left ? 27 : 43, cy: 112, key: left ? "knee_l" : "knee_r" };
  }
  if (s.includes("calf") || s.includes("shin")) {
    const left = s.includes("left") || (!s.includes("right") && index % 2 === 1);
    return { cx: left ? 27 : 43, cy: 126, key: left ? "calf_l" : "calf_r" };
  }
  if (s.includes("ankle") || s.includes("foot") || s.includes("sprain") || s.includes("achilles")) {
    const left = s.includes("left") || (!s.includes("right") && index % 2 === 1);
    return { cx: left ? 27 : 43, cy: 140, key: left ? "ankle_l" : "ankle_r" };
  }
  return { cx: 35, cy: 52, key: "core" };
}

export const InjuryMedicalBlock: React.FC<InjuryMedicalBlockProps> = ({
  injuries,
  availabilityNote,
  seasonLabel,
  injured = false,
}) => {
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [showRiskTip, setShowRiskTip] = useState(false);

  const sortedInjuries = useMemo(
    () => [...injuries].sort((a, b) => String(b.from_date).localeCompare(String(a.from_date))),
    [injuries]
  );

  const totalDays = sortedInjuries.reduce((acc, i) => acc + (i.days || 0), 0);
  const riskInfo = useMemo(() => computeInjuryRisk(sortedInjuries, injured), [sortedInjuries, injured]);
  const risk = riskInfo.level;
  const availPct = availabilityNote != null ? Math.round(availabilityNote) : Math.max(60, 100 - Math.min(40, Math.round(totalDays / 6)));
  const shortSeasonLbl = seasonLabel && /\d{2}\/\d{2}/.test(seasonLabel) ? seasonLabel : "26/27";

  const zones = sortedInjuries.map((inj, idx) => ({
    inj,
    ...classifyShortZone(inj.injury, idx),
    serious: (inj.days || 0) >= 30 || !inj.until_date,
  }));

  // Deduplicate dots per zone keeping serious red precedence
  const dotMap = new Map<string, { cx: number; cy: number; serious: boolean }>();
  for (const z of zones) {
    const prev = dotMap.get(z.key);
    if (!prev || z.serious) dotMap.set(z.key, { cx: z.cx, cy: z.cy, serious: z.serious });
  }

  const visibleInjuries = zoneFilter
    ? zones.filter((z) => z.key === zoneFilter).map((z) => z.inj)
    : sortedInjuries;

  const fmtMonth = (dStr: string) =>
    new Date(dStr).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

  return (
    <ExpandableCard
      title="Availability & injuries"
      subtitle={injuries.length ? `${injuries.length} injuries · ${totalDays} days out` : "0 injuries"}
      className="h-full"
      expandedContent={<InjuryAnatomy injuries={injuries} />}
    >
      <div className="flex flex-col gap-3 flex-1 min-h-0">
        {/* 3 Mono KPIs (Status · Risk · Availability) */}
        <div className="grid grid-cols-3 gap-3 pb-2 border-b border-[var(--rule)]">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">Status</div>
            <div className={`font-num text-[17px] font-medium mt-0.5 ${injured ? "text-[#D21F12]" : "text-[var(--text)]"}`}>
              {injured ? "Injured" : "Available"}
            </div>
          </div>
          <div className="relative">
            <div
              className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] inline-flex items-center gap-1 cursor-help"
              onMouseEnter={() => setShowRiskTip(true)}
              onMouseLeave={() => setShowRiskTip(false)}
            >
              <span>Risk</span>
              <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full border border-[var(--rule-strong)] text-[9px]">i</span>
            </div>
            <div className="font-num text-[17px] font-medium text-[var(--text)] capitalize mt-0.5">{risk}</div>

            {showRiskTip && (
              <div className="absolute left-0 top-full mt-1 z-30 w-72 border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 shadow-2xl space-y-1.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)] border-b border-[var(--rule)] pb-1">
                  RISK · {risk.toUpperCase()} · {riskInfo.points} PTS · LAST 24 MONTHS
                </div>
                {riskInfo.breakdown.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)]">0 risk points in last 24 months.</div>
                ) : (
                  riskInfo.breakdown.map((b, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11.5px] text-[var(--text)]">
                      <span>{b.label}</span>
                      <span className="font-mono font-bold">+{b.points}</span>
                    </div>
                  ))
                )}
                {riskInfo.historyNotes.length > 0 && (
                  <div className="pt-1 border-t border-[var(--rule)] font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                    HISTORY NOTE: {riskInfo.historyNotes.join(", ")} (NOT SCORED, OLDER THAN 3 YEARS)
                  </div>
                )}
              </div>
            )}
          </div>
          <div>
            <div
              className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] cursor-help"
              title="Share of her team's matches this season in which she was available (not injured or ill)"
            >
              Available {shortSeasonLbl}
            </div>
            <div className="font-num text-[17px] font-medium text-[var(--text)] mt-0.5">{availPct}%</div>
          </div>
        </div>

        {/* Injury history table (max 4 visible, scroll for more) */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 max-h-[175px]">
          {visibleInjuries.length === 0 ? (
            <div className="py-4 text-xs text-[var(--text-muted)]">
              Clean medical record — no recorded injuries.
            </div>
          ) : (
            <table className="w-full border-collapse text-[13px] tabular-nums">
              <thead>
                <tr className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] border-b border-[var(--rule-strong)]">
                  <th className="py-1 text-left font-normal">Injury</th>
                  <th className="py-1 text-right font-normal">Date</th>
                  <th className="py-1 text-right font-normal">Days</th>
                  <th className="py-1 text-right font-normal">Matches</th>
                </tr>
              </thead>
              <tbody>
                {visibleInjuries.map((inj, i) => (
                  <tr key={`${inj.from_date}-${i}`} className="border-b border-[var(--rule)] last:border-b-0">
                    <td className="py-2 text-left text-[var(--text)] truncate max-w-[140px]">{inj.injury}</td>
                    <td className="py-2 text-right font-mono text-[11.5px] uppercase text-[var(--text-muted)]">
                      {fmtMonth(inj.from_date)}
                    </td>
                    <td className="py-2 text-right text-[var(--text)]">{inj.days ?? "—"}</td>
                    <td className="py-2 text-right text-[var(--text)]">{inj.games_missed ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {visibleInjuries.length > 4 && (
          <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--text-dim)] text-center pt-1 border-t border-[var(--rule)]">
            Scroll or ⤢ for all {visibleInjuries.length} injuries
          </div>
        )}
      </div>
    </ExpandableCard>
  );
};
