"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type { BriefItem } from "@/lib/hub/logic";
import { hubStyles as s, useHub, useTileData } from "./HubContext";

interface BriefView {
  date: string;
  time: string;
  items: BriefItem[];
  text: string;
  dismissed: boolean;
}

/**
 * Morning brief strip (SPEC_HUB §3): up to 4 items separated by "/", surnames bold and linked.
 * ✕ hides it until the next one. "Listen" only with NEXT_PUBLIC_HUB_BRIEF_AUDIO=1 (browser speech for now).
 */
export function MorningBrief() {
  const { ctx, call } = useHub();
  const { data, setData } = useTileData<{ brief: BriefView | null }>("/api/hub/brief");
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);
  const b = data?.brief;
  if (!b || b.dismissed || !b.items.length) return null;

  const dismiss = () => {
    window.speechSynthesis?.cancel();
    setData({ brief: { ...b, dismissed: true } });
    call("/api/hub/brief", { method: "POST", body: { date: b.date } }).catch(() => {});
  };
  const secs = Math.max(5, Math.round(b.text.split(/\s+/).length / 2.6));
  const listen = () => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    if (speaking) {
      synth.cancel();
      return setSpeaking(false);
    }
    const u = new SpeechSynthesisUtterance(`Morning brief. ${b.text.replace(/ \/ /g, ". ")}.`);
    u.lang = "en-GB";
    u.onend = u.onerror = () => setSpeaking(false);
    synth.speak(u);
    setSpeaking(true);
  };

  return (
    <div className={s.brief} role="region" aria-label="Morning brief">
      <div className={s.bt}>
        Morning brief
        <small>{b.time} · since yesterday</small>
      </div>
      <p className={s.briefText}>
        {b.items.map((it, i) => (
          <React.Fragment key={i}>
            {i > 0 && (
              <span className={s.sep} aria-hidden>
                /
              </span>
            )}
            {it.parts.map((p, j) =>
              typeof p === "string" ? (
                <React.Fragment key={j}>{p}</React.Fragment>
              ) : (
                <Link key={j} href={`/players/${encodeURIComponent(p.playerId)}`}>
                  <b>{p.name}</b>
                </Link>
              ),
            )}
          </React.Fragment>
        ))}
      </p>
      <div className="flex items-center gap-2">
        {ctx?.flags.briefAudio && (
          <button type="button" className={s.listen} onClick={listen} aria-pressed={speaking}>
            <span className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-full bg-[var(--paper)] text-[var(--ink)]" aria-hidden>
              {speaking ? "■" : "▶"}
            </span>
            {speaking ? "Stop" : `Listen · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`}
          </button>
        )}
        <button type="button" className={s.ic} onClick={dismiss} aria-label="Hide the brief until tomorrow" title="Hide until the next brief">
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
