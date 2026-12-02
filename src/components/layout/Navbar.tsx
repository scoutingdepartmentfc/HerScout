"use client";

import React, { useEffect, useState } from "react";
import { ScoutSwitcher } from "./ScoutSwitcher";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useThemeContext, DEFAULT_THEME, UserRole } from "@/context/ThemeContext";
import {
  Bell,
  ChevronDown,
  Shield,
  Check,
  LogOut,
  LayoutDashboard,
  Users,
  FileText,
  Calendar,
  Bookmark,
  Settings,
  Trophy,
  Scale,
  Building2,
  Menu,
  X,
} from "lucide-react";

const navigation = [
  { name: "The Hub", href: "/hub", icon: LayoutDashboard },
  { name: "Player Database", href: "/players", icon: Users },
  { name: "Clubs", href: "/clubs", icon: Building2 },
  { name: "Comparison", href: "/compare", icon: Scale },
  { name: "11 Builder", href: "/builder", icon: Trophy },
  { name: "Reports & Analysis", href: "/reports", icon: FileText },
  { name: "Matches", href: "/matches", icon: Calendar },
  { name: "Watchlist", href: "/watchlist", icon: Bookmark },
  { name: "Settings", href: "/settings", icon: Settings },
  { name: "Administration", href: "/admin", icon: Shield },
];

const pill =
  "flex h-[36px] items-center gap-2 border border-[var(--rule-strong)] bg-black/35 px-3 font-mono text-[12px] uppercase tracking-[0.05em] text-[#CFCFCB] hover:border-[var(--text-dim)] hover:text-[var(--text)] transition-colors";

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { currentClub, setClub, userRole, setUserRole, isPlatformAdmin, user, clubs, refreshAdminSession } = useThemeContext();
  const [showClubMenu, setShowClubMenu] = useState(false);
  const [showRoleMenu, setShowRoleMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);

  // Close the mobile menu after navigating
  useEffect(() => setShowMobileNav(false), [pathname]);

  const isActive = (href: string) => pathname === href || (href !== "/hub" && pathname.startsWith(href));
  const activeItem = navigation.find((item) => isActive(item.href)) ?? navigation[0];
  const ActiveIcon = activeItem.icon;

  const initials = (user.name || user.email || "?").slice(0, 2).toUpperCase();

  const logout = async () => {
    await fetch("/api/admin/login", { method: "DELETE" });
    await refreshAdminSession();
    window.location.href = "/login";
  };

  return (
    <header className="hero relative z-30 w-full px-4 sm:px-10">
      {/* Slow-moving smoke background (v3.4) */}
      <svg className="fx" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1600 240">
        <defs>
          <filter id="sp-smoke" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.0028 0.011" numOctaves={5} seed={7} />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.28 -0.04"
            />
          </filter>
          <radialGradient id="sp-glow1" cx="22%" cy="15%" r="55%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sp-glow2" cx="78%" cy="40%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.07" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="sp-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="65%" stopColor="#070707" stopOpacity="0" />
            <stop offset="100%" stopColor="#070707" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <g className="drift" style={{ mixBlendMode: "screen", opacity: 0.55 }}>
          <rect width="1600" height="240" filter="url(#sp-smoke)" />
        </g>
        <rect width="1600" height="240" fill="url(#sp-glow1)" />
        <rect width="1600" height="240" fill="url(#sp-glow2)" />
        <rect width="1600" height="240" fill="url(#sp-fade)" />
      </svg>

      {/* Brand row (78 px) */}
      <div className="flex items-center justify-between gap-4 h-[78px] border-b border-white/[0.09]">
        <Link href="/hub" className="flex items-center gap-4 min-w-0 group">
          <div className="h-[46px] w-[46px] shrink-0 flex items-center justify-center bg-[var(--paper)] text-[var(--ink)] font-display font-extrabold text-[30px] leading-none">
            S
          </div>
          <div className="min-w-0 leading-none">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-[28px] font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                SPONDA
              </span>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] px-1.5 py-0.5 border border-[var(--text-muted)] text-[var(--text)]">
                PRO
              </span>
            </div>
            <div className="mt-[5px] font-mono text-[11.5px] uppercase tracking-[0.06em] text-[var(--text-muted)] truncate">
              {currentClub.name}
              <span className="text-[#3A3A38] mx-1.5">|</span>
              <span>{userRole.replace("_", " ")}</span>
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2.5">
          {/* Club switcher */}
          <div className="relative">
            <button onClick={() => setShowClubMenu(!showClubMenu)} className={pill}>
              <span className="w-2 h-2 bg-[var(--paper)]" />
              <span className="hidden sm:inline">{currentClub.shortName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            </button>

            {showClubMenu && (
              <div className="absolute right-0 mt-2 w-56 border border-[var(--rule-strong)] bg-[var(--panel)] p-1 shadow-xl z-50">
                <div className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] border-b border-[var(--rule)]">
                  Switch Club Workspace
                </div>
                {[DEFAULT_THEME, ...clubs].map((club) => (
                  <button
                    key={club.id}
                    onClick={() => {
                      setClub(club);
                      setShowClubMenu(false);
                    }}
                    className="flex w-full items-center justify-between px-2.5 py-1.5 text-xs text-left text-[var(--text)] hover:bg-[var(--hi)] transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 bg-[var(--text-muted)]" />
                      <span className="truncate">{club.name}</span>
                    </div>
                    {currentClub.id === club.id && <Check className="w-3.5 h-3.5 text-[var(--text)]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Scout identity */}
          <ScoutSwitcher pillClass={pill} />

          {/* Role simulator */}
          <div className="relative hidden sm:block">
            <button
              onClick={() => setShowRoleMenu(!showRoleMenu)}
              className={pill}
              title="Simulate permissions"
            >
              <Shield className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <span>{userRole.replace("_", " ")}</span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>

            {showRoleMenu && (
              <div className="absolute right-0 mt-2 w-48 border border-[var(--rule-strong)] bg-[var(--panel)] p-1 shadow-xl z-50">
                <div className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] border-b border-[var(--rule)]">
                  User Role Guard
                </div>
                {(["chief_scout", "scout", "analyst"] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    onClick={() => {
                      setUserRole(role);
                      setShowRoleMenu(false);
                    }}
                    className="flex w-full items-center justify-between px-2.5 py-1.5 text-xs text-left capitalize text-[var(--text)] hover:bg-[var(--hi)] transition-colors"
                  >
                    <span>{role.replace("_", " ")}</span>
                    {userRole === role && <Check className="w-3.5 h-3.5 text-[var(--text)]" />}
                  </button>
                ))}
                <a
                  href={isPlatformAdmin ? "/admin" : "/login"}
                  className="mt-1 flex w-full items-center gap-1.5 border-t border-[var(--rule)] px-2.5 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--hi)]"
                >
                  <Shield className="w-3.5 h-3.5" />
                  {isPlatformAdmin ? "Administration" : "Administrator login"}
                </a>
              </div>
            )}
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className={`${pill} w-[36px] justify-center px-0`}
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 border border-[var(--rule-strong)] bg-[var(--panel)] shadow-2xl z-50">
                <div className="px-3 py-2 border-b border-[var(--rule)] font-mono text-[11.5px] font-bold uppercase tracking-[0.04em] text-[var(--text)]">
                  Notifications & Alerts
                </div>
                <p className="p-4 text-center text-[11.5px] text-[var(--text-muted)]">No notifications yet.</p>
              </div>
            )}
          </div>

          {/* Profile */}
          <div className="flex items-center gap-2.5 pl-1.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-[var(--paper)] text-[var(--ink)] font-mono text-[12px] font-bold">
              {initials}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-[14px] font-semibold text-[var(--text)] leading-tight">{user.name}</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)] leading-tight">
                {user.email || currentClub.shortName}
              </span>
            </div>
            <button
              onClick={logout}
              className={`${pill} w-[36px] justify-center px-0`}
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main nav (desktop, 62 px, Big Shoulders 20 px uppercase) */}
      <nav className="relative hidden lg:flex items-center h-[62px]">
        <div className="flex flex-1 justify-between -ml-3.5 gap-1">
          {navigation.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`font-display text-[20px] font-extrabold uppercase tracking-[0.05em] leading-none px-3.5 pt-[9px] pb-[8px] border rounded-[2px] whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                    : "text-[var(--text-muted)] border-transparent hover:border-[var(--text-dim)] hover:text-[var(--text)]"
                }`}
              >
                {item.name}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile / tablet nav */}
      <nav className="relative lg:hidden py-2">
        <div className="flex items-center gap-2">
          <div className="flex flex-1 min-w-0 items-center gap-2 bg-[var(--paper)] text-[var(--ink)] px-3.5 py-2 rounded-[2px] font-display text-[18px] font-extrabold uppercase tracking-[0.05em]">
            <ActiveIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">{activeItem.name}</span>
          </div>
          <button
            onClick={() => setShowMobileNav(!showMobileNav)}
            aria-expanded={showMobileNav}
            aria-label={showMobileNav ? "Close menu" : "Open menu"}
            className="flex shrink-0 items-center gap-1.5 border border-[var(--rule-strong)] bg-black/35 px-4 py-2 rounded-[2px] font-display text-[18px] font-extrabold uppercase tracking-[0.05em] text-[var(--text)]"
          >
            {showMobileNav ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            Menu
          </button>
        </div>

        {showMobileNav && (
          <>
            <div className="fixed inset-0 z-30 bg-black/60" onClick={() => setShowMobileNav(false)} />
            <div className="absolute inset-x-0 top-full z-40 border-b border-[var(--rule-strong)] bg-[#070707] p-3 shadow-2xl">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {navigation.map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setShowMobileNav(false)}
                      className={`flex min-h-[56px] flex-col justify-between gap-2 border p-2.5 rounded-[2px] font-display text-[16px] font-extrabold uppercase leading-tight tracking-[0.04em] transition-colors ${
                        active
                          ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]"
                          : "border-[var(--rule-strong)] bg-[var(--panel)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {item.name}
                    </Link>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </nav>
    </header>
  );
};
