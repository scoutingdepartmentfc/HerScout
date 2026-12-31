"use client";

import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input, Select } from "@/components/ui/Input";
import { useThemeContext, DEFAULT_THEME, ClubTheme } from "@/context/ThemeContext";
import { isColorContrastAccessible } from "@/lib/tenancy";
import {
  Building2,
  Palette,
  Users,
  Shield,
  Save,
  RotateCcw,
  Upload,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { SuccessBanner } from "@/components/ui/StatusStates";
import { ScaleColorsEditor } from "@/components/settings/ScaleColorsEditor";
import { WatchlistStatusesEditor } from "@/components/settings/WatchlistStatusesEditor";
import { RatingWeightsManager } from "@/components/admin/RatingWeightsManager";

export default function SettingsPage() {
  const { currentClub, setClub, userRole, isPlatformAdmin, clubs } = useThemeContext();
  const [clubName, setClubName] = useState(currentClub.name);
  const [shortName, setShortName] = useState(currentClub.shortName);
  const [timezone, setTimezone] = useState("Europe/London");
  const [primaryColor, setPrimaryColor] = useState(currentClub.primaryColor);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [contrastWarning, setContrastWarning] = useState(false);
  const [freeTextLang, setFreeTextLang] = useState<"original" | "en" | "es">("original");
  const [spondaPicksOn, setSpondaPicksOn] = useState(true);

  useEffect(() => {
    fetch("/api/user/prefs?key=free_text_lang")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.value?.lang) setFreeTextLang(d.value.lang);
      })
      .catch(() => {});
    fetch("/api/user/prefs?key=sponda_picks_enabled")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.value?.enabled === "boolean") setSpondaPicksOn(d.value.enabled);
      })
      .catch(() => {});
  }, []);

  const isClubAdmin = userRole === "chief_scout" || isPlatformAdmin;

  const handleColorChange = (newColor: string) => {
    setPrimaryColor(newColor);
    const accessible = isColorContrastAccessible(newColor);
    setContrastWarning(!accessible);
  };

  const handleSave = () => {
    const updatedTheme: ClubTheme = {
      ...currentClub,
      name: clubName,
      shortName: shortName,
      primaryColor: primaryColor,
    };
    setClub(updatedTheme);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 4000);
  };

  const handleResetToDefault = () => {
    setClub(DEFAULT_THEME);
    setClubName(DEFAULT_THEME.name);
    setShortName(DEFAULT_THEME.shortName);
    setPrimaryColor(DEFAULT_THEME.primaryColor);
    setContrastWarning(false);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 4000);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header & Entitlements Badge */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Configure tenant branding, colors, members, and isolation policies for <strong className="text-white">{currentClub.name}</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetToDefault}
            leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
          >
            Reset to SPONDA Default
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={!isClubAdmin}
            leftIcon={<Save className="w-3.5 h-3.5" />}
          >
            Save Changes
          </Button>
        </div>
      </div>

      {savedSuccess && (
        <SuccessBanner
          message="Workspace branding and configuration saved successfully."
          onDismiss={() => setSavedSuccess(false)}
        />
      )}

      {contrastWarning && (
        <div className="p-3 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span>
            <strong>Accessibility Warning:</strong> The selected primary color has lower contrast against the dark background. A lightness of 40% or higher is recommended for WCAG AA compliance.
          </span>
        </div>
      )}

      {/* v3.7 §5f: appearance and watchlist statuses, per organisation */}
      <ScaleColorsEditor canEdit={isClubAdmin} />
      <WatchlistStatusesEditor canEdit={isClubAdmin} />

      {/* Club Identity & Crest */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <CardTitle>Club Identity & Crest</CardTitle>
          </div>
          <CardDescription>
            Official naming and crest displayed on private reports and scout exports.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-3">
              <div>
                <label className="text-xs font-medium text-foreground block mb-1">
                  Official Club Name
                </label>
                <Input
                  value={clubName}
                  onChange={(e) => setClubName(e.target.value)}
                  disabled={!isClubAdmin}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-foreground block mb-1">
                    Display Code / Short Name
                  </label>
                  <Input
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    disabled={!isClubAdmin}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-foreground block mb-1">
                    Preferred Timezone
                  </label>
                  <Select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    disabled={!isClubAdmin}
                  >
                    <option value="Europe/London">Europe/London (GMT/BST)</option>
                    <option value="Europe/Madrid">Europe/Madrid (CET/CEST)</option>
                    <option value="Europe/Paris">Europe/Paris (CET/CEST)</option>
                    <option value="America/New_York">America/New_York (EST/EDT)</option>
                  </Select>
                </div>
              </div>
            </div>

            {/* Logo Upload Box */}
            <div className="flex flex-col items-center justify-center border border-dashed border-border/80 rounded-lg p-4 bg-navy-950/40 text-center">
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center font-bold text-lg mb-2 border"
                style={{
                  backgroundColor: `hsl(${primaryColor} / 0.15)`,
                  borderColor: `hsl(${primaryColor} / 0.4)`,
                  color: `hsl(${primaryColor})`,
                }}
              >
                {shortName.slice(0, 2).toUpperCase()}
              </div>
              <span className="text-xs font-medium text-white">Club Crest / Badge</span>
              <p className="text-[10px] text-muted-foreground mt-0.5">PNG, WEBP up to 2MB</p>
              <Button variant="outline" size="xs" className="mt-2" leftIcon={<Upload className="w-3 h-3" />}>
                Upload Logo
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Dynamic Palette & Theme Customization */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-primary" />
            <CardTitle>Branding & Color Theme</CardTitle>
          </div>
          <CardDescription>
            Configure your club&apos;s custom palette without affecting other tenants on SPONDA.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-xs font-medium text-foreground block mb-2">
              Subscribed Clubs
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[DEFAULT_THEME, ...clubs].map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setClub(c);
                    setClubName(c.name);
                    setShortName(c.shortName);
                    handleColorChange(c.primaryColor);
                  }}
                  className={`p-3 rounded-lg border text-left transition-all flex flex-col justify-between ${
                    currentClub.id === c.id
                      ? "border-primary bg-primary/10 shadow-sm"
                      : "border-border bg-card/60 hover:border-white/20"
                  }`}
                >
                  <div
                    className="w-4 h-4 rounded-full mb-2"
                    style={{ backgroundColor: `hsl(${c.primaryColor})` }}
                  />
                  <div className="text-xs font-semibold text-white truncate">{c.shortName}</div>
                  <div className="text-[10px] text-muted-foreground truncate">{c.name}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-border/40">
            <label className="text-xs font-medium text-foreground block mb-1">
              Custom Primary Accent (HSL String)
            </label>
            <div className="flex items-center gap-3">
              <Input
                value={primaryColor}
                onChange={(e) => handleColorChange(e.target.value)}
                placeholder="e.g. 217 91% 60%"
                className="max-w-xs font-mono text-xs"
                disabled={!isClubAdmin}
              />
              <div
                className="w-8 h-8 rounded-md border border-white/20 flex-shrink-0"
                style={{ backgroundColor: `hsl(${primaryColor})` }}
              />
              <span className="text-[11px] text-muted-foreground">
                Applied to badges, active nav indicators, and report accents.
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Staff Members & Seat Entitlements */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <CardTitle>Club Members & Seat Allocation</CardTitle>
            </div>
          </div>
          <CardDescription>
            Multi-tenant permission assignment. Only assigned members can view private reports and watchlists.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            No club members yet. Members are added when each club gets its own logins.
          </p>
        </CardContent>
      </Card>

      {/* Language & Sponda Picks Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Language &amp; Sponda Picks</CardTitle>
          <CardDescription>
            Choose how free-text scouting notes are displayed (original text is never overwritten) and enable/disable Sponda picks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-white">Show free text in</div>
              <div className="text-xs text-muted-foreground">Reports, watchlist notes, requests and My Club meetings</div>
            </div>
            <div className="flex gap-1">
              {(
                [
                  ["original", "Original"],
                  ["en", "English"],
                  ["es", "Español"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setFreeTextLang(id);
                    fetch("/api/user/prefs", {
                      method: "PUT",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ key: "free_text_lang", value: { lang: id } }),
                    }).catch(() => {});
                  }}
                  className={`px-3 py-1 border font-mono text-xs uppercase cursor-pointer ${
                    freeTextLang === id
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
            <div>
              <div className="text-sm font-medium text-white">Sponda picks</div>
              <div className="text-xs text-muted-foreground">Show smart shortcut suggestions in Insights and The Hub</div>
            </div>
            <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
              <input
                type="checkbox"
                checked={spondaPicksOn}
                onChange={(e) => {
                  const next = e.target.checked;
                  setSpondaPicksOn(next);
                  fetch("/api/user/prefs", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ key: "sponda_picks_enabled", value: { enabled: next } }),
                  }).catch(() => {});
                }}
              />
              {spondaPicksOn ? "Enabled" : "Disabled"}
            </label>
          </div>
        </CardContent>
      </Card>

      {/* RATING_SPEC: "Try for me only" rating weights and metric display order */}
      <div id="rating-weights">
        <RatingWeightsManager />
      </div>
    </div>
  );
}
