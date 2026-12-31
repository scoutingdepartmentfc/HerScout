"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LAB_VIEWS, LabViewId } from "@/components/lab/views";
import { CompareView } from "@/components/lab/CompareView";
import { StepUpView } from "@/components/lab/StepUpView";
import { ExploreView } from "@/components/lab/ExploreView";
import { RankingsView } from "@/components/lab/RankingsView";
import { InsightsView } from "@/components/lab/InsightsView";
import { CompareTray } from "@/components/lab/Tray";
import { LabProvider, useLab } from "@/components/lab/labState";

function LabInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { tray } = useLab();
  const available = LAB_VIEWS.filter((v) => v.ready);
  const requested = params.get("view") as LabViewId | null;
  const view = available.find((v) => v.id === requested) ?? available[0];
  const [picksCount, setPicksCount] = useState(0);

  useEffect(() => {
    fetch("/api/lab/picks")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.enabled && Array.isArray(d.picks)) setPicksCount(d.picks.length);
      })
      .catch(() => {});
  }, []);

  const go = (id: LabViewId) => {
    const next = new URLSearchParams(params.toString());
    next.set("view", id);
    router.replace(`/lab?${next.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-4 px-0 lg:px-4 pt-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
        <h1 className="page-title">The Lab</h1>
        <p className="page-subtitle">Explore, rank and compare players on any metric. Every view can be saved as a board.</p>
      </div>

      {/* View tabs: compact, description only as tooltip */}
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {available.map((v) => {
          const active = v.id === view.id;
          const Icon = v.icon;
          return (
            <button
              key={v.id}
              type="button"
              title={v.description}
              onClick={() => go(v.id)}
              className={`flex h-10 shrink-0 items-center gap-2 border px-3.5 rounded-[2px] font-display text-[16px] font-extrabold uppercase tracking-[0.04em] leading-none transition-colors ${
                active
                  ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]"
                  : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:border-[var(--text-dim)] hover:text-[var(--text)]"
              }`}
            >
              <Icon className="h-[19px] w-6 opacity-75" strokeWidth={1.75} />
              {v.label}
              {v.id === "compare" && tray.length > 0 && <span className="font-num text-[12px] font-normal opacity-60">{tray.length}</span>}
              {v.id === "insights" && picksCount > 0 && <span className="font-mono text-[11px] opacity-75">✦ {picksCount}</span>}
            </button>
          );
        })}
      </div>

      {view.id === "explore" && <ExploreView />}
      {view.id === "rankings" && <RankingsView />}
      {view.id === "insights" && <InsightsView />}
      {view.id === "compare" && <CompareView />}
      {view.id === "stepup" && <StepUpView />}
      {view.id !== "compare" && <CompareTray />}
    </div>
  );
}

export default function LabPage() {
  return (
    <Suspense fallback={null}>
      <LabProvider>
        <LabInner />
      </LabProvider>
    </Suspense>
  );
}
