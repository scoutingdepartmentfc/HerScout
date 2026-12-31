/**
 * SPONDA Scouting Report Constants, Enums, and Scoring Formulas
 * Aligned with SPEC.md (§4, §6.1–6.3) and enums.json.
 */

export type PillarName = "Technique" | "Game Vision" | "Decision Making" | "Pace" | "Strength";
export type PositionCode = "GK" | "RB/LB" | "CB" | "DMF" | "MF" | "OMF" | "WIN" | "CF";
export type ClubTierId = "T1" | "T2" | "T3" | "T4" | "T5" | "T6" | "T7";

export interface PillarEntry {
  pillar: PillarName;
  value: number; // 1–10
  score: number; // 0–100 via PILLAR_BLOCKS_TO_SCORE
  dataScore?: number | null;
  comment?: string;
  consistencyNote?: string;
}

export interface VideoEntry {
  url: string;
  title: string;
  isMain: boolean;
  kind: "link" | "file";
  thumbnailUrl?: string;
  duration?: string;
  provider?: string;
}

export interface SimilarPlayerTagEntry {
  playerId: string;
  name?: string;
  playerName?: string;
  position?: string;
  club?: string;
  country?: string;
  photoUrl?: string | null;
  leagueScore?: number | null;
  reason?: string;
}

export interface FitClubPick {
  id: string;
  name: string;
  badgeUrl?: string | null;
  league?: string;
}

export interface SpondaReportData {
  scoutName?: string;
  ratingStars?: number;          // 0.5 to 5, step 0.5 (now)
  ratingPotentialStars?: number; // 0.5 to 5, step 0.5 (potential)
  bestPosition?: string[];       // [PositionCode]
  secondaryPositions?: string[]; // max 3
  role?: string;
  roleIn2Yrs?: string;
  reputation?: string;
  reputationPotential?: string;
  developmentPotential?: string;
  scoutingStatus?: string;
  typeOfPlayer?: string;
  playerTypes?: string[];        // multi-select up to 3 (first = main)
  positionalProfile?: string;    // legacy single string
  positionalProfiles?: string[]; // multi-select
  pillars?: PillarEntry[];
  templateVersion?: number;
  mentalityComment?: string;
  scoutScore?: number;
  dataScore?: number | null;
  tecTacTags?: string[];         // flat list (backwards compatible)
  tagLevels?: Record<string, 1 | 2 | 3>;
  debilities?: string[];         // flat list (backwards compatible)
  weaknessLevels?: Record<string, 1 | 2 | 3>;
  transferRisk?: string;
  transferRiskReasons?: string[];
  transferRiskOther?: string;
  scoutDecision?: string;
  specialities?: string[];       // max 3
  clubsStatus?: string;          // legacy
  tierNow?: ClubTierId;
  tierAlso?: ClubTierId[];
  tierPotential?: ClubTierId;
  fitLeagues?: string[];
  fitClubs?: FitClubPick[];
  fitWhy?: string;
  similarPlayers?: SimilarPlayerTagEntry[];
  pros?: string;                 // legacy newline string
  cons?: string;                 // legacy newline string
  prosList?: string[];           // bullet list
  consList?: string[];           // bullet list
  scoutOpinion?: string;
  videoUrl?: string;             // legacy main url
  videos?: VideoEntry[];
  starsOnly?: boolean;
  matchReportRowId?: string;
  matchStatus?: string;
  tagsSeen?: string[];
  mode?: string;
}

export const SPONDA_ROLES = ["Key Player", "Starter", "Bench", "Depth", "To Develop"];
export const SPONDA_REPUTATION = ["Regional", "National", "Global"];
export const SPONDA_DEVELOPMENT_POTENTIAL = ["High", "Short", "Established", "Decreasing"];
export const SPONDA_SCOUTING_STATUS = ["To Watch", "Monitoring", "Priority", "Signed", "Declined"];
export const SPONDA_TRANSFER_RISK = ["Low", "Medium", "High"];
export const SPONDA_TRANSFER_RISK_REASONS = ["Adaptation", "Language", "Injuries", "Contract"];
export const SPONDA_SCOUT_DECISION = ["To Sign", "To Monitor", "To Decline"];

export const SPONDA_PILLARS: PillarName[] = [
  "Technique",
  "Game Vision",
  "Decision Making",
  "Pace",
  "Strength",
];

export const PILLAR_BLOCKS_TO_SCORE: Record<number, number> = {
  1: 15,
  2: 30,
  3: 42,
  4: 52,
  5: 62,
  6: 70,
  7: 78,
  8: 85,
  9: 92,
  10: 98,
};

export const PILLAR_WEIGHTS_BY_POSITION: Record<PositionCode, Record<PillarName, number>> = {
  CB: { Technique: 15, "Game Vision": 15, "Decision Making": 25, Pace: 20, Strength: 25 },
  "RB/LB": { Technique: 20, "Game Vision": 15, "Decision Making": 20, Pace: 30, Strength: 15 },
  DMF: { Technique: 25, "Game Vision": 30, "Decision Making": 25, Pace: 10, Strength: 10 },
  MF: { Technique: 30, "Game Vision": 25, "Decision Making": 25, Pace: 10, Strength: 10 },
  OMF: { Technique: 30, "Game Vision": 30, "Decision Making": 20, Pace: 15, Strength: 5 },
  WIN: { Technique: 30, "Game Vision": 15, "Decision Making": 15, Pace: 30, Strength: 10 },
  CF: { Technique: 25, "Game Vision": 10, "Decision Making": 25, Pace: 20, Strength: 20 },
  GK: { Technique: 20, "Game Vision": 20, "Decision Making": 25, Pace: 15, Strength: 20 },
};

export const SPONDA_TYPE_OF_PLAYER = [
  "Wide Player",
  "Attacking Player",
  "Defensive Player",
  "Box-to-Box Player",
  "Creative Player",
  "Physical Player",
];

export const SPONDA_POSITIONS: { code: PositionCode; label: string }[] = [
  { code: "GK", label: "Goalkeeper" },
  { code: "RB/LB", label: "Full-Back" },
  { code: "CB", label: "Centre-Back" },
  { code: "DMF", label: "Defensive Midfielder" },
  { code: "MF", label: "Central Midfielder" },
  { code: "OMF", label: "Attacking Midfielder" },
  { code: "WIN", label: "Winger" },
  { code: "CF", label: "Centre-Forward" },
];

export const SPONDA_POSITIONAL_PROFILES: Record<PositionCode, string[]> = {
  GK: ["Classic GK", "Offensive GK"],
  "RB/LB": ["Attacking Full-Back", "Defensive Full-Back", "Balance Full-Back"],
  CB: ["Offensive CB", "Classic CB"],
  DMF: ["Creative", "Stopper", "Box To Box", "Complete"],
  MF: ["Controller", "Box To Box", "2nd Line Arrival"],
  OMF: ["Classic 10", "Second Striker", "False Winger"],
  WIN: ["Classic Winger", "Interior Winger"],
  CF: ["Classic Number 9", "False 9"],
};

export const SPONDA_TEC_TAC_TAGS: { category: string; gkOnly?: boolean; tags: string[] }[] = [
  {
    category: "01 On the ball",
    tags: [
      "Skill",
      "Oriented Reception",
      "Between-Lines Reception",
      "Pressure Reception",
      "Line-Breaking Pass",
      "Quick Turns",
      "Driving Line-Breaker",
      "1v1",
      "Tight-Space Dribbling",
      "First Control Offensive",
      "Ball Protector",
      "Weak-Foot Dominant",
      "Magic Pass",
      "Long Pass",
      "Magic Foot",
      "Penetrating the Area",
      "Long Shooter",
      "Cut-Back into the Area",
      "Goal Hunter",
      "First-Touch Passer",
      "Header",
      "Crosser",
    ],
  },
  {
    category: "02 Off the ball",
    tags: [
      "Runs in Behind",
      "Blind-Side Movement",
      "Between-Lines Movement",
      "Width Creation",
      "Space Creation",
      "Box Arrival",
      "Late Box Arrival",
      "Overlapping Runs",
      "Interior Runs",
      "Defensive Duels",
      "Pressing Orientation",
      "Pressing Activation",
      "Counter-Pressing",
      "Defensive Recovery",
      "Scanning",
      "Defensive Positioning",
      "Defensive Anticipation",
      "Defensive Covering",
      "Tracking Back",
    ],
  },
  {
    category: "03 Game intelligence",
    tags: [
      "Decision Making Constancy",
      "Game Vision",
      "Spatial Awareness",
      "Wants the Ball",
      "Tactical Adaptability",
      "Risk Assessment",
      "Transitions",
      "Anticipation",
    ],
  },
  {
    category: "04 Personality",
    tags: ["Leader", "Veteran", "Key Moments Decisive", "Team Player", "Top Star"],
  },
  {
    category: "GK",
    gkOnly: true,
    tags: ["Aerial Balls", "MF Passer", "GK 1v1", "Ground Balls", "Penalty Specialist", "Advanced GK"],
  },
];

export const SPONDA_WEAKNESS_GROUPS: { category: string; items: string[] }[] = [
  {
    category: "Technical",
    items: ["Limited Passer", "First Touch Under Pressure", "Weak-Foot Reliance", "Finishing Consistency", "Crossing Accuracy"],
  },
  {
    category: "Tactical",
    items: ["Balls Behind Defense", "Defensive 1v1", "Positional Discipline", "Tracking Back", "Set-Piece Marking"],
  },
  {
    category: "Game intelligence",
    items: ["Inconsistent Decision Making", "Slow Transitions", "Scanning Frequency", "Risk Assessment"],
  },
  {
    category: "Physical",
    items: ["Recovery Pace", "Aerial Duels", "Physical Stamina", "Strength in Duels"],
  },
  {
    category: "Mental",
    items: ["Composure Under Pressure", "Consistency Across 90'", "Body Language"],
  },
  {
    category: "Goalkeeping",
    items: ["Penalties", "Aerial Balls", "Distribution Under Press", "1v1 Timing"],
  },
];

// Flat list for backwards compatibility
export const SPONDA_DEBILITIES: string[] = SPONDA_WEAKNESS_GROUPS.flatMap((g) => g.items);

export const SPONDA_SPECIALITIES: { group: string; items: string[] }[] = [
  {
    group: "Offensive",
    items: [
      "Bomber",
      "Final Pass",
      "Crosser",
      "Shooter",
      "Set Piece",
      "Metronome",
      "Dribbler",
      "Game Changer",
      "Arrival Finisher",
      "Cross Finisher",
    ],
  },
  {
    group: "Goalkeeper",
    items: ["Aerial Balls", "Acrobatic", "Field Player", "Penalty Stopper", "1v1 Wall"],
  },
  {
    group: "Defensive",
    items: [
      "The Wall",
      "Tackling",
      "Defensive Playmaker",
      "Old School Defense",
      "Positional",
      "Regista",
      "The 10",
      "Multipositional",
    ],
  },
  {
    group: "Physical",
    items: ["Flash", "Engine", "90' Guarantee", "Aerial Leader", "Electric"],
  },
];

export const SPONDA_SPECIALITY_DESCRIPTIONS: Record<string, string> = {
  Bomber: "Relentless penalty-box striker who attacks every loose ball and scores from half-chances.",
  "Final Pass": "Unlocks compact blocks with disguised through-balls and weighted passes in the final third.",
  Crosser: "Delivers early, whipped, and cut-back crosses with accuracy from wide zones.",
  Shooter: "Generates clean shots from distance and half-spaces with both power and placement.",
  "Set Piece": "Dead-ball specialist who creates direct danger from corners and free-kicks.",
  Metronome: "Dictates tempo under pressure, always available and rarely misplaces a progressive pass.",
  Dribbler: "Beats markers 1v1 from standing starts or at pace to break defensive structure.",
  "Game Changer": "Decisive in tight moments; creates or finishes match-winning actions out of nothing.",
  "Arrival Finisher": "Times late runs from midfield into the box to finish cut-backs and second balls.",
  "Cross Finisher": "Attacks aerial deliveries with timing, separation, and clean heading technique.",
  "Aerial Balls": "Commands the six-yard box and claims high crosses through traffic decisively.",
  Acrobatic: "Explosive reflex shot-stopper capable of reaching top-corner strikes.",
  "Field Player": "Sweeper-keeper comfortable receiving back-passes and initiating build-up under press.",
  "Penalty Stopper": "Reads takers' cues well and covers low corners decisively from the spot.",
  "1v1 Wall": "Closes angles rapidly and holds nerve in breakaway duels.",
  "The Wall": "Dominant 1v1 stopper who rarely gets beaten in channels or box duels.",
  Tackling: "Clean, well-timed ground interventions without committing unnecessary fouls.",
  "Defensive Playmaker": "Steps out from the back line to break the first press with vertical passing.",
  "Old School Defense": "No-nonsense, physical defender who prioritizes clearances, duels, and box protection.",
  Positional: "Reads space and keeps the team's shape; always in the right place to receive or cover.",
  Regista: "Deep-lying organizer who orchestrates build-up and switches play from behind the ball.",
  "The 10": "Operates between lines, linking midfield to attack with vision and final-third creativity.",
  Multipositional: "Adapts seamlessly across multiple tactical roles without drop in execution.",
  Flash: "Explosive acceleration over the first 10–15 metres that separates her from defenders.",
  Engine: "Covers huge ground box-to-box for 90 minutes with relentless high-speed repeats.",
  "90' Guarantee": "Sustains intensity, focus, and physical output from minute 1 to stoppage time.",
  "Aerial Leader": "Wins defensive and offensive headers consistently, dominating set-piece duels.",
  Electric: "Sharp, agile, and high-tempo in tight spaces with rapid change of direction.",
};

export const SPONDA_CLUB_TIERS: { id: ClubTierId; name: string; examples: string }[] = [
  { id: "T1", name: "Elite", examples: "Barça, Lyon, Chelsea, Arsenal" },
  { id: "T2", name: "European top", examples: "Wolfsburg, Bayern, PSG, Man City" },
  { id: "T3", name: "Strong 1st division", examples: "Top-half WSL / Liga F" },
  { id: "T4", name: "Mid 1st division", examples: "Mid-table 1st division" },
  { id: "T5", name: "Lower 1st division", examples: "Relegation battle" },
  { id: "T6", name: "Top 2nd division", examples: "Promotion contenders" },
  { id: "T7", name: "2nd division", examples: "Rest of 2nd division" },
];

export const SPONDA_CLUBS_STATUS = SPONDA_CLUB_TIERS.map((t) => `${t.id} · ${t.name}`);

export function normalizePositionCode(raw?: string | null): PositionCode {
  if (!raw) return "MF";
  const s = raw.trim().toUpperCase();
  if (s === "GK" || s.includes("GOALKEEPER") || s.includes("PORTER")) return "GK";
  if (s === "RB/LB" || s === "RB" || s === "LB" || s === "FB" || s === "RWB" || s === "LWB" || s.includes("FULL-BACK") || s.includes("LATERAL")) return "RB/LB";
  if (s === "CB" || s === "RCB" || s === "LCB" || s.includes("CENTRE-BACK") || s.includes("CENTRAL")) return "CB";
  if (s === "DMF" || s === "CDM" || s.includes("DEFENSIVE MID")) return "DMF";
  if (s === "OMF" || s === "CAM" || s.includes("ATTACKING MID") || s.includes("MEDIAPUNTA")) return "OMF";
  if (s === "WIN" || s === "RW" || s === "LW" || s === "W" || s.includes("WINGER") || s.includes("EXTREMO")) return "WIN";
  if (s === "CF" || s === "ST" || s.includes("FORWARD") || s.includes("STRIKER") || s.includes("DELANTER")) return "CF";
  return "MF";
}

export function computeScoutScore(pillars: PillarEntry[], bestPosition?: string | null): number {
  const code = normalizePositionCode(bestPosition);
  const weights = PILLAR_WEIGHTS_BY_POSITION[code] || PILLAR_WEIGHTS_BY_POSITION.MF;
  let total = 0;
  for (const p of pillars) {
    const sc = PILLAR_BLOCKS_TO_SCORE[Math.max(1, Math.min(10, Math.round(p.value)))] ?? 62;
    total += (sc * (weights[p.pillar] ?? 20)) / 100;
  }
  return Math.round(total);
}

/** Map Opta radar_data.metricas to the 5 data pillars (0-100) per SPEC §6.3 */
export function computeDataPillarsFromMetricas(
  metricas: Record<string, [number, number]> | null | undefined
): Record<PillarName, number | null> {
  const meanOf = (keys: string[]): number | null => {
    if (!metricas) return null;
    const vals: number[] = [];
    for (const k of keys) {
      const pair = metricas[k];
      if (Array.isArray(pair) && pair[1] != null && Number.isFinite(Number(pair[1]))) {
        const n = Number(pair[1]);
        vals.push(n <= 10 ? n * 10 : n);
      }
    }
    if (!vals.length) return null;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  return {
    Technique: meanOf(["of_pases_pct", "of_regates_pct", "of_pases_buenos_p90"]),
    "Game Vision": meanOf(["of_progresivos_p90", "of_asistencias_p90", "of_xA_p90", "of_entradas_ultimo_tercio_p90"]),
    "Decision Making": meanOf(["of_pases_rival_pct", "of_progresivos_pct", "of_participacion_pct"]),
    Pace: meanOf(["of_conducciones_progresivas_p90", "of_regates_p90"]),
    Strength: meanOf(["def_duelos_ganados_pct", "def_aereos_ganados_pct"]),
  };
}
