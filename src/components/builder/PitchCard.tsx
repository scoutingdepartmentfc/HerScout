"use client";

import React from "react";
import { Bandera } from "@/components/scouting/Bandera";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { scoreColor } from "@/lib/scorePalette";
import { usePitchScale, PITCH_CARD_W, PITCH_CARD_H } from "./StadiumPitch";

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

interface PitchCardProps {
  player: PitchCardPlayer;
  assignedRole: string;
  onClick?: () => void;
  draggable?: boolean;
  note?: string;
  onDragStart?: React.DragEventHandler<HTMLDivElement>;
  textScale?: number;
}

/** Nota en 0-100 (acepta 0-10). */
const to100 = (v?: number | null) =>
  v == null || !Number.isFinite(Number(v)) ? null : Math.min(99, Math.max(1, Math.round(Number(v) > 10 ? Number(v) : Number(v) * 10)));

export const PitchCard: React.FC<PitchCardProps> = ({
  player,
  assignedRole,
  onClick,
  draggable,
  note,
  onDragStart,
}) => {
  const ovr = to100(player.notaGlobal ?? player.score_general);
  const scale = usePitchScale();
  const ovrColor = scoreColor(ovr, 100);
  const isGk = /^(GK|POR)$/i.test(assignedRole) || /goalkeeper|portera/i.test(player.position || "");

  const stats: [string, number | null][] = (
    isGk
      ? [
          ["DIS", player.notaConstruccion],
          ["AVL", player.notaDisponibilidad],
          ["PHY", player.notaFisico],
        ]
      : [
          ["ATT", player.notaAtaque],
          ["BLD", player.notaConstruccion],
          ["DEF", player.notaDefensa],
          ["PHY", player.notaFisico],
        ]
  ).map(([k, v]) => [k as string, to100(v as number | null)]);
  const hasStats = stats.some(([, v]) => v != null);
  const age = (player as any)._age as number | null | undefined;
  const name = player.matchName || player.name;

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
        className={`group relative flex flex-col overflow-hidden bg-[#131312] border border-[var(--panel-border)] hover:border-[var(--text)] select-none transition-colors shadow-[0_6px_18px_rgba(0,0,0,0.55)] ${
          draggable || onDragStart ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
        }`}
        style={{
          width: PITCH_CARD_W,
          height: PITCH_CARD_H,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {/* Franja de nota: el único color de la carta comunica la valoración */}
        <div className="absolute inset-x-0 top-0 h-[3px] z-20" style={{ background: ovrColor }} />

        {/* Arriba: foto a la izquierda, nota y métricas en vertical a la derecha */}
        <div className="flex flex-1 min-h-0">
          <div className="relative flex-1 min-w-0 overflow-hidden bg-[#1B1B1A]">
            {player.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={name}
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover object-top mono-photo transition-transform duration-300 group-hover:scale-[1.06]"
              />
            ) : (
              <div className="absolute inset-0 flex items-end justify-center pb-3">
                <PlayerSilhouette className="w-14 h-14 text-[var(--text-dim)]" />
              </div>
            )}
            {/* Halo del color de la nota */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ background: `radial-gradient(120% 60% at 100% 0%, ${ovrColor}22, transparent 60%)` }}
            />
            {note && (
              <div
                className="absolute bottom-1 left-1 w-3.5 h-3.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[8px] font-bold flex items-center justify-center"
                title={note}
              >
                N
              </div>
            )}
          </div>

          <div className="w-[38px] shrink-0 border-l border-[var(--rule)] bg-[#101010] flex flex-col items-center pt-[6px] pb-1 gap-[3px]">
            <div className="font-num text-[17px] font-bold tabular-nums leading-none tracking-tight" style={{ color: ovrColor }}>
              {ovr ?? "—"}
            </div>
            <div className="flex items-center gap-[2px]">
              <span className="font-mono text-[7.5px] font-bold uppercase px-[3px] py-[1px] bg-[var(--paper)] text-[var(--ink)] leading-none">
                {assignedRole}
              </span>
              {player.trend === "up" && <span className="font-mono text-[7px] text-[var(--text)]">▲</span>}
              {player.trend === "down" && <span className="font-mono text-[7px] text-[var(--text-muted)]">▼</span>}
            </div>
            {player.country && <Bandera country={player.country} size="xs" className="shrink-0 mt-[1px]" />}
            {hasStats && (
              <div className="mt-auto w-full px-[4px] flex flex-col gap-[3px]">
                {stats.map(([k, v]) => (
                  <div key={k}>
                    <div className="flex items-baseline justify-between leading-none">
                      <span className="font-mono text-[6.5px] text-[var(--text-dim)]">{k}</span>
                      <span className="font-num text-[8.5px] font-semibold tabular-nums" style={{ color: scoreColor(v, 100) }}>
                        {v ?? "–"}
                      </span>
                    </div>
                    <div className="mt-[2px] h-[2px] bg-[var(--track)]">
                      <div className="h-full" style={{ width: `${v ?? 0}%`, background: scoreColor(v, 100) }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Abajo del todo: nombre y club */}
        <div className="shrink-0 px-2 pt-1 pb-1.5 border-t border-[var(--rule)]">
          <div className="font-display text-[15px] font-extrabold uppercase leading-[1.05] tracking-wide text-[var(--text)] truncate">
            {name}
          </div>
          <div className="mt-[2px] flex items-center gap-1 min-w-0">
            <EscudoEquipo teamId={player.teamId} badgeUrl={player.badgeUrl} name={player.teamName} size={12} />
            <span className="font-mono text-[8.5px] text-[var(--text-muted)] truncate flex-1 min-w-0">{player.teamName}</span>
            {age != null && <span className="font-mono text-[8.5px] text-[var(--text-dim)] shrink-0 tabular-nums">{age}y</span>}
          </div>
        </div>
      </div>
    </div>
  );
};
