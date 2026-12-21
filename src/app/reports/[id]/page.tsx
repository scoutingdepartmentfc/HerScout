"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useThemeContext } from "@/context/ThemeContext";
import { LoadingState, ErrorState, SuccessBanner } from "@/components/ui/StatusStates";
import { ScoutingReport } from "@/lib/reports";
import { SpondaReportEditorModal } from "@/components/scouting/SpondaReportEditorModal";
import { ReportPrint } from "@/components/scouting/ReportPrint";
import { ScoutReportDossierView } from "@/components/scouting/ScoutReportDossierView";

export default function ReportDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { currentClub, user, userRole, isPlatformAdmin } = useThemeContext();

  const [report, setReport] = useState<ScoutingReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Review feedback form
  const [reviewComment, setReviewComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState<"approved" | "in_review" | "archived">("approved");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(false);

  // Edit modal & Delete state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const reportId = params?.id as string;

  // Player data (latest season stats, match log, positions) & player's report history
  const [playerData, setPlayerData] = useState<any>(null);
  const [playerReports, setPlayerReports] = useState<ScoutingReport[]>([]);
  useEffect(() => {
    if (!report?.playerId) return;
    let cancel = false;
    fetch(`/api/players/${report.playerId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancel) setPlayerData(j); })
      .catch(() => {});
    fetch(`/api/reports?playerId=${encodeURIComponent(report.playerId)}`, {
      headers: {
        "x-user-org-id": currentClub.id,
        "x-user-id": "user-elena",
        "x-user-role": userRole,
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancel && j?.reports) setPlayerReports(j.reports); })
      .catch(() => {});
    return () => { cancel = true; };
  }, [report?.playerId, currentClub.id, userRole]);

  const fetchReport = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        headers: {
          "x-user-org-id": currentClub.id,
          "x-user-id": "user-elena",
          "x-user-role": userRole,
        },
      });
      if (!res.ok) {
        if (res.status === 403) throw new Error("Confidential Report: Access Denied for your user or club.");
        if (res.status === 404) throw new Error("Scouting Report not found.");
        throw new Error("Failed to load report");
      }
      const json = await res.json();
      setReport(json.report);
    } catch (err: any) {
      setError(err.message || "Failed to load report");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (reportId) fetchReport();
  }, [reportId, currentClub.id, userRole]);

  const handlePrintPdf = () => {
    window.print();
  };

  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this scouting report?")) return;
    setIsDeleting(true);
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
        router.push("/reports");
      } else {
        const data = await res.json();
        alert(data.error || "Failed to delete report");
      }
    } catch (e: any) {
      alert("Failed to delete report: " + e.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleReviewSubmit = async () => {
    if (!reviewComment.trim()) return;
    setSubmittingReview(true);
    try {
      const res = await fetch(`/api/reports/${reportId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-org-id": currentClub.id,
          "x-user-id": "user-elena",
          "x-user-name": user.name,
          "x-user-role": userRole,
        },
        body: JSON.stringify({
          comment: reviewComment,
          newStatus: reviewStatus,
        }),
      });
      if (res.ok) {
        setReviewComment("");
        setReviewSuccess(true);
        fetchReport();
        setTimeout(() => setReviewSuccess(false), 4000);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingReview(false);
    }
  };

  if (isLoading) return <LoadingState message="Retrieving scouting dossier..." />;
  if (error || !report) return <ErrorState title="Report Unavailable" message={error || "Not found"} onRetry={() => router.push("/reports")} />;

  const isChiefScoutOrAdmin = userRole === "chief_scout" || isPlatformAdmin;

  return (
    <>
      <ReportPrint report={report} clubName={currentClub?.name} player={playerData} />
      <div className="space-y-4 w-full print:hidden">
        {reviewSuccess && (
          <SuccessBanner
            message="Chief scout review committed and status updated."
            onDismiss={() => setReviewSuccess(false)}
          />
        )}

        <ScoutReportDossierView
          report={report}
          playerData={playerData}
          playerReports={playerReports}
          isDeleting={isDeleting}
          onEdit={() => setIsEditOpen(true)}
          onDelete={handleDelete}
          onPrint={handlePrintPdf}
        />

        {/* Review Workflow Section (Only for Chief Scout / Club Admin) */}
        {isChiefScoutOrAdmin && (
          <section className="mt-7 rounded-[3px] border border-[var(--panel-border)] bg-[var(--panel)] px-5 py-6 md:px-7 print:hidden">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-display text-[30px] font-extrabold uppercase leading-none">Chief scout review</h2>
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Status · {report.status.replace("_", " ")}</span>
            </div>
            {report.reviews.length > 0 && (
              <div className="mb-4">
                {report.reviews.map((rev) => (
                  <div key={rev.id} className="border-t border-[var(--rule)] py-3 text-[15px]">
                    <div className="flex justify-between gap-3 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                      <span>{rev.reviewerName} · {rev.reviewerRole}</span>
                      <span>{new Date(rev.timestamp).toLocaleDateString("en-GB")}</span>
                    </div>
                    <p className="mt-1">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
              <textarea
                aria-label="Review comment"
                className="min-h-[72px] w-full rounded-[2px] border border-[var(--rule-strong)] bg-transparent px-3.5 py-3 text-[15.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:border-[var(--text-muted)] focus:outline-none"
                placeholder="Feedback, revision requests or sign-off"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
              />
              <div className="flex flex-col gap-2">
                <select
                  aria-label="Review decision"
                  className="h-9 rounded-[2px] border border-[var(--rule-strong)] bg-[var(--bg)] px-3 font-mono text-[11.5px] uppercase text-[var(--text)]"
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as any)}
                >
                  <option value="approved">Approve</option>
                  <option value="in_review">Request revisions</option>
                  <option value="archived">Archive</option>
                </select>
                <button
                  type="button"
                  disabled={submittingReview}
                  onClick={handleReviewSubmit}
                  className="h-9 rounded-[2px] bg-[var(--paper)] font-mono text-[11.5px] uppercase tracking-[0.05em] text-[var(--ink)] disabled:opacity-50"
                >
                  {submittingReview ? "Saving…" : "Submit review"}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Edit Modal */}
        {report && (
          <SpondaReportEditorModal
            isOpen={isEditOpen}
            onClose={() => setIsEditOpen(false)}
            onSave={async (payload) => {
              const res = await fetch(`/api/reports/${reportId}`, {
                method: "PUT",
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
                const errData = await res.json();
                throw new Error(errData.error || "Failed to update report");
              }
              setIsEditOpen(false);
              fetchReport();
            }}
            existingReport={report}
            currentUser={{
              name: user.name,
              role: userRole,
              orgId: currentClub.id,
            }}
          />
        )}
      </div>
    </>
  );
}
