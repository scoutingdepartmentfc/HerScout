"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

/** Administration → Data checks (SPEC_SCORING_V2 §3.2): how many fail now, and the way in. */
export function DataChecksCard() {
  const [s, setS] = useState<{ failed: number; newFailures: number; at: string | null } | null>(null);
  useEffect(() => {
    fetch("/api/admin/data-checks?summary=1", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setS).catch(() => {});
  }, []);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Data checks</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[var(--text-muted)]">
          Checked after every data update. A metric that fails is left out of the scores of that league until it passes.
          {s?.at && (
            <span className="ml-2 font-mono text-[11.5px] uppercase" style={{ color: s.failed ? "var(--alert)" : "#6EE891" }}>
              {s.failed ? `${s.failed} fail${s.newFailures ? ` · ${s.newFailures} new` : ""}` : "All pass"}
            </span>
          )}
        </p>
        <Link
          href="/admin/data-checks"
          className="flex h-[32px] items-center rounded-[2px] border border-[var(--rule-strong)] px-3.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text)] hover:border-[var(--paper)]"
        >
          Open
        </Link>
      </CardContent>
    </Card>
  );
}
