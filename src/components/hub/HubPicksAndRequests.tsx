"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";

function buildPickLabUrl(q: any): string {
  const sp = new URLSearchParams({ view: "explore" });
  if (Array.isArray(q?.positions) && q.positions.length) sp.set("positions", q.positions.join(","));
  if (q?.ageMax != null) sp.set("ageMax", String(q.ageMax));
  if (Array.isArray(q?.levels) && q.levels.length) sp.set("tiers", q.levels.join(","));
  if (q?.minMinutes != null) sp.set("minMinutes", String(q.minMinutes));
  if (q?.freeNextWindow) sp.set("contractMonths", "12");
  if (q?.metric) sp.set("metric", String(q.metric));
  return `/lab?${sp.toString()}`;
}

export function HubPicksTile() {
  const [picks, setPicks] = useState<{ key: string; name: string; why: string; question: any }[]>([]);
  const [picksEnabled, setPicksEnabled] = useState(true);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/lab/picks", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((pd) => {
        if (pd) {
          setPicksEnabled(pd.enabled !== false);
          setPicks(pd.picks || []);
        }
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  const actPick = async (pk: any, action: "saved" | "dismissed") => {
    if (action === "saved") {
      await fetch("/api/lab/shortcuts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: pk.name, icon: "sparkles", question: pk.question }),
      }).catch(() => {});
    }
    await fetch("/api/lab/picks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pickKey: pk.key, action }),
    }).catch(() => {});
    setPicks((prev) => prev.filter((x) => x.key !== pk.key));
  };

  return (
    <section className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 flex flex-col justify-between gap-2.5 h-full">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
        <span>✦ SPONDA PICKS · TODAY</span>
        <Link href="/lab?view=insights" className="hover:text-white">INSIGHTS →</Link>
      </div>
      {!loaded ? (
        <div className="text-[11px] font-mono text-[var(--text-muted)] py-4">Loading picks...</div>
      ) : !picksEnabled || picks.length === 0 ? (
        <div className="text-[11px] font-mono text-[var(--text-muted)] py-4">No picks for today.</div>
      ) : (
        <div className="divide-y divide-[var(--rule)] flex-1 flex flex-col justify-center">
          {picks.map((pk) => (
            <div key={pk.key} className="py-2 first:pt-0 last:pb-0 space-y-1.5">
              <div className="min-w-0">
                <div className="text-[12px] font-bold text-white truncate">{pk.name}</div>
                <div className="text-[10.5px] text-[var(--text-muted)] line-clamp-1">{pk.why}</div>
              </div>
              <div className="flex items-center gap-1 font-mono text-[9px] uppercase">
                <button
                  type="button"
                  onClick={() => actPick(pk, "saved")}
                  className="px-2 py-0.5 bg-[var(--paper)] text-[var(--ink)] font-bold cursor-pointer"
                >
                  SAVE
                </button>
                <Link
                  href={buildPickLabUrl(pk.question)}
                  className="px-2 py-0.5 border border-[var(--panel-border)] text-[var(--text)] hover:border-white"
                >
                  SEE
                </Link>
                <button
                  type="button"
                  onClick={() => actPick(pk, "dismissed")}
                  className="px-2 py-0.5 border border-[var(--panel-border)] text-[var(--text-dim)] hover:text-white cursor-pointer"
                >
                  NOT FOR ME
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function HubPicksAndRequests() {
  const [requests, setRequests] = useState<any[]>([]);
  const [reviewCount, setReviewCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const reqRes = await fetch("/api/requests", { cache: "no-store" }).catch(() => null);
      if (reqRes && reqRes.ok) {
        const rd = await reqRes.json();
        setRequests((rd.requests || []).filter((r: any) => r.status === "open" || r.status === "in_progress"));
        setReviewCount(rd.reportsToReview || 0);
      }
    } catch {}
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (requests.length === 0 && reviewCount === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 gap-4">

      {(requests.length > 0 || reviewCount > 0) && (
        <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
          <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
            <span>MY REQUESTS · {requests.length}</span>
            <Link href="/watchlist" className="hover:text-white">WATCHLIST →</Link>
          </div>
          {reviewCount > 0 && (
            <div className="border border-[var(--rule-strong)] bg-[#0E0E0D] px-3 py-2 flex items-center justify-between font-mono text-[10.5px]">
              <span className="text-white">{reviewCount} of your reports use an older template</span>
              <Link href="/reports" className="underline text-[var(--text)]">REVIEW →</Link>
            </div>
          )}
          <div className="divide-y divide-[var(--rule)]">
            {requests.slice(0, 4).map((r) => {
              const overdue = r.due_date && new Date(r.due_date).getTime() < Date.now();
              return (
                <div key={r.id} className="py-2 space-y-1.5 text-[11.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={`/players/${r.player_id}`} className="text-white font-semibold hover:underline truncate block">
                        {r.player_name || r.player_id} · {r.request_type.replace(/_/g, " ")}
                      </Link>
                      {r.note && <div className="text-[10.5px] text-[var(--text-dim)] truncate">{r.note}</div>}
                    </div>
                    {r.due_date && (
                      <span
                        className="font-mono text-[9.5px] uppercase shrink-0"
                        style={{ color: overdue ? "#D21F12" : "var(--text-dim)" }}
                      >
                        DUE {String(r.due_date).slice(0, 10)}
                      </span>
                    )}
                  </div>
                  {r.request_type === "take_a_look" && (
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["rocket", "🚀 Rocket"],
                          ["worth_following", "Worth following"],
                          ["not_for_us", "Not for us"],
                        ] as const
                      ).map(([vd, lbl]) => (
                        <button
                          key={vd}
                          type="button"
                          onClick={async () => {
                            await fetch("/api/requests", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ id: r.id, verdict: vd }),
                            });
                            load();
                          }}
                          className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text-muted)] hover:border-white hover:text-white cursor-pointer"
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
