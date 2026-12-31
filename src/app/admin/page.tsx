"use client";

import React from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useThemeContext } from "@/context/ThemeContext";
import { useRouter } from "next/navigation";
import { ShieldAlert, LogOut } from "lucide-react";
import { ClubsManager } from "@/components/admin/ClubsManager";
import { RatingPillarsManager } from "@/components/admin/RatingPillarsManager";
import { OptaRankingsImport } from "@/components/admin/OptaRankingsImport";
import { TagLibraryManager } from "@/components/admin/TagLibraryManager";
import { SoccerdonnaLeagues } from "@/components/admin/SoccerdonnaLeagues";
import { WyscoutManualImport } from "@/components/admin/WyscoutManualImport";
import { BargainSettingsCard } from "@/components/admin/BargainSettingsCard";
import { DataChecksCard } from "@/components/admin/DataChecksCard";
import { RatingWeightsManager } from "@/components/admin/RatingWeightsManager";
import { UsersManager } from "@/components/admin/UsersManager";

export default function AdminPage() {
  const router = useRouter();
  const { refreshAdminSession } = useThemeContext();

  const logout = async () => {
    await fetch("/api/admin/login", { method: "DELETE" });
    await refreshAdminSession();
    router.replace("/login");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-lg border border-primary/30 bg-primary/5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center text-primary">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
              <h1 className="page-title">Administration</h1>
              <p className="page-subtitle">
              Manage subscribed clubs, the leagues each one has, and the leagues the data pipeline downloads.
              </p>
            </div>
          </div>
        </div>
        <Button variant="outline" size="sm" leftIcon={<LogOut className="w-3.5 h-3.5" />} onClick={logout}>
          Log out
        </Button>
      </div>

      {/* Scouts & individual user access control */}
      <UsersManager />

      {/* Clubs with a subscription and their contracted leagues */}
      <ClubsManager />
      <RatingPillarsManager />

      {/* Opta Power Rankings CSV import */}
      <OptaRankingsImport />

      {/* Club Tag Library (custom tags, weaknesses, profiles) */}
      <TagLibraryManager />

      {/* Players: Soccerdonna & Opta leagues to download */}
      <SoccerdonnaLeagues />

      {/* Manual league import from local Wyscout Excel */}
      <WyscoutManualImport />

      {/* Rating weights per position (RATING_SPEC, mockup 14a) */}
      <div id="rating-weights">
        <RatingWeightsManager canEditOfficial />
      </div>

      {/* Data checks behind the scores (SPEC_SCORING_V2 §3.2, mockup 28b) */}
      <DataChecksCard />

      {/* Thresholds of the BARGAIN tag (SPEC_AGENCIES_VALUE §2.4) */}
      <BargainSettingsCard />

    </div>
  );
}

