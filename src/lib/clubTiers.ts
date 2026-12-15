export type LeagueTier = "L1" | "L2" | "L3" | "L4" | "L5";
export type ClubTier = "T1" | "T2" | "T3" | "T4" | "T5" | "T6" | "T7";

export const LEAGUE_TIERS: { id: LeagueTier; label: string; description: string }[] = [
  { id: "L1", label: "L1", description: "Top 5 / Elite" },
  { id: "L2", label: "L2", description: "Strong 1st Division" },
  { id: "L3", label: "L3", description: "Mid 1st Division" },
  { id: "L4", label: "L4", description: "Lower 1st / Top 2nd" },
  { id: "L5", label: "L5", description: "2nd Division / Developing" },
];

export const CLUB_TIERS: { id: ClubTier; name: string; examples: string }[] = [
  { id: "T1", name: "Elite", examples: "Barça, Lyon, Chelsea, Arsenal" },
  { id: "T2", name: "European top", examples: "Wolfsburg, Bayern, PSG, Man City" },
  { id: "T3", name: "Strong 1st division", examples: "Top-half WSL / Liga F" },
  { id: "T4", name: "Mid 1st division", examples: "Mid-table 1st division" },
  { id: "T5", name: "Lower 1st division", examples: "Relegation battle" },
  { id: "T6", name: "Top 2nd division", examples: "Promotion contenders" },
  { id: "T7", name: "2nd division", examples: "Rest of 2nd division" },
];

export const CLUB_TIER_MAP = new Map(CLUB_TIERS.map((t) => [t.id, t]));
export const LEAGUE_TIER_MAP = new Map(LEAGUE_TIERS.map((t) => [t.id, t]));

export type PositionGroupKey = "GOALKEEPERS" | "DEFENDERS" | "MIDFIELDERS" | "FORWARDS";

export const POSITION_GROUP_ORDER: PositionGroupKey[] = [
  "GOALKEEPERS",
  "DEFENDERS",
  "MIDFIELDERS",
  "FORWARDS",
];

export function normalizeClubKey(name?: string | null): string {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|cd|ud|sd|rcd|ac|as|us|ss|sc|sv|vfl|vfb|tsg|rb|fsv|bsc|fk|bk|if|ik|sk|afc|wfc|women|womens|woman|ladies|femenino|femenina|femeni|femminile|feminin|feminine|frauen|damer|kvinner|deportivo|club)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function getPositionGroup(pos?: string | null): PositionGroupKey {
  const s = (pos || "").toLowerCase();
  if (s.includes("porter") || s.includes("goalkeeper") || s === "gk") return "GOALKEEPERS";
  // Before the defenders: "Mediocentro Defensivo", "Defensive Midfielder" and "Central Midfielder" are midfielders
  if (s.includes("medio") || s.includes("midfield") || s.includes("pivote")) return "MIDFIELDERS";
  if (
    s.includes("defens") ||
    s.includes("lateral") ||
    s.includes("central") ||
    s.includes("back") ||
    s === "cb" ||
    s === "rcb" ||
    s === "lcb" ||
    s === "rb" ||
    s === "lb" ||
    s === "rwb" ||
    s === "lwb" ||
    s === "fb"
  ) {
    return "DEFENDERS";
  }
  if (
    s.includes("delanter") ||
    s.includes("extremo") ||
    s.includes("striker") ||
    s.includes("forward") ||
    s.includes("winger") ||
    s === "st" ||
    s === "cf" ||
    s === "rw" ||
    s === "lw" ||
    s === "win"
  ) {
    return "FORWARDS";
  }
  return "MIDFIELDERS";
}
