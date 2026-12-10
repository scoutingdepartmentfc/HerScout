/**
 * 11 Builder display (v3.9 §7): card options, per-view defaults, Top 10 row sizes and the
 * League | World | Both score text. Pure module (no runtime imports) so `node --test` can load it.
 */

export interface CardDisplayOptions {
  photoOnly?: boolean;
  showPhoto?: boolean;
  showStats?: boolean;
  showRole?: boolean;
  showCrest?: boolean;
  showClub?: boolean;
  showAge?: boolean;
  /** v3.9 §7: nationality flag */
  showFlag?: boolean;
  lightMode?: boolean;
}

export const DEFAULT_CARD_DISPLAY: Required<CardDisplayOptions> = {
  photoOnly: false,
  showPhoto: true,
  showStats: true,
  showRole: true,
  showCrest: true,
  showClub: true,
  showAge: true,
  showFlag: true,
  lightMode: false,
};

export type ViewMode = "starters" | "lists";

/** Top 10 default (mockup 9c): crest, no photo, no details, no flag, no stats */
export const DEFAULT_LIST_DISPLAY: Required<CardDisplayOptions> = {
  ...DEFAULT_CARD_DISPLAY,
  showPhoto: false,
  showCrest: true,
  showClub: false,
  showAge: false,
  showFlag: false,
  showStats: false,
};

/** Saved value (localStorage or user_view_prefs) → both views complete; anything missing takes its view's default */
export function mergeDisplay(v: unknown): Record<ViewMode, Required<CardDisplayOptions>> {
  const o = v && typeof v === "object" ? (v as Partial<Record<ViewMode, CardDisplayOptions>>) : {};
  const part = (x: unknown) => (x && typeof x === "object" ? (x as CardDisplayOptions) : {});
  return {
    starters: { ...DEFAULT_CARD_DISPLAY, ...part(o.starters) },
    lists: { ...DEFAULT_LIST_DISPLAY, ...part(o.lists) },
  };
}

/** Rows of each Top 10 list seen without scrolling (the 10 scroll inside the list) */
export const LIST_VISIBLE_ROWS = 5;
/** Height of the Top 10 header (position tag · ↻ · +) and its bottom padding */
const LIST_HEADER_H = 30;
const LIST_PAD_H = 6;

/** Details = club · age on a second line */
export const listDetails = (o: CardDisplayOptions) => Boolean(o.showClub || o.showAge);
/** Top 10 rows are 36 px, 44 px with a second line (Details or Stats) */
export const listRowH = (o: CardDisplayOptions) => (listDetails(o) || o.showStats ? 44 : 36);
export const listH = (o: CardDisplayOptions) => LIST_VISIBLE_ROWS * listRowH(o) + LIST_HEADER_H + LIST_PAD_H;

/** Scores come as 0–100 or 0–10: always 0–100, rounded */
export const to100 = (x: number | null | undefined): number | null =>
  x == null || !Number.isFinite(x) ? null : Math.round(x > 10 ? x : x * 10);

/** Score text for League | World | Both (compact "95 / 79") and the value that sets the colour */
export function modeScore(
  p: { notaGlobal?: number | null; notaWorld?: number | null },
  mode: string,
): { text: string; v: number | null } {
  const l = to100(p.notaGlobal);
  const w = to100(p.notaWorld);
  if (mode === "both") return { text: `${l ?? "—"}${w != null ? ` / ${w}` : ""}`, v: l };
  const v = mode === "world" ? w : l;
  return { text: v == null ? "—" : String(v), v };
}
