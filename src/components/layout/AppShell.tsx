"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Full-screen / wide-canvas tools: no restrictive max width
  const fullBleed = pathname?.startsWith("/builder") || pathname?.startsWith("/matches") || pathname?.startsWith("/compare");
  const isPlayerProfile = /^\/players\/[^/]+$/.test(pathname || "");
  // Full-width pages that keep normal padding/scroll
  const fullWidth =
    pathname?.startsWith("/players") ||
    pathname?.startsWith("/clubs") ||
    /^\/reports\/[^/]+$/.test(pathname || "");

  // Login screen: no navigation until signed in
  if (pathname === "/login") {
    return <main className="min-h-screen bg-background antialiased">{children}</main>;
  }

  return (
    <div className="app-backdrop h-screen flex flex-col antialiased selection:bg-primary/30 overflow-hidden">
      <Navbar />
      <main className={`flex-1 overflow-y-auto relative ${fullBleed ? "p-2 md:p-3" : isPlayerProfile ? "p-2.5 xl:px-3.5 xl:py-2.5" : "p-3 md:p-5"}`}>
        {/* Subtle brand watermark behind page headers */}
        {!isPlayerProfile && (
          <div className="pointer-events-none absolute top-4 right-6 sm:right-12 z-0 opacity-[0.05] select-none">
            <img src="/logo-brand.png" alt="" className="w-72 sm:w-96 max-h-48 object-contain" />
          </div>
        )}
        <div className={fullBleed ? "relative z-10 min-h-full lg:h-full" : isPlayerProfile ? "relative z-10 min-h-full md:h-full flex flex-col" : `relative z-10 ${fullWidth ? "max-w-none" : "max-w-7xl"} mx-auto space-y-5`}>{children}</div>
      </main>
    </div>
  );
}
