"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useThemeContext } from "@/context/ThemeContext";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { LoadingState, ErrorState, SuccessBanner } from "@/components/ui/StatusStates";
import { ScoutingReport } from "@/lib/reports";
import { Shield, CheckCircle2 } from "lucide-react";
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
          <Card className="print:hidden">
            <CardHeader className="py-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                <CardTitle className="text-sm">Chief Scout Review &amp; Approval Workflow</CardTitle>
              </div>
              <CardDescription>
                Review this dossier, provide formal feedback, or advance status to Approved.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {report.reviews.length > 0 && (
                <div className="p-3 rounded-md bg-secondary/30 border border-border/60 space-y-2 mb-3">
                  <span className="text-[11px] font-semibold text-white block">Previous Reviews:</span>
                  {report.reviews.map((rev) => (
                    <div key={rev.id} className="text-xs border-l-2 border-primary pl-2 py-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{rev.reviewerName} ({rev.reviewerRole})</span>
                        <span className="text-[10px] text-muted-foreground">{new Date(rev.timestamp).toLocaleDateString()}</span>
                      </div>
                      <p className="text-muted-foreground mt-0.5">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3">
                  <textarea
                    className="w-full h-16 rounded-md border border-input bg-navy-900/80 p-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    placeholder="Provide feedback, revision requests, or sign-off commentary..."
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <select
                    className="w-full h-9 rounded-md border border-input bg-navy-900/80 px-2 text-xs text-foreground"
                    value={reviewStatus}
                    onChange={(e) => setReviewStatus(e.target.value as any)}
                  >
                    <option value="approved">Mark as Approved</option>
                    <option value="in_review">Request Revisions</option>
                    <option value="archived">Archive Dossier</option>
                  </select>
                  <Button
                    size="sm"
                    className="w-full"
                    isLoading={submittingReview}
                    onClick={handleReviewSubmit}
                    leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  >
                    Submit Review
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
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
