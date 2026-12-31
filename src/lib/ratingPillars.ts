export type PillarPosition = "GK" | "CB" | "FB" | "DM" | "CM" | "AM" | "W" | "ST";

export const PILLAR_POSITIONS: PillarPosition[] = ["GK", "CB", "FB", "DM", "CM", "AM", "W", "ST"];

export interface PillarConfig {
  name: string;
  description: string;
  weight: number;
  kind: "base" | "position";
}

export interface PositionPillarTemplate {
  base: PillarConfig[];
  position: PillarConfig[];
  mentalityMode: "comment" | "rated";
}

export const BASE_PILLAR_DEFS: { name: string; description: string; defaultWeight: number }[] = [
  { name: "Technique", description: "First touch, ball control and technical execution", defaultWeight: 20 },
  { name: "Game intelligence", description: "Reading the game, decisions and tactical awareness", defaultWeight: 15 },
  { name: "Physical", description: "Pace, strength, stamina and agility", defaultWeight: 15 },
];

export const DEFAULT_POSITION_PILLARS: Record<
  PillarPosition,
  { name: string; description: string; defaultWeight: number }[]
> = {
  GK: [
    { name: "Shot-stopping", description: "efficiency stopping shots", defaultWeight: 20 },
    { name: "Distribution", description: "play with the feet", defaultWeight: 15 },
    { name: "Aerial control", description: "crosses and high balls", defaultWeight: 15 },
  ],
  CB: [
    { name: "Defensive positioning", description: "defends the spaces", defaultWeight: 20 },
    { name: "Duels & anticipation", description: "wins duels, reads and steps in", defaultWeight: 15 },
    { name: "Build-up", description: "plays out from the back", defaultWeight: 15 },
  ],
  FB: [
    { name: "Crossing", description: "quality of the cross", defaultWeight: 20 },
    { name: "Depth defending", description: "defends balls in behind", defaultWeight: 15 },
    { name: "Progressive carrying", description: "breaks lines with the ball", defaultWeight: 15 },
  ],
  DM: [
    { name: "Body orientation", description: "receives open to progress", defaultWeight: 20 },
    { name: "Defensive duels", description: "wins her duels", defaultWeight: 15 },
    { name: "Final-third passing", description: "connects with the final third", defaultWeight: 15 },
  ],
  CM: [
    { name: "Passing", description: "passing quality", defaultWeight: 20 },
    { name: "Attacking output", description: "produces in attack", defaultWeight: 15 },
    { name: "Counter-pressing", description: "reaction after losing the ball", defaultWeight: 15 },
  ],
  AM: [
    { name: "Final pass", description: "quality of the last pass", defaultWeight: 20 },
    { name: "Between the lines", description: "positions and receives between lines", defaultWeight: 15 },
    { name: "Box arrivals", description: "gets into the opponent's box", defaultWeight: 15 },
  ],
  W: [
    { name: "Dribbling", description: "beats players 1v1", defaultWeight: 20 },
    { name: "Runs in behind", description: "attacks the space behind", defaultWeight: 15 },
    { name: "Crossing", description: "quality and timing of the cross", defaultWeight: 15 },
  ],
  ST: [
    { name: "Finishing", description: "scoring ability", defaultWeight: 20 },
    { name: "Off-ball movement", description: "movement without the ball", defaultWeight: 15 },
    { name: "Pressing", description: "presses and steers the press", defaultWeight: 15 },
  ],
};

export function defaultTemplateForPosition(pos: PillarPosition): PositionPillarTemplate {
  return {
    base: BASE_PILLAR_DEFS.map((b) => ({
      name: b.name,
      description: b.description,
      weight: b.defaultWeight,
      kind: "base",
    })),
    position: (DEFAULT_POSITION_PILLARS[pos] || DEFAULT_POSITION_PILLARS.CM).map((p) => ({
      name: p.name,
      description: p.description,
      weight: p.defaultWeight,
      kind: "position",
    })),
    mentalityMode: "comment",
  };
}

export function defaultAllTemplates(): Record<PillarPosition, PositionPillarTemplate> {
  const out = {} as Record<PillarPosition, PositionPillarTemplate>;
  for (const p of PILLAR_POSITIONS) out[p] = defaultTemplateForPosition(p);
  return out;
}

export function normalizePillarPos(raw?: string | null): PillarPosition {
  const s = (raw || "").toUpperCase();
  if (s === "GK" || s.includes("PORTER")) return "GK";
  if (s === "CB" || s.includes("CENTRAL")) return "CB";
  if (s === "FB" || s === "LB" || s === "RB" || s === "LWB" || s === "RWB" || s.includes("LATERAL")) return "FB";
  if (s === "DM" || s === "DMF" || s === "LDM" || s === "RDM") return "DM";
  if (s === "AM" || s === "AMF" || s === "CAM" || s === "LAM" || s === "RAM") return "AM";
  if (s === "W" || s === "LW" || s === "RW" || s.includes("EXTREM")) return "W";
  if (s === "ST" || s === "CF" || s.includes("DELAN")) return "ST";
  return "CM";
}

/**
 * Computes 0-100 scout score from 1-10 pillar ratings, rescaling weights when any pillar is N/A.
 * N/A never counts as 0.
 */
export function computeRescaledPillarScore(
  entries: { value: number | null; weight?: number; isNA?: boolean }[]
): number | null {
  const valid = entries.filter((e) => !e.isNA && e.value != null && Number.isFinite(e.value));
  if (!valid.length) return null;
  const totalW = valid.reduce((s, e) => s + (e.weight ?? 1), 0);
  if (totalW <= 0) return null;
  const weighted10 = valid.reduce((s, e) => s + Number(e.value) * (e.weight ?? 1), 0) / totalW;
  return Math.round(weighted10 * 10);
}
