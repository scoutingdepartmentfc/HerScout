"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { useThemeContext } from "@/context/ThemeContext";
import { relTime } from "./bits";

const CHECKS_SEEN = "sponda.dataChecks.seen";

interface BellData {
  unread: number;
  alerts: { id: string; text: string; read: boolean; createdAt: string; playerId: string; playerName: string; listName: string }[];
  nextMatches: { matchId: string; date: string; home: string; away: string; players: { id: string; name: string }[] }[];
  /** The Hub › Must-watch: the scout's own notifications and assigned matches */
  notifications?: { id: string; text: string; link: string | null; read: boolean; createdAt: string }[];
  agenda?: { matchId: string; date: string; home: string; away: string; mode: string }[];
}

/** Header bell: watchlist alerts + next matches of watched players (SPEC v3.7 §5e). */
export function AlertsBell({ pillClass }: { pillClass: string }) {
  const { call, orgId, scoutId } = useScopedFetch();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<BellData | null>(null);

  const load = useCallback(() => {
    call<BellData>("/api/watchlists/alerts").then(setData).catch(() => {});
  }, [call]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [load, orgId, scoutId]);

  // Admins: data checks that started failing in the last update (SPEC_SCORING_V2 §3.2)
  const { isPlatformAdmin } = useThemeContext();
  const [checks, setChecks] = useState<{ newFailures: number; at: string | null; seen: boolean } | null>(null);
  useEffect(() => {
    if (!isPlatformAdmin) return setChecks(null);
    fetch("/api/admin/data-checks?summary=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setChecks(j?.newFailures ? { ...j, seen: localStorage.getItem(CHECKS_SEEN) === j.at } : null))
      .catch(() => {});
  }, [isPlatformAdmin]);
  const seeChecks = () => {
    if (checks?.at) localStorage.setItem(CHECKS_SEEN, checks.at);
    setChecks((c) => c && { ...c, seen: true });
    setOpen(false);
  };

  const unread = (data?.unread || 0) + (checks && !checks.seen ? 1 : 0);

  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen(!open);
          if (!open) load();
        }}
        className={`${pillClass} relative w-[36px] justify-center px-0`}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-[var(--alert)] px-1 font-mono text-[9.5px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="fixed inset-x-3 top-[60px] lg:absolute lg:inset-x-auto lg:top-auto lg:right-0 mt-2 lg:w-96 border border-[var(--rule-strong)] bg-[var(--panel)] shadow-2xl z-50">
            <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--rule)] font-mono text-[11.5px] font-bold uppercase tracking-[0.04em] text-[var(--text)]">
              Notifications & Alerts
              {unread > 0 && (
                <button
                  type="button"
                  className="font-normal text-[var(--text-muted)] hover:text-[var(--text)]"
                  onClick={async () => {
                    await call("/api/watchlists/alerts", { method: "POST", body: { markRead: true } }).catch(() => {});
                    load();
                  }}
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {checks && (
                <Link href="/admin/data-checks" onClick={seeChecks} className={`block border-b border-[var(--rule)] px-3 py-2 hover:bg-[var(--hi)] ${checks.seen ? "opacity-60" : ""}`}>
                  <div className="flex items-center gap-2 text-[12.5px] text-[var(--text)]">
                    {!checks.seen && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--alert)]" />}
                    Data checks: {checks.newFailures} new {checks.newFailures === 1 ? "failure" : "failures"}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">Those metrics are out of the scores · {relTime(checks.at!)}</div>
                </Link>
              )}
              {!!data?.agenda?.length && (
                <div className="border-b border-[var(--rule)] px-3 py-2">
                  <div className="pb-1 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-dim)]">Your agenda · assigned matches</div>
                  {data.agenda.map((m) => (
                    <Link key={m.matchId} href="/hub" onClick={() => setOpen(false)} className="flex items-baseline justify-between gap-2 py-1.5 hover:opacity-80">
                      <span className="text-[12.5px] text-[var(--text)]">
                        {m.home} – {m.away}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                        {new Date(m.date).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })} · {m.mode}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
              {data?.notifications?.map((n) => (
                <Link
                  key={n.id}
                  href={n.link || "/hub"}
                  onClick={() => setOpen(false)}
                  className={`block border-b border-[var(--rule)] px-3 py-2 hover:bg-[var(--hi)] ${n.read ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-2 text-[12.5px] text-[var(--text)]">
                    {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--text)]" />}
                    {n.text}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">{relTime(n.createdAt)}</div>
                </Link>
              ))}
              {!!data?.nextMatches.length && (
                <div className="border-b border-[var(--rule)] px-3 py-2">
                  <div className="pb-1 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-dim)]">Next 7 days · watched players</div>
                  {data.nextMatches.slice(0, 6).map((m) => (
                    <Link key={m.matchId} href={`/matches/${m.matchId}`} onClick={() => setOpen(false)} className="block py-1.5 hover:opacity-80">
                      <div className="text-[12.5px] text-[var(--text)]">
                        {m.home} – {m.away}
                      </div>
                      <div className="font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                        {new Date(m.date).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · {m.players.map((p) => p.name).join(", ")}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
              {data?.alerts.map((a) => (
                <Link
                  key={a.id}
                  href={`/players/${a.playerId}`}
                  onClick={() => setOpen(false)}
                  className={`block border-b border-[var(--rule)] px-3 py-2 hover:bg-[var(--hi)] ${a.read ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-2 text-[12.5px] text-[var(--text)]">
                    {!a.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--alert)]" />}
                    {a.playerName}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-muted)]">
                    {a.text} · {a.listName} · {relTime(a.createdAt)}
                  </div>
                </Link>
              ))}
              {!data?.alerts.length && !data?.nextMatches.length && !data?.notifications?.length && !data?.agenda?.length && !checks && (
                <p className="p-4 text-center text-[11.5px] text-[var(--text-muted)]">No notifications yet.</p>
              )}
            </div>
            <Link href="/watchlist" onClick={() => setOpen(false)} className="block px-3 py-2 text-center font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--text-muted)] hover:text-[var(--text)]">
              Open watchlists
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
