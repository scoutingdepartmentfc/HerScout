"use client";

import React, { useEffect, useRef, useState } from "react";
import { ScoutSwitcher, ScoutPickerInline } from "./ScoutSwitcher";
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
  FlaskConical,
  Building2,
  Menu,
  X,
  ChevronRight,
} from "lucide-react";

const navigation = [
  { name: "The Hub", href: "/hub", icon: LayoutDashboard },
  { name: "Player Database", href: "/players", icon: Users },
  { name: "Clubs", href: "/clubs", icon: Building2 },
  { name: "The Lab", href: "/lab", icon: FlaskConical },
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

  const stripRef = useRef<HTMLDivElement>(null);

  // Close the mobile menu after navigating
  useEffect(() => setShowMobileNav(false), [pathname]);

  // Mobile drawer: lock page scroll and close with Escape
  useEffect(() => {
    if (!showMobileNav) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setShowMobileNav(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [showMobileNav]);

  // Mobile section strip: keep the active section in view
  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>("[data-active='true']");
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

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
      {/* Animated monochrome stadium background + subtle smoke */}
      <div className="fx overflow-hidden" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/stadium-header.jpg" alt="" className="stadium-cam" />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(7,7,7,0.45) 0%, rgba(7,7,7,0.35) 55%, rgba(7,7,7,0.92) 100%)",
          }}
        />
        <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none" viewBox="0 0 1600 240">
          <defs>
            <filter id="sp-smoke" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.0028 0.011" numOctaves={5} seed={7} />
              <feColorMatrix
                type="matrix"
                values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.20 -0.04"
              />
            </filter>
          </defs>
          <g className="drift" style={{ mixBlendMode: "screen", opacity: 0.35 }}>
            <rect width="1600" height="240" filter="url(#sp-smoke)" />
          </g>
        </svg>
      </div>

      {/* Brand row (78 px) */}
      <div className="flex items-center justify-between gap-3 lg:gap-4 h-[60px] lg:h-[78px] border-b border-white/[0.09]">
        <Link href="/hub" className="flex items-center gap-3 lg:gap-4 min-w-0 group">
          <div className="h-[38px] w-[38px] lg:h-[46px] lg:w-[46px] shrink-0 flex items-center justify-center bg-[var(--paper)] text-[var(--ink)] font-display font-extrabold text-[25px] lg:text-[30px] leading-none">
            S
          </div>
          <div className="min-w-0 leading-none">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-[23px] lg:text-[28px] font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                SPONDA
              </span>
              <span className="font-mono text-[10px] lg:text-[11px] font-bold uppercase tracking-[0.08em] px-1 lg:px-1.5 py-0.5 border border-[var(--text-muted)] text-[var(--text)]">
                PRO
              </span>
            </div>
            <div className="mt-[4px] lg:mt-[5px] font-mono text-[10px] lg:text-[11.5px] uppercase tracking-[0.06em] text-[var(--text-muted)] truncate">
              {currentClub.name}
              <span className="text-[#3A3A38] mx-1.5">|</span>
              <span>{userRole.replace("_", " ")}</span>
            </div>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2 lg:gap-2.5">
          {/* Club switcher */}
          <div className="relative hidden lg:block">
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
          <div className="hidden lg:block">
            <ScoutSwitcher pillClass={pill} />
          </div>

          {/* Role simulator */}
          <div className="relative hidden lg:block">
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
              <div className="fixed inset-x-3 top-[60px] lg:absolute lg:inset-x-auto lg:top-auto lg:right-0 mt-2 lg:w-80 border border-[var(--rule-strong)] bg-[var(--panel)] shadow-2xl z-50">
                <div className="px-3 py-2 border-b border-[var(--rule)] font-mono text-[11.5px] font-bold uppercase tracking-[0.04em] text-[var(--text)]">
                  Notifications & Alerts
                </div>
                <p className="p-4 text-center text-[11.5px] text-[var(--text-muted)]">No notifications yet.</p>
              </div>
            )}
          </div>

          {/* Mobile / tablet: open the navigation drawer */}
          <button
            onClick={() => setShowMobileNav(true)}
            aria-expanded={showMobileNav}
            aria-label="Open menu"
            className={`${pill} lg:hidden w-[40px] h-[40px] justify-center px-0 text-[var(--text)]`}
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Profile */}
          <div className="hidden lg:flex items-center gap-2.5 pl-1.5">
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

      {/* Mobile / tablet: swipeable section strip */}
      <nav className="relative lg:hidden -mx-4 sm:-mx-10" aria-label="Sections">
        <div ref={stripRef} className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 sm:px-10 py-2.5">
          {navigation.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={active}
                className={`flex shrink-0 items-center gap-1.5 h-[34px] px-3 border rounded-[2px] font-display text-[15px] font-extrabold uppercase tracking-[0.05em] leading-none whitespace-nowrap transition-colors ${
                  active
                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                    : "bg-black/35 text-[var(--text-muted)] border-[var(--rule-strong)] active:text-[var(--text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {item.name}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile / tablet drawer (fixed, so the header's overflow can't clip it) */}
      {/* Wrapper: direct children of .hero are forced to position:relative */}
      <div className="lg:hidden">
      {showMobileNav && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-black/70 sp-fade-in" onClick={() => setShowMobileNav(false)} />
          <aside className="sp-drawer-in absolute inset-y-0 right-0 flex w-[88vw] max-w-[380px] flex-col border-l border-[var(--rule-strong)] bg-[#0A0A0A] shadow-2xl">
            {/* Drawer header: user */}
            <div className="flex items-center gap-3 border-b border-[var(--rule)] px-4 h-[64px] shrink-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-[var(--paper)] text-[var(--ink)] font-mono text-[13px] font-bold">
                {initials}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-[15px] font-semibold text-[var(--text)]">{user.name || "Signed in"}</div>
                <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">{user.email || currentClub.shortName}</div>
              </div>
              <button
                onClick={() => setShowMobileNav(false)}
                aria-label="Close menu"
                className="flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--rule-strong)] text-[var(--text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
              {/* Navigation */}
              <div className="pt-4 pb-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">Navigate</div>
              <div className="flex flex-col gap-1">
                {navigation.map((item) => {
                  const active = isActive(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setShowMobileNav(false)}
                      className={`flex h-[48px] items-center gap-3 border px-3 rounded-[2px] font-display text-[19px] font-extrabold uppercase tracking-[0.04em] leading-none transition-colors ${
                        active
                          ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]"
                          : "border-transparent text-[var(--text-muted)] active:bg-[var(--hi)] active:text-[var(--text)]"
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      <span className="flex-1 truncate">{item.name}</span>
                      <ChevronRight className={`h-4 w-4 shrink-0 ${active ? "" : "text-[var(--text-dim)]"}`} />
                    </Link>
                  );
                })}
              </div>

              {/* Club workspace */}
              <div className="mt-5 pb-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">Club workspace</div>
              <div className="flex flex-col border border-[var(--rule-strong)] rounded-[2px] divide-y divide-[var(--rule)]">
                {[DEFAULT_THEME, ...clubs].map((club) => {
                  const active = currentClub.id === club.id;
                  return (
                    <button
                      key={club.id}
                      onClick={() => setClub(club)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-3 text-left text-[14px] transition-colors ${
                        active ? "bg-[var(--hi)] text-[var(--text)] font-semibold" : "text-[var(--text-muted)] active:bg-[var(--hi)]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2 w-2 shrink-0 ${active ? "bg-[var(--paper)]" : "bg-[var(--text-dim)]"}`} />
                        <span className="truncate">{club.name}</span>
                      </span>
                      {active && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {/* Scout identity */}
              <div className="mt-5 pb-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">Viewing as scout</div>
              <ScoutPickerInline />

              {/* Role simulator */}
              <div className="mt-5 pb-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-dim)]">User role</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(["chief_scout", "scout", "analyst"] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    onClick={() => setUserRole(role)}
                    className={`h-[38px] border rounded-[2px] font-mono text-[11px] uppercase tracking-[0.04em] transition-colors ${
                      userRole === role
                        ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold"
                        : "border-[var(--rule-strong)] text-[var(--text-muted)]"
                    }`}
                  >
                    {role.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 border-t border-[var(--rule)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <button
                onClick={logout}
                className="flex h-[46px] w-full items-center justify-center gap-2 border border-[var(--rule-strong)] rounded-[2px] font-mono text-[12px] uppercase tracking-[0.06em] text-[var(--text)] active:bg-[var(--hi)]"
              >
                <LogOut className="h-4 w-4" />
                Log out
              </button>
            </div>
          </aside>
        </div>
      )}
      </div>
    </header>
  );
};
