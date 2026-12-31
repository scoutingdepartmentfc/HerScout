"use client";

import React, { createContext, useCallback, useContext, useState, useEffect } from "react";

export type ClubTheme = {
  id: string;
  name: string;
  shortName: string;
  badgeUrl?: string;
  clubId?: string | null;
  primaryColor: string; // HSL e.g. "217 91% 60%"
  secondaryColor: string;
  accentColor: string;
};

export const DEFAULT_THEME: ClubTheme = {
  id: "sponda-default",
  name: "SPONDA Elite Intelligence",
  shortName: "SPONDA",
  primaryColor: "217 91% 60%", // Electric scouting blue
  secondaryColor: "215 28% 17%",
  accentColor: "160 84% 39%", // Pitch emerald
};

export type UserRole = "chief_scout" | "scout" | "analyst";

export interface AuthenticatedScout {
  id: string;
  name: string;
  email: string;
  role: "admin" | "scout" | "viewer";
  clubRole?: "coach" | "analyst" | "scout" | "sporting_director" | "admin";
  clubId?: string | null;
  permissions: Record<string, boolean>;
  organizationId: string | null;
}

export interface UserContextType {
  currentClub: ClubTheme;
  setClub: (club: ClubTheme) => void;
  userRole: UserRole;
  setUserRole: (role: UserRole) => void;
  isPlatformAdmin: boolean;
  authenticatedScout: AuthenticatedScout | null;
  refreshAdminSession: () => Promise<void>;
  // Clubs with a subscription (organizations table), to view the app as each club
  clubs: ClubTheme[];
  user: {
    name: string;
    email: string;
    avatarUrl?: string;
  };
}

const ThemeContext = createContext<UserContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [currentClub, setClub] = useState<ClubTheme>(DEFAULT_THEME);
  const [userRole, setUserRole] = useState<UserRole>("chief_scout");
  // Platform admin = logged in at /login (HTTP-only session cookie checked by the server)
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [authenticatedScout, setAuthenticatedScout] = useState<AuthenticatedScout | null>(null);

  const refreshAdminSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/scout-session", { cache: "no-store" });
      const data = await res.json();
      setIsPlatformAdmin(Boolean(data.isPlatformAdmin));
      setAuthenticatedScout(data.scout || null);
      if (data.scout) {
        setUser({ name: data.scout.name || "Scout", email: data.scout.email || "" });
        setUserRole(data.scout.role === "admin" ? "chief_scout" : data.scout.role === "viewer" ? "analyst" : "scout");
      } else if (data.isPlatformAdmin) {
        setUser({ name: "Administrator", email: data.email || "" });
      } else {
        setUser({ name: "", email: "" });
      }
    } catch {
      setIsPlatformAdmin(false);
      setAuthenticatedScout(null);
    }
  }, []);

  useEffect(() => {
    refreshAdminSession();
  }, [refreshAdminSession]);

  useEffect(() => {
    if (!isPlatformAdmin) return setClubs([]);
    fetch("/api/admin/clubs")
      .then((res) => (res.ok ? res.json() : { clubs: [] }))
      .then((data) =>
        setClubs(
          (data.clubs || []).map((c: any) => ({
            id: c.id,
            name: c.name,
            shortName: c.short_name || c.name,
            clubId: c.club_id || null,
            badgeUrl: c.club_badge_url || undefined,
            primaryColor: c.primary_color || DEFAULT_THEME.primaryColor,
            secondaryColor: c.secondary_color || DEFAULT_THEME.secondaryColor,
            accentColor: c.accent_color || DEFAULT_THEME.accentColor,
          }))
        )
      )
      .catch(() => setClubs([]));
  }, [isPlatformAdmin]);

  const [user, setUser] = useState<{ name: string; email: string }>({ name: "", email: "" });
  const [clubs, setClubs] = useState<ClubTheme[]>([]);

  useEffect(() => {
    // Apply dynamic club CSS variables
    const root = document.documentElement;
    root.style.setProperty("--primary", currentClub.primaryColor);
  }, [currentClub]);

  return (
    <ThemeContext.Provider
      value={{
        currentClub,
        setClub,
        userRole,
        setUserRole,
        isPlatformAdmin,
        authenticatedScout,
        refreshAdminSession,
        clubs,
        user,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useThemeContext() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useThemeContext must be used within ThemeProvider");
  }
  return context;
}

