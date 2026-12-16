"use client";

import React from "react";

/** A block whose data could not be loaded (busy database, network): not the same as having no data. */
export const LoadFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2.5 py-8 text-center text-xs text-[var(--text-muted)]">
    <span>Could not load this data. The database may be busy.</span>
    <button
      type="button"
      onClick={onRetry}
      className="rounded-[2px] border border-[var(--rule-strong)] px-2.5 py-1 font-mono text-[10.5px] uppercase text-[var(--text)] hover:bg-white/5"
    >
      Retry
    </button>
  </div>
);
