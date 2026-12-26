"use client";

import { useScoreMode, formatCompactScore } from "@/context/ScoreModeContext";
import React from "react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { scoreColor } from "@/lib/scorePalette";
import { usePitchScale, PITCH_CARD_W, PITCH_CARD_H } from "./StadiumPitch";
import { DEFAULT_CARD_DISPLAY, type CardDisplayOptions } from "./builderDisplay";

export interface PitchCardPlayer {
  id: string;
  name: string;
  matchName?: string;
  country?: string | null;
  photoUrl?: string | null;
  position: string;
  grupoDemarcacion?: string;
  teamId?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  leagueName?: string | null;
  leagueLogoUrl?: string | null;
  notaGlobal?: number | null;
  notaWorld?: number | null;
  score_general?: number | null;
  notaAtaque?: number | null;
  notaConstruccion?: number | null;
  notaDefensa?: number | null;
  notaBalonParado?: number | null;
  notaDisponibilidad?: number | null;
  notaFisico?: number | null;
  trend?: "up" | "neutral" | "down" | null;
  secondaryPositions?: string[];
}

export const PLAYER_DRAG_TYPE = "application/x-herscout-player";

export { DEFAULT_CARD_DISPLAY } from "./builderDisplay";
export type { CardDisplayOptions } from "./builderDisplay";

interface PitchCardProps {
  player: PitchCardPlayer;
  assignedRole: string;
  onClick?: () => void;
  draggable?: boolean;
  note?: string;
  onDragStart?: React.DragEventHandler<HTMLDivElement>;
  textScale?: number;
  display?: CardDisplayOptions;
  scoreMode?: "league" | "world" | "both";
}

/** Nota en 0-100 (acepta 0-10). */
const to100 = (v?: number | null) =>
  v == null || !Number.isFinite(Number(v)) ? null : Math.min(100, Math.max(0, Math.round(Number(v))));

function formatCardName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (clean.length <= 13) return clean;
  const parts = clean.split(" ");
  if (parts.length < 2) return clean;
  const first = parts[0];
  const rest = parts.slice(1).join(" ");
  // Si ya está abreviado ("E. Carbonell"), dejarlo igual; si no, abreviar el primer nombre
  const initial = first.endsWith(".") ? first : `${first.charAt(0)}.`;
  return `${initial} ${rest}`;
}

function formatClubName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (clean.length <= 13) return clean;
  const parts = clean.split(" ");
  if (parts.length < 2) return clean;
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts.join(" ").length <= 14) break;
    const w = parts[i];
    if (!w.endsWith(".") && !/^\d+$/.test(w)) {
      parts[i] = `${w.charAt(0)}.`;
    }
  }
  return parts.join(" ");
}

export const PitchCard: React.FC<PitchCardProps> = ({
  player,
  assignedRole,
  onClick,
  draggable,
  note,
  onDragStart,
  display,
  scoreMode: propScoreMode,
}) => {
  const opts = { ...DEFAULT_CARD_DISPLAY, ...display };
  const isLight = Boolean(opts.lightMode);
  const { scoreMode: ctxScoreMode } = useScoreMode();
  const scoreMode = propScoreMode || ctxScoreMode;
  const lge = to100(player.notaGlobal ?? (player.score_general != null ? Number(player.score_general) * 10 : null));
  const wld = to100(player.notaWorld);
  const ovr = scoreMode === "world" ? wld : lge;
  const scale = usePitchScale();
  const ovrColor = scoreColor(ovr, 100);
  const wldColor = scoreColor(wld, 100);
  const isGk = /^(GK|POR)$/i.test(assignedRole) || /goalkeeper|portera/i.test(player.position || "");

  const stats: [string, number | null][] = (
    isGk
      ? [
          ["DIS", player.notaConstruccion],
          ["AVL", player.notaDisponibilidad],
        ]
      : [
          ["ATT", player.notaAtaque],
          ["BLD", player.notaConstruccion],
          ["DEF", player.notaDefensa],
        ]
  ).map(([k, v]) => [k as string, to100(v as number | null)]);
  const hasStats = stats.some(([, v]) => v != null);
  const age = (player as any)._age as number | null | undefined;
  const name = formatCardName(player.matchName || player.name);
  const nameSizeCls = name.length > 17 ? "text-[13.5px]" : name.length > 13 ? "text-[15.5px]" : "text-[18px]";
  const clubName = formatClubName(player.teamName || "");
  const clubSizeCls = clubName.length > 15 ? "text-[9px]" : "text-[10px]";

  return (
    <div style={{ width: PITCH_CARD_W * scale, height: PITCH_CARD_H * scale }}>
      <div
        onClick={onClick}
        draggable={draggable || !!onDragStart}
        onDragStart={
          onDragStart ??
          (draggable
            ? (e) => {
                e.dataTransfer.setData(PLAYER_DRAG_TYPE, JSON.stringify(player));
                e.dataTransfer.effectAllowed = "copy";
              }
            : undefined)
        }
        title={note || undefined}
        className={`group relative flex flex-col overflow-hidden border select-none transition-colors shadow-[0_6px_18px_rgba(0,0,0,0.55)] ${
          isLight
            ? "bg-[#F2F1EC] border-[#CFCBC2] hover:border-[#111110] text-[#111110]"
            : "bg-[#131312] border-[var(--panel-border)] hover:border-[var(--text)]"
        } ${
          draggable || onDragStart ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
        }`}
        style={{
          width: PITCH_CARD_W,
          height: PITCH_CARD_H,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {/* v3.9 §7: no colour lines or bars: the number carries the colour */}
        {opts.photoOnly ? (
          <div className={`relative flex-1 min-h-0 overflow-hidden ${isLight ? "bg-[#E4E2DC]" : "bg-[#1B1B1A]"}`}>
            {player.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={name}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover object-top mono-photo transition-transform duration-300 group-hover:scale-[1.06]"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <PlayerSilhouette className={`w-16 h-16 ${isLight ? "text-[#9A9890]" : "text-[var(--text-dim)]"}`} />
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Arriba: foto a la izquierda, nota y métricas en vertical a la derecha */}
            <div className="flex flex-1 min-h-0">
              {opts.showPhoto && (
                <div className={`relative flex-1 min-w-0 overflow-hidden ${isLight ? "bg-[#E4E2DC]" : "bg-[#1B1B1A]"}`}>
                  {player.photoUrl ? (
                    <img
                      src={player.photoUrl}
                      alt={name}
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover object-top mono-photo transition-transform duration-300 group-hover:scale-[1.06]"
                    />
                  ) : (
                    <div className="absolute inset-0 flex items-end justify-center pb-3">
                      <PlayerSilhouette className={`w-14 h-14 ${isLight ? "text-[#9A9890]" : "text-[var(--text-dim)]"}`} />
                    </div>
                  )}
                  {note && (
                    <div
                      className="absolute bottom-1 left-1 w-3.5 h-3.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[8px] font-bold flex items-center justify-center"
                      title={note}
                    >
                      N
                    </div>
                  )}
                </div>
              )}

              {opts.showStats && (
                <div
                  className={`${opts.showPhoto ? "w-[38px] border-l" : "flex-1"} shrink-0 flex flex-col items-center pt-[6px] pb-1 gap-[3px] ${
                    isLight ? "border-[#D6D3CA] bg-[#E7E5DF]" : "border-[var(--rule)] bg-[#101010]"
                  }`}
                >
                  <div className="flex flex-col items-center leading-none">
                    <div className="font-num font-bold tabular-nums leading-none tracking-tight text-center text-[18px]" style={{ color: ovrColor }}>
                      {ovr ?? "—"}
                    </div>
                    {scoreMode === "both" ? (
                      <div className="mt-[2px] flex items-center gap-[2px] font-mono text-[6.5px] leading-none">
                        <span className={isLight ? "text-[#666662]" : "text-[var(--text-dim)]"}>WLD</span>
                        <span className="font-bold tabular-nums" style={{ color: wldColor }}>{wld ?? "—"}</span>
                      </div>
                    ) : (
                      <div className={`mt-[2px] font-mono text-[6px] uppercase tracking-[0.06em] leading-none ${isLight ? "text-[#666662]" : "text-[var(--text-dim)]"}`}>
                        {scoreMode === "world" ? "WORLD" : "LEAGUE"}
                      </div>
                    )}
                  </div>
                  {opts.showRole && (
                    <div className="flex items-center gap-[2px]">
                      <span
                        className={`font-mono text-[7.5px] font-bold uppercase px-[3px] py-[1px] leading-none ${
                          isLight ? "bg-[#111110] text-[#F2F1EC]" : "bg-[var(--paper)] text-[var(--ink)]"
                        }`}
                      >
                        {assignedRole}
                      </span>
                      {player.trend === "up" && (
                        <span className={`font-mono text-[7px] ${isLight ? "text-[#111110]" : "text-[var(--text)]"}`}>▲</span>
                      )}
                      {player.trend === "down" && (
                        <span className={`font-mono text-[7px] ${isLight ? "text-[#666662]" : "text-[var(--text-muted)]"}`}>▼</span>
                      )}
                    </div>
                  )}
                  {opts.showFlag && player.country && <Bandera country={player.country} size="xs" className="shrink-0 mt-[1px]" />}
                  {hasStats && (
                    <div className="mt-auto w-full px-[4px] flex flex-col gap-[3px]">
                      {stats.map(([k, v]) => (
                        <div key={k}>
                          <div className="flex items-baseline justify-between leading-none">
                            <span className={`font-mono text-[6.5px] font-semibold ${isLight ? "text-[#111110]" : "text-white"}`}>{k}</span>
                            <span className="font-num text-[8.5px] font-semibold tabular-nums" style={{ color: scoreColor(v, 100) }}>
                              {v ?? "–"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Abajo del todo: nombre y club más grandes */}
            <div className={`shrink-0 px-1.5 pt-1 pb-1.5 border-t ${isLight ? "border-[#D6D3CA]" : "border-[var(--rule)]"}`}>
              <div
                title={player.matchName || player.name}
                className={`font-display ${nameSizeCls} font-extrabold uppercase leading-[1.02] tracking-wide truncate ${
                  isLight ? "text-[#111110]" : "text-[var(--text)]"
                }`}
              >
                {name}
              </div>
              {(opts.showCrest || opts.showClub || (opts.showAge && age != null)) && (
                <div className="mt-[3px] flex items-center gap-1 min-w-0">
                  {opts.showCrest && (
                    <EscudoEquipo teamId={player.teamId} badgeUrl={player.badgeUrl} name={player.teamName} size={18} />
                  )}
                  {opts.showClub && (
                    <span
                      title={player.teamName}
                      className={`font-sans ${clubSizeCls} font-medium tracking-[-0.03em] truncate flex-1 min-w-0 ${
                        isLight ? "text-[#333330]" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {clubName}
                    </span>
                  )}
                  {opts.showAge && age != null && (
                    <span
                      className={`font-mono text-[9.5px] font-semibold shrink-0 tabular-nums ${
                        isLight ? "text-[#111110]" : "text-white"
                      }`}
                    >
                      {age}y
                    </span>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
