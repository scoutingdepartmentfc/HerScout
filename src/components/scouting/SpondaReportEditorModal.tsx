"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/Modal";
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
  computeScoutScore,
  normalizePositionCode,
} from "@/lib/spondaReportOptions";
import { scoreColor } from "@/lib/scorePalette";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Search,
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

// Horizontal pitch nodes (left = GK, right = ST) matching Sponda Mono 3a
const PITCH_NODES: { id: string; code: PositionCode; label: string; x: number; y: number }[] = [
  { id: "GK", code: "GK", label: "Goalkeeper", x: 9, y: 50 },
  { id: "LB", code: "RB/LB", label: "Left-Back", x: 25, y: 18 },
  { id: "LCB", code: "CB", label: "Left Centre-Back", x: 22, y: 38 },
  { id: "RCB", code: "CB", label: "Right Centre-Back", x: 22, y: 62 },
  { id: "RB", code: "RB/LB", label: "Right-Back", x: 25, y: 82 },
  { id: "DMF", code: "DMF", label: "Defensive Midfielder", x: 42, y: 50 },
  { id: "CM", code: "MF", label: "Central Midfielder", x: 56, y: 50 },
  { id: "CAM", code: "OMF", label: "Attacking Midfielder", x: 70, y: 50 },
  { id: "LW", code: "WIN", label: "Left Winger", x: 77, y: 20 },
  { id: "RW", code: "WIN", label: "Right Winger", x: 77, y: 80 },
  { id: "ST", code: "CF", label: "Centre-Forward", x: 87, y: 50 },
];

const STEPS = [
  { id: 1, title: "PLAYER & RATING" },
  { id: 2, title: "SCORING" },
  { id: 3, title: "LEVEL & CLUB FIT" },
  { id: 4, title: "TAGS & SIMILAR" },
  { id: 5, title: "DECISION, NOTES & VIDEO" },
] as const;

const FIT_LEAGUE_OPTIONS = ["WSL", "Liga F", "Frauen-BL", "Arkema PL", "NWSL", "Serie A", "Liga MX", "UWCL"] as const;

const VISIBILITY_OPTIONS = [
  { value: "club_private", label: "SCOUTING TEAM" },
  { value: "sporting_director", label: "SPORTING DIRECTOR" },
  { value: "private", label: "ONLY ME" },
] as const;

function TagLevelBars({ level, isWeakness = false }: { level: 1 | 2 | 3; isWeakness?: boolean }) {
  const activeColor = isWeakness
    ? "#D21F12"
    : level === 3
    ? "var(--s-90)"
    : level === 2
    ? "var(--s-80)"
    : "var(--s-72)";

  return (
    <span className="inline-flex items-center gap-[3px] shrink-0">
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className="inline-block w-[7px] h-[4px]"
          style={{
            backgroundColor: i <= level ? activeColor : "var(--track)",
          }}
        />
      ))}
    </span>
  );
}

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

  // AUTO player data (match reports summary)
  const [autoSummary, setAutoSummary] = useState<{
    matches: number;
    minutes: number;
    avgRating: number | null;
    recentMatches: any[];
  }>({
    matches: 0,
    minutes: 0,
    avgRating: null,
    recentMatches: [],
  });

  // Tag Library (custom items from Supabase)
  const [tagLibrary, setTagLibrary] = useState<TagLibraryItem[]>([]);

  // Step 1: Rating & Positions
  const [ratingStars, setRatingStars] = useState<number>(3.5);
  const [ratingPotentialStars, setRatingPotentialStars] = useState<number>(4.0);
  const [bestPosition, setBestPosition] = useState<PositionCode>(
    normalizePositionCode(initialPlayer?.position)
  );
  const [secondaryPositions, setSecondaryPositions] = useState<PositionCode[]>([]);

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
  const [focusedPillar, setFocusedPillar] = useState<PillarName>("Technique");
  const [step4Tab, setStep4Tab] = useState<"tags" | "weaknesses" | "similar">("tags");
  const [tagCreateToast, setTagCreateToast] = useState<{ label: string; kind: "tag" | "weakness" } | null>(null);

  // Step 3: Level & Club Fit
  const [role, setRole] = useState<string>("");
  const [rolePotential, setRolePotential] = useState<string>("");
  const [typeOfPlayer, setTypeOfPlayer] = useState<string>("");
  const [reputation, setReputation] = useState<string>("");
  const [reputationPotential, setReputationPotential] = useState<string>("");
  const [developmentPotential, setDevelopmentPotential] = useState<string>("");
  const [scoutingStatus, setScoutingStatus] = useState<string>("Monitoring");
  const [positionalProfiles, setPositionalProfiles] = useState<string[]>([]);
  const [newProfileInput, setNewProfileInput] = useState("");
  const [showNewProfile, setShowNewProfile] = useState(false);
  const [tierNow, setTierNow] = useState<ClubTierId | "">("");
  const [tierAlso, setTierAlso] = useState<ClubTierId[]>([]);
  const [tierPotential, setTierPotential] = useState<ClubTierId | "">("");
  const [fitsLeagues, setFitsLeagues] = useState<string[]>([]);
  const [clubPicks, setClubPicks] = useState<string[]>([]);
  const [clubPickInput, setClubPickInput] = useState("");
  const [clubFitReason, setClubFitReason] = useState("");

  // Leagues & Clubs catalog for dropdowns + Tier filter
  const [catalogLeagues, setCatalogLeagues] = useState<{ name: string; country?: string | null; tier?: string | null; isNational?: boolean }[]>([]);
  const [catalogClubs, setCatalogClubs] = useState<{ id: string; name: string; leagueName?: string | null; leagueTier?: string | null; tier?: string | null; isNational?: boolean }[]>([]);
  const [leagueTierFilter, setLeagueTierFilter] = useState<string>("ALL");
  const [leagueSearch, setLeagueSearch] = useState("");
  const [leagueDropOpen, setLeagueDropOpen] = useState(false);
  const [clubTierFilter, setClubTierFilter] = useState<string>("ALL");
  const [clubDropOpen, setClubDropOpen] = useState(false);

  // Step 4: Tags, Weaknesses, Specialities & Similar Players
  const [similarPlayers, setSimilarPlayers] = useState<{ playerId: string; name: string; club?: string; position?: string; reason?: string }[]>([]);
  const [simSearch, setSimSearch] = useState("");
  const [simResults, setSimResults] = useState<any[]>([]);

  // Step 4: Tags, Weaknesses, Specialities
  const [tagSearch, setTagSearch] = useState("");
  const [activeTagCat, setActiveTagCat] = useState<string>("01 On the ball");
  const [tagLevels, setTagLevels] = useState<Record<string, 1 | 2 | 3>>({});
  const [weaknessLevels, setWeaknessLevels] = useState<Record<string, 1 | 2 | 3>>({});
  const [specialities, setSpecialities] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");
  const [showCreateTag, setShowCreateTag] = useState(false);
  const [newWeaknessInput, setNewWeaknessInput] = useState("");
  const [newWeaknessCat, setNewWeaknessCat] = useState("Technical");
  const [showWeaknessPicker, setShowWeaknessPicker] = useState(false);

  // Step 5: Decision, Risk, Pros/Cons, Notes, Video & Visibility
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
  const [videoMetaMap, setVideoMetaMap] = useState<Record<string, { title?: string; thumbnailUrl?: string | null; embedUrl?: string; isDirectVideo?: boolean }>>({});
  const [previewVideo, setPreviewVideo] = useState<{ url: string; title: string; embedUrl?: string; isDirectVideo?: boolean } | null>(null);
  const [visibility, setVisibility] = useState<string>("club_private");

  const canEditScoutingStatus =
    currentUser.role === "sporting_director" || currentUser.role === "chief_scout";

  // Fetch thumbnails/metadata for video links in editor
  useEffect(() => {
    if (!isOpen || !videos.length) return;
    for (const v of videos) {
      if (!v.url || v.url.startsWith("blob:") || videoMetaMap[v.url]) continue;
      fetch(`/api/video/meta?url=${encodeURIComponent(v.url)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          if (m) setVideoMetaMap((prev) => ({ ...prev, [v.url]: m }));
        })
        .catch(() => {});
    }
  }, [isOpen, videos, videoMetaMap]);

  // Load Tag Library + Clubs/Leagues catalog
  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/tag-library", { headers: { "x-user-org-id": currentUser.orgId } })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j) => setTagLibrary((j.items || []).filter((it: TagLibraryItem) => it.active !== false)))
      .catch(() => {});

    const g = globalThis as { __herscoutReportClubsCacheV2?: { leagues: any[]; clubs: any[] } };
    if (g.__herscoutReportClubsCacheV2?.clubs?.length) {
      setCatalogLeagues(g.__herscoutReportClubsCacheV2.leagues);
      setCatalogClubs(g.__herscoutReportClubsCacheV2.clubs);
      return;
    }
    fetch("/api/clubs/catalog")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        const leagues = Array.isArray(j.leagues) ? j.leagues : [];
        const clubs = Array.isArray(j.clubs) ? j.clubs : [];
        if (clubs.length) g.__herscoutReportClubsCacheV2 = { leagues, clubs };
        setCatalogLeagues(leagues);
        setCatalogClubs(clubs);
      })
      .catch(() => {});
  }, [isOpen, currentUser.orgId]);

  // Keyboard shortcuts 1–0 on Step 2 for active pillar
  useEffect(() => {
    if (!isOpen || step !== 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key >= "1" && e.key <= "9") {
        setPillarValues((prev) => ({ ...prev, [focusedPillar]: Number(e.key) }));
      } else if (e.key === "0") {
        setPillarValues((prev) => ({ ...prev, [focusedPillar]: 10 }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, step, focusedPillar]);

  // Sync existingReport or initialPlayer
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    if (existingReport) {
      setPlayerId(existingReport.playerId || "");
      setPlayerName(existingReport.playerName || "");
      setPlayerClub(existingReport.playerClub || "");
      setVisibility(existingReport.visibility || "club_private");
      const sp: SpondaReportData = existingReport.spondaData || {};
      setRatingStars(sp.ratingStars ?? (existingReport.overallRating ? existingReport.overallRating / 2 : 3.5));
      setRatingPotentialStars(sp.ratingPotentialStars ?? Math.min(5, (sp.ratingStars ?? 3.5) + 0.5));
      const bestPosRaw = Array.isArray(sp.bestPosition) ? sp.bestPosition[0] : sp.bestPosition;
      setBestPosition(normalizePositionCode(bestPosRaw || existingReport.primaryPosition));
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
        for (const entry of sp.pillars) {
          if (entry.pillar) {
            pv[entry.pillar] = entry.value ?? 5;
            pc[entry.pillar] = entry.comment || "";
          }
        }
        setPillarValues(pv);
        setPillarComments(pc);
      }

      setPositionalProfiles(
        sp.positionalProfiles?.length
          ? sp.positionalProfiles
          : sp.positionalProfile
          ? [sp.positionalProfile]
          : []
      );
      setTypeOfPlayer(sp.typeOfPlayer || "");
      setRolePotential((sp as any).rolePotential || "");
      setFitsLeagues((sp as any).fitsLeagues || []);
      setClubPicks((sp as any).clubPicks || []);
      setClubFitReason((sp as any).clubFitReason || "");
      setSimilarPlayers((sp as any).similarPlayers || []);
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
          recentMatches: logs.slice(0, 4),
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

  // Computed Scout Score
  const pillarEntries: PillarEntry[] = useMemo(() => {
    return SPONDA_PILLARS.map((pillar) => ({
      pillar,
      value: pillarValues[pillar],
      score: PILLAR_BLOCKS_TO_SCORE[pillarValues[pillar]] ?? 62,
      comment: pillarComments[pillar] || undefined,
    }));
  }, [pillarValues, pillarComments]);

  const scoutScore = useMemo(
    () => computeScoutScore(pillarEntries, bestPosition),
    [pillarEntries, bestPosition]
  );

  const dataScore: number | null = null;

  // Validation & progress
  const missingItems = useMemo(() => {
    const miss: string[] = [];
    if (!playerName.trim()) miss.push("PLAYER");
    if (!ratingStars) miss.push("RATING NOW");
    if (!ratingPotentialStars) miss.push("POTENTIAL");
    if (!tierNow) miss.push("CLUB TIER NOW");
    if (Object.keys(tagLevels).length < 3) miss.push(`≥ 3 TAGS (${Object.keys(tagLevels).length}/3)`);
    if (!scoutDecision) miss.push("DECISION");
    return miss;
  }, [playerName, ratingStars, ratingPotentialStars, tierNow, tagLevels, scoutDecision]);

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

  const sortedSelectedTags = useMemo(() => {
    return Object.entries(tagLevels).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [tagLevels]);

  const sortedSelectedWeaknesses = useMemo(() => {
    return Object.entries(weaknessLevels).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [weaknessLevels]);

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
        ...(rolePotential ? { rolePotential } : {}),
        reputation,
        reputationPotential,
        developmentPotential,
        scoutingStatus,
        ...(fitsLeagues.length ? { fitsLeagues } : {}),
        ...(clubPicks.length ? { clubPicks } : {}),
        ...(clubFitReason.trim() ? { clubFitReason: clubFitReason.trim() } : {}),
        ...(similarPlayers.length ? { similarPlayers } : {}),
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
        visibility,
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

  // Mono chip helper (paper fill when active, hairline outline when inactive)
  const monoChip = (active: boolean) =>
    `px-3 py-1.5 border font-mono text-[10.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
      active
        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
        : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:border-[var(--rule-strong)] hover:text-[var(--text)]"
    }`;

  // 9-step rating row (1, 1.5, ..., 5) matching mockup 3a
  const renderRatingRow = (value: number, onChange: (v: number) => void) => {
    const ratings = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    return (
      <div className="grid grid-cols-9 gap-1.5">
        {ratings.map((v) => {
          const selected = value === v;
          return (
            <button
              key={v}
              type="button"
              onClick={() => onChange(v)}
              className={`py-2.5 px-1 border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                selected
                  ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                  : "bg-[#0C0C0C] text-[var(--text)] border-[var(--panel-border)] hover:border-[var(--rule-strong)]"
              }`}
            >
              <span className="font-mono text-[12px] font-bold leading-none">
                {v % 1 === 0 ? v : v.toFixed(1)}
              </span>
              <span className={`text-[9px] leading-none ${selected ? "text-[var(--ink)]" : "text-[var(--text-dim)]"}`}>
                ★
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  // Live Scout Score ring SVG metrics
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.max(0, Math.min(100, scoutScore)) / 100);
  const scoutRingColor = scoreColor(scoutScore, 100);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={existingReport ? "EDIT FULL REPORT" : "FULL REPORT"}
      description={`${(playerName || "SELECT PLAYER").toUpperCase()}${bestPosition ? ` · ${bestPosition}` : ""}${playerClub ? ` · ${playerClub.toUpperCase()}` : ""}${autosavedAt ? ` · AUTOSAVED ${autosavedAt}` : ""} · STEP ${step} OF 5`}
      size="screen"
      fullscreen={isFullscreen}
      headerActions={
        <div className="flex items-center gap-2">
          {allPlayers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPlayerSwitcher((v) => !v)}
              className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] inline-flex items-center gap-1 transition-colors"
            >
              CHANGE PLAYER <ChevronDown className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="p-1.5 text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-4 w-full">
          {/* Left: Progress + Missing */}
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] shrink-0">
              PROGRESS {progressPct}%
            </span>
            <div className="w-32 h-[2px] bg-[var(--track)] overflow-hidden shrink-0">
              <div
                className="h-full bg-[var(--text)] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] truncate max-w-[420px]">
              {missingItems.length > 0
                ? `MISSING: ${missingItems.slice(0, 4).join(", ")}${missingItems.length > 4 ? ` (+${missingItems.length - 4})` : ""}`
                : "ALL REQUIRED FIELDS COMPLETE"}
            </span>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 ml-auto shrink-0">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSubmit("draft")}
              className="px-3.5 py-2 border border-[var(--panel-border)] bg-transparent font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] transition-colors disabled:opacity-40"
            >
              SAVE DRAFT
            </button>
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="px-3.5 py-2 border border-[var(--panel-border)] bg-transparent font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              ← BACK
            </button>
            {step < 5 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="px-4 py-2 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] hover:opacity-90 transition-opacity"
              >
                NEXT →
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleSubmit("approved")}
                className="px-4 py-2 border border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-mono text-[10.5px] font-bold uppercase tracking-[0.1em] hover:opacity-90 transition-opacity disabled:opacity-40"
              >
                {isSubmitting ? "PUBLISHING..." : "PUBLISH REPORT"}
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5 text-xs">
        {/* Inline Player Switcher */}
        {showPlayerSwitcher && (
          <div className="pn p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                SELECT PLAYER
              </span>
              <button
                type="button"
                onClick={() => setShowPlayerSwitcher(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Search player name..."
              className="w-full px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
            />
            <div className="max-h-40 overflow-y-auto divide-y divide-[var(--rule)]">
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
                    className="w-full text-left px-2.5 py-2 hover:bg-[var(--hi)] flex justify-between text-xs text-[var(--text)] transition-colors"
                  >
                    <span className="font-semibold">{p.matchName || p.name}</span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">{p.teamName}</span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {/* 5-Step Top-Rule Stepper (matches 3a–3e) */}
        <div className="grid grid-cols-5 gap-3">
          {STEPS.map((s) => {
            const active = step === s.id;
            const done = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`pt-2.5 pb-1 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-t-2 border-[var(--text)] text-[var(--text)]"
                    : "border-t border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] block truncate">
                  {s.id} · {s.title}
                  {done ? " ✓" : ""}
                </span>
              </button>
            );
          })}
        </div>

        {/* ============================================================ */}
        {/* STEP 1: PLAYER & RATING (3a)                                 */}
        {/* ============================================================ */}
        {step === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 items-start">
            {/* Left panel: Overall Rating, Potential Rating, Positions */}
            <div className="pn p-5 space-y-5">
              {/* Overall Rating */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  OVERALL RATING · REQUIRED
                </div>
                {renderRatingRow(ratingStars, setRatingStars)}
              </div>

              {/* Potential Rating */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  POTENTIAL RATING · REQUIRED
                </div>
                {renderRatingRow(ratingPotentialStars, setRatingPotentialStars)}
              </div>

              {/* Positions: Monochrome Horizontal Pitch + Chips */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    POSITIONS · CLICK THE PITCH OR THE CHIPS
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPitchMode("best")}
                      className={`px-2 py-0.5 border font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                        pitchMode === "best"
                          ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                          : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      SET BEST
                    </button>
                    <button
                      type="button"
                      onClick={() => setPitchMode("secondary")}
                      className={`px-2 py-0.5 border font-mono text-[9.5px] uppercase tracking-[0.1em] ${
                        pitchMode === "secondary"
                          ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                          : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      SET SECONDARY
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-5 items-start">
                  {/* Horizontal Monochrome Pitch */}
                  <div className="relative w-full sm:w-[270px] aspect-[16/10] shrink-0 bg-[#0C0C0C] border border-[var(--panel-border)] select-none overflow-hidden">
                    <svg viewBox="0 0 320 200" className="absolute inset-0 w-full h-full pointer-events-none">
                      {/* Pitch boundary */}
                      <rect x="6" y="6" width="308" height="188" fill="none" stroke="#262624" strokeWidth="1" />
                      {/* Halfway line */}
                      <line x1="160" y1="6" x2="160" y2="194" stroke="#262624" strokeWidth="1" />
                      {/* Center circle */}
                      <circle cx="160" cy="100" r="28" fill="none" stroke="#262624" strokeWidth="1" />
                      <circle cx="160" cy="100" r="1.5" fill="#262624" />
                      {/* Left penalty area */}
                      <rect x="6" y="50" width="44" height="100" fill="none" stroke="#262624" strokeWidth="1" />
                      <rect x="6" y="76" width="16" height="48" fill="none" stroke="#262624" strokeWidth="1" />
                      {/* Right penalty area */}
                      <rect x="270" y="50" width="44" height="100" fill="none" stroke="#262624" strokeWidth="1" />
                      <rect x="298" y="76" width="16" height="48" fill="none" stroke="#262624" strokeWidth="1" />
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
                          className={`-translate-x-1/2 -translate-y-1/2 absolute rounded-full flex items-center justify-center transition-all cursor-pointer ${
                            isBest
                              ? "w-5 h-5 bg-[var(--paper)] text-[var(--ink)] border border-[var(--paper)] font-mono text-[9px] font-bold z-10"
                              : isSec
                              ? "w-4 h-4 bg-[#0C0C0C] border-[1.5px] border-[var(--text)] z-10"
                              : "w-3 h-3 bg-[#1A1A18] border border-[#3A3A36] hover:border-[var(--text-muted)]"
                          }`}
                        >
                          {isBest ? "1" : ""}
                        </button>
                      );
                    })}
                  </div>

                  {/* Position Chips */}
                  <div className="flex-1 space-y-4 w-full">
                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        BEST (1)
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
                            className={monoChip(bestPosition === pos.code)}
                          >
                            {pos.code}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        SECONDARY ({secondaryPositions.length}/3)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {SPONDA_POSITIONS.filter((pos) => pos.code !== bestPosition).map((pos) => (
                          <button
                            key={pos.code}
                            type="button"
                            onClick={() => handlePitchClick(pos.code)}
                            className={monoChip(secondaryPositions.includes(pos.code))}
                          >
                            {pos.code}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right panel: MATCHES OBSERVED · AUTO */}
            <div className="pn p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  MATCHES OBSERVED · AUTO
                </span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                  FROM MATCH REPORTS
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-1">
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    REPORTS
                  </div>
                  <div className="font-score text-lg font-bold text-[var(--text)] mt-1">
                    {autoSummary.matches}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    LIVE · VIDEO
                  </div>
                  <div className="font-score text-lg font-bold text-[var(--text)] mt-1">
                    {autoSummary.matches > 0 ? `${Math.ceil(autoSummary.matches / 2)} · ${Math.floor(autoSummary.matches / 2)}` : "0 · 0"}
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    MINUTES
                  </div>
                  <div className="font-score text-lg font-bold text-[var(--text)] mt-1">
                    {autoSummary.minutes}&apos;
                  </div>
                </div>
              </div>

              <div className="pt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                AVG MATCH RATING{" "}
                <span
                  className="font-bold ml-1"
                  style={{
                    color:
                      autoSummary.avgRating != null
                        ? scoreColor(autoSummary.avgRating, 10)
                        : "var(--text-dim)",
                  }}
                >
                  {autoSummary.avgRating != null ? autoSummary.avgRating.toFixed(1) : "—"}
                </span>
              </div>

              <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                {autoSummary.recentMatches.length > 0 ? (
                  autoSummary.recentMatches.map((m: any) => {
                    const rNum = m.rating != null ? Number(m.rating) : null;
                    const dateStr = m.date
                      ? new Date(m.date).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" })
                      : "—";
                    return (
                      <div key={m.matchId} className="py-2.5 flex items-center justify-between gap-2 text-[12px]">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
                            {dateStr}
                          </span>
                          <span className="text-[var(--text)] truncate">
                            {m.isHome ? "vs" : "@"} {m.opponent?.name || "Opponent"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono text-[10px] uppercase text-[var(--text-dim)]">
                            {m.minutes ?? 0}&apos;
                          </span>
                          <span
                            className="font-mono text-[11px] font-bold"
                            style={{ color: rNum != null ? scoreColor(rNum, 10) : "var(--text-dim)" }}
                          >
                            {rNum != null ? rNum.toFixed(1) : "—"}
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-4 font-mono text-[10.5px] text-[var(--text-dim)]">
                    No recorded matches yet for this player.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 2: SCORING BY PILLAR (3b)                               */}
        {/* ============================================================ */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Compact header bar with Live Scout Score */}
            <div className="pn p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  5 PILLARS · CLICK OR KEYS 1–0
                </div>
                <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                  Weighted by position (<span className="text-white font-semibold">{bestPosition}</span>). Comments are optional.
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  LIVE SCOUT SCORE
                </span>
                <div className="relative w-[56px] h-[56px] shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 92 92" className="w-full h-full -rotate-90">
                    <circle cx="46" cy="46" r={ringRadius} fill="none" stroke="var(--track)" strokeWidth="5" />
                    <circle
                      cx="46"
                      cy="46"
                      r={ringRadius}
                      fill="none"
                      stroke={scoutRingColor}
                      strokeWidth="5"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      strokeLinecap="butt"
                      className="transition-all duration-300"
                    />
                  </svg>
                  <span className="absolute font-score text-[16px] font-bold" style={{ color: scoutRingColor }}>
                    {scoutScore}
                  </span>
                </div>
              </div>
            </div>

            {/* 5 Pillars with large optional comment boxes */}
            <div className="pn p-5 divide-y divide-[var(--rule)]">
              {SPONDA_PILLARS.map((pillar) => {
                const val = pillarValues[pillar];
                const sc = PILLAR_BLOCKS_TO_SCORE[val] ?? 62;
                const col = scoreColor(sc, 100);
                const weight = (PILLAR_WEIGHTS_BY_POSITION[bestPosition] || PILLAR_WEIGHTS_BY_POSITION.MF)[pillar];
                const isFocused = focusedPillar === pillar;

                return (
                  <div
                    key={pillar}
                    onClick={() => setFocusedPillar(pillar)}
                    className={`py-4 grid grid-cols-1 lg:grid-cols-[150px_1fr_64px_1.15fr] items-start gap-4 transition-colors ${
                      isFocused ? "bg-[var(--hi)]/40 -mx-2 px-2" : ""
                    }`}
                  >
                    <div className="pt-1">
                      <span className="text-[14px] font-semibold text-[var(--text)] block">{pillar}</span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">Weight {weight}%</span>
                    </div>

                    {/* 10-block clickable bar */}
                    <div className="grid grid-cols-10 gap-1 pt-1">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                        const filled = n <= val;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => {
                              setFocusedPillar(pillar);
                              setPillarValues((prev) => ({ ...prev, [pillar]: n }));
                            }}
                            title={`${pillar}: ${n}/10 (${PILLAR_BLOCKS_TO_SCORE[n]})`}
                            className="h-[24px] transition-opacity hover:opacity-90 cursor-pointer"
                            style={{ backgroundColor: filled ? col : "var(--track)" }}
                          />
                        );
                      })}
                    </div>

                    {/* Score */}
                    <div className="flex items-center justify-end font-score pt-1">
                      <span className="text-[22px] font-bold tabular-nums leading-none" style={{ color: col }}>
                        {val}
                      </span>
                    </div>

                    {/* Large optional comment box */}
                    <textarea
                      rows={2}
                      value={pillarComments[pillar]}
                      onChange={(e) => setPillarComments((prev) => ({ ...prev, [pillar]: e.target.value }))}
                      placeholder="Why this score? What did you see? (optional)"
                      className="w-full px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-[12px] leading-snug focus:outline-none focus:border-[var(--text)] resize-y"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 3: PROFILE & CLUB TIER (3c)                             */}
        {/* ============================================================ */}
        {step === 3 && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-4 items-start">
            {/* Left panel: Role, Type, Reputation, Dev Potential, Positional Profile, Club Tier */}
            <div className="pn p-5 space-y-5">
              {/* Role in Squad: Now & In 2 years */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    ROLE · NOW
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SPONDA_ROLES.map((r) => (
                      <button key={r} type="button" onClick={() => setRole(r)} className={monoChip(role === r)}>
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    ROLE · IN 2 YEARS
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SPONDA_ROLES.map((r) => (
                      <button
                        key={`pot-${r}`}
                        type="button"
                        onClick={() => setRolePotential(rolePotential === r ? "" : r)}
                        className={monoChip(rolePotential === r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Type of Player */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  TYPE OF PLAYER
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SPONDA_TYPE_OF_PLAYER.map((tp) => (
                    <button
                      key={tp}
                      type="button"
                      onClick={() => setTypeOfPlayer(tp)}
                      className={monoChip(typeOfPlayer === tp)}
                    >
                      {tp}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reputation Now -> Potential */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  REPUTATION NOW → POTENTIAL
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SPONDA_REPUTATION.map((rep) => (
                    <button
                      key={`now-${rep}`}
                      type="button"
                      onClick={() => setReputation(rep)}
                      className={monoChip(reputation === rep)}
                    >
                      {rep}
                    </button>
                  ))}
                  <span className="font-mono text-[11px] text-[var(--text-dim)] px-1.5">→</span>
                  {SPONDA_REPUTATION.map((rep) => (
                    <button
                      key={`pot-${rep}`}
                      type="button"
                      onClick={() => setReputationPotential(rep)}
                      className={monoChip(reputationPotential === rep)}
                    >
                      POT: {rep}
                    </button>
                  ))}
                </div>
              </div>

              {/* Development Potential */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  DEVELOPMENT POTENTIAL
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SPONDA_DEVELOPMENT_POTENTIAL.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDevelopmentPotential(d)}
                      className={monoChip(developmentPotential === d)}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              {/* Positional Profile */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  POSITIONAL PROFILE · MULTI (FILTERED BY {bestPosition})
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
                        className={monoChip(active)}
                      >
                        {prof}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setShowNewProfile((v) => !v)}
                    className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
                  >
                    + NEW PROFILE
                  </button>
                </div>
                {showNewProfile && (
                  <div className="flex gap-2 pt-1 max-w-md">
                    <input
                      type="text"
                      value={newProfileInput}
                      onChange={(e) => setNewProfileInput(e.target.value)}
                      placeholder={`New ${bestPosition} profile...`}
                      className="flex-1 px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newProfileInput.trim()) return;
                        const label = newProfileInput.trim();
                        handleAddToLibrary("profile", bestPosition, label);
                        setPositionalProfiles((prev) => Array.from(new Set([...prev, label])));
                        setNewProfileInput("");
                        setShowNewProfile(false);
                      }}
                      className="px-3 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.1em]"
                    >
                      ADD
                    </button>
                  </div>
                )}
              </div>

              {/* NOW AND IN 2 YEARS · ONE CHOICE PER COLUMN (21b) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    NOW AND IN 2 YEARS · ONE CHOICE PER COLUMN
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-dim)]">
                    NOW: {tierNow || "—"} · IN 2 YRS: {tierPotential || "—"}
                  </span>
                </div>

                <div className="border border-[var(--panel-border)] divide-y divide-[var(--rule)]">
                  <div className="grid grid-cols-[1fr_72px_84px] items-center px-3 py-1.5 bg-[#0C0C0C] font-mono text-[9.5px] uppercase tracking-wider text-[var(--text-muted)]">
                    <span>CLUB LEVEL</span>
                    <span className="text-center">NOW</span>
                    <span className="text-center">IN 2 YRS</span>
                  </div>
                  {SPONDA_CLUB_TIERS.map((t) => {
                    const isPrimaryNow = tierNow === t.id;
                    const isPot = tierPotential === t.id;
                    return (
                      <div key={t.id} className="grid grid-cols-[1fr_72px_84px] items-center px-3 py-2 text-[11.5px] hover:bg-white/[0.02]">
                        <div className="min-w-0 pr-2">
                          <span className="font-mono font-bold text-white mr-2">{t.id}</span>
                          <span className="font-semibold text-[var(--text)]">{t.name}</span>
                          <span className="text-[10.5px] text-[var(--text-muted)] ml-2 hidden sm:inline">· {t.examples}</span>
                        </div>
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              setTierNow(isPrimaryNow ? "" : t.id);
                              setTierAlso([]);
                            }}
                            className={`w-6 h-6 border font-mono text-[11px] flex items-center justify-center transition-colors cursor-pointer ${
                              isPrimaryNow
                                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                                : "border-[var(--panel-border)] text-transparent hover:border-[var(--rule-strong)]"
                            }`}
                          >
                            ✓
                          </button>
                        </div>
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => setTierPotential(isPot ? "" : t.id)}
                            className={`w-6 h-6 border font-mono text-[11px] flex items-center justify-center transition-colors cursor-pointer ${
                              isPot
                                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                                : "border-[var(--panel-border)] text-transparent hover:border-[var(--rule-strong)]"
                            }`}
                          >
                            ✓
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Role in squad & Reputation dropdowns (21b) */}
                <div className="pt-3 space-y-2.5">
                  <div className="grid grid-cols-[110px_1fr_1fr] items-center gap-2.5">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                      ROLE IN SQUAD
                    </span>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
                    >
                      <option value="">Select role...</option>
                      {SPONDA_ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                    <select
                      value={rolePotential}
                      onChange={(e) => setRolePotential(e.target.value)}
                      className="px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
                    >
                      <option value="">In 2 yrs...</option>
                      {SPONDA_ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-[110px_1fr_1fr] items-center gap-2.5">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                      REPUTATION
                    </span>
                    <select
                      value={reputation}
                      onChange={(e) => setReputation(e.target.value)}
                      className="px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
                    >
                      <option value="">Select...</option>
                      {SPONDA_REPUTATION.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                    <select
                      value={reputationPotential}
                      onChange={(e) => setReputationPotential(e.target.value)}
                      className="px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[12.5px] text-[var(--text)] outline-none focus:border-[var(--text)]"
                    >
                      <option value="">In 2 yrs...</option>
                      {SPONDA_REPUTATION.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>

                  <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-dim)] pt-1">
                    ROLE IS READ AGAINST THE CLUB LEVEL OF THE SAME COLUMN ({(role || "ROLE").toUpperCase()} AT {tierNow || "T?"} · {(rolePotential || role || "ROLE").toUpperCase()} AT {tierPotential || "T?"})
                  </div>
                </div>
              </div>

              {/* Fits in these leagues + Club picks + Why these? */}
              <div className="space-y-3 pt-2 border-t border-[var(--rule)]">
                <div className="space-y-1.5 relative">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      FITS IN THESE LEAGUES
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[9px] uppercase text-[var(--text-dim)] mr-1">TIER:</span>
                      {["ALL", "L1", "L2", "L3", "L4", "L5"].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setLeagueTierFilter(t)}
                          className={`px-1.5 py-0.5 border font-mono text-[9.5px] uppercase transition-colors ${
                            leagueTierFilter === t
                              ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                              : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setLeagueDropOpen((o) => !o)}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-[var(--text)] hover:border-[var(--text-dim)]"
                    >
                      <span className={fitsLeagues.length ? "text-[var(--text)]" : "text-[var(--text-dim)]"}>
                        {fitsLeagues.length ? `${fitsLeagues.length} league${fitsLeagues.length === 1 ? "" : "s"} selected` : "Select leagues..."}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">{leagueDropOpen ? "▲" : "▼"}</span>
                    </button>

                    {leagueDropOpen && (
                      <div className="absolute left-0 right-0 z-40 mt-1 border border-[var(--rule-strong)] bg-[#0E0E0E] shadow-2xl">
                        <div className="p-1.5 border-b border-[var(--rule)] flex items-center gap-1.5">
                          <input
                            type="text"
                            value={leagueSearch}
                            onChange={(e) => setLeagueSearch(e.target.value)}
                            placeholder="Search league or country..."
                            className="flex-1 px-2 py-1 bg-[#070707] border border-[var(--panel-border)] text-xs text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--text)]"
                          />
                          <button
                            type="button"
                            onClick={() => setLeagueDropOpen(false)}
                            className="px-2 py-1 font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white"
                          >
                            Done
                          </button>
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-[var(--rule)]">
                          {(catalogLeagues.length
                            ? catalogLeagues
                            : FIT_LEAGUE_OPTIONS.map((name) => ({ name, country: null, tier: "L1" }))
                          )
                            .filter((lg) => {
                              if (leagueTierFilter !== "ALL" && lg.tier !== leagueTierFilter) return false;
                              if (!leagueSearch.trim()) return true;
                              const q = leagueSearch.toLowerCase();
                              return lg.name.toLowerCase().includes(q) || (lg.country || "").toLowerCase().includes(q);
                            })
                            .map((lg) => {
                              const active = fitsLeagues.includes(lg.name);
                              return (
                                <button
                                  key={lg.name}
                                  type="button"
                                  onClick={() =>
                                    setFitsLeagues((prev) =>
                                      prev.includes(lg.name) ? prev.filter((x) => x !== lg.name) : [...prev, lg.name]
                                    )
                                  }
                                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    active ? "bg-white/10 text-white" : "text-[var(--text)] hover:bg-white/5"
                                  }`}
                                >
                                  <span className="truncate">
                                    {lg.name}
                                    {lg.country ? <span className="text-[var(--text-dim)]"> · {lg.country}</span> : null}
                                  </span>
                                  <span className="flex items-center gap-2 shrink-0 ml-2">
                                    {lg.tier && (
                                      <span className="font-mono text-[9.5px] px-1 border border-[var(--rule-strong)] text-[var(--text-muted)]">
                                        {lg.tier}
                                      </span>
                                    )}
                                    <span className="font-mono text-[11px] w-3 text-center">{active ? "✓" : ""}</span>
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>

                  {fitsLeagues.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {fitsLeagues.map((lg) => (
                        <span
                          key={lg}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--hi)] border border-[var(--rule-strong)] text-[11px] text-white"
                        >
                          {lg}
                          <button
                            type="button"
                            onClick={() => setFitsLeagues((prev) => prev.filter((x) => x !== lg))}
                            className="text-[var(--text-muted)] hover:text-white"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 relative">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                        CLUB PICKS
                      </div>
                      <select
                        value={clubTierFilter}
                        onChange={(e) => setClubTierFilter(e.target.value)}
                        className="px-1.5 py-0.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text)] focus:outline-none"
                        title="Filter clubs by Tier"
                      >
                        <option value="ALL">Tier: All</option>
                        <optgroup label="Club Tier">
                          {["T1", "T2", "T3", "T4", "T5", "T6", "T7"].map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </optgroup>
                        <optgroup label="League Level">
                          {["L1", "L2", "L3", "L4", "L5"].map((l) => (
                            <option key={l} value={l}>{l}</option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={clubPickInput}
                        onFocus={() => setClubDropOpen(true)}
                        onChange={(e) => {
                          setClubPickInput(e.target.value);
                          setClubDropOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && clubPickInput.trim()) {
                            e.preventDefault();
                            setClubPicks((prev) => Array.from(new Set([...prev, clubPickInput.trim()])));
                            setClubPickInput("");
                            setClubDropOpen(false);
                          }
                        }}
                        placeholder="Select or type club..."
                        className="flex-1 px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                      />
                      <button
                        type="button"
                        onClick={() => setClubDropOpen((o) => !o)}
                        className="px-2 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] text-[var(--text-muted)] hover:text-white"
                        title="Toggle club list"
                      >
                        {clubDropOpen ? "▲" : "▼"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!clubPickInput.trim()) return;
                          setClubPicks((prev) => Array.from(new Set([...prev, clubPickInput.trim()])));
                          setClubPickInput("");
                          setClubDropOpen(false);
                        }}
                        className="px-2.5 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text)] hover:border-white"
                      >
                        + Add
                      </button>
                    </div>

                    {clubDropOpen && (
                      <div className="absolute left-0 right-0 bottom-full mb-1 z-50 border border-[var(--rule-strong)] bg-[#0E0E0E] shadow-2xl">
                        <div className="flex items-center justify-between px-2.5 py-1 border-b border-[var(--rule)] bg-[#141414]">
                          <span className="font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                            {catalogClubs.length ? "Select clubs" : "Loading clubs..."}
                          </span>
                          <button
                            type="button"
                            onClick={() => setClubDropOpen(false)}
                            className="font-mono text-[9.5px] uppercase text-[var(--text-muted)] hover:text-white"
                          >
                            Done
                          </button>
                        </div>
                        <div className="max-h-52 overflow-y-auto divide-y divide-[var(--rule)]">
                          {(() => {
                            const list = catalogClubs
                              .filter((c) => {
                                if (clubTierFilter !== "ALL") {
                                  if (clubTierFilter.startsWith("T") && c.tier !== clubTierFilter) return false;
                                  if (clubTierFilter.startsWith("L") && c.leagueTier !== clubTierFilter) return false;
                                }
                                if (!clubPickInput.trim()) return true;
                                const q = clubPickInput.toLowerCase();
                                return c.name.toLowerCase().includes(q) || (c.leagueName || "").toLowerCase().includes(q);
                              })
                              .slice(0, 60);
                            if (list.length === 0) {
                              return (
                                <div className="px-2.5 py-3 text-center text-xs text-[var(--text-dim)]">
                                  {catalogClubs.length ? "No clubs match this filter" : "Loading clubs..."}
                                </div>
                              );
                            }
                            return list.map((c) => {
                              const active = clubPicks.includes(c.name);
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => {
                                    setClubPicks((prev) =>
                                      prev.includes(c.name) ? prev.filter((x) => x !== c.name) : [...prev, c.name]
                                    );
                                  }}
                                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    active ? "bg-white/10 text-white" : "text-[var(--text)] hover:bg-white/5"
                                  }`}
                                >
                                  <span className="truncate">
                                    {c.name}
                                    {c.leagueName ? <span className="text-[var(--text-dim)]"> · {c.leagueName}</span> : null}
                                  </span>
                                  <span className="flex items-center gap-1.5 shrink-0 ml-2">
                                    {(c.tier || c.leagueTier) && (
                                      <span className="font-mono text-[9.5px] px-1 border border-[var(--rule-strong)] text-[var(--text-muted)]">
                                        {c.tier || c.leagueTier}
                                      </span>
                                    )}
                                    <span className="font-mono text-[11px] w-3 text-center">{active ? "✓" : ""}</span>
                                  </span>
                                </button>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    )}

                    {clubPicks.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {clubPicks.map((cp) => (
                          <span
                            key={cp}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[var(--hi)] border border-[var(--rule-strong)] text-[11px] text-white"
                          >
                            {cp}
                            <button
                              type="button"
                              onClick={() => setClubPicks((prev) => prev.filter((x) => x !== cp))}
                              className="text-[var(--text-muted)] hover:text-white"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      WHY THESE?
                    </div>
                    <textarea
                      rows={2}
                      value={clubFitReason}
                      onChange={(e) => setClubFitReason(e.target.value)}
                      placeholder="Style, tactical fit, budget or step-up note..."
                      className="w-full px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right panel: Scouting Status */}
            <div className="pn p-5 space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                SCOUTING STATUS · <Lock className="w-3 h-3" /> SPORTING DIRECTOR
              </div>
              <div className="font-display text-4xl font-extrabold uppercase tracking-[0.03em] text-[var(--text)] leading-none pt-1">
                {scoutingStatus || "MONITORING"}
              </div>
              {canEditScoutingStatus ? (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {SPONDA_SCOUTING_STATUS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setScoutingStatus(st)}
                      className={monoChip(scoutingStatus === st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[12px] text-[var(--text-muted)]">
                  Read-only here. Changed from the sporting director&apos;s view.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 4: TAGS & WEAKNESSES (3d)                               */}
        {/* ============================================================ */}
        {step === 4 && (
          <div className="space-y-4">
            {/* Step 4 Sub-tabs: TAGS | WEAKNESSES | SIMILAR PLAYERS (21c / 21d) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["tags", `TAGS · ${sortedSelectedTags.length}`],
                  ["weaknesses", `WEAKNESSES · ${sortedSelectedWeaknesses.length}`],
                  ["similar", `SIMILAR PLAYERS · ${similarPlayers.length}`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStep4Tab(k)}
                  className={`px-3 py-1.5 border font-mono text-[10.5px] uppercase tracking-[0.08em] cursor-pointer ${
                    step4Tab === k
                      ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                      : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {step4Tab === "similar" ? (
              /* SIMILAR PLAYERS 2-COL VIEW (21d) */
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                <div className="pn p-5 space-y-3">
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    WHO DOES SHE REMIND YOU OF? · ANY PLAYER IN THE DATABASE
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
                    <input
                      type="text"
                      value={simSearch}
                      disabled={similarPlayers.length >= 5}
                      onChange={async (e) => {
                        const q = e.target.value;
                        setSimSearch(q);
                        if (q.trim().length < 2) {
                          setSimResults([]);
                          return;
                        }
                        try {
                          const r = await fetch(`/api/players?search=${encodeURIComponent(q.trim())}&limit=8`);
                          if (r.ok) {
                            const j = await r.json();
                            const list = Array.isArray(j.players) ? j.players : Array.isArray(j) ? j : [];
                            setSimResults(
                              list.filter(
                                (pl: any) =>
                                  pl.id !== playerId && !similarPlayers.some((s) => s.playerId === pl.id)
                              )
                            );
                          }
                        } catch {
                          setSimResults([]);
                        }
                      }}
                      placeholder="Search player..."
                      className="w-full pl-9 pr-16 py-2.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
                      UP TO 5
                    </span>
                  </div>
                  {simResults.length > 0 && (
                    <div className="border border-[var(--rule-strong)] bg-[#0C0C0C] divide-y divide-[var(--rule)] max-h-64 overflow-y-auto">
                      {simResults.slice(0, 6).map((pl: any) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setSimilarPlayers((prev) =>
                              prev.length >= 5
                                ? prev
                                : [
                                    ...prev,
                                    {
                                      playerId: pl.id,
                                      name: pl.matchName || pl.name,
                                      club: pl.teamName || "",
                                      position: pl.position || "",
                                      photoUrl: pl.photoUrl || null,
                                      leagueScore: pl.notaGlobal ?? null,
                                      reason: "",
                                    },
                                  ]
                            );
                            setSimSearch("");
                            setSimResults([]);
                          }}
                          className="w-full px-3 py-2.5 text-left hover:bg-[var(--hi)] flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-[var(--hi)] border border-[var(--rule-strong)] shrink-0">
                              {pl.photoUrl && <img src={pl.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13px] font-bold text-white truncate">{pl.matchName || pl.name}</div>
                              <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                                {[pl.position, pl.teamName].filter(Boolean).join(" · ")}
                              </div>
                            </div>
                          </div>
                          {pl.notaGlobal != null && (
                            <span className="font-score text-[18px] font-bold shrink-0" style={{ color: scoreColor(Math.round(pl.notaGlobal), 100) }}>
                              {Math.round(pl.notaGlobal)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[var(--text-dim)] pt-1">
                    THE PLAYER GETS THIS LINK TOO: {playerName.toUpperCase()} APPEARS IN HER &ldquo;SIMILAR PLAYERS&rdquo;, TAGGED BY YOU
                  </div>
                </div>

                <div className="pn p-5 space-y-3">
                  <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    ADDED · {similarPlayers.length}
                  </div>
                  {similarPlayers.length > 0 ? (
                    <div className="space-y-3">
                      {similarPlayers.map((sim: any, idx) => (
                        <div key={sim.playerId} className="p-3.5 border border-[var(--rule-strong)] bg-[#0C0C0C] space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full overflow-hidden bg-[var(--hi)] border border-[var(--rule-strong)] shrink-0">
                                {sim.photoUrl && <img src={sim.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[14px] font-bold text-white truncate">{sim.name}</div>
                                <div className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                                  {[sim.position, sim.club].filter(Boolean).join(" · ")}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {sim.leagueScore != null && (
                                <span className="font-score text-[20px] font-bold" style={{ color: scoreColor(Math.round(sim.leagueScore), 100) }}>
                                  {Math.round(sim.leagueScore)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setSimilarPlayers((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-[var(--text-muted)] hover:text-[#D21F12] font-mono text-[13px] px-1 cursor-pointer"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                          <div>
                            <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-dim)] mb-1">
                              WHY IS SHE SIMILAR? · OPTIONAL
                            </div>
                            <input
                              type="text"
                              value={sim.reason || ""}
                              onChange={(e) =>
                                setSimilarPlayers((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, reason: e.target.value } : item))
                                )
                              }
                              placeholder="Same build-up role, two-footed, arrives late in the box..."
                              className="w-full px-3 py-2 bg-transparent border border-[var(--panel-border)] text-[12px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--text)]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-8 text-center font-mono text-[11px] text-[var(--text-dim)]">
                      Search on the left to tag up to 5 similar players.
                    </div>
                  )}
                </div>
              </div>
            ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 items-start">
            {/* Left panel: Search, Category Tabs, 3-col Tag Grid, Specialities */}
            <div className="pn p-5 space-y-4">
              {/* Search or Create Tag directly */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
                    <input
                      type="text"
                      value={tagSearch}
                      onChange={(e) => setTagSearch(e.target.value)}
                      placeholder="Search or create a tag..."
                      className="w-full pl-9 pr-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                    />
                  </div>
                  {tagSearch.trim() &&
                    !visibleTagCategories.some((c) =>
                      c.tags.some((t) => t.toLowerCase() === tagSearch.trim().toLowerCase())
                    ) && (
                      <div className="flex flex-wrap items-center gap-1.5 w-full pt-1">
                        <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                          + Create &ldquo;{tagSearch.trim()}&rdquo; in:
                        </span>
                        {visibleTagCategories.map((c) => (
                          <button
                            key={c.category}
                            type="button"
                            onClick={() => {
                              const lbl = tagSearch.trim();
                              handleAddToLibrary("tag", c.category, lbl);
                              setTagLevels((prev) => ({ ...prev, [lbl]: 1 }));
                              setTagCreateToast({ label: lbl, kind: "tag" });
                              setTimeout(() => setTagCreateToast(null), 4000);
                              setTagSearch("");
                            }}
                            className={`px-2 py-1 border font-mono text-[9.5px] uppercase cursor-pointer ${
                              activeTagCat === c.category
                                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                                : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                            }`}
                          >
                            {c.category}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const lbl = tagSearch.trim();
                            handleAddToLibrary("weakness", "Weaknesses", lbl);
                            setWeaknessLevels((prev) => ({ ...prev, [lbl]: 1 }));
                            setTagCreateToast({ label: lbl, kind: "weakness" });
                            setTimeout(() => setTagCreateToast(null), 4000);
                            setTagSearch("");
                          }}
                          className="px-2 py-1 border border-[#D21F12]/50 font-mono text-[9.5px] uppercase text-[#D21F12] hover:bg-[#D21F12]/10 cursor-pointer"
                        >
                          Weakness
                        </button>
                      </div>
                    )}
                </div>
                {tagCreateToast && (
                  <div className="flex items-center justify-between border border-[var(--rule-strong)] bg-[#0C0C0C] px-3 py-1.5 font-mono text-[10px] uppercase text-[var(--text)]">
                    <span>✓ &ldquo;{tagCreateToast.label}&rdquo; SAVED TO LIBRARY · AVAILABLE IN ALL REPORTS</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (tagCreateToast.kind === "tag") {
                          setTagLevels((prev) => {
                            const n = { ...prev };
                            delete n[tagCreateToast.label];
                            return n;
                          });
                        } else {
                          setWeaknessLevels((prev) => {
                            const n = { ...prev };
                            delete n[tagCreateToast.label];
                            return n;
                          });
                        }
                        setTagCreateToast(null);
                      }}
                      className="underline text-[var(--text-muted)] hover:text-[var(--text)] ml-3 cursor-pointer"
                    >
                      UNDO
                    </button>
                  </div>
                )}
                {tagSearch.trim().length >= 2 && (() => {
                  const q = tagSearch.trim().toLowerCase();
                  const near = visibleTagCategories
                    .flatMap((c) => c.tags)
                    .filter((t) => t.toLowerCase().includes(q) && t.toLowerCase() !== q)
                    .slice(0, 4);
                  return near.length > 0 ? (
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      Similar: {near.join(", ")}
                    </div>
                  ) : null;
                })()}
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
                      className={monoChip(active)}
                    >
                      {cat.category} {count > 0 ? `· ${count}` : ""}
                    </button>
                  );
                })}
              </div>

              <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                CLICK = LEVEL 1 · AGAIN = 2 · AGAIN = 3 (SIGNATURE) · AGAIN = REMOVE · RIGHT-CLICK = WEAKNESS
              </div>

              {/* 3-Column Tag Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                {(tagSearch.trim()
                  ? visibleTagCategories.flatMap((c) => c.tags)
                  : visibleTagCategories.find((c) => c.category === activeTagCat)?.tags || []
                )
                  .filter((t) => !tagSearch.trim() || t.toLowerCase().includes(tagSearch.toLowerCase()))
                  .map((tag) => {
                    const lvl = tagLevels[tag];
                    const isWeak = !!weaknessLevels[tag];

                    let cls =
                      "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:border-[var(--rule-strong)] hover:text-[var(--text)]";
                    if (lvl === 3) {
                      cls = "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold shadow-sm";
                    } else if (lvl === 2) {
                      cls = "bg-transparent text-[var(--text)] border-[var(--text)]";
                    } else if (lvl === 1) {
                      cls = "bg-transparent text-[var(--text)] border-[var(--rule-strong)]";
                    }

                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => cycleTagLevel(tag)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          cycleWeaknessLevel(tag);
                        }}
                        className={`px-3 py-2.5 border text-left text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${cls}`}
                      >
                        <span className="truncate">
                          {lvl === 3 ? `★ ${tag}` : tag}
                        </span>
                        {lvl === 3 ? (
                          <span className="font-mono text-[9px] uppercase tracking-[0.06em] px-1 py-0.5 bg-[var(--ink)] text-[var(--paper)] shrink-0">
                            SIGNATURE
                          </span>
                        ) : lvl ? (
                          <TagLevelBars level={lvl} />
                        ) : isWeak ? (
                          <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#D21F12] shrink-0">
                            − WEAK
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                {!tagSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      const label = window.prompt(`New tag in ${activeTagCat}:`)?.trim();
                      if (!label) return;
                      handleAddToLibrary("tag", activeTagCat, label);
                      setTagLevels((prev) => ({ ...prev, [label]: 1 }));
                      setTagCreateToast({ label, kind: "tag" });
                      setTimeout(() => setTagCreateToast(null), 4000);
                    }}
                    className="px-3 py-2.5 border border-dashed border-[var(--panel-border)] text-left font-mono text-[11px] text-[var(--text-dim)] hover:text-[var(--text)] hover:border-[var(--rule-strong)] cursor-pointer"
                  >
                    + New tag in {activeTagCat.slice(0, 2)}
                  </button>
                )}
              </div>

              {/* Specialities · Max 3 */}
              <div className="pt-3 border-t border-[var(--rule)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    SPECIALITIES · MAX 3
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                    {specialities.length} SELECTED
                  </span>
                </div>
                <div className="space-y-2">
                  {SPONDA_SPECIALITIES.map((grp) => (
                    <div key={grp.group} className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)] w-20 shrink-0">
                        {grp.group}
                      </span>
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
                            className={monoChip(active)}
                          >
                            ○ {item}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right panel: Selected Tags + Weaknesses */}
            <div className="pn p-5 space-y-5">
              {/* Selected Tags */}
              <div className="space-y-2">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--rule)]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    SELECTED ({sortedSelectedTags.length})
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                    LEVELS
                  </span>
                </div>

                {sortedSelectedTags.length > 0 ? (
                  <div className="divide-y divide-[var(--rule)]">
                    {sortedSelectedTags.map(([tag, lvl]) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => cycleTagLevel(tag)}
                        title="Click to cycle level or remove"
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--hi)]/50 transition-colors cursor-pointer"
                      >
                        <span className="text-[12px] text-[var(--text)] truncate">{tag}</span>
                        <TagLevelBars level={lvl} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="py-3 font-mono text-[10.5px] text-[var(--text-dim)]">
                    Select at least 3 tags from the grid.
                  </div>
                )}
              </div>

              {/* Weaknesses */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--rule)]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    WEAKNESSES ({sortedSelectedWeaknesses.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowWeaknessPicker((v) => !v)}
                    className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    {showWeaknessPicker ? "HIDE LIST" : "+ BROWSE / CREATE"}
                  </button>
                </div>

                {sortedSelectedWeaknesses.length > 0 && (
                  <div className="divide-y divide-[var(--rule)]">
                    {sortedSelectedWeaknesses.map(([w, lvl]) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => cycleWeaknessLevel(w)}
                        title="Click to cycle severity or remove"
                        className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--hi)]/50 transition-colors cursor-pointer"
                      >
                        <span className="text-[12px] text-[var(--text)] truncate">
                          <span className="text-[#D21F12] font-bold mr-1.5">−</span>
                          {w}
                        </span>
                        <TagLevelBars level={lvl} isWeakness />
                      </button>
                    ))}
                  </div>
                )}

                {showWeaknessPicker && (
                  <div className="space-y-3 pt-2 border-t border-[var(--rule)]">
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {groupedWeaknesses.map((grp) => (
                        <div key={grp.category} className="space-y-1">
                          <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                            {grp.category}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {grp.items.map((item) => {
                              const lvl = weaknessLevels[item];
                              return (
                                <button
                                  key={item}
                                  type="button"
                                  onClick={() => cycleWeaknessLevel(item)}
                                  className={`px-2 py-1 border font-mono text-[10px] inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    lvl
                                      ? "border-[#D21F12] text-[var(--text)] bg-[#D21F12]/10"
                                      : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                                  }`}
                                >
                                  <span>{item}</span>
                                  {lvl && <span className="text-[#D21F12] font-bold">L{lvl}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[var(--rule)]">
                      <div className="flex flex-wrap gap-1">
                        {SPONDA_WEAKNESS_GROUPS.map((g) => (
                          <button
                            key={g.category}
                            type="button"
                            onClick={() => setNewWeaknessCat(g.category)}
                            className={`px-2 py-0.5 border font-mono text-[9.5px] uppercase ${
                              newWeaknessCat === g.category
                                ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                                : "border-[var(--panel-border)] text-[var(--text-muted)]"
                            }`}
                          >
                            {g.category}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newWeaknessInput}
                          onChange={(e) => setNewWeaknessInput(e.target.value)}
                          placeholder={`Create weakness in ${newWeaknessCat}...`}
                          className="flex-1 px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newWeaknessInput.trim()) return;
                            const lbl = newWeaknessInput.trim();
                            handleAddToLibrary("weakness", newWeaknessCat, lbl);
                            setWeaknessLevels((prev) => ({ ...prev, [lbl]: 1 }));
                            setNewWeaknessInput("");
                          }}
                          className="px-3 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase"
                        >
                          + ADD
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {!showWeaknessPicker && (
                  <button
                    type="button"
                    onClick={() => setShowWeaknessPicker(true)}
                    className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-dim)] hover:text-[var(--text)] pt-1 inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> CREATE WEAKNESS
                  </button>
                )}
              </div>

              {/* Similar Players by Scout (max 5) */}
              <div className="pn p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--rule)]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    SIMILAR PLAYERS · BY SCOUT
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-dim)]">
                    {similarPlayers.length}/5
                  </span>
                </div>

                {similarPlayers.length < 5 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-dim)]" />
                    <input
                      type="text"
                      value={simSearch}
                      onChange={async (e) => {
                        const q = e.target.value;
                        setSimSearch(q);
                        if (q.trim().length < 2) {
                          setSimResults([]);
                          return;
                        }
                        try {
                          const r = await fetch(`/api/players?search=${encodeURIComponent(q.trim())}&limit=8`);
                          if (r.ok) {
                            const j = await r.json();
                            const list = Array.isArray(j.players) ? j.players : Array.isArray(j) ? j : [];
                            setSimResults(
                              list.filter(
                                (pl: any) =>
                                  pl.id !== playerId && !similarPlayers.some((s) => s.playerId === pl.id)
                              )
                            );
                          }
                        } catch {
                          setSimResults([]);
                        }
                      }}
                      placeholder="Search player to tag as similar..."
                      className="w-full pl-9 pr-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                    />
                    {simResults.length > 0 && (
                      <div className="absolute z-20 left-0 right-0 mt-1 max-h-48 overflow-y-auto bg-[#0C0C0C] border border-[var(--rule-strong)] divide-y divide-[var(--rule)] shadow-xl">
                        {simResults.slice(0, 6).map((pl: any) => (
                          <button
                            key={pl.id}
                            type="button"
                            onClick={() => {
                              setSimilarPlayers((prev) =>
                                prev.length >= 5
                                  ? prev
                                  : [
                                      ...prev,
                                      {
                                        playerId: pl.id,
                                        name: pl.matchName || pl.name,
                                        club: pl.teamName || "",
                                        position: pl.position || "",
                                        reason: "",
                                      },
                                    ]
                              );
                              setSimSearch("");
                              setSimResults([]);
                            }}
                            className="w-full px-3 py-2 text-left text-[12px] hover:bg-[var(--hi)] flex items-center justify-between gap-2"
                          >
                            <span className="font-semibold text-white truncate">{pl.matchName || pl.name}</span>
                            <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                              {pl.teamName || "—"} {pl.position ? `· ${pl.position}` : ""}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {similarPlayers.length > 0 ? (
                  <div className="space-y-2">
                    {similarPlayers.map((sim, idx) => (
                      <div key={sim.playerId} className="p-2.5 border border-[var(--rule-strong)] bg-[#0C0C0C] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[12px] font-bold text-white truncate block">{sim.name}</span>
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">
                              {sim.club || "—"} {sim.position ? `· ${sim.position}` : ""}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSimilarPlayers((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-[var(--text-muted)] hover:text-[#D21F12] font-mono text-[11px] px-1"
                          >
                            ×
                          </button>
                        </div>
                        <input
                          type="text"
                          value={sim.reason || ""}
                          onChange={(e) =>
                            setSimilarPlayers((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, reason: e.target.value } : item))
                            )
                          }
                          placeholder="Why similar? (optional, e.g. same left-footed profile)"
                          className="w-full px-2 py-1 bg-transparent border border-[var(--panel-border)] text-[11px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--text)]"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-[var(--text-dim)]">
                    Tag up to 5 similar players (shown on both profiles).
                  </div>
                )}
              </div>
            </div>
          </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* STEP 5: DECISION & NOTES (3e)                                */}
        {/* ============================================================ */}
        {step === 5 && (
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4 items-start">
            {/* Left panel: Scout Decision, Transfer Risk, Pros/Cons, Opinion */}
            <div className="pn p-5 space-y-5">
              {/* Scout Decision */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  SCOUT DECISION · REQUIRED
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {SPONDA_SCOUT_DECISION.map((dec) => {
                    const active = scoutDecision === dec;
                    return (
                      <button
                        key={dec}
                        type="button"
                        onClick={() => setScoutDecision(dec)}
                        className={`py-4 px-3 border font-display text-2xl sm:text-3xl font-extrabold tracking-[0.02em] transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)]"
                            : "bg-transparent text-[var(--text)] border-[var(--panel-border)] hover:border-[var(--rule-strong)]"
                        }`}
                      >
                        {dec}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Transfer Risk · Why? */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  TRANSFER RISK · WHY?
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {SPONDA_TRANSFER_RISK.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setTransferRisk(r)}
                      className={monoChip(transferRisk === r)}
                    >
                      {r}
                    </button>
                  ))}
                  <span className="w-2" />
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
                        className={monoChip(active)}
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
                    className="w-full px-3 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                  />
                )}
              </div>

              {/* Pros & Cons */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[
                  {
                    title: "PROS",
                    symbol: "+",
                    symbolColor: "#6EE891",
                    items: prosList,
                    setItems: setProsList,
                    draft: proDraft,
                    setDraft: setProDraft,
                  },
                  {
                    title: "CONS",
                    symbol: "−",
                    symbolColor: "#D21F12",
                    items: consList,
                    setItems: setConsList,
                    draft: conDraft,
                    setDraft: setConDraft,
                  },
                ].map((col) => (
                  <div key={col.title} className="space-y-2">
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                      {col.title} · {col.items.length} POINTS
                    </div>
                    <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                      {col.items.map((item, idx) => (
                        <div key={idx} className="py-2 flex items-center gap-2 text-[12px]">
                          <span className="font-mono font-bold shrink-0" style={{ color: col.symbolColor }}>
                            {col.symbol}
                          </span>
                          <span className="flex-1 text-[var(--text)]">{item}</span>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const next = [...col.items];
                              [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                              col.setItems(next);
                            }}
                            className="text-[var(--text-dim)] hover:text-[var(--text)] disabled:opacity-20"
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
                            className="text-[var(--text-dim)] hover:text-[var(--text)] disabled:opacity-20"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => col.setItems(col.items.filter((_, i) => i !== idx))}
                            className="text-[var(--text-dim)] hover:text-[#D21F12]"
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
                      placeholder="TYPE, ENTER = NEW POINT"
                      className="w-full px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] text-[var(--text)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--text)]"
                    />
                  </div>
                ))}
              </div>

              {/* Scout Opinion */}
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  SCOUT OPINION
                </div>
                <textarea
                  rows={3}
                  value={scoutOpinion}
                  onChange={(e) => setScoutOpinion(e.target.value)}
                  placeholder="Write concise tactical verdict..."
                  className="w-full px-3 py-2.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-[12px] focus:outline-none focus:border-[var(--text)]"
                />
              </div>
            </div>

            {/* Right panel: Video + Visibility */}
            <div className="pn p-5 space-y-5">
              {/* Video */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    VIDEO
                  </span>
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
                    LINKS AND / OR FILES
                  </span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="url"
                    value={videoLinkInput}
                    onChange={(e) => setVideoLinkInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && videoLinkInput.trim()) {
                        e.preventDefault();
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
                      }
                    }}
                    placeholder="Paste link (Wyscout, Hudl, Vimeo, YouTube...)"
                    className="flex-1 px-3 py-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[var(--text)] placeholder:text-[var(--text-dim)] text-xs focus:outline-none focus:border-[var(--text)]"
                  />
                  <button
                    type="button"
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
                    className="px-3 py-2 border border-[var(--panel-border)] font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
                  >
                    + ADD
                  </button>
                </div>

                {/* Drag & Drop box (uploads MP4/MOV to Supabase report-videos bucket) */}
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={async (e) => {
                    e.preventDefault();
                    const files = Array.from(e.dataTransfer.files || []);
                    for (const f of files) {
                      const fd = new FormData();
                      fd.append("file", f);
                      const res = await fetch("/api/reports/upload-video", { method: "POST", body: fd });
                      const j = await res.json().catch(() => ({}));
                      const url = res.ok && j.url ? j.url : URL.createObjectURL(f);
                      setVideos((prev) => [
                        ...prev,
                        { url, title: j.title || f.name, isMain: prev.length === 0, kind: "file", provider: j.provider || "MP4" },
                      ]);
                    }
                  }}
                  className="block w-full py-6 px-4 border border-dashed border-[var(--panel-border)] hover:border-[var(--rule-strong)] text-center font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] cursor-pointer transition-colors"
                >
                  DRAG &amp; DROP MP4 / MOV (MAX 50 MB)
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const fd = new FormData();
                      fd.append("file", f);
                      const res = await fetch("/api/reports/upload-video", { method: "POST", body: fd });
                      const j = await res.json().catch(() => ({}));
                      const url = res.ok && j.url ? j.url : URL.createObjectURL(f);
                      setVideos((prev) => [
                        ...prev,
                        { url, title: j.title || f.name, isMain: prev.length === 0, kind: "file", provider: j.provider || "MP4" },
                      ]);
                    }}
                  />
                </label>

                {/* Video List with Thumbnail Previews */}
                {videos.length > 0 && (
                  <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)]">
                    {videos.map((v, idx) => {
                      const meta = videoMetaMap[v.url];
                      const isDirect = v.kind === "file" || v.url.startsWith("blob:") || meta?.isDirectVideo;
                      return (
                        <div key={idx} className="p-3 border border-[var(--rule-strong)] bg-[#0C0C0C] space-y-2">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewVideo({
                                  url: v.url,
                                  title: v.title || meta?.title || "Video clip",
                                  embedUrl: meta?.embedUrl || v.url,
                                  isDirectVideo: isDirect,
                                })
                              }
                              className="group relative w-28 h-16 shrink-0 border border-[var(--rule-strong)] bg-[#0A0A0A] overflow-hidden flex items-center justify-center cursor-pointer"
                              title="Preview video"
                            >
                              {meta?.thumbnailUrl ? (
                                <img src={meta.thumbnailUrl} alt="" className="w-full h-full object-cover opacity-80 group-hover:opacity-100" />
                              ) : isDirect ? (
                                <video src={`${v.url}#t=1`} muted playsInline preload="metadata" className="w-full h-full object-cover opacity-80 pointer-events-none" />
                              ) : null}
                              <span className="absolute w-7 h-7 rounded-full border border-white/80 bg-black/60 text-white flex items-center justify-center text-[10px]">
                                ▶
                              </span>
                            </button>
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#6EE891]">
                                PREVIEW GENERATED ✓
                              </div>
                              <input
                                type="text"
                                value={v.title === v.url && meta?.title ? meta.title : v.title}
                                onChange={(e) =>
                                  setVideos((prev) => prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)))
                                }
                                placeholder="Title shown on the report"
                                className="w-full px-2.5 py-1.5 bg-transparent border border-[var(--panel-border)] text-[12px] font-bold text-white focus:outline-none focus:border-[var(--text)]"
                              />
                              <div className="flex items-center justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
                                <span>{v.provider || (v.kind === "file" ? "MP4" : "LINK")}</span>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setVideos((prev) => prev.map((item, i) => ({ ...item, isMain: i === idx })))}
                                    className={`cursor-pointer ${v.isMain ? "text-white font-bold" : "hover:text-white"}`}
                                  >
                                    {v.isMain ? "MAIN" : "SET MAIN"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setVideos((prev) => prev.filter((_, i) => i !== idx))}
                                    className="hover:text-[#D21F12] cursor-pointer"
                                  >
                                    × REMOVE
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Inline Video Preview Player */}
                {previewVideo && (
                  <div className="border border-[var(--rule-strong)] bg-[#070707] p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[10px] uppercase text-[var(--text-muted)]">
                        {previewVideo.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewVideo(null)}
                        className="font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white"
                      >
                        Close ×
                      </button>
                    </div>
                    <div className="aspect-video w-full bg-black overflow-hidden">
                      {previewVideo.isDirectVideo ? (
                        <video src={previewVideo.url} controls autoPlay className="w-full h-full" />
                      ) : (
                        <iframe
                          src={previewVideo.embedUrl || previewVideo.url}
                          title={previewVideo.title}
                          className="w-full h-full border-0"
                          allow="autoplay; encrypted-media; picture-in-picture"
                          allowFullScreen
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Matches Observed (21e) */}
              <div className="space-y-2 pt-3 border-t border-[var(--rule)]">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  MATCHES OBSERVED · ADDED AUTOMATICALLY FROM MATCH REPORTS
                </div>
                {autoSummary.recentMatches.length > 0 ? (
                  <div className="divide-y divide-[var(--rule)]">
                    {autoSummary.recentMatches.map((m: any, i: number) => (
                      <div key={i} className="py-1.5 flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono text-[10.5px] text-[var(--text-dim)] shrink-0">
                          {m.date ? new Date(m.date).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" }) : "—"}
                        </span>
                        <span className="text-[var(--text)] font-medium truncate flex-1">
                          {m.homeTeam} – {m.awayTeam}
                        </span>
                        {m.rating != null && (
                          <span className="font-mono text-[12px] font-bold" style={{ color: scoreColor(Number(m.rating), 10) }}>
                            {Number(m.rating).toFixed(1)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="font-mono text-[10px] text-[var(--text-dim)]">No match reports yet.</div>
                )}
              </div>

              {/* Visibility */}
              <div className="space-y-2 pt-2 border-t border-[var(--rule)]">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  VISIBILITY
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VISIBILITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setVisibility(opt.value)}
                      className={monoChip(visibility === opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
