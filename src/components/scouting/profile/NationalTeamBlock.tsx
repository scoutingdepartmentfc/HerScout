"use client";

import React from "react";
import { ExpandableCard } from "./ExpandableCard";
import { Bandera } from "@/components/scouting/Bandera";

export interface NationalTeamRow {
  team_name: string;
  debut_date?: string | null;
  caps?: number | null;
  goals?: number | null;
}

interface NationalTeamBlockProps {
  nationalTeams: NationalTeamRow[];
  playerCountry?: string | null;
}

export const NationalTeamBlock: React.FC<NationalTeamBlockProps> = ({
  nationalTeams,
  playerCountry,
}) => {
  const totalCaps = nationalTeams.reduce((acc, n) => acc + (n.caps || 0), 0);
  const totalGoals = nationalTeams.reduce((acc, n) => acc + (n.goals || 0), 0);
  const maxCaps = Math.max(1, ...nationalTeams.map((n) => n.caps || 0));

  const getCountry = (name: string) =>
    name.replace(/\s+U-?\d+.*$/i, "").trim() || playerCountry || "";

  const fmtDate = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString("en-GB") : null;

  const renderList = () => (
    <table className="w-full border-collapse text-[13.5px] tabular-nums">
      <thead>
        <tr className="font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] border-b border-[var(--rule-strong)]">
          <th className="py-1.5 text-left font-normal w-6">#</th>
          <th className="py-1.5 text-left font-normal">Category</th>
          <th className="py-1.5 text-left font-normal">Debut</th>
          <th className="py-1.5 text-right font-normal">Caps</th>
          <th className="py-1.5 text-right font-normal">Goals</th>
        </tr>
      </thead>
      <tbody>
        {nationalTeams.map((nt, i) => {
          const caps = nt.caps ?? 0;
          const goals = nt.goals ?? 0;
          const isSenior = !/U-?\d+/i.test(nt.team_name);
          const debut = fmtDate(nt.debut_date);
          return (
            <tr key={nt.team_name} className="border-b border-[var(--rule)] last:border-b-0">
              <td className="py-2 font-mono text-[11px] text-[var(--text-muted)]">{i + 1}</td>
              <td className="py-2 text-left">
                <span className="inline-flex items-center gap-2">
                  <Bandera country={getCountry(nt.team_name)} size="xs" />
                  <span className={isSenior ? "font-semibold text-[var(--text)]" : "text-[var(--text)]"}>
                    {nt.team_name}
                  </span>
                </span>
              </td>
              <td className="py-2 font-mono text-[12px] text-[var(--text-muted)]">{debut || "—"}</td>
              <td className="py-2 text-right text-[var(--text)]">{caps}</td>
              <td className="py-2 text-right text-[var(--text)]">{goals}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <ExpandableCard
      id="national-team"
      title="National team"
      subtitle={`${totalCaps} caps · ${totalGoals} goals`}
      className="h-full"
      expandedContent={
        nationalTeams.length ? renderList() : <p className="text-xs text-[var(--text-muted)]">No international caps recorded.</p>
      }
    >
      {nationalTeams.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)] py-6">
          No international appearances recorded.
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {renderList()}
        </div>
      )}
    </ExpandableCard>
  );
};
