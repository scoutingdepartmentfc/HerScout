"use client";

import "@/lib/apiQueue";
import React, { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { ScaleColorsLoader } from "./ScaleColorsLoader";
import { CustomWeightsNotice } from "./CustomWeightsNotice";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Bumped when the organisation's scale colours change: remounts the page so every number repaints
  const [paletteKey, setPaletteKey] = useState(0);
  const repaint = useCallback(() => setPaletteKey((k) => k + 1), []);
  // Full-screen / wide-canvas tools: no restrictive max width
  const fullBleed = pathname?.startsWith("/builder") || pathname?.startsWith("/matches") || pathname?.startsWith("/compare") || pathname?.startsWith("/lab");
  // The Hub uses the whole screen width
  const isHub = pathname?.startsWith("/hub");
  const isPlayerProfile = /^\/players\/(?!agencies$)[^/]+$/.test(pathname || "");
  // Whole browser width, like the Hub; keep normal padding/scroll
  const fullWidth =
    pathname?.startsWith("/players") ||
    pathname?.startsWith("/clubs") ||
    pathname?.startsWith("/reports") ||
    pathname?.startsWith("/watchlist") ||
    pathname?.startsWith("/my-club");

  // Login screen: no navigation until signed in
  if (pathname === "/login") {
    return <main className="min-h-screen bg-background antialiased">{children}</main>;
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)] antialiased selection:bg-white/20">
      {/* Subtle grain overlay across the entire app */}
      <svg
        className="pointer-events-none fixed inset-0 z-50 h-full w-full opacity-[0.07]"
        style={{ mixBlendMode: "screen" }}
        aria-hidden="true"
      >
        <filter id="sp-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#sp-grain)" />
      </svg>
      <ScaleColorsLoader onChange={repaint} />
      <Navbar />
      <CustomWeightsNotice />
      <main
        className={`flex-1 relative z-10 ${
          fullBleed
            ? "p-2 md:p-3"
            : isPlayerProfile
            ? "px-3 pb-4 pt-0 md:px-10 md:pb-6 md:pt-0"
            : "px-4 py-5 md:px-10 md:py-6"
        }`}
      >
        <div
          key={paletteKey}
          className={
            fullBleed
              ? "relative z-10 min-h-full lg:h-full"
              : isPlayerProfile
              ? "relative z-10 min-h-full flex flex-col"
              : `relative z-10 ${isHub || fullWidth ? "w-full" : "max-w-7xl mx-auto"} space-y-5`
          }
        >
          {children}
        </div>
      </main>
    </div>
  );
}
