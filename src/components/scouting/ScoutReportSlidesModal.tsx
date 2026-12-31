"use client";

import React from "react";
import { Download, Play, Star, X } from "lucide-react";
import { ScoutingReport } from "@/lib/reports";
import {
  ClubTierId,
  PILLAR_BLOCKS_TO_SCORE,
  SPONDA_CLUB_TIERS,
  SPONDA_PILLARS,
  SPONDA_SPECIALITY_DESCRIPTIONS,
  SPONDA_TEC_TAC_TAGS,
  normalizePositionCode,
} from "@/lib/spondaReportOptions";
import { scoreColor } from "@/lib/scorePalette";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";

interface ScoutReportSlidesModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: ScoutingReport;
  playerData: any;
  scoutScore: number;
}

export function ScoutReportSlidesModal({
  isOpen,
  onClose,
  report,
  playerData,
  scoutScore,
}: ScoutReportSlidesModalProps) {
  if (!isOpen) return null;

  const p = playerData?.player || {};
  const sp = report.spondaData || {};
  const displayName = p.matchName || p.name || report.playerName;
  const clubName = p.teamName || report.playerClub || "—";
  const leagueName = p.leagueName || report.competition || "";
  const country = p.country || report.playerCountry || "";
  const age = p.birthDate
    ? Math.floor((Date.now() - new Date(p.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000))
    : null;
  const bestPos = normalizePositionCode(
    (Array.isArray(sp.bestPosition) ? sp.bestPosition[0] : sp.bestPosition) || report.primaryPosition
  );
  const dateFmt = new Date(report.observationDate || report.createdAt).toLocaleDateString("en-GB");
  const scoutName = report.scoutName || report.authorName || "Scout";
  const decision = (sp.scoutDecision || "To Monitor").toUpperCase();
  const ratingNow = sp.ratingStars ?? 3.5;
  const ratingPot = sp.ratingPotentialStars ?? 4;

  const pillars = Array.isArray(sp.pillars) ? sp.pillars : [];
  const tagLevels = sp.tagLevels || {};
  const selectedTags = sp.tecTacTags || Object.keys(tagLevels);
  const sigTags = Object.entries(tagLevels)
    .filter(([, l]) => l === 3)
    .map(([t]) => t);
  const simPlayers = Array.isArray(sp.similarPlayers) ? sp.similarPlayers : [];
  const fitLeagues = sp.fitLeagues || (sp as any).fitsLeagues || [];
  const fitClubs = sp.fitClubs || (sp as any).clubPicks || [];
  const prosList = sp.prosList?.length ? sp.prosList : (sp.pros || "").split("\n").filter(Boolean);
  const consList = sp.consList?.length ? sp.consList : (sp.cons || "").split("\n").filter(Boolean);
  const videos = Array.isArray(sp.videos) ? sp.videos : sp.videoUrl ? [{ url: sp.videoUrl, title: "Highlights", kind: "link" as const, isMain: true }] : [];

  const totalSlides = 7;

  const SlideFooter = ({ n }: { n: number }) => (
    <div className="mt-auto pt-3 border-t border-[#222220] flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[#7A7A76]">
      <span className="font-bold text-white">SPONDA</span>
      <span>
        {displayName} · SCOUT REPORT · {scoutName} · {dateFmt} · {n}/{totalSlides}
      </span>
    </div>
  );

  const slideCls =
    "report-slide-page bg-[#0A0A0A] border border-[#2A2A28] p-8 flex flex-col justify-between aspect-[16/9] w-full max-w-[960px] mx-auto text-[#F5F5F0] overflow-hidden";

  return (
    <div className="fixed inset-0 z-50 bg-black/95 overflow-y-auto p-4 sm:p-8 print:p-0 print:bg-black print:static">
      <style>{`
        @media print {
          @page { size: 16in 9in landscape; margin: 0; }
          body > *:not(.report-slides-print-root) { display: none !important; }
          .no-print { display: none !important; }
          .report-slide-page {
            width: 100vw !important;
            height: 100vh !important;
            max-width: none !important;
            border: none !important;
            page-break-after: always !important;
            break-after: page !important;
          }
        }
      `}</style>

      {/* Top Controls (hidden on print) */}
      <div className="no-print max-w-[960px] mx-auto mb-6 flex items-center justify-between gap-4 border-b border-[var(--rule-strong)] pb-3">
        <div>
          <div className="font-display text-[22px] font-extrabold uppercase text-white">
            PDF EXPORT · SLIDES
          </div>
          <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
            ONE SECTION = ONE 16:9 PAGE · {totalSlides} SLIDES
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.1em] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> EXPORT PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 border border-[var(--rule-strong)] text-[var(--text)] font-mono text-[11px] uppercase cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 7 Slides */}
      <div className="report-slides-print-root space-y-8 print:space-y-0">
        {/* SLIDE 1: COVER */}
        <div className={slideCls}>
          <div className="flex items-start gap-8 flex-1 items-center">
            <div className="w-44 h-44 bg-[#161615] border border-[#2A2A28] overflow-hidden shrink-0">
              {p.photoUrl && <img src={p.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
            </div>
            <div className="flex-1 min-w-0 space-y-4">
              <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8A8A86]">
                SCOUT REPORT · FULL SCOUTING
              </div>
              <div className="font-display text-[56px] font-extrabold uppercase leading-none text-white truncate">
                {displayName}
              </div>
              <div className="text-[18px] text-[#C8C8C4]">
                {[country, age ? `${age} yrs` : null, bestPos, clubName, leagueName].filter(Boolean).join(" · ")}
              </div>
              {playerData?.representation?.agency?.name && (
                <div className="inline-block border border-[#3A3A38] px-3 py-1 font-mono text-[11px] uppercase text-[#E8E8E4]">
                  AGENCY <strong className="text-white">{playerData.representation.agency.name}</strong>
                  {playerData.representation.agent?.name ? ` · agent: ${playerData.representation.agent.name}` : ""}
                </div>
              )}
              <div className="flex items-center gap-8 pt-4">
                <div className="relative w-24 h-24 flex items-center justify-center shrink-0">
                  <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
                    <circle cx="36" cy="36" r="30" fill="none" stroke="#2A2A28" strokeWidth="5" />
                    <circle
                      cx="36"
                      cy="36"
                      r="30"
                      fill="none"
                      stroke={scoreColor(scoutScore, 100)}
                      strokeWidth="5"
                      strokeDasharray={`${(scoutScore / 100) * 188.5} 188.5`}
                    />
                  </svg>
                  <span className="absolute font-score text-[28px] font-bold" style={{ color: scoreColor(scoutScore, 100) }}>
                    {scoutScore}
                  </span>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8A8A86]">DECISION</div>
                  <div className="font-display text-[36px] font-extrabold uppercase leading-none text-white mt-1">{decision}</div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8A8A86]">NOW · POTENTIAL</div>
                  <div className="flex items-center gap-1 mt-1">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star key={`n-${i}`} className={`w-4 h-4 ${ratingNow >= i ? "text-white fill-current" : "text-[#3A3A38]"}`} />
                    ))}
                  </div>
                  <div className="flex items-center gap-1 mt-1">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star key={`p-${i}`} className={`w-4 h-4 ${ratingPot >= i ? "text-[#A0A09C] fill-current" : "text-[#3A3A38]"}`} />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8A8A86]">CLUB LEVEL</div>
                  <div className="font-display text-[28px] font-extrabold text-white mt-1">
                    {sp.tierNow || "—"} → {sp.tierPotential || "—"}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <SlideFooter n={1} />
        </div>

        {/* SLIDE 2: SCORING BY PILLAR */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">SCORING BY PILLAR</div>
          <div className="divide-y divide-[#222220] flex-1 flex flex-col justify-center">
            {SPONDA_PILLARS.map((pName) => {
              const entry = pillars.find((x: any) => x.pillar === pName);
              const val = entry ? Math.max(1, Math.min(10, Math.round(entry.value))) : 5;
              const sc = entry ? (entry.score ?? PILLAR_BLOCKS_TO_SCORE[val] ?? 62) : 62;
              const col = scoreColor(sc, 100);
              return (
                <div key={pName} className="grid grid-cols-[56px_150px_180px_1fr] items-center gap-5 py-3.5">
                  <span className="font-score text-[28px] font-bold tabular-nums" style={{ color: col }}>{sc}</span>
                  <span className="text-[16px] font-semibold text-white">{pName}</span>
                  <div className="grid grid-cols-10 gap-1">
                    {Array.from({ length: 10 }).map((_, idx) => (
                      <div key={idx} className="h-[10px]" style={{ backgroundColor: idx < val ? col : "#2A2A28" }} />
                    ))}
                  </div>
                  <span className="text-[13px] text-[#B8B8B4] line-clamp-2">{entry?.comment || "—"}</span>
                </div>
              );
            })}
          </div>
          <SlideFooter n={2} />
        </div>

        {/* SLIDE 3: PROFILE & TAGS */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">PROFILE &amp; TAGS</div>
          <div className="space-y-4 flex-1">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span className="font-mono text-[10px] uppercase text-[#8A8A86] block">BEST POSITION</span>
                <span className="text-[20px] font-bold text-white">{bestPos}</span>
              </div>
              {((sp as any).playerTypes?.length || sp.typeOfPlayer) && (
                <div>
                  <span className="font-mono text-[10px] uppercase text-[#8A8A86] block">TYPE</span>
                  <span className="text-[20px] font-bold text-white">
                    {(sp as any).playerTypes?.length ? (sp as any).playerTypes.join(" · ") : sp.typeOfPlayer}
                  </span>
                </div>
              )}
              <div>
                <span className="font-mono text-[10px] uppercase text-[#8A8A86] block">SPECIALITY</span>
                <span className="text-[20px] font-bold text-white">
                  {sp.specialities?.[0] || "—"} — {sp.specialities?.[0] ? SPONDA_SPECIALITY_DESCRIPTIONS[sp.specialities[0]] || "" : ""}
                </span>
              </div>
            </div>
            {sigTags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {sigTags.map((t) => (
                  <span key={t} className="bg-white text-black px-3 py-1 font-mono text-[12px] font-bold uppercase">
                    ★ {t}
                  </span>
                ))}
              </div>
            )}
            <div className="grid grid-cols-4 gap-4 pt-2">
              {SPONDA_TEC_TAC_TAGS.filter((g) => !g.gkOnly).map((g) => (
                <div key={g.category} className="space-y-1">
                  <div className="font-mono text-[9.5px] uppercase text-[#8A8A86] border-b border-[#222220] pb-1">{g.category}</div>
                  {g.tags.filter((t) => selectedTags.includes(t)).slice(0, 6).map((t) => (
                    <div key={t} className="text-[13px] text-[#E8E8E4]">
                      {tagLevels[t] === 3 ? `★ ${t}` : t}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <SlideFooter n={3} />
        </div>

        {/* SLIDE 4: SIMILAR PLAYERS */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">SIMILAR PLAYERS</div>
          <div className="grid grid-cols-2 gap-4 flex-1 content-start">
            {simPlayers.length > 0 ? (
              simPlayers.slice(0, 4).map((s: any) => (
                <div key={s.playerId || s.name} className="border border-[#2A2A28] p-4 space-y-2">
                  <div className="text-[18px] font-bold text-white">{s.name || s.playerName}</div>
                  <div className="font-mono text-[11px] uppercase text-[#8A8A86]">{[s.position, s.club].filter(Boolean).join(" · ")}</div>
                  {s.reason && <div className="text-[13px] text-[#C8C8C4]">&ldquo;{s.reason}&rdquo;</div>}
                </div>
              ))
            ) : (
              <div className="text-[14px] text-[#8A8A86]">No similar players tagged in this report.</div>
            )}
          </div>
          <SlideFooter n={4} />
        </div>

        {/* SLIDE 5: CLUB FIT */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">CLUB FIT</div>
          <div className="grid grid-cols-[1.2fr_1fr] gap-8 flex-1">
            <div className="divide-y divide-[#222220]">
              {SPONDA_CLUB_TIERS.map((t) => {
                const isNow = sp.tierNow === t.id;
                const isPot = sp.tierPotential === t.id;
                return (
                  <div key={t.id} className="grid grid-cols-[44px_150px_1fr_50px_60px] items-center py-2 text-[13px]">
                    <span className="font-mono font-bold text-white">{t.id}</span>
                    <span className={isNow || isPot ? "font-bold text-white" : "text-[#8A8A86]"}>{t.name}</span>
                    <span className="text-[11px] text-[#7A7A76] truncate">{t.examples}</span>
                    <span className="text-center font-mono text-white">{isNow ? "●" : "○"}</span>
                    <span className="text-center font-mono text-white">{isPot ? "●" : "○"}</span>
                  </div>
                );
              })}
            </div>
            <div className="space-y-4">
              <div>
                <div className="font-mono text-[10px] uppercase text-[#8A8A86] mb-2">FITS IN THESE LEAGUES</div>
                <div className="flex flex-wrap gap-2">
                  {fitLeagues.map((l: string) => (
                    <span key={l} className="border border-[#3A3A38] px-3 py-1 text-[13px] text-white">{l}</span>
                  ))}
                </div>
              </div>
              {fitClubs.length > 0 && (
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#8A8A86] mb-2">SCOUT&apos;S CLUB PICKS</div>
                  <div className="flex flex-wrap gap-3">
                    {fitClubs.map((c: any) => {
                      const obj = typeof c === "string" ? { id: undefined, name: c, badgeUrl: undefined, league: undefined, level: undefined } : c;
                      return (
                        <div key={obj.id || obj.name} className="border border-[#3A3A38] px-3 py-2 flex items-center gap-2">
                          <EscudoEquipo teamId={obj.id} badgeUrl={obj.badgeUrl} name={obj.name} size={22} />
                          <div>
                            <div className="text-[13px] font-bold text-white">{obj.name}</div>
                            {(obj.league || obj.level) && (
                              <div className="font-mono text-[9px] text-[#8A8A86]">{[obj.league, obj.level].filter(Boolean).join(" · ")}</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
          <SlideFooter n={5} />
        </div>

        {/* SLIDE 6: SCOUT'S VERDICT */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">SCOUT&apos;S VERDICT</div>
          <div className="flex-1 flex flex-col justify-center space-y-6">
            {(sp.scoutOpinion || report.freeTextNotes) && (
              <div className="border-l-4 border-white pl-5 text-[28px] font-medium text-white leading-snug">
                &ldquo;{sp.scoutOpinion || report.freeTextNotes}&rdquo;
              </div>
            )}
            <div className="grid grid-cols-2 gap-8 pt-4 border-t border-[#222220]">
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-[#8A8A86] mb-3">
                  <span className="inline-flex h-4 w-4 items-center justify-center bg-[#6EE891] text-[#111111] font-bold">+</span>
                  PROS · {prosList.length}
                </div>
                <ul className="space-y-2 text-[16px] text-white">
                  {prosList.map((item, i) => (
                    <li key={i} className="flex items-center gap-3">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-[#6EE891] text-[#6EE891] font-bold">+</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-[#8A8A86] mb-3">
                  <span className="inline-flex h-4 w-4 items-center justify-center bg-[#D21F12] text-[#111111] font-bold">−</span>
                  CONS · {consList.length}
                </div>
                <ul className="space-y-2 text-[16px] text-[#C8C8C4]">
                  {consList.map((item, i) => (
                    <li key={i} className="flex items-center gap-3">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-[#D21F12] text-[#D21F12] font-bold">−</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <SlideFooter n={6} />
        </div>

        {/* SLIDE 7: VIDEO & MATCHES */}
        <div className={slideCls}>
          <div className="font-display text-[30px] font-extrabold uppercase text-white mb-4">VIDEO CLIPS</div>
          <div className="grid grid-cols-2 gap-4 flex-1 content-start">
            {videos.length > 0 ? (
              videos.slice(0, 4).map((v, i) => (
                <div key={i} className="border border-[#2A2A28] p-4 flex items-center gap-4">
                  <div className="w-28 h-16 bg-[#161615] flex items-center justify-center shrink-0">
                    <Play className="w-6 h-6 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-white truncate">{v.title || "Video clip"}</div>
                    <div className="font-mono text-[10px] text-[#8A8A86] truncate mt-1">{v.url}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-[14px] text-[#8A8A86]">No video clips attached to this report.</div>
            )}
          </div>
          <SlideFooter n={7} />
        </div>
      </div>
    </div>
  );
}
