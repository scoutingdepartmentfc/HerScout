/** Club competitions between teams from different countries, and national-team tournaments (Opta IDs).
 *  Keep in sync with COMPETICIONES_INTERNACIONALES in pipeline/config.py. */
export const INTERNATIONAL_COMPETITIONS: { id: string; name: string; region: string }[] = [
  { id: "55hcphd1ccc6eai1ms77460on", name: "UEFA Women's Champions League", region: "Europa" },
  { id: "1nwgd1b2d903fvnwgnsdadkb8", name: "UEFA Women's Europa Cup", region: "Europa" },
  { id: "1tn3f9q6oy40vivvsq3ik5awa", name: "Baltic Women's League", region: "Europa" },
  { id: "2irmeeywhndovbhbgkz37v9qs", name: "All-Island Cup", region: "Europa" },
  { id: "65oi3upjiu4lcukayuq66fhuc", name: "FIFA Women's Champions Cup", region: "Mundial" },
  { id: "3tybapqetnmdiam9exg1q4yl0", name: "Concacaf W Champions Cup", region: "Norte y Centroamérica" },
  { id: "135j6qi3ap8i3vc9hwdo4fjtg", name: "NWSL x Liga MX Femenil Summer Cup", region: "Norte y Centroamérica" },
  { id: "avrpx5lanaaxagr4h4duxj3vc", name: "CONMEBOL Libertadores Femenina", region: "Sudamérica" },
  { id: "ep4po13e04rjg268pgete0fvu", name: "AFC Women's Champions League", region: "Asia" },
  { id: "xu2nd3dkwdun0j71tnqabfo4", name: "CAF Women's Champions League", region: "África" },
  { id: "8dxigebf8ankjp0ncupwte0b8", name: "OFC Women's Champions League", region: "Oceanía" },
  { id: "43029a6fvhou87zehkd5u8fyt", name: "UEFA Women's Championship", region: "Selecciones · Europa" },
  { id: "9mr92dlx7ryaxhi07sgt90ish", name: "UEFA U19 Championship Women", region: "Selecciones · Europa" },
  { id: "dvtl8sf1262pd2aqgu641qa7u", name: "Friendlies Women", region: "Selecciones · Mundial" },
];

export const INTERNATIONAL_IDS = new Set(INTERNATIONAL_COMPETITIONS.map((c) => c.id));
/** opta_catalog / competitions.country of competitions that are not tied to one country */
export const INTERNATIONAL_REGIONS = new Set(["Europe", "World", "Asia", "Africa", "N/C America", "South America", "Oceania"]);

// ───────────────────────────── The rating row (v3.9) ─────────────────────────────

/** National-team and international club competitions recognised by name (ids above cover Opta only). */
const NON_DOMESTIC_NAME = /world cup|friendlies|africa cup|qualifiers|champions league|champions cup|libertadores|europa cup|olympic|nations league|euro(pean)? championship|\bu-?\d\d\b|\bunder-?\d\d\b/i;
/** Domestic cups: they count only when she has no league that season. */
const CUP_NAME = /\bcup\b|copa|pokal|coupe|coppa|beker|trophy|shield|super ?cup|supercopa|taça|ta[cç]a/i;

export interface RatingRowLike {
  competition_id?: string | null;
  minutes_played?: number | string | null;
  competitions?: { name?: string | null; country?: string | null } | null;
}

/** Her club's domestic competition (league or cup), not an international club cup or a national team. */
export function isDomesticRow(r: RatingRowLike): boolean {
  if (r.competition_id && INTERNATIONAL_IDS.has(r.competition_id)) return false;
  const c = r.competitions;
  if (c?.country && INTERNATIONAL_REGIONS.has(c.country)) return false;
  return !NON_DOMESTIC_NAME.test(c?.name || "");
}

/** Domestic cup (it only gives a score when she has no league). */
export const isCupRow = (r: RatingRowLike) => CUP_NAME.test(r.competitions?.name || "");

/**
 * The season row a player's rating comes from, everywhere (profile, Player Database, club squad, Lab, 11 Builder,
 * reports): her domestic league (most minutes if she played two); without a league her domestic cup; else the
 * competition with most minutes. Champions League and national-team games keep their own row and rating but do
 * not change the player's rating. `rows` = the rated rows of one season.
 */
export function ratingRow<T extends RatingRowLike>(rows: T[]): T | null {
  if (!rows.length) return null;
  // Same minutes: latest season, then competition id, so the order the rows arrive in never changes the rating
  const start = (r: T) => String((r as { seasons?: { start_date?: string | null } | null }).seasons?.start_date || "");
  const byMinutes = [...rows].sort(
    (a, b) =>
      (Number(b.minutes_played) || 0) - (Number(a.minutes_played) || 0) ||
      start(b).localeCompare(start(a)) ||
      String(a.competition_id || "").localeCompare(String(b.competition_id || ""))
  );
  const domestic = byMinutes.filter(isDomesticRow);
  return domestic.find((r) => !CUP_NAME.test(r.competitions?.name || "")) ?? domestic[0] ?? byMinutes[0];
}
