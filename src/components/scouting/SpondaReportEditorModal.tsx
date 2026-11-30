"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import {
  ClubTierId,
  PILLAR_BLOCKS_TO_SCORE,
  PILLAR_WEIGHTS_BY_POSITION,
  PillarEntry,
  PillarName,
  PositionCode,
  SPONDA_CLUB_TIERS,
  SPONDA_DEVELOPMENT_POTENTIAL,
  SPONDA_PILLARS,
  SPONDA_POSITIONAL_PROFILES,
  SPONDA_POSITIONS,
  SPONDA_REPUTATION,
  SPONDA_ROLES,
  SPONDA_SCOUTING_STATUS,
  SPONDA_SCOUT_DECISION,
  SPONDA_SPECIALITIES,
  SPONDA_TEC_TAC_TAGS,
  SPONDA_TRANSFER_RISK,
  SPONDA_TRANSFER_RISK_REASONS,
  SPONDA_TYPE_OF_PLAYER,
  SPONDA_WEAKNESS_GROUPS,
  SpondaReportData,
  VideoEntry,
  computeDataPillarsFromMetricas,
  computeScoutScore,
  normalizePositionCode,
} from "@/lib/spondaReportOptions";
import { scoreColor, SCORE_ON_TEXT } from "@/lib/scorePalette";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  Sparkles,
  Star,
  Upload,
  Video,
  X,
} from "lucide-react";

interface SpondaReportEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (reportPayload: any) => Promise<void>;
  onChangePlayer?: () => void;
  allPlayers?: any[];
  initialPlayer?: {
    id?: string;
    name?: string;
    club?: string;
    position?: string;
  };
  existingReport?: any;
  currentUser: {
    name: string;
    role: string;
    orgId: string;
  };
}

interface TagLibraryItem {
  id: string;
  kind: "tag" | "weakness" | "profile";
  category: string;
  label: string;
  active: boolean;
}

const PITCH_NODES: { id: string; code: PositionCode; label: string; x: number; y: number }[] = [
  { id: "ST", code: "CF", label: "Centre-Forward", x: 50, y: 14 },
  { id: "LW", code: "WIN", label: "Left Winger", x: 20, y: 24 },
  { id: "RW", code: "WIN", label: "Right Winger", x: 80, y: 24 },
  { id: "CAM", code: "OMF", label: "Attacking Midfielder", x: 50, y: 36 },
  { id: "CM", code: "MF", label: "Central Midfielder", x: 50, y: 52 },
  { id: "CDM", code: "DMF", label: "Defensive Midfielder", x: 50, y: 66 },
  { id: "LB", code: "RB/LB", label: "Left-Back", x: 16, y: 76 },
  { id: "LCB", code: "CB", label: "Left Centre-Back", x: 38, y: 79 },
  { id: "RCB", code: "CB", label: "Right Centre-Back", x: 62, y: 79 },
  { id: "RB", code: "RB/LB", label: "Right-Back", x: 84, y: 76 },
  { id: "GK", code: "GK", label: "Goalkeeper", x: 50, y: 92 },
];

const STEPS = [
  { id: 1, title: "Player & Rating" },
  { id: 2, title: "Scoring" },
  { id: 3, title: "Profile & Club Tier" },
  { id: 4, title: "Tags & Weaknesses" },
  { id: 5, title: "Decision & Notes" },
] as const;

export const SpondaReportEditorModal: React.FC<SpondaReportEditorProps> = ({
  isOpen,
  onClose,
  onSave,
  allPlayers = [],
  initialPlayer,
  existingReport,
  currentUser,
}) => {
  const [step, setStep] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [pitchMode, setPitchMode] = useState<"best" | "secondary">("best");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autosavedAt, setAutosavedAt] = useState<string | null>(null);

  // Player identity
  const [playerId, setPlayerId] = useState(initialPlayer?.id || "");
  const [playerName, setPlayerName] = useState(initialPlayer?.name || "");
  const [playerClub, setPlayerClub] = useState(initialPlayer?.club || "");
  const [showPlayerSwitcher, setShowPlayerSwitcher] = useState(false);
  const [playerSearch, setPlayerSearch] = useState("");

  // AUTO player data (match reports summary + Opta data pillars)
  const [autoSummary, setAutoSummary] = useState<{
    matches: number;
    minutes: number;
    avgRating: number | null;
    recentMatches: any[];
    dataPillars: Record<PillarName, number | null>;
  }>({
    matches: 0,
    minutes: 0,
    avgRating: null,
    recentMatches: [],
    dataPillars: { Technique: null, "Game Vision": null, "Decision Making": null, Pace: null, Strength: null },
  });

  // Tag Library (custom items from Supabase)
  const [tagLibrary, setTagLibrary] = useState<TagLibraryItem[]>([]);

  // Step 1: Verdict & Rating
  const [ratingStars, setRatingStars] = useState<number>(3.5);
  const [ratingPotentialStars, setRatingPotentialStars] = useState<number>(4.0);
  const [bestPosition, setBestPosition] = useState<PositionCode>(
    normalizePositionCode(initialPlayer?.position)
  );
  const [secondaryPositions, setSecondaryPositions] = useState<PositionCode[]>([]);
  const [role, setRole] = useState<string>("");
  const [reputation, setReputation] = useState<string>("");
  const [reputationPotential, setReputationPotential] = useState<string>("");
  const [developmentPotential, setDevelopmentPotential] = useState<string>("");
  const [scoutingStatus, setScoutingStatus] = useState<string>("Monitoring");

  // Step 2: 5 Pillars (1-10, default 5)
  const [pillarValues, setPillarValues] = useState<Record<PillarName, number>>({
    Technique: 5,
    "Game Vision": 5,
    "Decision Making": 5,
    Pace: 5,
    Strength: 5,
  });
  const [pillarComments, setPillarComments] = useState<Record<PillarName, string>>({
    Technique: "",
    "Game Vision": "",
    "Decision Making": "",
    Pace: "",
    Strength: "",
  });
  const [consistencyNotes, setConsistencyNotes] = useState<Record<PillarName, string>>({
    Technique: "",
    "Game Vision": "",
    "Decision Making": "",
    Pace: "",
    Strength: "",
  });

  // Step 3: Profile & Club Tier
  const [positionalProfiles, setPositionalProfiles] = useState<string[]>([]);
  const [newProfileInput, setNewProfileInput] = useState("");
  const [typeOfPlayer, setTypeOfPlayer] = useState<string>("");
  const [tierNow, setTierNow] = useState<ClubTierId | "">("");
  const [tierAlso, setTierAlso] = useState<ClubTierId[]>([]);
  const [tierPotential, setTierPotential] = useState<ClubTierId | "">("");

  // Step 4: Tags, Weaknesses, Specialities
  const [tagSearch, setTagSearch] = useState("");
  const [activeTagCat, setActiveTagCat] = useState<string>("01 On the ball");
  const [tagLevels, setTagLevels] = useState<Record<string, 1 | 2 | 3>>({});
  const [weaknessLevels, setWeaknessLevels] = useState<Record<string, 1 | 2 | 3>>({});
  const [specialities, setSpecialities] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [newWeaknessInput, setNewWeaknessInput] = useState("");
  const [newWeaknessCat, setNewWeaknessCat] = useState("Technical");

  // Step 5: Decision, Risk, Pros/Cons, Notes & Video
  const [scoutDecision, setScoutDecision] = useState<string>("");
  const [transferRisk, setTransferRisk] = useState<string>("");
  const [transferRiskReasons, setTransferRiskReasons] = useState<string[]>([]);
  const [transferRiskOther, setTransferRiskOther] = useState("");
  const [prosList, setProsList] = useState<string[]>([]);
  const [consList, setConsList] = useState<string[]>([]);
  const [proDraft, setProDraft] = useState("");
  const [conDraft, setConDraft] = useState("");
  const [scoutOpinion, setScoutOpinion] = useState("");
  const [videos, setVideos] = useState<VideoEntry[]>([]);
  const [videoLinkInput, setVideoLinkInput] = useState("");

  const canEditScoutingStatus =
    currentUser.role === "sporting_director" || currentUser.role === "chief_scout";

  // Load Tag Library
  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/tag-library", { headers: { "x-user-org-id": currentUser.orgId } })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => setTagLibrary((j.items || []).filter((it: TagLibraryItem) => it.active !== false)))
      .catch(() => {});
  }, [isOpen, currentUser.orgId]);

  // Sync existingReport or initialPlayer
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    if (existingReport) {
      setPlayerId(existingReport.playerId || "");
      setPlayerName(existingReport.playerName || "");
      setPlayerClub(existingReport.playerClub || "");
      const sp: SpondaReportData = existingReport.spondaData || {};
      setRatingStars(sp.ratingStars ?? (existingReport.overallRating ? existingReport.overallRating / 2 : 3.5));
      setRatingPotentialStars(sp.ratingPotentialStars ?? Math.min(5, (sp.ratingStars ?? 3.5) + 0.5));
      setBestPosition(normalizePositionCode(sp.bestPosition?.[0] || existingReport.primaryPosition));
      setSecondaryPositions(
        (sp.secondaryPositions || []).map((p) => normalizePositionCode(p)).slice(0, 3)
      );
      setRole(sp.role || "");
      setReputation(sp.reputation || "");
      setReputationPotential(sp.reputationPotential || "");
      setDevelopmentPotential(sp.developmentPotential || "");
      setScoutingStatus(sp.scoutingStatus || "Monitoring");

      if (Array.isArray(sp.pillars)) {
        const pv: any = { Technique: 5, "Game Vision": 5, "Decision Making": 5, Pace: 5, Strength: 5 };
        const pc: any = { Technique: "", "Game Vision": "", "Decision Making": "", Pace: "", Strength: "" };
        const cn: any = { Technique: "", "Game Vision": "", "Decision Making": "", Pace: "", Strength: "" };
        for (const entry of sp.pillars) {
          if (entry.pillar) {
            pv[entry.pillar] = entry.value ?? 5;
            pc[entry.pillar] = entry.comment || "";
            cn[entry.pillar] = entry.consistencyNote || "";
          }
        }
        setPillarValues(pv);
        setPillarComments(pc);
        setConsistencyNotes(cn);
      }

      setPositionalProfiles(
        sp.positionalProfiles?.length
          ? sp.positionalProfiles
          : sp.positionalProfile
          ? [sp.positionalProfile]
          : []
      );
      setTypeOfPlayer(sp.typeOfPlayer || "");
      setTierNow((sp.tierNow as ClubTierId) || "");
      setTierAlso((sp.tierAlso as ClubTierId[]) || []);
      setTierPotential((sp.tierPotential as ClubTierId) || "");

      const tLevels: Record<string, 1 | 2 | 3> = { ...(sp.tagLevels || {}) };
      if (!Object.keys(tLevels).length && Array.isArray(sp.tecTacTags)) {
        for (const t of sp.tecTacTags) tLevels[t] = 1;
      }
      setTagLevels(tLevels);

      const wLevels: Record<string, 1 | 2 | 3> = { ...(sp.weaknessLevels || {}) };
      if (!Object.keys(wLevels).length && Array.isArray(sp.debilities)) {
        for (const d of sp.debilities) wLevels[d] = 1;
      }
      setWeaknessLevels(wLevels);

      setSpecialities(sp.specialities || []);
      setScoutDecision(sp.scoutDecision || "");
      setTransferRisk(sp.transferRisk || "");
      setTransferRiskReasons(sp.transferRiskReasons || []);
      setTransferRiskOther(sp.transferRiskOther || "");
      setProsList(
        sp.prosList?.length
          ? sp.prosList
          : sp.pros
          ? sp.pros.split(/\n|•/).map((s) => s.trim()).filter(Boolean)
          : []
      );
      setConsList(
        sp.consList?.length
          ? sp.consList
          : sp.cons
          ? sp.cons.split(/\n|•/).map((s) => s.trim()).filter(Boolean)
          : []
      );
      setScoutOpinion(sp.scoutOpinion || existingReport.freeTextNotes || "");
      setVideos(
        sp.videos?.length
          ? sp.videos
          : sp.videoUrl
          ? [{ url: sp.videoUrl, title: "Main video", isMain: true, kind: "link" }]
          : []
      );
    } else if (initialPlayer) {
      setPlayerId(initialPlayer.id || "");
      setPlayerName(initialPlayer.name || "");
      setPlayerClub(initialPlayer.club || "");
      setBestPosition(normalizePositionCode(initialPlayer.position));
    }
  }, [isOpen, existingReport, initialPlayer]);

  // Load AUTO player match reports & Opta data pillars
  useEffect(() => {
    if (!isOpen || !playerId || playerId.startsWith("custom-")) return;
    fetch(`/api/players/${playerId}`, { headers: { "x-user-org-id": currentUser.orgId } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        const logs: any[] = j.matchLog || [];
        const rated = logs.filter((m) => m.rating != null);
        const avg = rated.length
          ? rated.reduce((acc, m) => acc + Number(m.rating), 0) / rated.length
          : null;
        const mins = logs.reduce((acc, m) => acc + (Number(m.minutes) || 0), 0);
        setAutoSummary({
          matches: logs.length,
          minutes: mins,
          avgRating: avg,
          recentMatches: logs.slice(0, 3),
          dataPillars: computeDataPillarsFromMetricas(j.metricas),
        });
      })
      .catch(() => {});
  }, [isOpen, playerId, currentUser.orgId]);

  // LocalStorage autosave (draft recovery)
  useEffect(() => {
    if (!isOpen || !playerId) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          `herscout_draft_${playerId}`,
          JSON.stringify({
            ratingStars,
            ratingPotentialStars,
            bestPosition,
            secondaryPositions,
            role,
            pillarValues,
            positionalProfiles,
            tierNow,
            tierAlso,
            tierPotential,
            tagLevels,
            weaknessLevels,
            scoutDecision,
            prosList,
            consList,
            scoutOpinion,
          })
        );
        setAutosavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
      } catch {}
    }, 800);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    playerId,
    ratingStars,
    ratingPotentialStars,
    bestPosition,
    secondaryPositions,
    role,
    pillarValues,
    positionalProfiles,
    tierNow,
    tierAlso,
    tierPotential,
    tagLevels,
    weaknessLevels,
    scoutDecision,
    prosList,
    consList,
    scoutOpinion,
  ]);

  // Computed Scout Score & Data Score
  const pillarEntries: PillarEntry[] = useMemo(() => {
    return SPONDA_PILLARS.map((pillar) => ({
      pillar,
      value: pillarValues[pillar],
      score: PILLAR_BLOCKS_TO_SCORE[pillarValues[pillar]] ?? 62,
      dataScore: autoSummary.dataPillars[pillar],
      comment: pillarComments[pillar] || undefined,
      consistencyNote: consistencyNotes[pillar] || undefined,
    }));
  }, [pillarValues, autoSummary.dataPillars, pillarComments, consistencyNotes]);

  const scoutScore = useMemo(
    () => computeScoutScore(pillarEntries, bestPosition),
    [pillarEntries, bestPosition]
  );

  const dataScore = useMemo(() => {
    const weights = PILLAR_WEIGHTS_BY_POSITION[bestPosition] || PILLAR_WEIGHTS_BY_POSITION.MF;
    let sum = 0;
    let wSum = 0;
    for (const p of SPONDA_PILLARS) {
      const ds = autoSummary.dataPillars[p];
      if (ds != null) {
        sum += ds * (weights[p] ?? 20);
        wSum += weights[p] ?? 20;
      }
    }
    return wSum > 0 ? Math.round(sum / wSum) : null;
  }, [autoSummary.dataPillars, bestPosition]);

  // Validation & progress
  const missingItems = useMemo(() => {
    const miss: string[] = [];
    if (!playerName.trim()) miss.push("Player");
    if (!ratingStars) miss.push("Rating now");
    if (!ratingPotentialStars) miss.push("Potential");
    if (!tierNow) miss.push("Club Tier NOW");
    if (Object.keys(tagLevels).length < 3) miss.push(`≥ 3 tags (${Object.keys(tagLevels).length}/3)`);
    if (!scoutDecision) miss.push("Decision");
    for (const p of SPONDA_PILLARS) {
      const ds = autoSummary.dataPillars[p];
      const sc = PILLAR_BLOCKS_TO_SCORE[pillarValues[p]] ?? 62;
      if (ds != null && Math.abs(sc - ds) > 15 && !consistencyNotes[p]?.trim()) {
        miss.push(`${p} consistency note (|Δ| > 15)`);
      }
    }
    return miss;
  }, [playerName, ratingStars, ratingPotentialStars, tierNow, tagLevels, scoutDecision, autoSummary.dataPillars, pillarValues, consistencyNotes]);

  const progressPct = useMemo(() => {
    let done = 0;
    const total = 7;
    if (playerName.trim()) done++;
    if (ratingStars > 0 && ratingPotentialStars > 0) done++;
    if (role) done++;
    if (tierNow) done++;
    if (Object.keys(tagLevels).length >= 3) done++;
    if (scoutDecision) done++;
    if (prosList.length > 0 || scoutOpinion.trim()) done++;
    return Math.round((done / total) * 100);
  }, [playerName, ratingStars, ratingPotentialStars, role, tierNow, tagLevels, scoutDecision, prosList, scoutOpinion]);

  // Tag categories (GK tab only shown when bestPosition === "GK")
  const visibleTagCategories = useMemo(() => {
    const customTags = tagLibrary.filter((t) => t.kind === "tag");
    return SPONDA_TEC_TAC_TAGS.filter((cat) => !cat.gkOnly || bestPosition === "GK").map((cat) => {
      const extra = customTags.filter((c) => c.category === cat.category).map((c) => c.label);
      return {
        ...cat,
        tags: Array.from(new Set([...cat.tags, ...extra])),
      };
    });
  }, [bestPosition, tagLibrary]);

  useEffect(() => {
    if (bestPosition !== "GK" && activeTagCat === "GK") {
      setActiveTagCat("01 On the ball");
    }
  }, [bestPosition, activeTagCat]);

  const filteredPositionalProfiles = useMemo(() => {
    const base = SPONDA_POSITIONAL_PROFILES[bestPosition] || [];
    const custom = tagLibrary
      .filter((t) => t.kind === "profile" && t.category === bestPosition)
      .map((t) => t.label);
    return Array.from(new Set([...base, ...custom]));
  }, [bestPosition, tagLibrary]);

  const groupedWeaknesses = useMemo(() => {
    const custom = tagLibrary.filter((t) => t.kind === "weakness");
    return SPONDA_WEAKNESS_GROUPS.map((g) => ({
      ...g,
      items: Array.from(
        new Set([...g.items, ...custom.filter((c) => c.category === g.category).map((c) => c.label)])
      ),
    }));
  }, [tagLibrary]);

  const cycleTagLevel = (tag: string) => {
    setTagLevels((prev) => {
      const cur = prev[tag];
      const next = { ...prev };
      if (!cur) next[tag] = 1;
      else if (cur === 1) next[tag] = 2;
      else if (cur === 2) next[tag] = 3;
      else delete next[tag];
      return next;
    });
  };

  const cycleWeaknessLevel = (w: string) => {
    setWeaknessLevels((prev) => {
      const cur = prev[w];
      const next = { ...prev };
      if (!cur) next[w] = 1;
      else if (cur === 1) next[w] = 2;
      else if (cur === 2) next[w] = 3;
      else delete next[w];
      return next;
    });
  };

  const handleAddToLibrary = async (kind: "tag" | "weakness" | "profile", category: string, label: string) => {
    if (!label.trim()) return;
    try {
      const res = await fetch("/api/tag-library", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-user-org-id": currentUser.orgId },
        body: JSON.stringify({ kind, category, label: label.trim() }),
      });
      if (res.ok) {
        const j = await res.json();
        if (j.item) setTagLibrary((prev) => [...prev, j.item]);
      }
    } catch {}
  };

  const handlePitchClick = (code: PositionCode) => {
    if (bestPosition === code) return;
    setSecondaryPositions((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 3) return [...prev.slice(1), code];
      return [...prev, code];
    });
  };

  const handleSubmit = async (publishStatus: "draft" | "approved") => {
    if (publishStatus === "approved" && missingItems.length > 0) {
      alert(`Please complete required fields before publishing:\n• ${missingItems.join("\n• ")}`);
      return;
    }

    setIsSubmitting(true);
    try {
      const mainVideo = videos.find((v) => v.isMain)?.url || videos[0]?.url || "";
      const spondaPayload: SpondaReportData = {
        scoutName: currentUser.name || "Scout",
        ratingStars,
        ratingPotentialStars,
        bestPosition: [bestPosition],
        secondaryPositions,
        role,
        reputation,
        reputationPotential,
        developmentPotential,
        scoutingStatus,
        typeOfPlayer,
        positionalProfile: positionalProfiles[0] || "",
        positionalProfiles,
        pillars: pillarEntries,
        scoutScore,
        dataScore,
        tecTacTags: Object.keys(tagLevels),
        tagLevels,
        debilities: Object.keys(weaknessLevels),
        weaknessLevels,
        transferRisk,
        transferRiskReasons,
        transferRiskOther: transferRiskReasons.includes("Other") ? transferRiskOther : undefined,
        scoutDecision: scoutDecision || "To Monitor",
        specialities,
        clubsStatus: tierNow
          ? `${tierNow} · ${SPONDA_CLUB_TIERS.find((t) => t.id === tierNow)?.name || ""}`
          : "",
        tierNow: (tierNow as ClubTierId) || undefined,
        tierAlso,
        tierPotential: (tierPotential as ClubTierId) || undefined,
        prosList,
        consList,
        pros: prosList.join("\n"),
        cons: consList.join("\n"),
        scoutOpinion,
        videoUrl: mainVideo,
        videos,
      };

      const payload = {
        organizationId: currentUser.orgId,
        reportType: "full_scouting",
        status: publishStatus,
        visibility: "club_private",
        playerId: playerId || `custom-${Date.now()}`,
        playerName,
        playerClub,
        primaryPosition: bestPosition,
        matchFixture: "Full Player Dossier",
        competition: "Database Evaluation",
        observationDate: new Date().toISOString().slice(0, 10),
        tacticalContext: `${role} • ${positionalProfiles.join(", ")} (${tierNow})`,
        scoutName: currentUser.name || "Scout",
        ratings: {
          technical: pillarValues.Technique,
          tactical: Math.round((pillarValues["Game Vision"] + pillarValues["Decision Making"]) / 2),
          physical: Math.round((pillarValues.Pace + pillarValues.Strength) / 2),
          psychological: null,
        },
        strengths: prosList.length ? prosList : specialities,
        weaknesses: consList.length ? consList : Object.keys(weaknessLevels),
        recommendation:
          scoutDecision === "To Sign"
            ? "sign_tier_a"
            : scoutDecision === "To Decline"
            ? "pass"
            : "monitor_tier_b",
        freeTextNotes: scoutOpinion || prosList.join(" · "),
        spondaData: spondaPayload,
      };

      await onSave(payload);
      onClose();
    } catch (err: any) {
      alert("Failed to save report: " + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderStarPicker = (value: number, onChange: (v: number) => void, accentColor: string) => {
    const steps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    return (
      <div className="flex items-center gap-1 flex-wrap">
        {steps.map((v) => {
          const active = v <= value;
          const isHalf = v % 1 !== 0;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onChange(v)}
              className={`px-2 py-1.5 rounded-[6px] border text-xs font-bold transition-all flex items-center gap-0.5 ${
                v === value
                  ? "border-white text-[#0a0a14] scale-105"
                  : active
                  ? "border-white/20 text-white"
                  : "border-[#1c2a45] bg-[#0b1426] text-[#5a6884] hover:text-white"
              }`}
              style={
                v === value
                  ? { backgroundColor: accentColor }
                  : active
                  ? { backgroundColor: `${accentColor}30` }
                  : undefined
              }
            >
              {!isHalf && <Star className="w-3.5 h-3.5 fill-current" />}
              <span>{v.toFixed(1)}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const chipCls = (active: boolean, activeColor = "#5b8cff") =>
    `px-2.5 py-1.5 rounded-[7px] border text-xs font-semibold transition-all cursor-pointer ${
      active
        ? "text-white shadow-sm"
        : "border-[#1c2a45] bg-[#0b1426] text-[#c8d3e6] hover:border-white/30"
    }`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={existingReport ? `Edit Report · ${playerName}` : `New Full Report · ${playerName || "Select Player"}`}
      description={autosavedAt ? `Autosaved ${autosavedAt} · Full report` : "Full Scout Report · 5 steps"}
      size="screen"
      fullscreen={isFullscreen}
      headerActions={
        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="rounded p-1.5 text-muted-foreground hover:bg-white/10 hover:text-white transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <div className="text-[11px] text-[#8796b3] truncate max-w-[360px]">
            {missingItems.length > 0 ? (
              <span>
                <strong className="text-[#F4C35E]">Missing:</strong> {missingItems.slice(0, 3).join(" · ")}
                {missingItems.length > 3 ? ` (+${missingItems.length - 3})` : ""}
              </span>
            ) : (
              <span className="text-[#6BE88F] font-semibold">✓ Ready to publish</span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {step > 1 && (
              <Button variant="outline" size="sm" onClick={() => setStep((s) => s - 1)} leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}>
                Back
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => handleSubmit("draft")} isLoading={isSubmitting}>
              Save draft
            </Button>
            {step < 5 ? (
              <Button size="sm" onClick={() => setStep((s) => s + 1)} rightIcon={<ChevronRight className="w-3.5 h-3.5" />}>
                Next
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => handleSubmit("approved")}
                isLoading={isSubmitting}
                leftIcon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Publish report
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Top Progress + Compact Player Chip */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45]">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="px-2.5 py-1 rounded-full bg-[#3B6FF5]/20 border border-[#3B6FF5]/40 text-white font-bold">
              {playerName || "No player"} {playerClub ? `· ${playerClub}` : ""}
            </span>
            {allPlayers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPlayerSwitcher((v) => !v)}
                className="text-[11px] font-semibold text-[#5b8cff] hover:underline inline-flex items-center gap-0.5"
              >
                change <ChevronDown className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[#8796b3]">
              Completed <strong className="text-[#6BE88F]">{progressPct}%</strong>
            </span>
            <div className="w-36 h-2 rounded-full bg-[#1a2640] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progressPct}%`,
                  background: "linear-gradient(90deg, #55B862, #6BE88F)",
                }}
              />
            </div>
          </div>
        </div>

        {/* Inline Player Switcher */}
        {showPlayerSwitcher && (
          <div className="p-3 rounded-[10px] bg-[#070d1a] border border-[#3B6FF5]/50 space-y-2">
            <input
              type="text"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Search player..."
              className="w-full px-3 py-1.5 rounded bg-[#0b1426] border border-[#1c2a45] text-white text-xs"
            />
            <div className="max-h-36 overflow-y-auto divide-y divide-white/5">
              {allPlayers
                .filter((p) => (p.matchName || p.name || "").toLowerCase().includes(playerSearch.toLowerCase()))
                .slice(0, 15)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPlayerId(p.id);
                      setPlayerName(p.matchName || p.name);
                      setPlayerClub(p.teamName || "");
                      setBestPosition(normalizePositionCode(p.position || p.primary_position));
                      setShowPlayerSwitcher(false);
                    }}
                    className="w-full text-left px-2 py-1.5 hover:bg-white/5 flex justify-between text-xs text-white"
                  >
                    <span className="font-semibold">{p.matchName || p.name}</span>
                    <span className="text-[#8796b3]">{p.teamName}</span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* 5-Step Bar */}
        <div className="grid grid-cols-5 gap-1.5">
          {STEPS.map((s) => {
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`py-2 px-2 rounded-[8px] border text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all ${
                  active
                    ? "bg-[#3B6FF5] border-[#5b8cff] text-white"
                    : done
                    ? "bg-[#34d399]/15 border-[#34d399]/40 text-[#6BE88F]"
                    : "bg-[#0b1426] border-[#1c2a45] text-[#8796b3] hover:text-white"
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-black/30 flex items-center justify-center text-[10px]">
                  {s.id}
                </span>
                <span className="truncate hidden sm:inline">{s.title}</span>
              </button>
            );
          })}
        </div>

        {/* STEP 1: PLAYER & RATING */}
        {step === 1 && (
          <div className="space-y-4">
            {/* Read-only AUTO Match Reports block */}
            <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#5b8cff]">
                  AUTO · Match History &amp; Context
                </span>
                <span className="text-[11px] text-[#8796b3]">
                  {autoSummary.matches} matches · {autoSummary.minutes}&apos; · Avg{" "}
                  <strong className="text-white">
                    {autoSummary.avgRating != null ? autoSummary.avgRating.toFixed(2) : "—"}
                  </strong>
                </span>
              </div>
              {autoSummary.recentMatches.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {autoSummary.recentMatches.map((m: any) => (
                    <span
                      key={m.matchId}
                      className="px-2 py-1 rounded bg-[#070d1a] border border-[#1c2a45] text-[10.5px] text-[#c8d3e6]"
                    >
                      {m.isHome ? "vs" : "@"} {m.opponent?.name || "Opponent"} ({m.minutes ?? 0}&apos;) ·{" "}
                      <strong className="text-[#6BE88F]">{m.rating != null ? Number(m.rating).toFixed(1) : "—"}</strong>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Overall Rating Now & Potential */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#F4C35E]">
                  Overall Rating · Now ({ratingStars.toFixed(1)}★)
                </div>
                {renderStarPicker(ratingStars, setRatingStars, "#F4C35E")}
              </div>
              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#9D94FF]">
                  Potential Rating ({ratingPotentialStars.toFixed(1)}★)
                </div>
                {renderStarPicker(ratingPotentialStars, setRatingPotentialStars, "#9D94FF")}
              </div>
            </div>

            {/* Best & Secondary Positions + Interactive Filter-Style Pitch */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] flex flex-col md:flex-row gap-5 items-center md:items-start">
              <div className="w-full max-w-[260px] shrink-0 space-y-2">
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPitchMode("best")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${
                      pitchMode === "best"
                        ? "bg-[#F4C35E]/20 border-[#F4C35E] text-[#F4C35E]"
                        : "bg-[#070d1a] border-[#1c2a45] text-[#8796b3] hover:text-white"
                    }`}
                  >
                    Best ({bestPosition})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPitchMode("secondary")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${
                      pitchMode === "secondary"
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                        : "bg-[#070d1a] border-[#1c2a45] text-[#8796b3] hover:text-white"
                    }`}
                  >
                    Secondary ({secondaryPositions.length}/3)
                  </button>
                </div>

                <div className="relative w-full aspect-[3/4] max-h-[340px] mx-auto rounded-xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/60 via-emerald-900/35 to-emerald-950/60 overflow-hidden select-none">
                  <svg viewBox="0 0 300 400" className="absolute inset-0 w-full h-full pointer-events-none opacity-35">
                    <rect x="12" y="12" width="276" height="376" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                    <line x1="12" y1="200" x2="288" y2="200" stroke="#6ee7b7" strokeWidth="1.5" />
                    <circle cx="150" cy="200" r="38" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                    <circle cx="150" cy="200" r="2.5" fill="#6ee7b7" />
                    <rect x="70" y="12" width="160" height="58" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                    <rect x="108" y="12" width="84" height="22" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                    <rect x="70" y="330" width="160" height="58" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                    <rect x="108" y="366" width="84" height="22" fill="none" stroke="#6ee7b7" strokeWidth="1.5" />
                  </svg>

                  {PITCH_NODES.map((n) => {
                    const isBest = bestPosition === n.code;
                    const isSec = !isBest && secondaryPositions.includes(n.code);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        title={`${n.label} (${n.code})`}
                        onClick={() => {
                          if (pitchMode === "best") {
                            setBestPosition(n.code);
                            setSecondaryPositions((prev) => prev.filter((c) => c !== n.code));
                          } else {
                            handlePitchClick(n.code);
                          }
                        }}
                        style={{ left: `${n.x}%`, top: `${n.y}%` }}
                        className={`-translate-x-1/2 -translate-y-1/2 absolute w-9 h-9 rounded-full border-2 font-bold text-[10px] flex items-center justify-center transition-all ${
                          isBest
                            ? "bg-[#F4C35E] text-[#0a0f1c] border-white shadow-[0_0_16px_rgba(244,195,94,0.8)] scale-110 z-10"
                            : isSec
                            ? "bg-emerald-500 text-[#0a0f1c] border-white shadow-[0_0_14px_rgba(16,185,129,0.7)] scale-105"
                            : "bg-[#070d1a]/85 text-slate-200 border-emerald-400/40 hover:border-emerald-300 hover:scale-105"
                        }`}
                      >
                        {n.id}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex-1 space-y-3 w-full">
                <div>
                  <div className="text-[11px] font-bold text-[#8796b3] uppercase mb-1.5">
                    Best Position (amber)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SPONDA_POSITIONS.map((pos) => (
                      <button
                        key={pos.code}
                        type="button"
                        onClick={() => {
                          setBestPosition(pos.code);
                          setSecondaryPositions((prev) => prev.filter((c) => c !== pos.code));
                        }}
                        className={chipCls(bestPosition === pos.code)}
                        style={bestPosition === pos.code ? { background: "#F4C35E25", borderColor: "#F4C35E", color: "#F4C35E" } : undefined}
                      >
                        {pos.code} · {pos.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-[#8796b3] uppercase mb-1.5">
                    Secondary Positions (green, max 3)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SPONDA_POSITIONS.filter((pos) => pos.code !== bestPosition).map((pos) => {
                      const active = secondaryPositions.includes(pos.code);
                      return (
                        <button
                          key={pos.code}
                          type="button"
                          onClick={() => handlePitchClick(pos.code)}
                          className={chipCls(active)}
                          style={active ? { background: "#6BE88F22", borderColor: "#6BE88F", color: "#6BE88F" } : undefined}
                        >
                          {pos.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Role, Reputation, Development Potential, Scouting Status (all chips!) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="text-[11px] font-bold text-[#8796b3] uppercase">Squad Role</div>
                <div className="flex flex-wrap gap-1.5">
                  {SPONDA_ROLES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={chipCls(role === r)}
                      style={role === r ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="text-[11px] font-bold text-[#8796b3] uppercase">Development Potential</div>
                <div className="flex flex-wrap gap-1.5">
                  {SPONDA_DEVELOPMENT_POTENTIAL.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDevelopmentPotential(d)}
                      className={chipCls(developmentPotential === d)}
                      style={developmentPotential === d ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="text-[11px] font-bold text-[#8796b3] uppercase">Reputation · Now → Potential</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SPONDA_REPUTATION.map((rep) => (
                    <button
                      key={`now-${rep}`}
                      type="button"
                      onClick={() => setReputation(rep)}
                      className={chipCls(reputation === rep)}
                      style={reputation === rep ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      Now: {rep}
                    </button>
                  ))}
                  <span className="text-[#8796b3] mx-1">→</span>
                  {SPONDA_REPUTATION.map((rep) => (
                    <button
                      key={`pot-${rep}`}
                      type="button"
                      onClick={() => setReputationPotential(rep)}
                      className={chipCls(reputationPotential === rep)}
                      style={reputationPotential === rep ? { background: "#9D94FF25", borderColor: "#9D94FF", color: "#cfcaff" } : undefined}
                    >
                      Pot: {rep}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#8796b3] uppercase">Scouting Status</span>
                  {!canEditScoutingStatus && (
                    <span className="text-[10px] text-[#8796b3] inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Sporting Director only
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SPONDA_SCOUTING_STATUS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!canEditScoutingStatus}
                      onClick={() => setScoutingStatus(st)}
                      className={`${chipCls(scoutingStatus === st)} ${!canEditScoutingStatus ? "opacity-60 cursor-not-allowed" : ""}`}
                      style={scoutingStatus === st ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: SCORING BY PILLAR */}
        {step === 2 && (
          <div className="space-y-3">
            {SPONDA_PILLARS.map((pillar) => {
              const val = pillarValues[pillar];
              const sc = PILLAR_BLOCKS_TO_SCORE[val] ?? 62;
              const col = scoreColor(sc, 100);
              const weight = (PILLAR_WEIGHTS_BY_POSITION[bestPosition] || PILLAR_WEIGHTS_BY_POSITION.MF)[pillar];
              const dataVal = autoSummary.dataPillars[pillar];
              const delta = dataVal != null ? sc - dataVal : null;
              const needsNote = delta != null && Math.abs(delta) > 15;

              return (
                <div key={pillar} className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong className="text-xs uppercase tracking-wider text-white">{pillar}</strong>
                    <span className="text-[10.5px] text-[#8796b3]">weight {weight}%</span>
                    {dataVal != null && (
                      <span
                        className={`text-[10.5px] font-semibold px-2 py-0.5 rounded border ${
                          needsNote
                            ? "bg-[#F05252]/15 border-[#F05252]/50 text-[#F05252]"
                            : "bg-[#6BE88F]/15 border-[#6BE88F]/40 text-[#6BE88F]"
                        }`}
                      >
                        Data {dataVal} · {needsNote ? `⚠ Δ ${delta > 0 ? `+${delta}` : delta}` : `✓ Δ ${delta}`}
                      </span>
                    )}
                    <div className="ml-auto flex items-center gap-2">
                      <span className="font-mono font-extrabold text-sm" style={{ color: col }}>
                        {val}<span className="text-[10px] text-[#8796b3]">/10</span>
                      </span>
                      <span className="text-[#8796b3]">→</span>
                      <span
                        className="font-extrabold text-sm px-2 py-0.5 rounded-[5px]"
                        style={{ backgroundColor: col, color: SCORE_ON_TEXT }}
                      >
                        {sc}
                      </span>
                    </div>
                  </div>

                  {/* 10-block clickable bar */}
                  <div className="grid grid-cols-10 gap-1">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const filled = n <= val;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setPillarValues((prev) => ({ ...prev, [pillar]: n }))}
                          className={`h-6 rounded-[4px] font-bold text-[10px] transition-all ${n % 2 === 0 ? "mr-0.5" : ""}`}
                          style={{
                            backgroundColor: filled ? col : "#1a2640",
                            color: filled ? SCORE_ON_TEXT : "#5a6884",
                          }}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={pillarComments[pillar]}
                      onChange={(e) => setPillarComments((prev) => ({ ...prev, [pillar]: e.target.value }))}
                      placeholder={`Optional ${pillar.toLowerCase()} note...`}
                      className="px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-[11px]"
                    />
                    {needsNote && (
                      <input
                        type="text"
                        value={consistencyNotes[pillar]}
                        onChange={(e) => setConsistencyNotes((prev) => ({ ...prev, [pillar]: e.target.value }))}
                        placeholder={`Required: explain Δ > 15 vs Opta data...`}
                        className="px-2.5 py-1.5 rounded bg-[#F05252]/10 border border-[#F05252] text-white text-[11px]"
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {/* Live Scout Score Summary */}
            <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#3B6FF5]/40 flex flex-wrap items-center gap-4">
              <span className="font-bold uppercase tracking-wider text-[#e6edf7]">
                Scout Score ({bestPosition} weights)
              </span>
              <span
                className="text-xl font-extrabold px-3 py-1 rounded-[6px]"
                style={{ backgroundColor: scoreColor(scoutScore, 100), color: SCORE_ON_TEXT }}
              >
                {scoutScore}
              </span>
              {dataScore != null && (
                <span className="text-xs text-[#8796b3]">
                  Data score: <strong className="text-white">{dataScore}</strong> ·{" "}
                  {Math.abs(scoutScore - dataScore) <= 15 ? (
                    <span className="text-[#6BE88F]">✓ Consistent</span>
                  ) : (
                    <span className="text-[#F05252]">⚠ Divergence ({scoutScore - dataScore})</span>
                  )}
                </span>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: PROFILE & CLUB TIER */}
        {step === 3 && (
          <div className="space-y-4">
            {/* Positional Profile (multi-select filtered by bestPosition) */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                  Positional Profile (multi-select · filtered by {bestPosition})
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {filteredPositionalProfiles.map((prof) => {
                  const active = positionalProfiles.includes(prof);
                  return (
                    <button
                      key={prof}
                      type="button"
                      onClick={() =>
                        setPositionalProfiles((prev) =>
                          prev.includes(prof) ? prev.filter((x) => x !== prof) : [...prev, prof]
                        )
                      }
                      className={chipCls(active)}
                      style={active ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      {active ? "✓ " : ""}{prof}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newProfileInput}
                  onChange={(e) => setNewProfileInput(e.target.value)}
                  placeholder={`＋ New ${bestPosition} profile...`}
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!newProfileInput.trim()) return;
                    const label = newProfileInput.trim();
                    handleAddToLibrary("profile", bestPosition, label);
                    setPositionalProfiles((prev) => Array.from(new Set([...prev, label])));
                    setNewProfileInput("");
                  }}
                >
                  Add
                </Button>
              </div>
            </div>

            {/* Type of Player */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                Type of Player
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SPONDA_TYPE_OF_PLAYER.map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setTypeOfPlayer(tp)}
                    className={chipCls(typeOfPlayer === tp)}
                    style={typeOfPlayer === tp ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                  >
                    {tp}
                  </button>
                ))}
              </div>
            </div>

            {/* Club Tier Grid: Level NOW (single), Can also play (multi), Potential 2 yrs (single) */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                Suitable for · Club Tier (T1–T7)
              </div>

              {(
                [
                  {
                    label: "Level NOW (required, single)",
                    color: "#7166F2",
                    isActive: (id: ClubTierId) => tierNow === id,
                    onClick: (id: ClubTierId) => setTierNow(id),
                  },
                  {
                    label: "Can also play (multi)",
                    color: "#6BE88F",
                    isActive: (id: ClubTierId) => tierAlso.includes(id),
                    onClick: (id: ClubTierId) =>
                      setTierAlso((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
                  },
                  {
                    label: "Potential 2 yrs (single)",
                    color: "#9D94FF",
                    isActive: (id: ClubTierId) => tierPotential === id,
                    onClick: (id: ClubTierId) => setTierPotential(tierPotential === id ? "" : id),
                  },
                ] as const
              ).map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="text-[11px] font-semibold" style={{ color: row.color }}>
                    {row.label}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                    {SPONDA_CLUB_TIERS.map((t) => {
                      const active = row.isActive(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => row.onClick(t.id)}
                          title={t.examples}
                          className="p-2 rounded-[6px] border text-left transition-all"
                          style={{
                            borderColor: active ? row.color : "#1c2a45",
                            backgroundColor: active ? `${row.color}25` : "#070d1a",
                            color: active ? "#ffffff" : "#8796b3",
                          }}
                        >
                          <div className="font-extrabold text-xs">{t.id}</div>
                          <div className="text-[10px] truncate">{t.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 4: TAGS, WEAKNESSES & SPECIALITIES */}
        {step === 4 && (
          <div className="space-y-4">
            {/* Search + Category Tabs + Selected Count */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8796b3]" />
                  <input
                    type="text"
                    value={tagSearch}
                    onChange={(e) => setTagSearch(e.target.value)}
                    placeholder="Search tag..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-[7px] bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                  />
                </div>
                <span className="px-2.5 py-1 rounded bg-[#3B6FF5]/20 border border-[#3B6FF5]/40 text-[#5b8cff] font-bold">
                  Selected ({Object.keys(tagLevels).length})
                </span>
              </div>

              {/* Category Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {visibleTagCategories.map((cat) => {
                  const count = cat.tags.filter((t) => tagLevels[t]).length;
                  const active = activeTagCat === cat.category;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => setActiveTagCat(cat.category)}
                      className={`px-2.5 py-1 rounded-[5px] border text-[11px] font-semibold transition-colors ${
                        active ? "bg-[#16223a] border-[#5b8cff] text-white" : "bg-[#070d1a] border-[#1c2a45] text-[#8796b3]"
                      }`}
                    >
                      {cat.category} {count > 0 && <span className="ml-1 text-[#6BE88F]">({count})</span>}
                    </button>
                  );
                })}
              </div>

              {/* Tags Grid (click cycles 1 -> 2 -> 3 -> off; right-click marks weakness) */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  tagSearch.trim()
                    ? visibleTagCategories.flatMap((c) => c.tags)
                    : visibleTagCategories.find((c) => c.category === activeTagCat)?.tags || []
                )
                  .filter((t) => !tagSearch.trim() || t.toLowerCase().includes(tagSearch.toLowerCase()))
                  .map((tag) => {
                    const lvl = tagLevels[tag];
                    const isWeak = !!weaknessLevels[tag];
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => cycleTagLevel(tag)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          cycleWeaknessLevel(tag);
                        }}
                        className="px-2.5 py-1.5 rounded-[6px] border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all"
                        style={
                          isWeak
                            ? { background: "#F0525218", borderColor: "#F0525266", color: "#ffb3b3" }
                            : lvl === 3
                            ? { background: "#7166F225", borderColor: "#7166F2", color: "#cfcaff" }
                            : lvl
                            ? { background: "#6BE88F18", borderColor: "#6BE88F66", color: "#b8f5ca" }
                            : { background: "#070d1a", borderColor: "#1c2a45", color: "#c8d3e6" }
                        }
                      >
                        <span>{tag}</span>
                        {lvl && (
                          <span className="font-mono text-[10px]">
                            {"▮".repeat(lvl)}{"▯".repeat(3 - lvl)}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder={`＋ Create tag in ${activeTagCat}...`}
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!newTagInput.trim()) return;
                    const lbl = newTagInput.trim();
                    handleAddToLibrary("tag", activeTagCat, lbl);
                    setTagLevels((prev) => ({ ...prev, [lbl]: 1 }));
                    setNewTagInput("");
                  }}
                >
                  ＋ Create tag
                </Button>
              </div>
              <div className="text-[10px] text-[#8796b3]">
                Click = cycle level 1 → 2 → 3 (Signature trait) → off · Right-click = mark as weakness.
              </div>
            </div>

            {/* Weaknesses (grouped, level 1-3) */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#F05252]/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#F05252]">
                  Weaknesses ({Object.keys(weaknessLevels).length})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groupedWeaknesses.map((grp) => (
                  <div key={grp.category} className="space-y-1">
                    <div className="text-[10px] font-bold uppercase text-[#8796b3]">{grp.category}</div>
                    <div className="flex flex-wrap gap-1">
                      {grp.items.map((item) => {
                        const lvl = weaknessLevels[item];
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() => cycleWeaknessLevel(item)}
                            className="px-2 py-1 rounded-[5px] border text-[11px] font-medium inline-flex items-center gap-1"
                            style={
                              lvl
                                ? { background: "#F0525222", borderColor: "#F05252", color: "#ffb3b3" }
                                : { background: "#070d1a", borderColor: "#1c2a45", color: "#8796b3" }
                            }
                          >
                            <span>{item}</span>
                            {lvl && <span className="font-mono text-[10px]">L{lvl}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {SPONDA_WEAKNESS_GROUPS.map((g) => (
                    <button
                      key={g.category}
                      type="button"
                      onClick={() => setNewWeaknessCat(g.category)}
                      className={`px-2 py-1 rounded text-[10px] border ${
                        newWeaknessCat === g.category
                          ? "border-[#F05252] text-[#ffb3b3] bg-[#F05252]/15"
                          : "border-[#1c2a45] text-[#8796b3]"
                      }`}
                    >
                      {g.category}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={newWeaknessInput}
                  onChange={(e) => setNewWeaknessInput(e.target.value)}
                  placeholder={`＋ Create weakness in ${newWeaknessCat}...`}
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!newWeaknessInput.trim()) return;
                    const lbl = newWeaknessInput.trim();
                    handleAddToLibrary("weakness", newWeaknessCat, lbl);
                    setWeaknessLevels((prev) => ({ ...prev, [lbl]: 1 }));
                    setNewWeaknessInput("");
                  }}
                >
                  ＋ Create weakness
                </Button>
              </div>
            </div>

            {/* Specialities (max 3; group headings non-selectable) */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                Specialities · max 3 ({specialities.length}/3)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {SPONDA_SPECIALITIES.map((grp) => (
                  <div key={grp.group} className="space-y-1">
                    <div className="text-[10px] font-bold uppercase text-[#5b8cff]">{grp.group}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.items.map((item) => {
                        const active = specialities.includes(item);
                        return (
                          <button
                            key={item}
                            type="button"
                            onClick={() =>
                              setSpecialities((prev) =>
                                prev.includes(item)
                                  ? prev.filter((x) => x !== item)
                                  : prev.length >= 3
                                  ? [...prev.slice(1), item]
                                  : [...prev, item]
                              )
                            }
                            className={chipCls(active)}
                            style={active ? { background: "#7166F225", borderColor: "#7166F2", color: "#cfcaff" } : undefined}
                          >
                            {item}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: DECISION & NOTES */}
        {step === 5 && (
          <div className="space-y-4">
            {/* Scout Decision: 3 large buttons */}
            <div className="grid grid-cols-3 gap-2.5">
              {SPONDA_SCOUT_DECISION.map((dec) => {
                const active = scoutDecision === dec;
                const tone =
                  dec === "To Sign"
                    ? { border: "#6BE88F", bg: "#0f5132", text: "#6BE88F", icon: "✓ " }
                    : dec === "To Monitor"
                    ? { border: "#F4C35E", bg: "#422006", text: "#F4C35E", icon: "◐ " }
                    : { border: "#F05252", bg: "#450a0a", text: "#F05252", icon: "✕ " };
                return (
                  <button
                    key={dec}
                    type="button"
                    onClick={() => setScoutDecision(dec)}
                    className="py-3.5 px-2 rounded-[9px] border-2 font-extrabold uppercase tracking-wider text-sm transition-all"
                    style={
                      active
                        ? { borderColor: tone.border, backgroundColor: tone.bg, color: tone.text }
                        : { borderColor: "#1c2a45", backgroundColor: "#0b1426", color: "#8796b3" }
                    }
                  >
                    {tone.icon}{dec}
                  </button>
                );
              })}
            </div>

            {/* Transfer Risk + Reasons */}
            <div className="p-3.5 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                Transfer Risk &amp; Reasons
              </div>
              <div className="flex flex-wrap gap-2">
                {SPONDA_TRANSFER_RISK.map((r) => {
                  const active = transferRisk === r;
                  const col = r === "Low" ? "#6BE88F" : r === "Medium" ? "#F4C35E" : "#F05252";
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setTransferRisk(r)}
                      className={chipCls(active)}
                      style={active ? { borderColor: col, backgroundColor: `${col}22`, color: col } : undefined}
                    >
                      ● {r}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10.5px] text-[#8796b3] mr-1">Reasons:</span>
                {[...SPONDA_TRANSFER_RISK_REASONS, "Other"].map((reason) => {
                  const active = transferRiskReasons.includes(reason);
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() =>
                        setTransferRiskReasons((prev) =>
                          prev.includes(reason) ? prev.filter((x) => x !== reason) : [...prev, reason]
                        )
                      }
                      className={chipCls(active)}
                      style={active ? { background: "#5b8cff25", borderColor: "#5b8cff" } : undefined}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
              {transferRiskReasons.includes("Other") && (
                <input
                  type="text"
                  value={transferRiskOther}
                  onChange={(e) => setTransferRiskOther(e.target.value)}
                  placeholder="Specify other transfer risk reason..."
                  className="w-full px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                />
              )}
            </div>

            {/* Pros & Cons Bullet Lists */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  title: "Pros",
                  color: "#6BE88F",
                  items: prosList,
                  setItems: setProsList,
                  draft: proDraft,
                  setDraft: setProDraft,
                  placeholder: "Add pro and press Enter...",
                },
                {
                  title: "Cons",
                  color: "#F05252",
                  items: consList,
                  setItems: setConsList,
                  draft: conDraft,
                  setDraft: setConDraft,
                  placeholder: "Add con and press Enter...",
                },
              ].map((col) => (
                <div key={col.title} className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: col.color }}>
                      {col.title} ({col.items.length})
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {col.items.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2 px-2 py-1 rounded bg-[#070d1a] border border-[#1c2a45]">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: col.color }} />
                        <span className="flex-1 text-xs text-[#e6edf7]">{item}</span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...col.items];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            col.setItems(next);
                          }}
                          className="text-[#8796b3] hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === col.items.length - 1}
                          onClick={() => {
                            const next = [...col.items];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            col.setItems(next);
                          }}
                          className="text-[#8796b3] hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => col.setItems(col.items.filter((_, i) => i !== idx))}
                          className="text-[#8796b3] hover:text-[#F05252]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={col.draft}
                    onChange={(e) => col.setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && col.draft.trim()) {
                        e.preventDefault();
                        col.setItems([...col.items, col.draft.trim()]);
                        col.setDraft("");
                      }
                    }}
                    placeholder={col.placeholder}
                    className="w-full px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Scout Opinion */}
            <div className="p-3 rounded-[10px] bg-[#0b1426] border border-[#1c2a45] space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#8796b3]">
                Scout Qualitative Opinion
              </div>
              <textarea
                rows={3}
                value={scoutOpinion}
                onChange={(e) => setScoutOpinion(e.target.value)}
                placeholder="Write concise tactical verdict..."
                className="w-full px-3 py-2 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
              />
            </div>

            {/* Videos (links + drag & drop files, one MAIN) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const files = Array.from(e.dataTransfer.files || []);
                if (!files.length) return;
                setVideos((prev) => [
                  ...prev,
                  ...files.map((f, i) => ({
                    url: URL.createObjectURL(f),
                    title: f.name,
                    isMain: prev.length === 0 && i === 0,
                    kind: "file" as const,
                  })),
                ]);
              }}
              className="p-3 rounded-[10px] bg-[#0b1426] border border-dashed border-[#3B6FF5]/50 space-y-2"
            >
              <div className="flex items-center justify-between text-[11px] text-[#8796b3]">
                <span className="font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5 text-[#5b8cff]" /> Videos (links or drag &amp; drop files)
                </span>
                <label className="cursor-pointer text-[#5b8cff] hover:underline inline-flex items-center gap-1">
                  <Upload className="w-3 h-3" /> Browse file
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setVideos((prev) => [
                        ...prev,
                        { url: URL.createObjectURL(f), title: f.name, isMain: prev.length === 0, kind: "file" },
                      ]);
                    }}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={videoLinkInput}
                  onChange={(e) => setVideoLinkInput(e.target.value)}
                  placeholder="Paste Wyscout / Hudl / YouTube URL..."
                  className="flex-1 px-2.5 py-1.5 rounded bg-[#070d1a] border border-[#1c2a45] text-white text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!videoLinkInput.trim()) return;
                    setVideos((prev) => [
                      ...prev,
                      {
                        url: videoLinkInput.trim(),
                        title: videoLinkInput.trim(),
                        isMain: prev.length === 0,
                        kind: "link",
                      },
                    ]);
                    setVideoLinkInput("");
                  }}
                >
                  + Add
                </Button>
              </div>
              {videos.length > 0 && (
                <div className="space-y-1">
                  {videos.map((v, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#070d1a] border border-[#1c2a45]">
                      <span className="truncate text-white text-[11px]">{v.title}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setVideos((prev) => prev.map((item, i) => ({ ...item, isMain: i === idx })))
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            v.isMain ? "bg-[#6BE88F]/20 text-[#6BE88F]" : "text-[#8796b3] hover:text-white"
                          }`}
                        >
                          {v.isMain ? "MAIN" : "Set main"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setVideos((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#8796b3] hover:text-[#F05252]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
