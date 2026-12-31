"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useThemeContext } from "@/context/ThemeContext";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { RosterTab, type RosterPlayerRow } from "./RosterTab";
import { CalendarTab } from "./CalendarTab";
import { OverviewTab } from "./OverviewTab";
import { NextOpponentTab } from "./NextOpponentTab";

export type MyClubTab = "overview" | "calendar" | "opponent" | "roster" | "finance";

export interface MyClubContextData {
  organizationId: string | null;
  organizationName: string | null;
  role: string;
  roleLabel: string;
  hasFinanceAccess: boolean;
  isPlatformAdmin: boolean;
  hasClub: boolean;
  club: {
    id: string;
    allTeamIds: string[];
    name: string;
    shortName: string;
    badgeUrl: string | null;
    leagueName: string | null;
    leagueLevel: string | null;
    competitionId: string | null;
    country: string | null;
    position: number | null;
    points: number | null;
    seasonName: string;
  } | null;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function MyClubShell() {
  const { currentClub } = useThemeContext();
  const [ctx, setCtx] = useState<MyClubContextData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<MyClubTab>("overview");
  const [opponentOverrideId, setOpponentOverrideId] = useState<string | null>(null);
  const [meetTarget, setMeetTarget] = useState<RosterPlayerRow | null>(null);

  const orgQuery =
    currentClub?.id && currentClub.id !== "sponda-default"
      ? `?orgId=${encodeURIComponent(currentClub.id)}`
      : "";

  const loadContext = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/my-club/context${orgQuery}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCtx(data);
      } else {
        setCtx(null);
      }
    } catch {
      setCtx(null);
    } finally {
      setLoading(false);
    }
  }, [orgQuery]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const h = window.location.hash.replace("#", "") as MyClubTab;
    if (["overview", "calendar", "opponent", "roster", "finance"].includes(h)) {
      setTab(h);
    }
  }, []);

  const switchTab = (next: MyClubTab) => {
    setTab(next);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `#${next}`);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-8">
        <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
          LOADING MY CLUB...
        </div>
      </div>
    );
  }

  if (!ctx || !ctx.hasClub || !ctx.club) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-10">
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="font-mono text-[12px] text-[var(--text)]">
            Your organization has no club linked yet. Ask your admin.
          </div>
          {ctx?.isPlatformAdmin && (
            <Link
              href="/admin"
              className="px-3 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[11px] font-bold uppercase tracking-[0.08em]"
            >
              GO TO ADMINISTRATION →
            </Link>
          )}
        </div>
      </div>
    );
  }

  const tabs: { id: MyClubTab; label: string }[] = [
    { id: "overview", label: "OVERVIEW" },
    { id: "calendar", label: "CALENDAR" },
    { id: "opponent", label: "NEXT OPPONENT" },
    { id: "roster", label: "ROSTER" },
    ...(ctx.hasFinanceAccess ? [{ id: "finance" as MyClubTab, label: "FINANCIAL LAB" }] : []),
  ];

  const metaParts = [
    ctx.club.leagueName,
    ctx.club.leagueLevel,
    ctx.club.position != null ? ordinal(ctx.club.position).toUpperCase() : null,
    ctx.club.points != null ? `${ctx.club.points} PTS` : null,
    `SEASON ${ctx.club.seasonName}`,
  ].filter(Boolean);

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-5 space-y-5">
      {/* Header */}
      <div className="border-b border-[var(--rule)] pb-4 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <EscudoEquipo
              teamName={ctx.club.name}
              badgeUrl={ctx.club.badgeUrl || undefined}
              size="lg"
              className="shrink-0"
            />
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--text-dim)]">
                SPONDA · MY CLUB
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-extrabold uppercase tracking-tight text-white truncate">
                {ctx.club.name}
              </h1>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                {metaParts.join(" · ")}
              </div>
            </div>
          </div>
          <div className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            YOU: <span className="text-[var(--text)] font-bold">{ctx.roleLabel}</span> · ROLE SET AT SIGN-UP
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap items-center gap-5 pt-1">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTab(t.id)}
                className={`pb-2 font-mono text-[11px] uppercase tracking-[0.12em] border-b-2 transition-colors cursor-pointer ${
                  active
                    ? "border-[var(--paper)] text-white font-bold"
                    : "border-transparent text-[var(--text-dim)] hover:text-[var(--text)]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      {tab === "overview" ? (
        <OverviewTab
          orgQuery={orgQuery}
          clubName={ctx.club.name}
          clubBadgeUrl={ctx.club.badgeUrl}
          hasFinanceAccess={ctx.hasFinanceAccess}
          onOpenOpponent={(rivalId) => {
            if (rivalId) setOpponentOverrideId(rivalId);
            switchTab("opponent");
          }}
          onOpenCalendar={() => switchTab("calendar")}
          onOpenRoster={() => switchTab("roster")}
          onOpenFinance={() => switchTab("finance")}
        />
      ) : tab === "roster" ? (
        <RosterTab
          orgQuery={orgQuery}
          hasFinanceAccess={ctx.hasFinanceAccess}
          onMeetPlayer={(p) => {
            setMeetTarget(p);
            switchTab("calendar");
          }}
        />
      ) : tab === "calendar" ? (
        <CalendarTab
          orgQuery={orgQuery}
          clubName={ctx.club.name}
          hasFinanceAccess={ctx.hasFinanceAccess}
          meetTarget={meetTarget}
          onClearMeetTarget={() => setMeetTarget(null)}
          onOpenOpponent={(rivalId) => {
            if (rivalId) setOpponentOverrideId(rivalId);
            switchTab("opponent");
          }}
          onOpenFinance={() => switchTab("finance")}
        />
      ) : tab === "opponent" ? (
        <NextOpponentTab
          orgQuery={orgQuery}
          teamIdOverride={opponentOverrideId}
          onChangeTeam={(id) => setOpponentOverrideId(id)}
        />
      ) : (
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-5 font-mono text-[11px] text-[var(--text-muted)]">
          {tab === "finance" && ctx.hasFinanceAccess && "Financial Lab tab — coming in Step 6"}
        </div>
      )}
    </div>
  );
}
