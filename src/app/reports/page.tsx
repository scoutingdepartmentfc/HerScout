"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useThemeContext } from "@/context/ThemeContext";
import { LoadingState, SuccessBanner } from "@/components/ui/StatusStates";
import { ScoutingReport } from "@/lib/reports";
import { scoreColor } from "@/lib/scorePalette";
import { SpondaReportEditorModal } from "@/components/scouting/SpondaReportEditorModal";
import { PlayerSearchModal } from "@/components/compare/PlayerSearchModal";
import { Stars } from "@/components/scouting/FullReportView";

function ReportsListContent() {
  const { currentClub, user, userRole } = useThemeContext();
  const searchParams = useSearchParams();
  const [reports, setReports] = useState<ScoutingReport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [filterType, setFilterType] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterScout, setFilterScout] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Editor & Player Selection Modal
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<ScoutingReport | null>(null);
  const [isPlayerSelectOpen, setIsPlayerSelectOpen] = useState(false);
  const [allPlayersList, setAllPlayersList] = useState<any[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [initialModalPlayer, setInitialModalPlayer] = useState<{
    id?: string;
    name?: string;
    club?: string;
    position?: string;
  } | undefined>(undefined);

  // Preload players list on mount for instant searching
  const fetchAllPlayers = async () => {
    if (allPlayersList.length > 0) return;
    setLoadingPlayers(true);
    try {
      const res = await fetch("/api/players");
      if (res.ok) {
        const json = await res.json();
        const players = json.players || json.data || (Array.isArray(json) ? json : []);
        setAllPlayersList(players);
      }
    } catch (e) {
      console.error("Error loading players for report selector:", e);
    } finally {
      setLoadingPlayers(false);
    }
  };

  useEffect(() => {
    fetchAllPlayers();
  }, []);

  const handleStartNewReport = () => {
    setEditingReport(null);
    fetchAllPlayers();
    setIsPlayerSelectOpen(true);
  };

  const handleEditReport = (report: ScoutingReport) => {
    setEditingReport(report);
    setInitialModalPlayer({
      id: report.playerId,
      name: report.playerName,
      club: report.playerClub,
      position: report.primaryPosition,
    });
    setIsEditorOpen(true);
  };

  const handleDeleteReport = async (reportId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this scouting report?")) return;
    setDeletingId(reportId);
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        method: "DELETE",
        headers: {
          "x-user-org-id": currentClub.id,
          "x-user-id": "user-elena",
          "x-user-role": userRole,
        },
      });
      if (res.ok) {
        setReports((prev) => prev.filter((r) => r.id !== reportId));
      } else {
        const json = await res.json();
        alert(json.error || "Failed to delete report");
      }
    } catch (err: any) {
      alert("Failed to delete report: " + err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const handlePlayerChosen = (player: any) => {
    setInitialModalPlayer({
      id: player.id,
      name: player.matchName || player.match_name || player.name,
      club: player.teamName || player.teams?.name || "",
      position: player.position || player.primary_position || "",
    });
    setIsPlayerSelectOpen(false);
    setIsEditorOpen(true);
  };

  const handleCustomPlayerCreated = (custom: { name: string; club?: string; position?: string }) => {
    setInitialModalPlayer({
      id: `custom-${Date.now()}`,
      name: custom.name,
      club: custom.club || "",
      position: custom.position || "",
    });
    setIsPlayerSelectOpen(false);
    setIsEditorOpen(true);
  };

  // Open editor if query param has ?newReport=1
  useEffect(() => {
    if (searchParams) {
      const isNew = searchParams.get("newReport") === "1";
      const pName = searchParams.get("playerName");
      const pId = searchParams.get("playerId");
      const pClub = searchParams.get("playerClub");
      const pPos = searchParams.get("primaryPosition");
      const pSearch = searchParams.get("player");

      if (pSearch) {
        setSearchQuery(pSearch);
      }

      if (isNew) {
        setInitialModalPlayer({
          id: pId || undefined,
          name: pName || undefined,
          club: pClub || undefined,
          position: pPos || undefined,
        });
        setIsEditorOpen(true);
      }
    }
  }, [searchParams]);

  const loadReports = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        headers: {
          "x-user-org-id": currentClub.id,
          "x-user-id": "user-elena",
          "x-user-role": userRole,
        },
      });
      if (!res.ok) throw new Error("Failed to fetch scouting reports");
      const json = await res.json();
      setReports(json.reports || []);
    } catch (err: any) {
      setError(err.message || "Failed to load reports");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [currentClub.id, userRole]);

  const handleCreateOrUpdateReport = async (payload: any) => {
    try {
      const isEditing = !!editingReport;
      const url = isEditing ? `/api/reports/${editingReport.id}` : "/api/reports";
      const method = isEditing ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "x-user-org-id": currentClub.id,
          "x-user-id": "user-elena",
          "x-user-name": user.name,
          "x-user-role": userRole,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save report");
      }

      setIsEditorOpen(false);
      setEditingReport(null);
      setSaveSuccess(true);
      loadReports();
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: any) {
      console.error("Save report error:", err);
      throw err;
    }
  };

  // Group reports by Scout (Scout dossier accumulation)
  const scoutStats = React.useMemo(() => {
    const map = new Map<string, { scoutName: string; total: number; approved: number; latestDate: string }>();
    reports.forEach((r) => {
      const name = r.scoutName || r.authorName || "Unknown Scout";
      const existing = map.get(name) || {
        scoutName: name,
        total: 0,
        approved: 0,
        latestDate: r.observationDate || r.createdAt.slice(0, 10),
      };
      existing.total += 1;
      if (r.status === "approved") existing.approved += 1;
      if ((r.observationDate || r.createdAt) > existing.latestDate) {
        existing.latestDate = r.observationDate || r.createdAt.slice(0, 10);
      }
      map.set(name, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [reports]);

  const filtered = reports.filter((r) => {
    const scout = r.scoutName || r.authorName;
    const matchesSearch =
      r.playerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.authorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (r.scoutName && r.scoutName.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (r.competition || "").toLowerCase().includes(searchQuery.toLowerCase());
    const isM = r.reportType === "match" || r.reportType === "match_observation";
    const matchesType = filterType === "all" || (filterType === "match" ? isM : filterType === "full_scouting" ? !isM : r.reportType === filterType);
    const matchesStatus = filterStatus === "all" || r.status === filterStatus;
    const matchesScout = filterScout === "all" || scout === filterScout;
    return matchesSearch && matchesType && matchesStatus && matchesScout;
  });

  const isMatchType = (r: ScoutingReport) => r.reportType === "match" || r.reportType === "match_observation";
  const fmtDate = (v?: string) => (v ? new Date(v).toLocaleDateString("en-GB") : "—");
  const statusLabel = (r: ScoutingReport) =>
    isMatchType(r) ? (r.status === "draft" ? "Draft" : "Published") : r.status === "draft" ? "Draft" : r.status === "in_review" ? "In review" : r.status === "archived" ? "Archived" : "Approved";
  const cols = "grid grid-cols-[minmax(0,1.3fr)_150px_minmax(0,1.3fr)_120px_110px_120px_190px_150px] gap-3.5";
  const chip = (on: boolean) =>
    `inline-flex items-center whitespace-nowrap rounded-[2px] border px-3 py-[7px] font-mono text-[11.5px] uppercase tracking-[0.05em] transition-colors ${
      on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
    }`;
  const pills = [
    { k: "all", label: `All · ${reports.length}`, active: filterType === "all" && filterStatus === "all", go: () => { setFilterType("all"); setFilterStatus("all"); } },
    { k: "full", label: `Full scouting · ${reports.filter((r) => !isMatchType(r)).length}`, active: filterType === "full_scouting" && filterStatus === "all", go: () => { setFilterType("full_scouting"); setFilterStatus("all"); } },
    { k: "match", label: `Match · ${reports.filter(isMatchType).length}`, active: filterType === "match" && filterStatus === "all", go: () => { setFilterType("match"); setFilterStatus("all"); } },
    { k: "drafts", label: `Drafts · ${reports.filter((r) => r.status === "draft").length}`, active: filterStatus === "draft", go: () => { setFilterType("all"); setFilterStatus("draft"); } },
  ];
  const shown = filtered;

  return (
    <div className="w-full">
      <div className="mb-[18px] mt-2 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-[40px] font-extrabold uppercase leading-none">Reports</h1>
        <div className="flex flex-wrap items-center gap-2">
          {pills.map((p) => (
            <button key={p.k} type="button" onClick={p.go} className={chip(p.active)}>{p.label}</button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          placeholder="Search player, scout or competition"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="h-9 w-[320px] max-w-full rounded-[2px] border border-[var(--rule-strong)] bg-transparent px-3 text-[14px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--text-muted)] focus:outline-none"
        />
        <select
          aria-label="Scout"
          value={filterScout}
          onChange={(e) => setFilterScout(e.target.value)}
          className="h-9 rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-3 font-mono text-[11.5px] uppercase text-[var(--text)] focus:outline-none"
        >
          <option value="all">All scouts</option>
          {scoutStats.map((s) => (
            <option key={s.scoutName} value={s.scoutName}>{s.scoutName} · {s.total}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleStartNewReport}
          className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-[var(--paper)] bg-[var(--paper)] px-3.5 font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--ink)]"
        >
          + New full report
        </button>
      </div>

      {saveSuccess && (
        <div className="mb-3">
          <SuccessBanner message="Report saved." onDismiss={() => setSaveSuccess(false)} />
        </div>
      )}

      <div className="overflow-x-auto rounded-[3px] border border-[var(--panel-border)] bg-[var(--panel)] px-[22px] py-1.5">
        <div className="min-w-[1180px]">
          <div className={`${cols} py-3 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]`}>
            <span>Player</span><span>Type</span><span>Context</span><span>Date</span><span>Scout</span><span>Rating</span><span>Decision / status</span><span />
          </div>
          {isLoading ? (
            <div className="border-t border-[var(--rule)] py-10 text-center font-mono text-[11.5px] uppercase text-[var(--text-muted)]">Loading reports…</div>
          ) : error ? (
            <div className="border-t border-[var(--rule)] py-10 text-center text-[15px]">
              {error} · <button type="button" onClick={loadReports} className="underline">Retry</button>
            </div>
          ) : shown.length === 0 ? (
            <div className="border-t border-[var(--rule)] py-10 text-center text-[15px] text-[var(--text-muted)]">No reports match these filters.</div>
          ) : (
            shown.map((rep) => {
              const isMatch = isMatchType(rep);
              const href = isMatch && rep.matchId ? `/matches/${encodeURIComponent(rep.matchId)}/report?view=summary` : `/reports/${rep.id}`;
              const decision = !isMatch ? rep.spondaData?.scoutDecision : null;
              return (
                <div key={rep.id} className={`${cols} items-center border-t border-[var(--rule)] py-3.5`}>
                  <div className="min-w-0">
                    {rep.playerId ? (
                      <Link href={`/players/${rep.playerId}`} className="block truncate text-[16px] font-semibold hover:underline">{rep.playerName}</Link>
                    ) : (
                      <div className="truncate text-[16px] font-semibold">{rep.playerName}</div>
                    )}
                    <div className="mt-[3px] truncate font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">{rep.playerClub || "—"}</div>
                  </div>
                  <span>
                    <span className={`inline-flex rounded-[2px] border px-3 py-[7px] font-mono text-[11.5px] uppercase tracking-[0.05em] ${isMatch ? "border-[var(--rule-strong)] text-[var(--text-muted)]" : "border-[var(--text)] text-[var(--text)]"}`}>
                      {isMatch ? "Match" : "Full scouting"}
                    </span>
                  </span>
                  <span className="truncate text-[15px]" title={rep.matchFixture || rep.competition}>
                    {isMatch ? rep.matchFixture || rep.competition || "—" : "Full player dossier"}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">{fmtDate(isMatch ? rep.observationDate : rep.createdAt)}</span>
                  <span className="truncate text-[14.5px]">{rep.scoutName || rep.authorName}</span>
                  <span>
                    {isMatch ? (
                      rep.overallRating != null ? (
                        <><b className="font-num text-[22px] font-medium" style={{ color: scoreColor(rep.overallRating, 10) }}>{Number(rep.overallRating.toFixed(1))}</b> <span className="font-mono text-[11px] text-[var(--text-muted)]">/10</span></>
                      ) : <span className="text-[var(--text-dim)]">—</span>
                    ) : rep.spondaData?.ratingStars != null ? (
                      <Stars value={rep.spondaData.ratingStars} size={15} />
                    ) : <span className="text-[var(--text-dim)]">—</span>}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {decision && <span className={chip(true)}>{decision}</span>}
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">{statusLabel(rep)}</span>
                  </span>
                  <span className="flex items-center justify-end gap-1.5">
                    {!isMatch && (
                      <>
                        <button type="button" onClick={() => handleEditReport(rep)} title="Edit report" aria-label="Edit report" className="h-9 w-8 font-mono text-[13px] text-[var(--text-muted)] hover:text-[var(--text)]">✎</button>
                        <button type="button" onClick={(e) => handleDeleteReport(rep.id, e)} disabled={deletingId === rep.id} title="Delete report" aria-label="Delete report" className="h-9 w-8 font-mono text-[15px] text-[var(--text-muted)] hover:text-[#D21F12] disabled:opacity-40">×</button>
                      </>
                    )}
                    <Link href={href} className="inline-flex h-9 items-center rounded-[2px] border border-[var(--rule-strong)] px-3.5 font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--text)] hover:border-[var(--text-muted)]">View</Link>
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Player Selection Modal before opening Editor (with Create Custom Player support) */}
      <PlayerSearchModal
        isOpen={isPlayerSelectOpen}
        onClose={() => setIsPlayerSelectOpen(false)}
        onSelectPlayer={handlePlayerChosen}
        allPlayers={allPlayersList}
        alreadySelectedIds={[]}
        allowCreateCustom={true}
        onCreateCustomPlayer={handleCustomPlayerCreated}
      />

      {/* Structured SPONDA Report Editor Modal */}
      <SpondaReportEditorModal
        isOpen={isEditorOpen}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingReport(null);
        }}
        onSave={handleCreateOrUpdateReport}
        allPlayers={allPlayersList}
        onChangePlayer={() => {
          setIsEditorOpen(false);
          setIsPlayerSelectOpen(true);
        }}
        initialPlayer={initialModalPlayer}
        existingReport={editingReport || undefined}
        currentUser={{
          name: user.name,
          role: userRole,
          orgId: currentClub.id,
        }}
      />
    </div>
  );
}

export default function ReportsListPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading scouting reports..." />}>
      <ReportsListContent />
    </Suspense>
  );
}
