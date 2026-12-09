"use client";

import React from "react";
import Link from "next/link";
import { hubStyles as s, Rating, useTileData } from "./HubContext";

/**
 * Form ticker (SPEC_HUB §4): last 3 matchdays vs the 3 before. Colour only on the rating; ▲ white, ▼ grey.
 * Slow marquee (≈ 60 s), pauses on hover, static with prefers-reduced-motion (CSS).
 */
export function FormTicker() {
  const { data } = useTileData<{ items: { playerId: string; name: string; club: string; rating: number; delta: number }[] }>("ticker");
  const items = data?.items || [];
  if (!items.length) return null;
  const run = (copy: number) =>
    items.map((it) => (
      <Link key={`${copy}-${it.playerId}`} href={`/players/${encodeURIComponent(it.playerId)}`} className={s.tkX} aria-hidden={copy > 0} tabIndex={copy > 0 ? -1 : 0}>
        <span className={s.tkNm}>{it.name}</span>
        <span className={s.tkCl}>{it.club}</span>
        <Rating v={it.rating} className={s.tkV} />
        <span className={it.delta >= 0 ? s.up : s.dn}>
          {it.delta >= 0 ? "▲" : "▼"} {Math.abs(it.delta).toFixed(1)}
        </span>
      </Link>
    ));
  return (
    <div className={s.tk} role="region" aria-label="Form ticker: biggest risers and fallers over the last 3 matchdays">
      <div className={s.tkLb}>
        <i aria-hidden /> Form · last 3 MD
      </div>
      <div className={s.tkViewport}>
        {/* Two copies so the -50% loop is seamless */}
        <div className={s.tkRail} style={{ animationDuration: `${Math.max(40, items.length * 3)}s` }}>
          {run(0)}
          {run(1)}
        </div>
      </div>
    </div>
  );
}
