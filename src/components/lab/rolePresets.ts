// v3.9 §4: Explore presets = the tactical roles we already use (SPONDA_POSITIONAL_PROFILES, the "perfil" the
// pipeline assigns from pipeline/perfiles_v4.json). Each role sets the scatter's X / Y / colour from the metrics
// that weigh most in that role; the user can still change the axes afterwards.

export type RoleGroup = "GK" | "DEF" | "MID" | "ATT";

export interface RolePreset {
  id: string;
  label: string;
  group: RoleGroup;
  /** Lab position groups (LabPlayer.grupo) the preset filters to */
  positions: string[];
  x: string;
  y: string;
  colour: string;
  size?: string;
  /** quadrant names: top-left, top-right, bottom-left, bottom-right */
  q: [string, string, string, string];
}

export const ROLE_GROUPS: { id: RoleGroup; label: string }[] = [
  { id: "GK", label: "Goalkeepers" },
  { id: "DEF", label: "Defenders" },
  { id: "MID", label: "Midfielders" },
  { id: "ATT", label: "Attackers" },
];

export const ROLE_PRESETS: RolePreset[] = [
  // GK
  { id: "classic_gk", label: "Classic GK", group: "GK", positions: ["Porteros"], x: "def_paradas_pct", y: "@goals_prevented", colour: "def_paradas_p90", size: "def_paradas_p90", q: ["Lucky", "Elite shot-stoppers", "Below average", "Good save %, few prevented"] },
  { id: "offensive_gk", label: "Offensive GK", group: "GK", positions: ["Porteros"], x: "of_pases_pct", y: "def_salidas_libero_p90", colour: "of_pases_largos_p90", q: ["Sweeper, risky feet", "Plays out and sweeps", "Below average", "Safe passer"] },
  // DEF
  { id: "classic_cb", label: "Classic CB", group: "DEF", positions: ["Centrales"], x: "def_duelos_ganados_p90", y: "def_aereos_ganados_p90", colour: "def_despejes_p90", q: ["Aerial specialists", "Dominant in both", "Below average", "Ground duellers"] },
  { id: "offensive_cb", label: "Offensive CB", group: "DEF", positions: ["Centrales"], x: "of_pases_pct", y: "of_progresivos_p90", colour: "of_pases_largos_p90", q: ["Risky progressors", "Ball-playing CBs", "Below average", "Safe passers"] },
  { id: "attacking_fb", label: "Attacking Full-Back", group: "DEF", positions: ["Laterales"], x: "of_centros_buenos_p90", y: "of_xA_p90", colour: "of_centros_buenos_pct", q: ["Creators, few crosses", "Complete attackers", "Below average", "Crossers"] },
  { id: "defensive_fb", label: "Defensive Full-Back", group: "DEF", positions: ["Laterales"], x: "def_duelos_ganados_p90", y: "def_recuperaciones_p90", colour: "def_entradas_p90", q: ["Ball-winners", "Defensive full-backs", "Below average", "Duellers"] },
  { id: "balance_fb", label: "Balance Full-Back", group: "DEF", positions: ["Laterales"], x: "def_duelos_ganados_p90", y: "of_centros_buenos_p90", colour: "of_xA_p90", q: ["Attack first", "Two-way full-backs", "Below average", "Defend first"] },
  // MID
  { id: "dmf_creative", label: "Creative 6", group: "MID", positions: ["Medios"], x: "of_pases_pct", y: "of_progresivos_p90", colour: "of_toques_p90", q: ["Risky progressors", "Deep playmakers", "Below average", "Safe recyclers"] },
  { id: "stopper", label: "Stopper", group: "MID", positions: ["Medios"], x: "def_entradas_p90", y: "def_recuperaciones_p90", colour: "def_aereos_ganados_p90", q: ["Reads the game", "Destroyers", "Below average", "Tacklers"] },
  { id: "box_to_box", label: "Box-to-box", group: "MID", positions: ["Medios"], x: "def_recuperaciones_p90", y: "of_toques_area_rival_p90", colour: "of_xG_p90", q: ["Arrivers", "Box-to-box", "Below average", "Ball-winners"] },
  { id: "controller", label: "Controller", group: "MID", positions: ["Medios"], x: "of_pases_buenos_p90", y: "of_xA_p90", colour: "def_recuperaciones_p90", q: ["Creative, low volume", "Controllers", "Below average", "Volume passers"] },
  { id: "second_line", label: "2nd line arrival", group: "MID", positions: ["Medios", "Mediapuntas"], x: "of_toques_area_rival_p90", y: "of_xG_p90", colour: "of_goles_p90", q: ["Few touches, good chances", "Arrives and shoots", "Below average", "In the box, few chances"] },
  // ATT
  { id: "classic_10", label: "Classic 10", group: "ATT", positions: ["Mediapuntas"], x: "of_asistencias_p90", y: "of_xA_p90", colour: "of_grandes_ocasiones_creadas_p90", q: ["Quality over volume", "Elite creators", "Below average", "High volume"] },
  { id: "second_striker", label: "Second striker", group: "ATT", positions: ["Mediapuntas", "Delanteros"], x: "of_xG_p90", y: "of_goles_p90", colour: "of_toques_area_rival_p90", q: ["Clinical, few chances", "Goal threats", "Below average", "Gets chances, misses"] },
  { id: "false_winger", label: "False winger", group: "ATT", positions: ["Mediapuntas", "Extremos"], x: "of_regates_p90", y: "of_xA_p90", colour: "of_grandes_ocasiones_creadas_p90", q: ["Creators", "Dribble and create", "Below average", "Dribblers"] },
  { id: "classic_winger", label: "Classic winger", group: "ATT", positions: ["Extremos"], x: "of_regates_p90", y: "of_centros_buenos_p90", colour: "of_centros_buenos_pct", q: ["Crossers", "Classic wingers", "Below average", "Dribblers"] },
  { id: "inverted_winger", label: "Inverted winger", group: "ATT", positions: ["Extremos"], x: "of_entradas_area_p90", y: "of_goles_p90", colour: "of_regates_p90", q: ["Clinical, few entries", "Cut in and score", "Below average", "Gets in, few goals"] },
  { id: "classic_9", label: "Classic 9", group: "ATT", positions: ["Delanteros"], x: "of_xG_p90", y: "of_goles_p90", colour: "of_conversion_pct", q: ["Clinical, few chances", "Elite finishers", "Below average", "Gets chances, misses"] },
  { id: "false_9", label: "False 9", group: "ATT", positions: ["Delanteros"], x: "of_toques_p90", y: "of_xA_p90", colour: "of_goles_p90", q: ["Creators", "Link-up 9s", "Below average", "Involved, few chances"] },
];

export const ROLE_BY_ID = new Map(ROLE_PRESETS.map((r) => [r.id, r]));

/** Roles shown in the bar until the user changes them. */
export const DEFAULT_ROLE_IDS = ["classic_10", "second_striker", "false_9", "inverted_winger", "box_to_box", "classic_cb", "attacking_fb", "classic_gk"];

/** Keeps known ids, in order, without repeats. */
export function cleanRoleIds(ids: unknown): string[] | null {
  if (!Array.isArray(ids)) return null;
  return Array.from(new Set(ids.filter((x): x is string => typeof x === "string" && ROLE_BY_ID.has(x))));
}
