/** Region tab of the league filter (15g) for a league's country, as each provider writes it. */
export type Region = "Europe" | "Americas" | "Asia & Oceania" | "Africa" | "International";
export const REGIONS: Region[] = ["Europe", "Americas", "Asia & Oceania", "Africa", "International"];

const AMERICAS = ["argentina", "bolivia", "brazil", "canada", "chile", "colombia", "costa rica", "ecuador", "jamaica", "mexico", "panama", "paraguay", "peru", "united states", "uruguay", "usa", "venezuela"];
const ASIA_OCEANIA = ["australia", "china", "chinese taipei", "chinese taipei (taiwan)", "india", "indonesia", "indonesien", "iran", "japan", "jordan", "korea republic", "malaysia", "new zealand", "philippines", "republik korea (südkorea)", "saudi arabia", "saudi arabien", "south korea", "thailand", "united arab emirates", "uzbekistan", "vietnam"];
const AFRICA = ["algeria", "cameroon", "egypt", "ghana", "ivory coast", "kenya", "morocco", "nigeria", "senegal", "south africa", "tanzania", "tunisia", "zambia"];
const INTERNATIONAL = ["internacional", "international", "world", "europe", "africa", "asia", "oceania", "south america", "n/c america"];

/** null = country unknown: only under "All". */
export function regionOf(country?: string | null): Region | null {
  const c = (country || "").trim().toLowerCase();
  if (!c || c === "other") return null;
  if (INTERNATIONAL.includes(c)) return "International";
  if (AMERICAS.includes(c)) return "Americas";
  if (ASIA_OCEANIA.includes(c)) return "Asia & Oceania";
  if (AFRICA.includes(c)) return "Africa";
  return "Europe";
}
