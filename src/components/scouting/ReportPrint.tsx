"use client";

import React from "react";
import { ScoutingReport } from "@/lib/reports";
import {
  PILLAR_BLOCKS_TO_SCORE,
  SPONDA_CLUB_TIERS,
  SPONDA_PILLARS,
  SPONDA_TEC_TAC_TAGS,
  ClubTierId,
} from "@/lib/spondaReportOptions";
import { scoreColor } from "@/lib/scorePalette";

/**
 * Print-only 16:9 dark Mono landscape slides for PDF export (SPEC_REPORTS §1.4).
 * Each slide maps to one report block with `break-after: page`.
 */

const fmtDate = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d.getTime()) ? v : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const ageFrom = (birth?: string | null) => {
  if (!birth) return null;
  const b = new Date(birth);
  if (isNaN(b.getTime())) return null;
  const n = new Date();
  return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
};

export const ReportPrint: React.FC<{ report: ScoutingReport; clubName?: string; player?: any }> = ({ report, player }) => {
  const sp = (report.spondaData || {}) as any;
  const p = player?.player || player || {};

  const displayName = p.matchName || report.playerName;
  const clubName = p.teamName || report.playerClub || "Unattached";
  const leagueName = p.leagueName || report.competition || "—";
  const age = ageFrom(p.birthDate || report.playerBirthDate);
  const pos = Array.isArray(sp.bestPosition) ? sp.bestPosition[0] : sp.bestPosition || report.primaryPosition || "—";
  const secPos: string[] = Array.isArray(sp.secondaryPositions) ? sp.secondaryPositions : [];

  const scoutScore: number =
    typeof sp.scoutScore === "number"
      ? Math.round(sp.scoutScore)
      : report.overallRating != null
        ? Math.round(report.overallRating * 10)
        : 72;

  const decision = (
    sp.scoutDecision ||
    (report.recommendation === "sign_tier_a"
      ? "To Sign"
      : report.recommendation === "pass"
        ? "To Decline"
        : "To Monitor")
  ).toUpperCase();

  const ratingNow = sp.ratingStars ?? (report.overallRating != null ? report.overallRating / 2 : 3.5);
  const ratingPot = sp.ratingPotentialStars ?? Math.min(5, ratingNow + 0.5);

  const pillars: { pillar: string; value: number; comment?: string }[] = SPONDA_PILLARS.map((name) => {
    const found = Array.isArray(sp.pillars) ? sp.pillars.find((x: any) => x.pillar === name) : null;
    return {
      pillar: name,
      value: found?.value ?? 5,
      comment: found?.comment || "",
    };
  });

  const selectedTags: string[] = sp.tecTacTags || [];
  const tagLevels: Record<string, number> = sp.tagLevels || {};
  const signatureTags = selectedTags.filter((t) => (tagLevels[t] || 1) >= 3);
  const weaknesses: string[] = sp.debilities || [];
  const specialities: string[] = sp.specialities || [];
  const pros: string[] = sp.prosList?.length ? sp.prosList : report.strengths || [];
  const cons: string[] = sp.consList?.length ? sp.consList : report.weaknesses || [];
  const verdict = sp.scoutOpinion || report.freeTextNotes || "";

  return (
    <div className="hidden print:block bg-[#0C0C0C] text-[#EDEBE6]">
      <style>{`
        @page {
          size: 16in 9in landscape;
          margin: 0;
        }
        @media print {
          html, body {
            background: #0C0C0C !important;
            color: #EDEBE6 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .sp-slide {
            width: 16in;
            height: 9in;
            padding: 0.55in 0.7in;
            background: #0C0C0C;
            color: #EDEBE6;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            box-sizing: border-box;
            page-break-after: always;
            break-after: page;
            overflow: hidden;
          }
          .sp-slide:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `}</style>

      {/* SLIDE 1: COVER */}
      <section className="sp-slide">
        <div className="flex items-center justify-between border-b border-[#262624] pb-4">
          <div className="flex items-center gap-4">
            <span className="bg-[#EDEBE6] text-[#111111] px-2.5 py-1 font-mono text-xs font-bold tracking-widest uppercase">
              SPONDA
            </span>
            <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#8A8A86]">
              01 / COVER · SCOUTING DOSSIER
            </span>
          </div>
          <span className="font-mono text-xs uppercase tracking-widest text-[#8A8A86]">
            {report.scoutName || report.authorName} · {fmtDate(report.observationDate || report.createdAt)}
          </span>
        </div>

        <div className="grid grid-cols-[1.4fr_1fr] gap-10 items-center my-auto py-6">
          <div className="space-y-6">
            <div>
              <div className="font-mono text-xs uppercase tracking-[0.16em] text-[#8A8A86] mb-2">
                {pos} {secPos.length ? `· ${secPos.join(", ")}` : ""}
              </div>
              <h1 className="text-6xl font-black uppercase tracking-tight text-white leading-none">
                {displayName}
              </h1>
              <p className="text-xl text-[#A8A8A2] mt-3 font-mono">
                {clubName} · {leagueName} {age != null ? `· ${age} yrs` : ""}
              </p>
            </div>

            <div className="border border-[#2E2E2C] bg-[#131312]">
              <div className="grid grid-cols-3 border-b border-[#262624] px-5 py-2.5 font-mono text-[11px] uppercase tracking-widest text-[#8A8A86]">
                <span />
                <span>NOW</span>
                <span>IN 2 YEARS</span>
              </div>
              {[
                ["STARS", `${ratingNow.toFixed(1)} / 5`, `${ratingPot.toFixed(1)} / 5`],
                ["LEVEL", sp.tierNow || "—", sp.tierPotential || "—"],
                ["ROLE", sp.role || "—", sp.rolePotential || "—"],
                ["REPUTATION", sp.reputation || "—", sp.reputationPotential || "—"],
              ].map(([k, now, pot]) => (
                <div key={k} className="grid grid-cols-3 border-b last:border-b-0 border-[#262624] px-5 py-3 text-base">
                  <span className="font-mono text-xs uppercase tracking-widest text-[#8A8A86]">{k}</span>
                  <span className="font-semibold text-white">{now}</span>
                  <span className="font-semibold text-[#C8C8C2]">{pot}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border border-[#2E2E2C] bg-[#131312] p-10 flex flex-col items-center justify-center text-center gap-6">
            <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#8A8A86]">SCOUT SCORE</span>
            <div className="text-8xl font-black leading-none" style={{ color: scoreColor(scoutScore, 100) }}>
              {scoutScore}
            </div>
            <div className="px-6 py-2.5 border border-[#EDEBE6] bg-[#EDEBE6] text-[#111111] font-mono text-sm font-bold uppercase tracking-[0.16em]">
              {decision}
            </div>
            {sp.scoutingStatus && (
              <span className="font-mono text-xs uppercase tracking-widest text-[#8A8A86]">
                STATUS: {sp.scoutingStatus}
              </span>
            )}
          </div>
        </div>

        <div className="border-t border-[#262624] pt-3 flex justify-between font-mono text-[11px] uppercase tracking-widest text-[#686864]">
          <span>{displayName} · {clubName}</span>
          <span>SLIDE 1 OF 4</span>
        </div>
      </section>

      {/* SLIDE 2: SCORING */}
      <section className="sp-slide">
        <div className="flex items-center justify-between border-b border-[#262624] pb-4">
          <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#8A8A86]">
            02 / SCORING BY PILLAR · {displayName}
          </span>
          <span className="font-mono text-lg font-bold" style={{ color: scoreColor(scoutScore, 100) }}>
            SCOUT SCORE {scoutScore}
          </span>
        </div>

        <div className="my-auto space-y-5">
          {pillars.map((pl) => {
            const sc = PILLAR_BLOCKS_TO_SCORE[pl.value] ?? 62;
            const col = scoreColor(sc, 100);
            return (
              <div key={pl.pillar} className="border border-[#2E2E2C] bg-[#131312] p-5 grid grid-cols-[220px_320px_80px_1fr] items-center gap-6">
                <span className="text-lg font-bold text-white">{pl.pillar}</span>
                <div className="grid grid-cols-10 gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <div key={n} className="h-6" style={{ backgroundColor: n <= pl.value ? col : "#232321" }} />
                  ))}
                </div>
                <span className="font-mono text-xl font-bold text-right" style={{ color: col }}>
                  {pl.value}/10
                </span>
                <p className="text-sm text-[#C8C8C2] leading-snug">{pl.comment || "—"}</p>
              </div>
            );
          })}
        </div>

        <div className="border-t border-[#262624] pt-3 flex justify-between font-mono text-[11px] uppercase tracking-widest text-[#686864]">
          <span>{displayName} · {clubName}</span>
          <span>SLIDE 2 OF 4</span>
        </div>
      </section>

      {/* SLIDE 3: PROFILE & TAGS */}
      <section className="sp-slide">
        <div className="flex items-center justify-between border-b border-[#262624] pb-4">
          <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#8A8A86]">
            03 / PROFILE &amp; TAGS · {displayName}
          </span>
          <span className="font-mono text-xs uppercase tracking-widest text-[#8A8A86]">
            {specialities.length ? specialities.join(" · ") : pos}
          </span>
        </div>

        <div className="my-auto space-y-6">
          {signatureTags.length > 0 && (
            <div className="flex flex-wrap gap-2.5">
              {signatureTags.map((t) => (
                <span key={t} className="bg-[#EDEBE6] text-[#111111] px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-wider">
                  ★ {t}
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-4 gap-4">
            {SPONDA_TEC_TAC_TAGS.filter((g) => !g.gkOnly).map((grp) => {
              const items = grp.tags.filter((t) => selectedTags.includes(t)).slice(0, 6);
              return (
                <div key={grp.category} className="border border-[#2E2E2C] bg-[#131312] p-4 space-y-2.5">
                  <div className="font-mono text-[11px] uppercase tracking-widest text-[#8A8A86] border-b border-[#262624] pb-1.5">
                    {grp.category}
                  </div>
                  {items.length ? (
                    items.map((t) => (
                      <div key={t} className="flex items-center justify-between text-sm text-white">
                        <span className="truncate">{t}</span>
                        <span className="font-mono text-xs text-[#8A8A86]">L{tagLevels[t] || 1}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-[#686864]">—</div>
                  )}
                </div>
              );
            })}
          </div>

          {weaknesses.length > 0 && (
            <div className="border border-[#2E2E2C] bg-[#131312] px-5 py-3 flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs uppercase tracking-widest text-[#8A8A86]">− WEAKNESSES:</span>
              {weaknesses.map((w) => (
                <span key={w} className="border border-[#2E2E2C] px-2.5 py-1 text-xs text-[#EDEBE6]">
                  <span className="text-[#D21F12] font-bold mr-1">−</span>
                  {w}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-[#262624] pt-3 flex justify-between font-mono text-[11px] uppercase tracking-widest text-[#686864]">
          <span>{displayName} · {clubName}</span>
          <span>SLIDE 3 OF 4</span>
        </div>
      </section>

      {/* SLIDE 4: CLUB FIT & VERDICT */}
      <section className="sp-slide">
        <div className="flex items-center justify-between border-b border-[#262624] pb-4">
          <span className="font-mono text-xs uppercase tracking-[0.18em] text-[#8A8A86]">
            04 / CLUB FIT &amp; VERDICT · {displayName}
          </span>
          <span className="bg-[#EDEBE6] text-[#111111] px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest">
            {decision}
          </span>
        </div>

        <div className="my-auto grid grid-cols-2 gap-8 items-start">
          <div className="border border-[#2E2E2C] bg-[#131312] p-5 space-y-2">
            <div className="font-mono text-xs uppercase tracking-widest text-[#8A8A86] mb-3">SUITABLE FOR · CLUB TIER</div>
            {SPONDA_CLUB_TIERS.map((tier) => {
              const isNow = sp.tierNow === tier.id;
              const isPot = sp.tierPotential === tier.id;
              const isAlso = sp.tierAlso?.includes(tier.id as ClubTierId);
              return (
                <div key={tier.id} className="grid grid-cols-[150px_1fr] items-center gap-3 text-xs">
                  <span className={isNow || isPot || isAlso ? "font-bold text-white" : "text-[#686864]"}>
                    {tier.id} {tier.name.toUpperCase()}
                  </span>
                  <div
                    className={`px-3 py-1.5 border truncate ${
                      isNow
                        ? "bg-[#EDEBE6] text-[#111111] border-[#EDEBE6] font-bold"
                        : isPot
                          ? "border-dashed border-white text-white font-semibold"
                          : "border-[#262624] text-[#686864]"
                    }`}
                  >
                    {isNow ? "NOW · " : isPot ? "IN 2 YRS · " : ""}
                    {tier.examples}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border border-[#2E2E2C] bg-[#131312] p-6 space-y-5">
            {verdict && (
              <blockquote className="border-l-2 border-[#EDEBE6] pl-4 text-2xl font-medium text-white leading-snug">
                &ldquo;{verdict}&rdquo;
              </blockquote>
            )}
            <div className="grid grid-cols-2 gap-5 pt-3 border-t border-[#262624]">
              <div>
                <div className="font-mono text-xs uppercase tracking-widest text-[#8A8A86] mb-2">PROS</div>
                <ul className="space-y-1.5 text-base text-white">
                  {pros.length ? pros.map((x, i) => <li key={i}>+ {x}</li>) : <li className="text-[#686864]">—</li>}
                </ul>
              </div>
              <div>
                <div className="font-mono text-xs uppercase tracking-widest text-[#8A8A86] mb-2">CONS</div>
                <ul className="space-y-1.5 text-base text-[#C8C8C2]">
                  {cons.length ? cons.map((x, i) => <li key={i}><span className="text-[#D21F12]">−</span> {x}</li>) : <li className="text-[#686864]">—</li>}
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#262624] pt-3 flex justify-between font-mono text-[11px] uppercase tracking-widest text-[#686864]">
          <span>{displayName} · {clubName}</span>
          <span>SLIDE 4 OF 4</span>
        </div>
      </section>
    </div>
  );
};
