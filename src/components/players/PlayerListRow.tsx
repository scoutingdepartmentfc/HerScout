"use client";

// v3.9 §2/§3: the Player Database row, shared with the club squad so both lists show the same columns.
import { shortSeason } from "@/lib/currentSeason";
import React from "react";
import Link from "next/link";
import { TableRow, TableHead, TableCell } from "@/components/ui/Table";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Bandera } from "@/components/scouting/Bandera";
import { AddToWatchlistButton } from "@/components/watchlist/AddToWatchlist";
import { scoreColor } from "@/lib/scorePalette";
import { scoreTooltip } from "@/lib/worldScoring";
import { getPositionBadge } from "@/lib/positions";
import { guessLeagueCountry } from "@/lib/leagueCountry";
import { FEW_MINUTES_LABEL, LOW_SAMPLE_LABEL } from "@/lib/sampleSize";
import type { ScoreMode } from "@/context/ScoreModeContext";
import type { ValueFields } from "@/lib/valueDisplay";
import { VALUE_LEGEND, ValueCell } from "@/components/value/ValueTags";

/** Fields the shared row reads. */
export interface PlayerListItem extends ValueFields {
  id: string;
  name: string;
  matchName?: string;
  country?: string | null;
  photoUrl?: string | null;
  birthDate?: string | null;
  position: string;
  positionPending?: boolean;
  perfil?: string | null;
  teamId?: string | null;
  teamName: string;
  badgeUrl?: string | null;
  leagueName?: string | null;
  leagueCountry?: string | null;
  leagueLevel?: string | null;
  notaGlobal?: number | null;
  notaWorld?: number | null;
  leagueCoef?: number | null;
  lowSample?: boolean;
  fewMinutes?: boolean;
  contractUntil?: string | null;
  recentSeason?: string | null;
  /** season of the score, only when it is last season's */
  scoreSeason?: string | null;
  /** Scoring v2: minutes behind the score, why there is none, and "Damallsvenskan 2026 · BK Häcken" when it is not current */
  scoreMinutes?: number | null;
  scoreNoMinutes?: boolean;
  scoreIncomplete?: boolean;
  scoreRank?: number | null;
  scoreTotal?: number | null;
  scoreFrom?: string | null;
  currentSeasonMinutes?: number | null;
  recentMatches?: number | null;
  recentMinutes?: number | null;
  minutesPlayed?: number | null;
  recentGoals?: number | null;
  trend?: "up" | "neutral" | "down" | null;
  last5Ratings?: number[];
}

/** Sort keys of the sortable columns (the same names the /api/players sort uses). */
export type PlayerListSortKey =
  | "age"
  | "nota_global"
  | "nota_world"
  | "market_value"
  | "contract"
  | "recent_matches"
  | "recent_minutes"
  | "recent_goals";

/** Number of columns, for group rows and empty states (colSpan). */
export const playerListColumnCount = (scoreMode: ScoreMode) => (scoreMode === "both" ? 13 : 12);

export const ageFromBirthDate = (birthDate?: string | null): number | null =>
  birthDate ? Math.floor((Date.now() - new Date(birthDate).getTime()) / (365.25 * 24 * 3600 * 1000)) : null;

export function FormBars({ ratings }: { ratings?: number[] }) {
  if (!ratings || ratings.length === 0) return <span className="text-[var(--text-dim)] font-mono text-xs">—</span>;
  return (
    <div
      className="inline-flex items-end justify-center gap-[3px] h-[22px] px-1"
      title={`Last ${ratings.length} matches: ${ratings.map((r) => r.toFixed(1)).join(" · ")}`}
    >
      {ratings.map((r, i) => {
        const h = Math.max(4, Math.min(22, Math.round(((r - 3) / 7) * 18 + 4)));
        return (
          <span
            key={i}
            style={{ height: `${h}px`, backgroundColor: scoreColor(r, 10) }}
            className="w-[5px] transition-all"
            title={r.toFixed(1)}
          />
        );
      })}
    </div>
  );
}

/** Contract expiry per DESIGN_MONO §5: red #D21F12 ONLY when <= 12 months or expired. */
export function ContractCell({ until }: { until?: string | null }) {
  if (!until) return <span className="text-[var(--text-dim)]">—</span>;
  const end = new Date(until);
  if (isNaN(end.getTime())) return <span className="text-[var(--text-dim)]">—</span>;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.ceil((end.getTime() - today.getTime()) / 86_400_000);
  const isAlert = days <= 365;
  const color = isAlert ? "text-[#D21F12] font-bold" : "text-[var(--text-muted)]";
  return (
    <div className="leading-tight">
      <div className="font-mono text-xs text-[var(--text)]">{end.toLocaleDateString("en-GB")}</div>
      <div className={`font-mono text-[10px] uppercase ${color}`} title={days >= 0 ? `${days.toLocaleString("en-GB")} days left` : undefined}>
        {days < 0 ? "Expired" : days < 31 ? `${days} d left` : `${Math.floor(days / 30.44)} m left`}
      </div>
    </div>
  );
}

const thSort = (active: boolean) =>
  `cursor-pointer text-center font-normal select-none whitespace-nowrap ${
    active ? "text-[var(--text)] underline underline-offset-4" : "text-[var(--text-muted)] hover:text-[var(--text)]"
  }`;

export function PlayerListHeader({
  scoreMode,
  sortBy,
  sortOrder,
  onSort,
  showAgency,
}: {
  /** Optional column, hidden by default. */
  showAgency?: boolean;
  scoreMode: ScoreMode;
  sortBy: string;
  sortOrder: "asc" | "desc";
  onSort: (key: PlayerListSortKey) => void;
}) {
  const arrow = (k: PlayerListSortKey) => sortBy === k && (sortOrder === "desc" ? "↓" : "↑");
  const sortable = (k: PlayerListSortKey, label: string, title: string) => (
    <TableHead onClick={() => onSort(k)} className={thSort(sortBy === k)} title={title}>
      {label} {arrow(k)}
    </TableHead>
  );
  const scoreKeys =
    scoreMode === "both"
      ? (["nota_global", "nota_world"] as const)
      : ([scoreMode === "world" ? "nota_world" : "nota_global"] as const);
  return (
    <TableRow className="border-b border-[var(--rule-strong)] bg-transparent font-mono text-[11px] uppercase tracking-[0.04em]">
      <TableHead className="font-normal text-[var(--text-muted)]">Player</TableHead>
      <TableHead
        className="text-center font-normal text-[var(--text-muted)] select-none whitespace-nowrap px-2"
        title="Performance trend over the last 3 months"
      >
        LAST 3M
      </TableHead>
      {sortable("age", "Age", "Sort by Age")}
      <TableHead className="font-normal text-[var(--text-muted)] text-center">POS</TableHead>
      <TableHead className="font-normal text-[var(--text-muted)]">Club</TableHead>
      {showAgency && <TableHead className="font-normal text-[var(--text-muted)]">Agency</TableHead>}
      {scoreKeys.map((k) => (
        <TableHead
          key={k}
          onClick={() => onSort(k)}
          className={thSort(sortBy === k)}
          title={k === "nota_world" ? "World score: same stats, adjusted by league strength" : "League score: positional percentiles inside her league"}
        >
          {scoreMode === "both" ? (k === "nota_world" ? "WLD" : "LGE") : `OVR · ${k === "nota_world" ? "World" : "League"}`} {arrow(k)}
        </TableHead>
      ))}
      {sortable("market_value", "Value", `Sort by Market value · ${VALUE_LEGEND}`)}
      {sortable("contract", "Contract", "Sort by Contract expiry (days left)")}
      {sortable("recent_matches", "MP", "Matches played in the most recent season")}
      {sortable("recent_minutes", "Min", "Minutes played in the most recent season")}
      {sortable("recent_goals", "Goals", "Goals in the most recent season")}
      <TableHead className="text-center font-normal text-[var(--text-muted)] select-none whitespace-nowrap" title="Last 5 match ratings">
        Form
      </TableHead>
      <TableHead className="text-right font-normal text-[var(--text-muted)]">Actions</TableHead>
    </TableRow>
  );
}

export function PlayerListRow<P extends PlayerListItem>({
  player,
  scoreMode,
  onEditPosition,
  agency,
}: {
  player: P;
  /** With the Agency column on: her agency, or null. */
  agency?: { id: string; name: string } | null;
  scoreMode: ScoreMode;
  /** When given, the position cell is a button that opens the position editor. */
  onEditPosition?: (player: P) => void;
}) {
  const posCode = getPositionBadge(player.position).code;
  const initial = (player.matchName || player.name || "?").slice(0, 1).toUpperCase();
  const age = ageFromBirthDate(player.birthDate);
  const leagueFlag = player.leagueCountry || guessLeagueCountry(player.leagueName || "");
  const positionContent = (
    <>
      <span className="font-mono text-[12px] font-bold text-[var(--text)] uppercase">{posCode}</span>
      {player.positionPending && (
        <span
          className="font-mono text-[9.5px] uppercase tracking-wide text-amber-300"
          title="Position changed by hand: her rating is recalculated in the next automatic data update"
        >
          Pending
        </span>
      )}
      {player.perfil && <span className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">{player.perfil}</span>}
    </>
  );

  return (
    <TableRow className="group h-[60px] hover:bg-[var(--hi)]/60 transition-colors">
      <TableCell className="py-2 pl-2 pr-2">
        <Link href={`/players/${player.id}`} className="flex items-center gap-3 group">
          <div className="relative w-[42px] h-[42px] rounded-full bg-[var(--panel)] border border-[#3A3A38] flex items-center justify-center overflow-hidden shrink-0">
            {player.photoUrl ? (
              <img
                src={player.photoUrl}
                alt={player.name}
                className="w-full h-full object-cover object-top mono-photo"
                loading="lazy"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            ) : (
              <span className="font-mono text-[13px] font-bold text-[var(--text-dim)]">{initial}</span>
            )}
          </div>
          <div className="py-0.5 min-w-0">
            <span
              className="block text-[13.5px] font-semibold uppercase tracking-[0.02em] leading-tight text-[var(--text)] group-hover:underline whitespace-nowrap truncate max-w-[155px]"
              title={player.name !== player.matchName ? player.name : undefined}
            >
              {player.matchName || player.name}
            </span>
            <div className="flex items-center gap-1.5 mt-1">
              <Bandera country={player.country || undefined} size="xs" className="shrink-0" />
              <span className="font-mono text-[11px] uppercase text-[var(--text-muted)] whitespace-nowrap truncate max-w-[150px]">
                {player.country || "—"}
              </span>
            </div>
          </div>
        </Link>
      </TableCell>

      {/* Last 3M monochrome arrow */}
      <TableCell className="text-center whitespace-nowrap px-2 font-mono text-[12px]">
        {player.trend === "up" && <span className="text-[var(--text)]" title="Ascending trend">▲</span>}
        {player.trend === "neutral" && <span className="text-[var(--text-muted)]" title="Steady">→</span>}
        {player.trend === "down" && <span className="text-[var(--text-muted)]" title="Descending">▼</span>}
        {player.trend == null && <span className="text-[var(--text-dim)]">—</span>}
      </TableCell>

      <TableCell className="text-center whitespace-nowrap">
        {age != null ? (
          <span className="font-mono text-[13px] text-[var(--text)]">{age}</span>
        ) : (
          <span className="text-[var(--text-dim)] font-mono text-xs">—</span>
        )}
      </TableCell>

      {/* Position + tactical profile */}
      <TableCell className="text-center whitespace-nowrap">
        {onEditPosition ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEditPosition(player);
            }}
            title="Click to change position"
            className="inline-flex flex-col items-center gap-0.5 px-2 py-1 rounded border border-transparent hover:border-[var(--rule-strong)] hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            {positionContent}
          </button>
        ) : (
          <div className="inline-flex flex-col items-center gap-0.5 px-2 py-1">{positionContent}</div>
        )}
      </TableCell>

      <TableCell className="whitespace-nowrap">
        <div className="flex items-center gap-2.5">
          <EscudoEquipo teamId={player.teamId || undefined} badgeUrl={player.badgeUrl || undefined} name={player.teamName} size={34} />
          <div className="min-w-0">
            <div className="text-[13px] text-[var(--text)] font-medium whitespace-nowrap truncate max-w-[150px]">{player.teamName}</div>
            {player.leagueName && (
              <div className="flex items-center gap-1 font-mono text-[10.5px] uppercase text-[var(--text-muted)] mt-0.5">
                <span className="whitespace-nowrap truncate max-w-[120px]">{player.leagueName}</span>
                {player.leagueLevel && (
                  <span
                    className="shrink-0 px-[5px] py-px border border-[#5A5A57] rounded-[2px] text-[9.5px] font-bold text-[var(--text)]"
                    title={`League level ${player.leagueLevel}`}
                  >
                    {player.leagueLevel}
                  </span>
                )}
                {leagueFlag && <Bandera country={leagueFlag} size="xs" className="shrink-0 ml-0.5" />}
              </div>
            )}
          </div>
        </div>
      </TableCell>

      {agency !== undefined && (
        <TableCell className="max-w-[160px]">
          {agency ? (
            <Link href={`/players/agencies/${agency.id}`} className="block truncate text-[13px] hover:underline" title={agency.name}>
              {agency.name}
            </Link>
          ) : (
            <span className="text-[var(--text-dim)]">—</span>
          )}
        </TableCell>
      )}

      {/* OVR in Unbounded scale colour (no box) · League | World | Both (v3.9 §1C) */}
      {(scoreMode === "both" ? (["league", "world"] as const) : ([scoreMode] as const)).map((m) => {
        const v = m === "world" ? player.notaWorld : player.notaGlobal;
        const other = m === "world" ? player.notaGlobal : player.notaWorld;
        const mins = player.currentSeasonMinutes ?? 0;
        const isLastSeason = !!player.scoreSeason;
        const v2 = player.scoreNoMinutes !== undefined;
        const tip = v2 && player.scoreNoMinutes
          ? "Not enough minutes"
          : v2 && isLastSeason
          ? `Score from ${player.scoreFrom}`
          : isLastSeason
          ? `Last season's score · ${mins === 0 ? "no minutes" : `only ${mins}'`} this season`
          : scoreTooltip({
              leagueScore: player.notaGlobal,
              worldScore: player.notaWorld,
              leagueName: player.leagueName || undefined,
              coef: player.leagueCoef,
            });
        return (
          <TableCell key={m} className="text-center">
            <div className="inline-flex flex-col items-center" title={[v2 ? player.scoreRank != null && m === "league" && `#${player.scoreRank} / ${player.scoreTotal}${player.lowSample ? " · low sample" : ""}` : player.lowSample && LOW_SAMPLE_LABEL, v2 && player.scoreIncomplete && "Incomplete data", player.fewMinutes && FEW_MINUTES_LABEL, tip].filter(Boolean).join(" · ")}>
              <span
                className={`font-num text-[20px] font-medium leading-none tabular-nums ${isLastSeason && v != null ? "opacity-55" : ""}`}
                style={{ color: v != null && !player.scoreIncomplete ? scoreColor(Math.round(v), 100) : "#5A5A57" }}
              >
                {v != null ? Math.round(v) : "—"}
              </span>
              {isLastSeason && v != null ? (
                <span className="mt-0.5 font-mono text-[9.5px] text-[var(--text-dim)] tabular-nums">
                  {shortSeason(player.scoreSeason)}
                </span>
              ) : scoreMode !== "both" && other != null ? (
                <span className="mt-0.5 font-mono text-[9.5px] uppercase text-[var(--text-dim)] opacity-0 group-hover:opacity-100 transition-opacity">
                  {m === "world" ? "LGE" : "WLD"} {Math.round(other)}
                </span>
              ) : null}
              {player.lowSample && v != null && !isLastSeason && (
                <span className="mt-0.5 font-mono text-[10px] uppercase text-[var(--text-muted)]">Low sample{v2 && player.scoreMinutes ? ` · ${player.scoreMinutes}′` : ""}</span>
              )}
            </div>
          </TableCell>
        );
      })}
      <TableCell className="text-right font-mono text-[13px] text-[var(--text)] whitespace-nowrap">
        <ValueCell p={player} name={player.matchName || player.name} />
      </TableCell>
      <TableCell className="text-center whitespace-nowrap">
        <ContractCell until={player.contractUntil} />
      </TableCell>
      <TableCell className="text-center font-mono text-[13px] text-[var(--text)]" title={player.recentSeason || undefined}>
        {player.recentMatches ?? "—"}
      </TableCell>
      <TableCell className="text-center font-mono text-[13px] text-[var(--text)] whitespace-nowrap" title={player.recentSeason || undefined}>
        {player.recentMinutes != null ? `${player.recentMinutes}'` : "—"}
      </TableCell>
      <TableCell className="text-center font-mono text-[13px] text-[var(--text)]" title={player.recentSeason || undefined}>
        {player.recentGoals ?? "—"}
      </TableCell>
      <TableCell className="text-center">
        <FormBars ratings={player.last5Ratings} />
      </TableCell>

      <TableCell className="text-right">
        <div className="flex items-center justify-end gap-1.5">
          <AddToWatchlistButton playerId={player.id} playerName={player.name} dimClass="h-[30px] w-[30px] rounded-[2px]" />
          <Link
            href={`/players/${player.id}`}
            className="h-[30px] px-3 rounded-[2px] border border-[var(--paper)] bg-[var(--paper)] hover:bg-white text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.04em] inline-flex items-center transition-colors"
          >
            Profile
          </Link>
        </div>
      </TableCell>
    </TableRow>
  );
}
