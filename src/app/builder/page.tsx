"use client";

import { useScoreMode } from "@/context/ScoreModeContext";
import { useCurrentScout } from "@/lib/useCurrentScout";
import { BoardsHome } from "@/components/builder/BoardsHome";
import { BoardFiltersPanel } from "@/components/builder/BoardFiltersPanel";
import { BoardHistoryDrawer, BoardShareModal } from "@/components/builder/BoardDrawers";
import {
  type BoardFilters,
  type BoardHistoryEntry,
  type BoardScoreMode,
  type BoardShareEntry,
  type BuilderBoard,
  EMPTY_BOARD_FILTERS,
  countActiveBoardFilters,
  formatRelativeTime,
  normalizeBoardFilters,
  playerMatchesBoardFilters,
} from "@/lib/builderBoard";
import React, { useEffect, useState, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { StadiumPitch, EmptyPitchSlot, PitchScaleContext, usePitchScale } from "@/components/builder/StadiumPitch";
import { PitchCard } from "@/components/builder/PitchCard";
import {
  type CardDisplayOptions, type ViewMode, DEFAULT_CARD_DISPLAY, DEFAULT_LIST_DISPLAY, mergeDisplay, listDetails, listRowH, listH, modeScore, to100,
} from "@/components/builder/builderDisplay";
import { scoreColor } from "@/lib/scorePalette";
import { Bandera } from "@/components/scouting/Bandera";
import { PlayerSilhouette } from "@/components/scouting/PlayerSilhouette";
import { MultiSelectFilter } from "@/components/builder/MultiSelectFilter";
import { RangeSlider } from "@/components/builder/RangeSlider";
import { CromoJugador } from "@/components/scouting/CromoJugador";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { LoadingState } from "@/components/ui/StatusStates";
import {
  SlidersHorizontal, Trophy, X, ChevronRight, ChevronDown, ChevronLeft, ChevronUp, Eye, Plus, Search, Loader2, RotateCcw,
  Layers, Info, Trash2, StickyNote, Save, Replace, Wand2, Crown, Eraser, Palette,
  NotebookPen, MoreHorizontal, Sun,
} from "lucide-react";
import { METRICS_HIERARCHY, GOALKEEPER_HIERARCHY, CategoryDef } from "@/lib/metricsHierarchy";
import { guessLeagueCountry, sortLeaguesByCountryAndTier } from "@/lib/leagueCountry";

/* ─────────────────────────── Demarcaciones y sistemas ─────────────────────────── */

type GroupId = "Porteros" | "Centrales" | "Laterales" | "Medios" | "Mediapuntas" | "Extremos" | "Delanteros";
type ScopeId = "all" | GroupId;

const GROUPS: { id: GroupId; label: string; short: string; color: string }[] = [
  { id: "Porteros", label: "Goalkeepers", short: "GK", color: "#f59e0b" },
  { id: "Centrales", label: "Centre-backs", short: "CB", color: "#3b82f6" },
  { id: "Laterales", label: "Full-backs", short: "FB", color: "#06b6d4" },
  { id: "Medios", label: "Midfielders", short: "CM", color: "#10b981" },
  { id: "Mediapuntas", label: "Attacking mids", short: "AM", color: "#84cc16" },
  { id: "Extremos", label: "Wingers", short: "W", color: "#f43f5e" },
  { id: "Delanteros", label: "Strikers", short: "ST", color: "#ef4444" },
];
const GROUP_BY_ID = Object.fromEntries(GROUPS.map((g) => [g.id, g])) as Record<GroupId, (typeof GROUPS)[number]>;

type FormationKey = "4-3-3" | "4-4-2" | "4-2-3-1" | "3-5-2" | "3-4-3" | "5-3-2";

// Líneas de arriba (ataque) a abajo (portera)
const FORMATIONS: Record<FormationKey, string[][]> = {
  "4-3-3": [["LW", "ST", "RW"], ["LCM", "CDM", "RCM"], ["LB", "LCB", "RCB", "RB"], ["GK"]],
  "4-4-2": [["LS", "RS"], ["LM", "LCM", "RCM", "RM"], ["LB", "LCB", "RCB", "RB"], ["GK"]],
  "4-2-3-1": [["ST"], ["LAM", "CAM", "RAM"], ["LDM", "RDM"], ["LB", "LCB", "RCB", "RB"], ["GK"]],
  "3-5-2": [["LS", "RS"], ["LWB", "LCM", "CDM", "RCM", "RWB"], ["LCB", "CB", "RCB"], ["GK"]],
  "3-4-3": [["LW", "ST", "RW"], ["LM", "LCM", "RCM", "RM"], ["LCB", "CB", "RCB"], ["GK"]],
  "5-3-2": [["LS", "RS"], ["LCM", "CDM", "RCM"], ["LWB", "LCB", "CB", "RCB", "RWB"], ["GK"]],
};

interface RoleMeta { group: GroupId; side?: "L" | "R"; fallback: GroupId[] }
const ROLE_META: Record<string, RoleMeta> = {
  GK: { group: "Porteros", fallback: [] },
  CB: { group: "Centrales", fallback: ["Medios"] },
  LCB: { group: "Centrales", fallback: ["Laterales", "Medios"] },
  RCB: { group: "Centrales", fallback: ["Laterales", "Medios"] },
  LB: { group: "Laterales", side: "L", fallback: ["Centrales"] },
  RB: { group: "Laterales", side: "R", fallback: ["Centrales"] },
  LWB: { group: "Laterales", side: "L", fallback: ["Extremos"] },
  RWB: { group: "Laterales", side: "R", fallback: ["Extremos"] },
  CDM: { group: "Medios", fallback: ["Centrales", "Mediapuntas"] },
  LDM: { group: "Medios", fallback: ["Mediapuntas"] },
  RDM: { group: "Medios", fallback: ["Mediapuntas"] },
  LCM: { group: "Medios", fallback: ["Mediapuntas"] },
  RCM: { group: "Medios", fallback: ["Mediapuntas"] },
  CAM: { group: "Mediapuntas", fallback: ["Medios", "Extremos"] },
  LM: { group: "Extremos", side: "L", fallback: ["Mediapuntas", "Medios"] },
  RM: { group: "Extremos", side: "R", fallback: ["Mediapuntas", "Medios"] },
  LW: { group: "Extremos", side: "L", fallback: ["Delanteros", "Mediapuntas"] },
  RW: { group: "Extremos", side: "R", fallback: ["Delanteros", "Mediapuntas"] },
  LAM: { group: "Extremos", side: "L", fallback: ["Mediapuntas"] },
  RAM: { group: "Extremos", side: "R", fallback: ["Mediapuntas"] },
  ST: { group: "Delanteros", fallback: ["Extremos", "Mediapuntas"] },
  LS: { group: "Delanteros", fallback: ["Extremos", "Mediapuntas"] },
  RS: { group: "Delanteros", fallback: ["Extremos", "Mediapuntas"] },
};

/* ─────────────────────────── Mi 11 ─────────────────────────── */

/** Jugadoras por posición (la primera es la titular) */
const TEAM_SLOT_MAX = 10;
const TEAM_STORAGE_KEY = "herscout.builder.myTeam.v1";
const NOTES_STORAGE_KEY = "herscout.builder.notes.v1";
const COLORS_STORAGE_KEY = "herscout.builder.colors.v1";
const TEAM_NOTE_STORAGE_KEY = "herscout.builder.teamNote.v1";
const SAVES_STORAGE_KEY = "herscout.builder.saves.v1";
const UI_STORAGE_KEY = "herscout.builder.ui.v1";
/** Arrastrar una jugadora del 11: reordenar o llevarla a otra posición */
const TEAM_DRAG_TYPE = "application/x-herscout-team";

// Tamaño de diseño de cada posición (se escala para que el campo se vea entero)
const STARTER_W = 136;
const STARTER_H = 194;
const LIST_W = 320;

function shortPlayerName(name: string): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name;
  const first = parts[0];
  if (first.length <= 2 && first.endsWith(".")) return parts.join(" ");
  return `${first[0]}. ${parts.slice(1).join(" ")}`;
}

type ZoneId = "all" | "def" | "mid" | "att" | GroupId;
const ZONES: { id: ZoneId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "def", label: "Defence" },
  { id: "mid", label: "Midfield" },
  { id: "att", label: "Attack" },
];
/** Zona de una línea del sistema (las líneas van de ataque a portería) */
const lineZone = (li: number, n: number): "gk" | "def" | "mid" | "att" =>
  li === n - 1 ? "gk" : li === n - 2 ? "def" : li === 0 ? "att" : "mid";

/** 11 Builder guardado (tabla builder_teams): sistema, las 10 de cada posición, notas y colores */
interface SavedTeam {
  id: string;
  name: string;
  savedAt: string;
  formation: FormationKey;
  team: MyTeam;
  notes: Record<string, string>;
  teamNote?: string;
  colors?: Record<string, string>;
  createdByName?: string | null;
  createdByEmail?: string | null;
  updatedByName?: string | null;
}

/** Colores para marcar jugadoras en la pizarra */
const MARK_COLORS = [
  { id: "#ef4444", label: "Red" },
  { id: "#f97316", label: "Orange" },
  { id: "#facc15", label: "Yellow" },
  { id: "#22c55e", label: "Green" },
  { id: "#3b82f6", label: "Blue" },
  { id: "#a855f7", label: "Purple" },
  { id: "#ec4899", label: "Pink" },
  { id: "#f8fafc", label: "White" },
];

const readStore = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const writeStore = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { }
};
const fmtSaveDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

interface TeamPlayer {
  id: string;
  name: string;
  matchName?: string;
  photoUrl?: string | null;
  teamName?: string;
  teamId?: string | null;
  badgeUrl?: string | null;
  country?: string | null;
  position?: string;
  leagueName?: string | null;
  leagueLogoUrl?: string | null;
  notaGlobal?: number | null;
  notaWorld?: number | null;
}
/**
 * Por rol ("LCB", "ST"...). Un rol sin clave sigue a los filtros (se rellena solo);
 * en cuanto se edita, su lista pasa a ser tuya. Se conserva al cambiar de sistema si el rol sigue existiendo.
 */
type MyTeam = Record<string, TeamPlayer[]>;

const toTeamPlayer = (p: any): TeamPlayer => ({
  id: p.id, name: p.name, matchName: p.matchName, photoUrl: p.photoUrl, teamName: p.teamName, teamId: p.teamId ?? null,
  badgeUrl: p.badgeUrl, country: p.country ?? null, position: p.position, leagueName: p.leagueName ?? null,
  leagueLogoUrl: p.leagueLogoUrl ?? null, notaGlobal: p.notaGlobal ?? null, notaWorld: p.notaWorld ?? null,
});

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Añadir a una posición, o sustituir a la jugadora en `replaceIndex` */
type AddTarget = { role: string; replaceIndex?: number };

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return matches;
}

/* ─────────────────────────── Filtros ─────────────────────────── */

type Range = [number, number];

interface FilterSet {
  leagues: string[];
  teams: string[];
  countries: string[];
  feet: string[];
  ranges: Record<string, Range>;
  /** Métricas añadidas a mano (se muestran como slider aunque no estén activas) */
  extraMetrics: string[];
  /** Orden propio de esta demarcación ("" = el global) */
  sortBy: string;
}

const emptyFilters = (): FilterSet => ({ leagues: [], teams: [], countries: [], feet: [], ranges: {}, extraMetrics: [], sortBy: "" });

const SCOPES: ScopeId[] = ["all", ...GROUPS.map((g) => g.id)];
const emptyScopes = (): Record<ScopeId, FilterSet> =>
  Object.fromEntries(SCOPES.map((s) => [s, emptyFilters()])) as Record<ScopeId, FilterSet>;

const FEET = [
  { id: "right", label: "Right" },
  { id: "left", label: "Left" },
  { id: "both", label: "Both" },
];

// Campos básicos (límites calculados a partir de los datos)
interface BasicField { key: string; label: string; unit?: string; step: number; get: (p: any) => number | null; color: string; format?: (v: number) => string }
const fmtMoney = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}M€` : `${v}k€`);
const BASIC_FIELDS: BasicField[] = [
  { key: "age", label: "Age", unit: "years", step: 1, get: (p) => p._age, color: "#38bdf8" },
  { key: "height", label: "Height", unit: "cm", step: 1, get: (p) => p.height || null, color: "#a78bfa" },
  { key: "weight", label: "Weight", unit: "kg", step: 1, get: (p) => p.weight || null, color: "#a78bfa" },
  { key: "minutes", label: "Minutes played", step: 50, get: (p) => p.minutesPlayed ?? null, color: "#22d3ee" },
  { key: "matches", label: "Matches played", step: 1, get: (p) => p.matchesPlayed ?? null, color: "#22d3ee" },
  { key: "marketValue", label: "Market value", step: 5, get: (p) => p._mv, color: "#facc15", format: fmtMoney },
];
const BASIC_BY_KEY = Object.fromEntries(BASIC_FIELDS.map((f) => [f.key, f]));

// Notas 0-100 que vienen en /api/players
const NOTE_FIELD: Record<string, string> = {
  nota_global: "notaGlobal",
  nota_ataque: "notaAtaque",
  nota_construccion: "notaConstruccion",
  nota_defensa: "notaDefensa",
  nota_balon_parado: "notaBalonParado",
  nota_disponibilidad: "notaDisponibilidad",
  nota_fisico: "notaFisico",
};
const isRemoteKey = (k: string) => !BASIC_BY_KEY[k] && !NOTE_FIELD[k];

// Lo que sí se aplica a porteras desde la pestaña "Todas" (el resto son métricas de campo)
const AVAILABILITY = METRICS_HIERARCHY.find((c) => c.id === "disponibilidad")!;
const GK_SAFE_KEYS = new Set<string>([
  ...BASIC_FIELDS.map((f) => f.key), "nota_global", "nota_disponibilidad", "nota_fisico",
  ...AVAILABILITY.subcategories.flatMap((s) => [`_sub_${s.id}`, ...s.metrics.map((m) => m.key)]),
]);

const hierarchyForScope = (scope: ScopeId): CategoryDef[] => (scope === "Porteros" ? GOALKEEPER_HIERARCHY : METRICS_HIERARCHY);

// Claves de cada jerarquía: al editar varias demarcaciones a la vez, una métrica de porteras no se aplica a las
// de campo (las dejaría sin candidatas) ni una de campo a las porteras
const hierarchyKeys = (h: CategoryDef[]) =>
  new Set<string>(h.flatMap((c) => [c.noteKey, ...c.subcategories.flatMap((sc) => [`_sub_${sc.id}`, ...sc.metrics.map((m) => m.key)])]));
const GK_KEYS = hierarchyKeys(GOALKEEPER_HIERARCHY);
const FIELD_KEYS = hierarchyKeys(METRICS_HIERARCHY);
const COMMON_KEYS = new Set<string>(["nota_global", "nota_fisico"]);
const keyAppliesTo = (scope: ScopeId, key: string) =>
  scope === "all" || !!BASIC_BY_KEY[key] || COMMON_KEYS.has(key) ||
  (scope === "Porteros" ? GK_KEYS.has(key) : FIELD_KEYS.has(key));

// Etiqueta de cualquier clave (para chips y selects)
const LABELS: Record<string, string> = (() => {
  const out: Record<string, string> = { nota_global: "Overall rating", nota_fisico: "Physical (EA)" };
  BASIC_FIELDS.forEach((f) => (out[f.key] = f.label));
  for (const [h, gk] of [[METRICS_HIERARCHY, false], [GOALKEEPER_HIERARCHY, true]] as const) {
    for (const c of h) {
      if (!gk || !out[c.noteKey]) out[c.noteKey] = c.name;
      for (const s of c.subcategories) {
        out[`_sub_${s.id}`] = s.name;
        for (const m of s.metrics) out[m.key] = m.name;
      }
    }
  }
  return out;
})();

const STORAGE_KEY = "builder_filters_v2";
const BENCH_SIZE = 4;

function activeCount(f: FilterSet): number {
  return (
    (f.leagues.length ? 1 : 0) + (f.teams.length ? 1 : 0) + (f.countries.length ? 1 : 0) + (f.feet.length ? 1 : 0) +
    Object.keys(f.ranges).length + (f.sortBy ? 1 : 0)
  );
}

/* ─────────────────────────── Página ─────────────────────────── */

function BuilderContent() {
  const [formation, setFormation] = useState<FormationKey>("4-3-3");
  const [metricSort, setMetricSort] = useState<string>("nota_global");
  const [scopes, setScopes] = useState<Record<ScopeId, FilterSet>>(emptyScopes);
  // Demarcaciones cuyos filtros se editan: "all" (todo el campograma) o una o varias a la vez
  const [activeScopes, setActiveScopes] = useState<ScopeId[]>(["all"]);
  const activeScope: ScopeId = activeScopes[0];
  const setActiveScope = (s: ScopeId) => setActiveScopes([s]);
  const toggleScope = (s: ScopeId) =>
    setActiveScopes((prev) => {
      if (s === "all" || prev.includes("all")) return [s];
      const next = prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s];
      return next.length ? next : ["all"];
    });
  const [allPlayers, setAllPlayers] = useState<any[]>([]);
  const [leagueOptions, setLeagueOptions] = useState<{ id: string; name: string; country?: string | null }[]>([]);
  const [teamOptions, setTeamOptions] = useState<{ id: string; name: string; badgeUrl?: string | null }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  /** Ficha rápida (con `role` si se abre desde una posición del 11) */
  const [selected, setSelected] = useState<{ player: any; role?: string } | null>(null);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [view, setView] = useState<ViewMode>("starters");
  const [rightOpen, setRightOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try { return localStorage.getItem("herscout_builder_panel_open") !== "0"; } catch { return true; }
  });
  const [panelTab, setPanelTab] = useState<"board" | "filters">("board");
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [boardName, setBoardName] = useState("My 11 Builder");
  const [editingBoardName, setEditingBoardName] = useState(false);
  const [boardFilters, setBoardFilters] = useState<BoardFilters>(EMPTY_BOARD_FILTERS);
  const [boardScoreMode, setBoardScoreMode] = useState<BoardScoreMode>("league");
  const [boardNote, setBoardNote] = useState("");
  const [boardPinned, setBoardPinned] = useState(false);
  const [boardShares, setBoardShares] = useState<BoardShareEntry[]>([]);
  const [boardHistory, setBoardHistory] = useState<BoardHistoryEntry[]>([]);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [boardTouched, setBoardTouched] = useState(false);
  const [isNewBlankBoard, setIsNewBlankBoard] = useState(false);
  const [undoStack, setUndoStack] = useState<{ formation: FormationKey; myTeam: MyTeam; filters: BoardFilters; scoreMode: BoardScoreMode }[]>([]);
  const [redoStack, setRedoStack] = useState<{ formation: FormationKey; myTeam: MyTeam; filters: BoardFilters; scoreMode: BoardScoreMode }[]>([]);
  const { scout } = useCurrentScout();
  const [myMenu, setMyMenu] = useState(false);
  const [zone, setZone] = useState<ZoneId>("all");
  // v3.9 §7: display per view (Nº1 / Top 10), each with its own toggles, saved per user
  const [displayByView, setDisplayByView] = useState<Record<ViewMode, Required<CardDisplayOptions>>>({ starters: DEFAULT_CARD_DISPLAY, lists: DEFAULT_LIST_DISPLAY });
  const [displayTab, setDisplayTab] = useState<ViewMode>("starters");
  const display = displayByView[view];
  const displayLoaded = useRef(false);
  const router = useRouter();
  const [myTeam, setMyTeam] = useState<MyTeam>({});
  const skipDirtyRef = useRef(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  /** Color de cada jugadora en la pizarra */
  const [colors, setColors] = useState<Record<string, string>>({});
  /** Nota general del equipo */
  const [teamNote, setTeamNote] = useState("");
  const [teamNoteOpen, setTeamNoteOpen] = useState(false);
  const [saves, setSaves] = useState<SavedTeam[]>([]);
  const [savesError, setSavesError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [currentSaveId, setCurrentSaveId] = useState<string | null>(null);
  const [saveDialog, setSaveDialog] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [roleDialog, setRoleDialog] = useState<string | null>(null);
  const [addTarget, setAddTarget] = useState<AddTarget | null>(null);
  const isWide = useMediaQuery("(min-width: 1024px)");
  const teamLoaded = useRef(false);

  // Equipo en curso (sin guardar), anotaciones, colores y vista: en este navegador. Los 11 guardados: en la base
  // de datos (/api/builder/teams), con quién los guardó
  useEffect(() => {
    setMyTeam(readStore<MyTeam>(TEAM_STORAGE_KEY, {}));
    setNotes(readStore<Record<string, string>>(NOTES_STORAGE_KEY, {}));
    setColors(readStore<Record<string, string>>(COLORS_STORAGE_KEY, {}));
    setTeamNote(readStore<string>(TEAM_NOTE_STORAGE_KEY, ""));
    setCurrentSaveId(readStore<string | null>(`${SAVES_STORAGE_KEY}.current`, null));
    const ui = readStore<{ view?: ViewMode; zone?: ZoneId; filtersOpen?: boolean; display?: CardDisplayOptions; displayByView?: Partial<Record<ViewMode, CardDisplayOptions>>; rightOpen?: boolean }>(UI_STORAGE_KEY, {});
    if (ui.view === "starters" || ui.view === "lists") {
      setView(ui.view);
      setDisplayTab(ui.view);
    }
    if (ui.rightOpen === false) setRightOpen(false);
    if (ui.zone) setZone(ui.zone);
    if (ui.filtersOpen === false) setFiltersOpen(false);
    if (ui.displayByView) setDisplayByView(mergeDisplay(ui.displayByView));
    else if (ui.display) setDisplayByView((d) => ({ ...d, starters: { ...DEFAULT_CARD_DISPLAY, ...ui.display } }));
    // Per user (every device): user_view_prefs 'app'.builder_display
    fetch("/api/user/prefs?key=builder_display")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.value && typeof j.value === "object") setDisplayByView(mergeDisplay(j.value));
      })
      .catch(() => {})
      .finally(() => {
        displayLoaded.current = true;
      });
    teamLoaded.current = true;
  }, []);
  // The Hub › Team of the week: /builder?xi=GK:id,LB:id,… loads that XI in 4-3-3 (asks before replacing an unsaved 11)
  const xiApplied = useRef(false);
  useEffect(() => {
    if (xiApplied.current || !allPlayers.length) return;
    const raw = new URLSearchParams(window.location.search).get("xi");
    if (!raw) return;
    xiApplied.current = true;
    const byId = new Map(allPlayers.map((p: any) => [String(p.id), p]));
    const allowed = new Set(FORMATIONS["4-3-3"].flat());
    const team: MyTeam = {};
    for (const part of raw.split(",")) {
      const [role, id] = part.split(":");
      const p = byId.get(id);
      if (role && p && allowed.has(role)) team[role] = [toTeamPlayer(p)];
    }
    router.replace("/builder", { scroll: false });
    if (!Object.keys(team).length) return;
    const current = readStore<MyTeam>(TEAM_STORAGE_KEY, {});
    if (Object.values(current).some((l) => l?.length) && !window.confirm("Replace the 11 you are building with the Team of the week?")) return;
    skipDirtyRef.current = true;
    setFormation("4-3-3");
    setMyTeam(team);
    setNotes({});
    setColors({});
    setTeamNote("");
    setCurrentSaveId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPlayers]);

  useEffect(() => {
    if (teamLoaded.current) {
      const prev = readStore<Record<string, any>>(UI_STORAGE_KEY, {});
      writeStore(UI_STORAGE_KEY, { ...prev, displayByView, rightOpen });
    }
  }, [displayByView, rightOpen]);
  useEffect(() => {
    if (!displayLoaded.current) return;
    const t = setTimeout(() => {
      fetch("/api/user/prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "builder_display", value: displayByView }) }).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [displayByView]);
  useEffect(() => setDisplayTab(view), [view]);
  useEffect(() => {
    if (teamLoaded.current) writeStore(TEAM_STORAGE_KEY, myTeam);
  }, [myTeam]);
  useEffect(() => {
    if (teamLoaded.current) writeStore(NOTES_STORAGE_KEY, notes);
  }, [notes]);
  useEffect(() => {
    if (teamLoaded.current) writeStore(COLORS_STORAGE_KEY, colors);
  }, [colors]);
  useEffect(() => {
    if (teamLoaded.current) writeStore(TEAM_NOTE_STORAGE_KEY, teamNote);
  }, [teamNote]);
  useEffect(() => {
    if (teamLoaded.current) writeStore(`${SAVES_STORAGE_KEY}.current`, currentSaveId);
  }, [currentSaveId]);

  // 11 guardados en la base de datos. Los que había en este navegador (versión anterior) se suben una vez.
  const loadSaves = async () => {
    try {
      const res = await fetch("/api/builder/teams", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load the saved teams");
      setSaves(data.teams || []);
      setSavesError(null);
      return true;
    } catch (e: any) {
      setSavesError(e.message || "Could not load the saved teams");
      return false;
    }
  };
  useEffect(() => {
    (async () => {
      if (!(await loadSaves())) return;
      const local = readStore<SavedTeam[]>(SAVES_STORAGE_KEY, []);
      if (!local.length) return;
      for (const g of local) {
        await fetch("/api/builder/teams", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: g.name, formation: g.formation, team: g.team, notes: g.notes || {}, colors: {}, teamNote: "" }),
        });
      }
      localStorage.removeItem(SAVES_STORAGE_KEY);
      await loadSaves();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (teamLoaded.current) writeStore(UI_STORAGE_KEY, { view, zone, filtersOpen });
  }, [view, zone, filtersOpen]);

  const setColor = (id: string, color: string | null) =>
    setColors((prev) => {
      const next = { ...prev };
      if (color) next[id] = color;
      else delete next[id];
      return next;
    });

  const setNote = (id: string, text: string) =>
    setNotes((prev) => {
      const next = { ...prev };
      if (text.trim()) next[id] = text;
      else delete next[id];
      return next;
    });

  // Notas de subcategorías/métricas cargadas bajo demanda: clave → jugadora → nota
  const [remote, setRemote] = useState<Record<string, Record<string, number | null>>>({});
  const [loadingKeys, setLoadingKeys] = useState<Set<string>>(new Set());
  const requested = useRef<Set<string>>(new Set());

  // Restaurar filtros guardados
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.formation && FORMATIONS[saved.formation as FormationKey]) setFormation(saved.formation);
      if (saved.metricSort) setMetricSort(saved.metricSort);
      if (saved.scopes) setScopes({ ...emptyScopes(), ...saved.scopes });
    } catch { }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ formation, metricSort, scopes }));
    } catch { }
  }, [formation, metricSort, scopes]);

  useEffect(() => {
    async function loadData() {
      setIsLoading(true);
      try {
        const res = await fetch("/api/players?season=all");
        const json = await res.json();
        const now = Date.now();
        const list = (json.players || []).map((p: any) => ({
          ...p,
          _age: p.birthDate ? Math.floor((now - new Date(p.birthDate).getTime()) / (365.25 * 24 * 3600 * 1000)) : null,
          _mv: p.marketValue ? Math.round(Number(p.marketValue) / 1000) : null,
        }));
        setAllPlayers(list);
        // The builder filters leagues by name: a name shared by several countries
        // ("Women's Super League" = England and Switzerland) becomes one option without a flag
        const byName = new Map<string, { id: string; name: string; country: string | null }>();
        for (const l of json.filters?.leaguesDetailed || []) {
          const country = l.country || guessLeagueCountry(l.name);
          const prev = byName.get(l.name);
          if (!prev) byName.set(l.name, { id: l.name, name: l.name, country });
          else if (prev.country !== country) prev.country = null;
        }
        setLeagueOptions(sortLeaguesByCountryAndTier(Array.from(byName.values())));
        setTeamOptions((json.filters?.teamsDetailed || []).map((t: any) => ({ id: t.name, name: t.name, badgeUrl: t.badgeUrl })));
      } catch (err) {
        console.error("Failed to fetch players for 11 Builder", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Límites de cada campo básico según los datos
  const bounds = useMemo(() => {
    const out: Record<string, Range> = {};
    for (const f of BASIC_FIELDS) {
      let lo = Infinity, hi = -Infinity;
      for (const p of allPlayers) {
        const v = f.get(p);
        if (v == null || !Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      out[f.key] = [Math.floor(lo / f.step) * f.step, Math.ceil(hi / f.step) * f.step];
    }
    return out;
  }, [allPlayers]);

  const boundsFor = (key: string): Range => bounds[key] || [0, 100];

  // Recuento por opción (para los desplegables)
  const counts = useMemo(() => {
    const leagues: Record<string, number> = {}, teams: Record<string, number> = {}, countries: Record<string, number> = {};
    for (const p of allPlayers) {
      if (p.leagueName) leagues[p.leagueName] = (leagues[p.leagueName] || 0) + 1;
      if (p.teamName) teams[p.teamName] = (teams[p.teamName] || 0) + 1;
      if (p.country) countries[p.country] = (countries[p.country] || 0) + 1;
    }
    return { leagues, teams, countries };
  }, [allPlayers]);

  const leagueOpts = useMemo(() => leagueOptions.map((o) => ({ ...o, count: counts.leagues[o.name] || 0 })), [leagueOptions, counts]);
  const teamOpts = useMemo(() => teamOptions.map((o) => ({ ...o, count: counts.teams[o.name] || 0 })), [teamOptions, counts]);
  const countryOpts = useMemo(
    () => Object.keys(counts.countries).sort().map((c) => ({ id: c, name: c, country: c, count: counts.countries[c] })),
    [counts]
  );

  // Claves remotas necesarias (filtros activos + órdenes) → se piden las que falten
  const neededKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of SCOPES) {
      Object.keys(scopes[s].ranges).forEach((k) => isRemoteKey(k) && keys.add(k));
      if (scopes[s].sortBy && isRemoteKey(scopes[s].sortBy)) keys.add(scopes[s].sortBy);
    }
    if (isRemoteKey(metricSort)) keys.add(metricSort);
    return Array.from(keys);
  }, [scopes, metricSort]);

  useEffect(() => {
    const missing = neededKeys.filter((k) => !requested.current.has(k));
    if (missing.length === 0) return;
    missing.forEach((k) => requested.current.add(k));
    setLoadingKeys((prev) => new Set([...Array.from(prev), ...missing]));
    (async () => {
      try {
        const res = await fetch(`/api/builder/metrics?keys=${encodeURIComponent(missing.join(","))}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const next: Record<string, Record<string, number | null>> = {};
        (json.keys as string[]).forEach((k, i) => {
          const col: Record<string, number | null> = {};
          for (const [pid, row] of Object.entries(json.players as Record<string, (number | null)[]>)) col[pid] = row[i];
          next[k] = col;
        });
        setRemote((prev) => ({ ...prev, ...next }));
      } catch (err) {
        console.error("Failed to load builder metrics", err);
        missing.forEach((k) => requested.current.delete(k));
      } finally {
        setLoadingKeys((prev) => {
          const n = new Set(prev);
          missing.forEach((k) => n.delete(k));
          return n;
        });
      }
    })();
  }, [neededKeys]);

  const { scoreMode: ctxScoreMode } = useScoreMode();
  const scoreMode = boardScoreMode || ctxScoreMode;
  const getVal = (p: any, key: string): number | null => {
    const basic = BASIC_BY_KEY[key];
    if (basic) return basic.get(p);
    const nf = NOTE_FIELD[key];
    // Overall follows the League | World | Both switch (v3.9 §1C; Both picks by League)
    if (key === "nota_global" && scoreMode === "world") return p.notaWorld ?? null;
    if (nf) return p[nf] ?? null;
    const col = remote[key];
    return col ? col[p.id] ?? null : null;
  };

  // ¿Pasa la jugadora un conjunto de filtros para un puesto del grupo `slotGroup`?
  const passes = (p: any, f: FilterSet, slotGroup: GroupId, isGlobal: boolean): boolean => {
    if (f.leagues.length) {
      const pl = (p.leagueName || "").toLowerCase();
      if (!f.leagues.some((l) => pl === l.toLowerCase() || pl.includes(l.toLowerCase()))) return false;
    }
    if (f.teams.length && !f.teams.includes(p.teamName)) return false;
    if (f.countries.length && !f.countries.includes(p.country)) return false;
    if (f.feet.length && !f.feet.includes(p.preferredFoot)) return false;
    for (const [key, [lo, hi]] of Object.entries(f.ranges)) {
      // Desde "Todas", las métricas de campo no se aplican a porteras (tienen las suyas)
      if (isGlobal && slotGroup === "Porteros" && !GK_SAFE_KEYS.has(key)) continue;
      if (isRemoteKey(key) && !remote[key]) continue; // aún cargando
      const v = getVal(p, key);
      if (v == null || v < lo || v > hi) return false;
    }
    return true;
  };

  // Candidatas por grupo de puesto, ordenadas por la métrica de ese grupo + filtros del board
  const boardFilteredPlayers = useMemo(
    () => allPlayers.filter((p) => playerMatchesBoardFilters(p, boardFilters)),
    [allPlayers, boardFilters]
  );

  const candidatesByGroup = useMemo(() => {
    const out = {} as Record<GroupId, any[]>;
    for (const g of GROUPS) {
      const sortKey = scopes[g.id].sortBy || metricSort;
      const list = boardFilteredPlayers.filter((p) => passes(p, scopes.all, g.id, true) && passes(p, scopes[g.id], g.id, false));
      // Same League score: the World score decides
      const tie = (p: any) => (sortKey === "nota_global" ? (scoreMode === "world" ? p.notaGlobal : p.notaWorld) ?? -1 : 0);
      list.sort((a, b) => (getVal(b, sortKey) ?? -1e9) - (getVal(a, sortKey) ?? -1e9) || tie(b) - tie(a));
      out[g.id] = list;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardFilteredPlayers, scopes, metricSort, remote, scoreMode]);

  const globalCount = useMemo(
    () => allPlayers.filter((p) => passes(p, scopes.all, (p.grupoDemarcacion as GroupId) || "Medios", true)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allPlayers, scopes.all, remote]
  );
  /* ───── El 11: 10 jugadoras por posición ───── */
  const roles = useMemo(() => FORMATIONS[formation].flat(), [formation]);
  const playersById = useMemo(() => new Map(allPlayers.map((p) => [p.id, p])), [allPlayers]);
  const allByRating = useMemo(
    () => [...allPlayers].sort((a, b) => (b.notaGlobal ?? -1) - (a.notaGlobal ?? -1) || (b.notaWorld ?? -1) - (a.notaWorld ?? -1)),
    [allPlayers]
  );

  const hasBoardFilters = countActiveBoardFilters(boardFilters) > 0;
  // Returns:
  // - any[] when the slot keeps resolved players (or [] when filtered out and autoFillFiltered is off)
  // - null when the slot should be auto-filled by autoTeam (no myTeam[r] yet, or autoFillFiltered is on)
  const effectiveMyTeamFor = (r: string): any[] | null => {
    const list = myTeam[r];
    if (!list) return null;
    const resolved = list.map((p) => playersById.get(p.id) || p);
    if (!hasBoardFilters) return resolved;
    const filtered = resolved.filter((p) => playerMatchesBoardFilters(p, boardFilters));
    if (filtered.length > 0) return filtered;
    return boardFilters.autoFillFiltered ? null : [];
  };

  // Posiciones que siguen a los filtros: titular y 9 alternativas. La titular se elige por pasadas
  // (1. demarcación y lado, 2. misma demarcación, 3. afines) y las demás por rondas, para que no se
  // repitan entre posiciones (dos centrales → cada una con las suyas) ni con las listas ya editadas.
  const autoTeam = useMemo(() => {
    const used = new Set<string>();
    roles.forEach((r) => effectiveMyTeamFor(r)?.forEach((p) => used.add(p.id)));
    const slots = roles.filter((r) => !effectiveMyTeamFor(r)).map((role) => ({ role, meta: ROLE_META[role] }));
    const out: Record<string, any[]> = Object.fromEntries(slots.map((s) => [s.role, []]));
    const sideOk = (p: any, side?: "L" | "R") =>
      !side || (side === "L" ? /izquierd/i.test(p.position || "") : /derech/i.test(p.position || ""));
    const pick = (pool: any[], filter: (p: any) => boolean) => pool.find((p) => !used.has(p.id) && filter(p)) || null;
    const choosers: ((s: (typeof slots)[number]) => any | null)[] = [
      (s) => pick(candidatesByGroup[s.meta.group], (p) => p.grupoDemarcacion === s.meta.group && sideOk(p, s.meta.side)),
      (s) => pick(candidatesByGroup[s.meta.group], (p) => p.grupoDemarcacion === s.meta.group),
      (s) => {
        for (const g of s.meta.fallback) {
          const found = pick(candidatesByGroup[s.meta.group], (p) => p.grupoDemarcacion === g);
          if (found) return found;
        }
        return null;
      },
    ];
    for (const choose of choosers) {
      for (const s of slots) {
        if (out[s.role].length) continue;
        const p = choose(s);
        if (p) {
          used.add(p.id);
          out[s.role].push(p);
        }
      }
    }
    for (let round = 1; round < TEAM_SLOT_MAX; round++) {
      for (const s of slots) {
        if (out[s.role].length !== round) continue;
        for (const choose of choosers) {
          const p = choose(s);
          if (p) {
            used.add(p.id);
            out[s.role].push(p);
            break;
          }
        }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roles, myTeam, candidatesByGroup, boardFilters, hasBoardFilters, playersById]);

  // Lo que se ve: tu lista si la has editado (filtrada por boardFilters), si no la de los filtros (con los datos al día de cada jugadora)
  const team = useMemo(() => {
    const out: Record<string, any[]> = {};
    for (const r of roles) out[r] = effectiveMyTeamFor(r) || autoTeam[r] || [];
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roles, myTeam, autoTeam, playersById, boardFilters, hasBoardFilters]);

  // v3.9 §7: follows League | World | Both
  const squadOvr = useMemo(() => {
    const avg = (k: "notaGlobal" | "notaWorld") => {
      const vals = roles.map((r) => team[r][0]?.[k]).filter((v) => v != null) as number[];
      return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    };
    const l = avg("notaGlobal");
    const w = avg("notaWorld");
    if (scoreMode === "both") return { text: `${l != null ? l.toFixed(1) : "—"} / ${w != null ? w.toFixed(1) : "—"}`, v: l };
    const v = scoreMode === "world" ? w : l;
    return { text: v != null ? v.toFixed(1) : "—", v };
  }, [roles, team, scoreMode]);
  const teamCount = useMemo(() => new Set(roles.flatMap((r) => team[r].map((p) => p.id))).size, [roles, team]);
  const customCount = roles.filter((r) => myTeam[r]).length;
  /** Posiciones del 11 en las que está cada jugadora */
  const rolesOf = useMemo(() => {
    const m = new Map<string, string[]>();
    roles.forEach((r) => team[r].forEach((p) => m.set(p.id, [...(m.get(p.id) || []), r])));
    return m;
  }, [roles, team]);

  /* ───── Editar el 11 ───── */
  // Al tocar una posición que sigue a los filtros, su lista actual pasa a ser tuya
  const baseList = (prev: MyTeam, role: string) => prev[role] ?? (autoTeam[role] || []).map(toTeamPlayer);
  const editRole = (role: string, fn: (list: TeamPlayer[]) => TeamPlayer[]) =>
    setMyTeam((prev) => ({ ...prev, [role]: fn([...baseList(prev, role)]).slice(0, TEAM_SLOT_MAX) }));
  const addToRole = (role: string, p: any) =>
    editRole(role, (list) => (list.some((x) => x.id === p.id) || list.length >= TEAM_SLOT_MAX ? list : [...list, toTeamPlayer(p)]));
  const replaceInRole = (role: string, index: number, p: any) =>
    editRole(role, (list) => {
      if (list.some((x, i) => x.id === p.id && i !== index)) return list;
      list[index] = toTeamPlayer(p);
      return list;
    });
  const removeFromRole = (role: string, id: string) => editRole(role, (list) => list.filter((x) => x.id !== id));
  const moveInRole = (role: string, id: string, toIndex: number) =>
    editRole(role, (list) => {
      const from = list.findIndex((x) => x.id === id);
      if (from < 0) return list;
      const [item] = list.splice(from, 1);
      list.splice(Math.max(0, Math.min(toIndex, list.length)), 0, item);
      return list;
    });
  // Soltar en otra posición: sale de la suya y entra en `index` (si la lista está llena, cae la última)
  const dropInRole = (to: string, from: string, id: string, index: number) => {
    if (from === to) return moveInRole(to, id, index);
    if ((team[to] || []).some((x) => x.id === id)) return;
    const p = (team[from] || []).find((x) => x.id === id);
    if (!p) return;
    setMyTeam((prev) => {
      const toList = [...baseList(prev, to)];
      toList.splice(Math.min(index, toList.length), 0, toTeamPlayer(p));
      return { ...prev, [from]: baseList(prev, from).filter((x) => x.id !== id), [to]: toList.slice(0, TEAM_SLOT_MAX) };
    });
  };
  const resetRole = (role: string) =>
    setMyTeam((prev) => {
      const next = { ...prev };
      delete next[role];
      return next;
    });
  const rebuildFromFilters = () => {
    if (customCount && !window.confirm("Replace every position with the players picked by the filters?")) return;
    setMyTeam((prev) => {
      const next = { ...prev };
      roles.forEach((r) => delete next[r]);
      return next;
    });
  };
  const clearAll = () => {
    if (!window.confirm("Empty every position of the 11?")) return;
    setMyTeam((prev) => ({ ...prev, ...Object.fromEntries(roles.map((r) => [r, []])) }));
  };

  /* ───── 11 guardados ───── */
  const currentSave = saves.find((g) => g.id === currentSaveId) || null;
  const saveGame = async (name: string, asNew: boolean) => {
    const snapshot: MyTeam = Object.fromEntries(roles.map((r) => [r, team[r].map(toTeamPlayer)]));
    // Solo las notas y colores de las jugadoras que están en el 11
    const ids = new Set(Object.values(snapshot).flat().map((p) => p.id));
    const pick = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([id]) => ids.has(id)));
    const update = !asNew && currentSave;
    setSaving(true);
    try {
      const res = await fetch("/api/builder/teams", {
        method: update ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(update ? { id: currentSave.id } : {}),
          name: name.trim() || `Team ${fmtSaveDate(new Date().toISOString())}`,
          formation, team: snapshot, notes: pick(notes), colors: pick(colors), teamNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the team");
      const game: SavedTeam = data.team;
      setSaves((prev) => [game, ...prev.filter((g) => g.id !== game.id)]);
      setMyTeam((prev) => ({ ...prev, ...snapshot }));
      setCurrentSaveId(game.id);
      setSaveDialog(false);
      setSavesError(null);
      setSaveStatus("saved");
    } catch (e: any) {
      window.alert(e.message || "Could not save the team");
    } finally {
      setSaving(false);
    }
  };
  const pushUndo = (label: string) => {
    setUndoStack((prev) => [...prev.slice(-30), { formation, myTeam, filters: boardFilters, scoreMode: boardScoreMode }]);
    setRedoStack([]);
    setBoardTouched(true);
    const entry: BoardHistoryEntry = {
      id: `h_${Date.now()}`,
      timestamp: new Date().toISOString(),
      actor: scout?.name || "Administrator",
      summary: label,
      snapshot: { formation, team: myTeam, filters: boardFilters, scoreMode: boardScoreMode },
    };
    setBoardHistory((prev) => [entry, ...prev].slice(0, 50));
  };

  const handleUndo = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, { formation, myTeam, filters: boardFilters, scoreMode: boardScoreMode }]);
    setUndoStack((u) => u.slice(0, -1));
    setFormation(prev.formation);
    setMyTeam(prev.myTeam);
    setBoardFilters(prev.filters);
    setBoardScoreMode(prev.scoreMode);
    setBoardTouched(true);
  };

  const handleRedo = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, { formation, myTeam, filters: boardFilters, scoreMode: boardScoreMode }]);
    setRedoStack((r) => r.slice(0, -1));
    setFormation(next.formation);
    setMyTeam(next.myTeam);
    setBoardFilters(next.filters);
    setBoardScoreMode(next.scoreMode);
    setBoardTouched(true);
  };

  useEffect(() => {
    try { localStorage.setItem("herscout_builder_panel_open", rightOpen ? "1" : "0"); } catch {}
  }, [rightOpen]);

  // Keyboard shortcuts: ] toggles panel, Cmd/Ctrl+Z undo, Shift+Cmd/Ctrl+Z redo
  useEffect(() => {
    if (!activeBoardId) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "]" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setRightOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const openBoard = (b: any, isNew = false) => {
    skipDirtyRef.current = true;
    const bs = b.boardState || {};
    setActiveBoardId(b.id);
    setBoardName(b.name || "Untitled board");
    setFormation((b.formation as FormationKey) || "4-3-3");
    setMyTeam(b.team || {});
    setNotes(b.notes || {});
    setColors(b.colors || {});
    setTeamNote(b.teamNote || "");
    setBoardFilters(normalizeBoardFilters(bs.filters));
    setBoardScoreMode(bs.scoreMode || "league");
    setView(bs.viewMode === "top10" ? "lists" : "starters");
    setBoardNote(bs.note || "");
    setBoardPinned(!!bs.pinned);
    setBoardShares(Array.isArray(bs.shares) ? bs.shares : []);
    setBoardHistory(Array.isArray(bs.history) ? bs.history : []);
    setCurrentSaveId(b.id);
    setLastSavedAt(b.savedAt || b.createdAt || new Date().toISOString());
    setSaveStatus("saved");
    setBoardTouched(false);
    setIsNewBlankBoard(isNew);
    setUndoStack([]);
    setRedoStack([]);
    setGamesOpen(false);
    // Touch lastOpenedAt without bumping updated_at
    fetch("/api/builder/teams", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: b.id, touchOpened: true }),
    }).catch(() => {});
  };

  const loadGame = (g: any) => openBoard(g, false);

  // Track edits on active board for debounced autosave (1s)
  useEffect(() => {
    if (!activeBoardId) return;
    if (skipDirtyRef.current) {
      skipDirtyRef.current = false;
      return;
    }
    setBoardTouched(true);
    setSaveStatus("saving");
    const timer = setTimeout(async () => {
      // Preserve hidden myTeam players when boardFilters only narrow the view
      const snapshot: MyTeam = Object.fromEntries(roles.map((r) => [r, (myTeam[r] || team[r]).map(toTeamPlayer)]));
      const ids = new Set(Object.values(snapshot).flat().map((p) => p.id));
      const pick = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([id]) => ids.has(id)));
      const payload = {
        id: activeBoardId,
        name: boardName.trim() || "Untitled board",
        formation,
        team: snapshot,
        notes: pick(notes),
        colors: pick(colors),
        teamNote,
        boardState: {
          filters: boardFilters,
          scoreMode: boardScoreMode,
          viewMode: view === "lists" ? "top10" : "n1",
          note: boardNote,
          pinned: boardPinned,
          shares: boardShares,
          history: boardHistory.slice(0, 50),
          lastOpenedAt: new Date().toISOString(),
        },
      };
      try {
        const res = await fetch("/api/builder/teams", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(scout?.name ? { "x-scout-name": scout.name } : {}),
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Offline");
        const j = await res.json();
        if (j?.team) {
          setSaves((prev) => [j.team, ...prev.filter((g) => g.id !== j.team.id)]);
          setLastSavedAt(j.team.savedAt);
        }
        setSaveStatus("saved");
      } catch {
        try { localStorage.setItem(`herscout_builder_offline_${activeBoardId}`, JSON.stringify(payload)); } catch {}
        setSaveStatus("offline");
      }
    }, 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBoardId, myTeam, formation, notes, colors, teamNote, boardName, boardFilters, boardScoreMode, view, boardNote, boardPinned, boardShares, boardHistory]);

  const leaveToBoardsHome = async () => {
    const id = activeBoardId;
    if (id && isNewBlankBoard && !boardTouched) {
      // Auto-delete untouched new blank board
      fetch(`/api/builder/teams?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
      setSaves((prev) => prev.filter((g) => g.id !== id));
    }
    setActiveBoardId(null);
  };
  const deleteGame = async (id: string) => {
    const res = await fetch(`/api/builder/teams?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return window.alert(data.error || "Could not delete the team");
    }
    setSaves((prev) => prev.filter((g) => g.id !== id));
    if (currentSaveId === id) setCurrentSaveId(null);
  };
  const newGame = () => {
    if (customCount && !window.confirm("Start a new 11 from the current filters? Unsaved changes will be lost.")) return;
    setMyTeam({});
    setNotes({});
    setColors({});
    setTeamNote("");
    setCurrentSaveId(null);
  };

  /** Alternativas para una posición: las que pasan los filtros, primero las de su demarcación */
  const suggestedFor = (role: string) => {
    const meta = ROLE_META[role];
    const pool = candidatesByGroup[meta.group] || [];
    return [meta.group, ...meta.fallback].flatMap((g) => pool.filter((p) => p.grupoDemarcacion === g));
  };


  /* ───── Actualizar filtros ───── */
  const updateScope = (scope: ScopeId, patch: Partial<FilterSet>) =>
    setScopes((prev) => ({ ...prev, [scope]: { ...prev[scope], ...patch } }));

  const setRange = (scope: ScopeId, key: string, value: Range | null) =>
    setScopes((prev) => {
      const ranges = { ...prev[scope].ranges };
      if (value) ranges[key] = value;
      else delete ranges[key];
      return { ...prev, [scope]: { ...prev[scope], ranges } };
    });

  const addMetric = (scope: ScopeId, key: string) =>
    setScopes((prev) =>
      prev[scope].extraMetrics.includes(key)
        ? prev
        : { ...prev, [scope]: { ...prev[scope], extraMetrics: [...prev[scope].extraMetrics, key] } }
    );

  const removeMetric = (scope: ScopeId, key: string) =>
    setScopes((prev) => {
      const ranges = { ...prev[scope].ranges };
      delete ranges[key];
      return { ...prev, [scope]: { ...prev[scope], ranges, extraMetrics: prev[scope].extraMetrics.filter((k) => k !== key) } };
    });

  // Lo que se toca en el panel se aplica a todas las demarcaciones elegidas
  const multiScope = activeScopes.length > 1;
  const updateActive = (patch: Partial<FilterSet>) => activeScopes.forEach((s) => updateScope(s, patch));
  const setRangeActive = (key: string, value: Range | null) =>
    activeScopes.forEach((s) => (!multiScope || keyAppliesTo(s, key)) && setRange(s, key, value));
  const clearActive = () => setScopes((prev) => ({ ...prev, ...Object.fromEntries(activeScopes.map((s) => [s, emptyFilters()])) }));
  const panelScope: ScopeId = multiScope ? "all" : activeScope;

  const totalActive = SCOPES.reduce((n, s) => n + activeCount(scopes[s]), 0);
  const f = scopes[activeScope];
  const scopeColor = activeScope === "all" ? "#10b981" : GROUP_BY_ID[activeScope].color;

  // Opciones filtradas dinámicamente: si hay ligas seleccionadas, los equipos se limitan a esas ligas (y viceversa)
  const filteredTeamOpts = useMemo(() => {
    if (!f.leagues || f.leagues.length === 0) return teamOpts;
    const allowedTeams = new Set<string>();
    allPlayers.forEach((p) => {
      if (p.leagueName && f.leagues.includes(p.leagueName) && p.teamName) {
        allowedTeams.add(p.teamName.toLowerCase());
      }
    });
    return teamOpts.filter((t) => allowedTeams.has(t.name.toLowerCase()));
  }, [teamOpts, f.leagues, allPlayers]);

  const filteredLeagueOpts = useMemo(() => {
    if (!f.teams || f.teams.length === 0) return leagueOpts;
    const allowedLeagues = new Set<string>();
    allPlayers.forEach((p) => {
      if (p.teamName && f.teams.includes(p.teamName) && p.leagueName) {
        allowedLeagues.add(p.leagueName.toLowerCase());
      }
    });
    return leagueOpts.filter((l) => allowedLeagues.has(l.name.toLowerCase()));
  }, [leagueOpts, f.teams, allPlayers]);

  // Chips de filtros activos (todas las pestañas)
  const chips = SCOPES.flatMap((s) => {
    const fs = scopes[s];
    const tag = s === "all" ? "All" : GROUP_BY_ID[s].label;
    const color = s === "all" ? "#10b981" : GROUP_BY_ID[s].color;
    const out: { id: string; scope: ScopeId; tag: string; color: string; text: string; clear: () => void }[] = [];
    if (fs.leagues.length) out.push({ id: `${s}-lg`, scope: s, tag, color, text: fs.leagues.length === 1 ? fs.leagues[0] : `${fs.leagues.length} leagues`, clear: () => updateScope(s, { leagues: [] }) });
    if (fs.teams.length) out.push({ id: `${s}-tm`, scope: s, tag, color, text: fs.teams.length === 1 ? fs.teams[0] : `${fs.teams.length} teams`, clear: () => updateScope(s, { teams: [] }) });
    if (fs.countries.length) out.push({ id: `${s}-ct`, scope: s, tag, color, text: fs.countries.length === 1 ? fs.countries[0] : `${fs.countries.length} countries`, clear: () => updateScope(s, { countries: [] }) });
    if (fs.feet.length) out.push({ id: `${s}-ft`, scope: s, tag, color, text: fs.feet.map((x) => FEET.find((y) => y.id === x)?.label).join(" / "), clear: () => updateScope(s, { feet: [] }) });
    for (const [k, [lo, hi]] of Object.entries(fs.ranges)) {
      const basic = BASIC_BY_KEY[k];
      const fmt = basic?.format || ((v: number) => String(v));
      const [bLo, bHi] = basic ? boundsFor(k) : [0, 100];
      const text = lo > bLo && hi < bHi ? `${fmt(lo)}–${fmt(hi)}` : lo > bLo ? `≥ ${fmt(lo)}` : `≤ ${fmt(hi)}`;
      out.push({ id: `${s}-${k}`, scope: s, tag, color, text: `${LABELS[k] || k} ${text}`, clear: () => setRange(s, k, null) });
    }
    if (fs.sortBy) out.push({ id: `${s}-sort`, scope: s, tag, color, text: `Sort: ${LABELS[fs.sortBy] || fs.sortBy}`, clear: () => updateScope(s, { sortBy: "" }) });
    return out;
  });

  /* ───── Render ───── */
  const filtersPanel = (
    <div className="w-full h-full min-h-0 bg-[#131312] border border-white/10  shadow-xl overflow-hidden flex flex-col">
      {/* Pestañas de alcance */}
      <div className="p-3 border-b border-white/10 bg-gradient-to-b from-white/[0.03] to-transparent">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase tracking-wider">
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-muted)]" />
            Filters
            {totalActive > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/[0.08] text-[var(--text)] text-[10px] tabular-nums">{totalActive}</span>
            )}
          </div>
          {totalActive > 0 && (
            <button onClick={() => setScopes(emptyScopes())} className="text-[10px] text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Reset all
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SCOPES.map((s) => {
            const g = s === "all" ? null : GROUP_BY_ID[s];
            const n = activeCount(scopes[s]);
            const on = activeScopes.includes(s);
            const color = g?.color || "#10b981";
            return (
              <button
                key={s}
                onClick={() => toggleScope(s)}
                className={`relative h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-all ${on ? "text-white shadow-lg" : "text-slate-400 border-white/5 bg-black/20 hover:text-slate-200 hover:border-white/15"
                  }`}
                style={on ? { borderColor: `${color}80`, background: `${color}22`, boxShadow: `0 0 18px ${color}25` } : undefined}
                title={g ? `Filters for ${g.label} (click several positions to edit them together)` : "Filters for the whole pitch"}
              >
                {g ? <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} /> : <Layers className="w-3 h-3" />}
                {g ? g.short : "All"}
                {n > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full text-[9px] flex items-center justify-center text-gray-950" style={{ background: color }}>
                    {n}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-2.5 flex items-start gap-1.5 text-[10.5px] text-slate-400 leading-snug">
          <Info className="w-3 h-3 mt-0.5 shrink-0" style={{ color: scopeColor }} />
          {activeScope === "all" ? (
            <span>Applied to <b className="text-slate-200">all positions</b>. Outfield metrics don't affect goalkeepers. <span className="text-slate-300 tabular-nums">{globalCount}</span> candidates.</span>
          ) : (
            <span>
              Only for{" "}
              {activeScopes.map((sc, i) => (
                <React.Fragment key={sc}>
                  {i > 0 && (i === activeScopes.length - 1 ? " and " : ", ")}
                  <b style={{ color: GROUP_BY_ID[sc as GroupId].color }}>{GROUP_BY_ID[sc as GroupId].label}</b>
                </React.Fragment>
              ))}
              , on top of the “All” filters.{" "}
              <span className="text-slate-300 tabular-nums">
                {activeScopes.reduce((n, sc) => n + (candidatesByGroup[sc as GroupId]?.filter((p) => p.grupoDemarcacion === sc).length ?? 0), 0)}
              </span>{" "}
              candidates.{multiScope ? " Changes apply to all of them." : ""}
            </span>
          )}
        </div>
      </div>

      <div className="overflow-y-auto p-3 space-y-4 flex-1">
        {/* Orden propio */}
        {activeScope !== "all" && (
          <Section title="Sort this position by">
            <MetricSelect
              value={f.sortBy}
              onChange={(v) => updateActive({ sortBy: v })}
              scope={panelScope}
              allowInherit
              loading={loadingKeys.has(f.sortBy)}
            />
          </Section>
        )}

        <Section title="Competition & profile">
          <div className="grid grid-cols-1 gap-2">
            <MultiSelectFilter label="Leagues" placeholder="All leagues" options={filteredLeagueOpts} selectedIds={f.leagues} onChange={(v) => updateActive({ leagues: v })} showFlag />
            <MultiSelectFilter label="Teams" placeholder="All teams" options={filteredTeamOpts} selectedIds={f.teams} onChange={(v) => updateActive({ teams: v })} />
            <MultiSelectFilter label="Nationality" placeholder="All nations" options={countryOpts} selectedIds={f.countries} onChange={(v) => updateActive({ countries: v })} showFlag />
            <div>
              <span className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider block mb-1">Preferred foot</span>
              <div className="grid grid-cols-3 gap-1.5">
                {FEET.map((ft) => {
                  const on = f.feet.includes(ft.id);
                  return (
                    <button
                      key={ft.id}
                      onClick={() => updateActive({ feet: on ? f.feet.filter((x) => x !== ft.id) : [...f.feet, ft.id] })}
                      className={`h-8 rounded-lg text-[11px] font-semibold border transition-all ${on ? "bg-white/[0.08] border-[var(--text)]/50 text-[var(--text)]" : "bg-black/20 border-white/10 text-slate-400 hover:text-white hover:border-white/20"
                        }`}
                    >
                      {ft.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Section>

        <Section title="Physical & playing data">
          <div className="space-y-1.5">
            {BASIC_FIELDS.map((bf) => {
              const [lo, hi] = boundsFor(bf.key);
              return (
                <RangeSlider
                  key={bf.key}
                  label={bf.unit ? `${bf.label} (${bf.unit})` : bf.label}
                  min={lo}
                  max={hi}
                  step={bf.step}
                  value={f.ranges[bf.key] || null}
                  onChange={(v) => setRangeActive(bf.key, v)}
                  format={bf.format}
                  color={bf.color}
                />
              );
            })}
          </div>
        </Section>

        <Section title="Performance (ratings 0–100)">
          <div className="space-y-1.5">
            <RangeSlider label="Overall rating" min={0} max={100} value={f.ranges.nota_global || null} onChange={(v) => setRangeActive("nota_global", v)} color="#fbbf24" />
            <RangeSlider label="Physical (EA)" min={0} max={100} value={f.ranges.nota_fisico || null} onChange={(v) => setRangeActive("nota_fisico", v)} color="#fb923c" />
          </div>
          <div className="mt-2 space-y-2">
            {hierarchyForScope(panelScope).map((cat) => (
              <CategoryBlock
                key={cat.id}
                cat={cat}
                filters={f}
                loadingKeys={loadingKeys}
                onRange={(k, v) => setRangeActive(k, v)}
                onAddMetric={(k) => activeScopes.forEach((sc) => addMetric(sc, k))}
                onRemoveMetric={(k) => activeScopes.forEach((sc) => removeMetric(sc, k))}
                dimmed={
                  (activeScope === "all" || activeScopes.includes("Porteros")) && panelScope === "all" && cat.id !== "disponibilidad"
                    ? "Does not apply to goalkeepers"
                    : undefined
                }
              />
            ))}
          </div>
        </Section>

        {activeScopes.some((sc) => activeCount(scopes[sc]) > 0) && (
          <button
            onClick={clearActive}
            className="w-full h-8 rounded-lg border border-white/10 text-[11px] text-slate-300 hover:text-white hover:border-white/25 flex items-center justify-center gap-1.5"
          >
            <RotateCcw className="w-3 h-3" /> Clear{" "}
            {activeScope === "all" ? "“All”" : activeScopes.map((sc) => GROUP_BY_ID[sc as GroupId].short).join(" + ")} filters
          </button>
        )}
      </div>
    </div>
  );

  /* ───── Campo ───── */
  const lines = FORMATIONS[formation];
  const groupsInFormation = GROUPS.filter((g) => roles.some((r) => ROLE_META[r].group === g.id));
  const zoneLines = (z: ZoneId) =>
    lines
      .map((line, li) =>
        line.filter((r) =>
          z === "all" ? true : z === "def" || z === "mid" || z === "att" ? lineZone(li, lines.length) === z : ROLE_META[r].group === z
        )
      )
      .filter((l) => l.length);
  // Si la demarcación elegida no está en este sistema, se ve todo
  const shownZone: ZoneId = zoneLines(zone).length ? zone : "all";
  const visibleLines = zoneLines(shownZone);

  const openFiltersFor = (group: GroupId) => {
    setActiveScope(group);
    setFiltersOpen(true);
    setShowFiltersMobile(true);
  };

  const slotFor = (role: string) => {
    const group = ROLE_META[role].group;
    const common = {
      role,
      color: GROUP_BY_ID[group].color,
      list: team[role] || [],
      auto: !myTeam[role],
      notes,
      colors,
      onOpenPlayer: (p: any) => setSelected({ player: p, role }),
      onAdd: () => setAddTarget({ role }),
      onNoCandidates: () => openFiltersFor(group),
      onDropPlayer: (from: string, id: string, index: number) => dropInRole(role, from, id, index),
    };
    return view === "starters" ? (
      <EmptyPitchSlot key={role} w={STARTER_W} h={STARTER_H}>
        <StarterSlot {...common} display={display} scoreMode={boardScoreMode} onEdit={() => setRoleDialog(role)} />
      </EmptyPitchSlot>
    ) : (
      <EmptyPitchSlot key={role} w={LIST_W} h={listH(display)}>
        <RoleList
          {...common}
          display={display}
          scoreMode={boardScoreMode}
          onMove={(id, i) => moveInRole(role, id, i)}
          onRemove={(id) => removeFromRole(role, id)}
          onReplace={(i) => setAddTarget({ role, replaceIndex: i })}
          onReset={() => resetRole(role)}
        />
      </EmptyPitchSlot>
    );
  };

  const sortKeyFor = (role: string) => scopes[ROLE_META[role].group].sortBy || metricSort;
  const activeBoardFiltersCount = countActiveBoardFilters(boardFilters);

  const createNewBoard = async (opts: { name: string; formation?: FormationKey; team?: MyTeam; filters?: BoardFilters; pinned?: boolean; isBlank?: boolean }) => {
    const res = await fetch("/api/builder/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(scout?.name ? { "x-scout-name": scout.name } : {}) },
      body: JSON.stringify({
        name: opts.name,
        formation: opts.formation || "4-3-3",
        team: opts.team || {},
        notes: {},
        colors: {},
        teamNote: "",
        boardState: {
          filters: opts.filters || EMPTY_BOARD_FILTERS,
          scoreMode: "league",
          viewMode: "n1",
          pinned: !!opts.pinned,
          lastOpenedAt: new Date().toISOString(),
        },
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j?.team) {
      setSaves((prev) => [j.team, ...prev]);
      openBoard(j.team, !!opts.isBlank);
    }
  };

  if (!activeBoardId) {
    return (
      <>
        <BoardsHome
          boards={saves as unknown as BuilderBoard[]}
          currentUserName={scout?.name || "Administrator"}
          leagues={leagueOptions}
          onOpenBoard={(b) => openBoard(b, false)}
          onCreateBlank={() =>
            createNewBoard({
              name: `Untitled board · ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
              isBlank: true,
            })
          }
          onCreateBestXI={(leagueName) =>
            createNewBoard({
              name: `Best XI · ${leagueName}`,
              filters: { ...EMPTY_BOARD_FILTERS, leagues: [leagueName] },
            })
          }
          onCreateFromSquad={() =>
            createNewBoard({
              name: `From my squad · ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`,
              team: Object.fromEntries(roles.map((r) => [r, (team[r] || []).map(toTeamPlayer)])),
            })
          }
          onDuplicateBoard={(b) =>
            createNewBoard({
              name: `${b.name} (copy)`,
              formation: (b.formation as FormationKey) || "4-3-3",
              team: b.team || {},
              filters: normalizeBoardFilters(b.boardState?.filters),
            })
          }
          onRenameBoard={async (id, nextName) => {
            const res = await fetch("/api/builder/teams", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, name: nextName }),
            });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j?.team) setSaves((prev) => prev.map((x) => (x.id === id ? j.team : x)));
          }}
          onEditNote={async (id, nextNote) => {
            const res = await fetch("/api/builder/teams", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, boardState: { note: nextNote } }),
            });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j?.team) setSaves((prev) => prev.map((x) => (x.id === id ? j.team : x)));
          }}
          onTogglePin={async (b) => {
            const res = await fetch("/api/builder/teams", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: b.id, boardState: { pinned: !b.boardState?.pinned } }),
            });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j?.team) setSaves((prev) => prev.map((x) => (x.id === b.id ? j.team : x)));
          }}
          onToggleArchive={async (b) => {
            const res = await fetch("/api/builder/teams", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: b.id, boardState: { archived: !b.boardState?.archived } }),
            });
            const j = await res.json().catch(() => ({}));
            if (res.ok && j?.team) setSaves((prev) => prev.map((x) => (x.id === b.id ? j.team : x)));
          }}
          onOpenShare={(b) => {
            openBoard(b, false);
            setShareOpen(true);
          }}
          onDeleteBoard={(b) => deleteGame(b.id)}
        />
      </>
    );
  }

  return (
    <div className="text-white flex flex-col lg:flex-row gap-3 min-h-full lg:h-full lg:min-h-0">
      {/* Filtros (móvil): cajón lateral */}
      {showFiltersMobile && createPortal(
        <div className="lg:hidden fixed inset-0 z-[60] flex">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowFiltersMobile(false)} />
          <div className="relative w-[86%] max-w-[360px] h-full p-2 flex">
            {filtersPanel}
            <button
              onClick={() => setShowFiltersMobile(false)}
              className="absolute top-3 -right-10 w-8 h-8 rounded-full bg-[#131312] border border-white/15 text-slate-200 flex items-center justify-center"
              aria-label="Close filters"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* El campograma: 100×60 en horizontal (pantallas anchas), 60×100 en vertical (móvil) */}
      <section className="flex-1 min-w-0 lg:min-h-[620px] lg:h-[calc(100vh-140px)]">
        {/* Móvil: lo justo encima del campo; el resto de controles va debajo */}
        <div className="lg:hidden flex items-center gap-2 mb-2">
          <Trophy className="w-5 h-5 text-[var(--text-muted)]" />
          <span className="text-base font-extrabold tracking-tight">{formation}</span>
          <div className="flex rounded-lg border border-white/10 bg-black/30 p-0.5 ml-auto">
            {([["starters", "Nº 1"], ["lists", "Top 10"]] as const).map(([id, text]) => (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-bold ${view === id ? "bg-white/15 text-white" : "text-slate-400"}`}
              >
                {text}
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowFiltersMobile(true)}
            className="h-8 px-2.5 rounded-lg border border-white/10 bg-black/20 text-[11px] font-bold flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--text-muted)]" /> Filters{totalActive ? ` (${totalActive})` : ""}
          </button>
        </div>
        {isLoading ? (
          <div className="min-h-[400px] h-full flex items-center justify-center">
            <LoadingState message="Building the ideal XI and placing the best players..." />
          </div>
        ) : (
          <StadiumPitch
            orientation={isWide ? "horizontal" : "vertical"}
            fit={isWide}
            focus={shownZone !== "all"}
            slotW={view === "starters" ? STARTER_W : LIST_W}
            slotH={view === "starters" ? STARTER_H : listH(display)}
            minScale={isWide ? 0.4 : view === "lists" ? 0.8 : 0.42}
            maxScale={1.5}
            lines={visibleLines.map((line) => line.map(slotFor))}
          />
        )}
      </section>

      {/* Columna derecha: thin 34px rail when hidden (26h), or Board/Filters panel (26b, 26e) */}
      {!rightOpen ? (
        <aside className="hidden lg:flex shrink-0 w-[34px] h-[calc(100vh-140px)] flex-col items-center justify-between bg-[#131312] border border-[var(--panel-border)] py-2.5 select-none">
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => setRightOpen(true)}
              title="Show panel (])"
              className="w-6 h-6 border border-[var(--panel-border)] flex items-center justify-center text-[var(--text)] hover:border-white cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div
              className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)]"
              style={{ writingMode: "vertical-rl" }}
            >
              {boardName}
            </div>
            <button
              type="button"
              onClick={() => {
                setPanelTab("filters");
                setRightOpen(true);
              }}
              style={{ writingMode: "vertical-rl" }}
              className={`px-1 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] cursor-pointer ${
                activeBoardFiltersCount > 0 ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)] hover:text-white"
              }`}
            >
              FILTERS · {activeBoardFiltersCount}
            </button>
            <div
              className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#6EE891]"
              style={{ writingMode: "vertical-rl" }}
            >
              ● {saveStatus === "saving" ? "SAVING" : saveStatus === "offline" ? "OFFLINE" : "SAVED"}
            </div>
          </div>
          <div
            className="font-mono text-[8.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]"
            style={{ writingMode: "vertical-rl" }}
          >
            SHORTCUT ]
          </div>
        </aside>
      ) : (
      <aside className="shrink-0 lg:w-[270px] lg:h-[calc(100vh-140px)] lg:min-h-0 lg:overflow-y-auto flex flex-col gap-2.5 bg-[#131312] border border-[var(--panel-border)] p-3.5">
        {/* Panel Top: ← All boards, inline board name, save status, Undo / History / Share / Hide (26b) */}
        <div className="space-y-1.5 pb-2 border-b border-[var(--rule)]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={leaveToBoardsHome}
              className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-white cursor-pointer"
            >
              ← ALL BOARDS
            </button>
            <button
              type="button"
              onClick={() => setRightOpen(false)}
              title="Hide panel (])"
              className="hidden lg:inline-flex font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              ⟩
            </button>
          </div>

          {editingBoardName ? (
            <input
              autoFocus
              value={boardName}
              onChange={(e) => setBoardName(e.target.value)}
              onBlur={() => setEditingBoardName(false)}
              onKeyDown={(e) => e.key === "Enter" && setEditingBoardName(false)}
              className="w-full bg-[#0C0C0C] border border-[var(--paper)] px-2 py-1 font-display text-xl font-extrabold uppercase text-white outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingBoardName(true)}
              title="Click to rename board"
              className="w-full text-left font-display text-[22px] font-extrabold uppercase tracking-[0.02em] leading-tight text-white hover:underline truncate cursor-pointer"
            >
              {boardName}
            </button>
          )}

          <div className="flex items-center justify-between gap-1.5">
            <span className={`font-mono text-[9px] uppercase tracking-[0.08em] truncate ${saveStatus === "offline" ? "text-[#F4C35C]" : "text-[#6EE891]"}`}>
              ● {saveStatus === "saving" ? "Saving…" : saveStatus === "offline" ? "Offline · local" : `Saved · ${formatRelativeTime(lastSavedAt)}`}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo (Cmd/Ctrl+Z)"
                className="px-1.5 py-0.5 border border-[var(--panel-border)] font-mono text-[10px] text-[var(--text-muted)] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                ↶
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="px-1.5 py-0.5 border border-[var(--panel-border)] font-mono text-[9px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                HISTORY
              </button>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="px-1.5 py-0.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[9px] font-bold uppercase cursor-pointer"
              >
                SHARE
              </button>
            </div>
          </div>

          {/* Two tabs: BOARD | FILTERS · n */}
          <div className="grid grid-cols-2 pt-1.5">
            <button
              type="button"
              onClick={() => setPanelTab("board")}
              className={`py-1.5 border font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer ${
                panelTab === "board"
                  ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                  : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
              }`}
            >
              BOARD
            </button>
            <button
              type="button"
              onClick={() => setPanelTab("filters")}
              className={`py-1.5 border font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer ${
                panelTab === "filters"
                  ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                  : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
              }`}
            >
              FILTERS · {activeBoardFiltersCount}
            </button>
          </div>
        </div>

        {panelTab === "filters" ? (
          <BoardFiltersPanel
            filters={boardFilters}
            onChange={(next) => {
              pushUndo("Updated board filters");
              setBoardFilters(next);
            }}
            matchCount={boardFilteredPlayers.length}
            allPlayers={allPlayers}
            boardPlayers={(() => {
              const raw = Object.values(myTeam).flat();
              const src = raw.length > 0 ? raw : Object.values(team).flat();
              const seen = new Set<string>();
              const out: any[] = [];
              for (const p of src) {
                if (!p?.id || seen.has(p.id)) continue;
                seen.add(p.id);
                out.push(playersById.get(p.id) || p);
              }
              return out;
            })()}
            leagues={leagueOptions}
            clubs={teamOptions}
          />
        ) : (
        <>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className={MONO_LABEL}>Avg rating</div>
            <div className="font-num text-[24px] tabular-nums leading-tight" style={{ color: squadOvr.v != null ? scoreColor(Math.round(squadOvr.v), 100) : "var(--text-dim)" }}>
              {squadOvr.text}
            </div>
          </div>
          <div>
            <div className={MONO_LABEL}>Players</div>
            <div className="font-num text-[24px] tabular-nums leading-tight text-[var(--text)]">{teamCount}</div>
          </div>
        </div>

        <ColumnSection title="System">
          <Boxed cols={3}>
            {(Object.keys(FORMATIONS) as FormationKey[]).map((fk) => (
              <BoxedButton
                key={fk}
                on={formation === fk}
                onClick={() => {
                  pushUndo(`System ${formation} → ${fk}`);
                  setFormation(fk);
                }}
              >
                {fk}
              </BoxedButton>
            ))}
          </Boxed>
        </ColumnSection>

        <ColumnSection title="View">
          <Boxed cols={2}>
            {([
              ["starters", "Nº1 only", "Only the nº 1 of each position"],
              ["lists", "Top 10", "The 10 players of each position (scroll each list)"],
            ] as const).map(([id, label, title]) => (
              <BoxedButton key={id} on={view === id} onClick={() => setView(id)} title={title}>
                {label}
              </BoxedButton>
            ))}
          </Boxed>
        </ColumnSection>

        <ColumnSection title="Score">
          <Boxed cols={3}>
            {(
              [
                ["league", "League"],
                ["world", "World"],
                ["both", "Both"],
              ] as const
            ).map(([id, label]) => (
              <BoxedButton
                key={id}
                on={boardScoreMode === id}
                onClick={() => {
                  pushUndo(`Score mode → ${label}`);
                  setBoardScoreMode(id);
                }}
              >
                {label}
              </BoxedButton>
            ))}
          </Boxed>
          <p className="mt-1 font-mono text-[9px] text-[var(--text-dim)] leading-snug">
            League = vs her own league · World = vs all Sponda leagues
          </p>
        </ColumnSection>

        {/* v3.9 §7: Display per view, each with its own toggles */}
        <div className="pt-2.5 border-t border-[var(--rule)]">
          <div className={`${MONO_LABEL} flex items-center justify-between mb-1.5`}>
            <span>Display</span>
            <span>Saved per view</span>
          </div>
          <div className="grid grid-cols-2 border-b border-[var(--rule)] mb-2">
            {([
              ["starters", "Nº1 view"],
              ["lists", "Top 10 view"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDisplayTab(id)}
                className={`h-7 -mb-px border-b font-mono text-[10px] uppercase tracking-[0.06em] cursor-pointer ${
                  displayTab === id ? "border-[var(--text)] text-[var(--text)]" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {(() => {
            const d = displayByView[displayTab];
            const setD = (patch: Partial<CardDisplayOptions>) => setDisplayByView((prev) => ({ ...prev, [displayTab]: { ...prev[displayTab], ...patch } }));
            const rows: [string, boolean, Partial<CardDisplayOptions>][] = [
              ["Crest", d.showCrest, { showCrest: !d.showCrest }],
              ["Details (club · age)", d.showClub || d.showAge, { showClub: !(d.showClub || d.showAge), showAge: !(d.showClub || d.showAge) }],
              ["Photo", d.showPhoto, { showPhoto: !d.showPhoto }],
              ["Flag", d.showFlag, { showFlag: !d.showFlag }],
              ["Stats", d.showStats, { showStats: !d.showStats }],
            ];
            const more: [string, boolean, Partial<CardDisplayOptions>][] = [
              ["Photo only", d.photoOnly, { photoOnly: !d.photoOnly }],
              ["Position tag", d.showRole, { showRole: !d.showRole }],
              ["Light cards", d.lightMode, { lightMode: !d.lightMode }],
            ];
            return (
              <div className="space-y-1">
                {rows.map(([label, on, patch]) => (
                  <Switch key={label} label={label} on={on} onClick={() => setD(patch)} />
                ))}
                <div className="pt-1.5 mt-1.5 border-t border-dashed border-[var(--rule)] space-y-1">
                  {more.map(([label, on, patch]) => (
                    <Switch key={label} label={label} on={on} onClick={() => setD(patch)} dim />
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        <ColumnSection title="Show">
          <div className="flex flex-wrap gap-1">
            {ZONES.map((z) => (
              <ZoneButton key={z.id} on={shownZone === z.id} onClick={() => setZone(z.id)} label={z.label} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1 mt-1">
            {groupsInFormation.map((g) => (
              <ZoneButton key={g.id} on={shownZone === g.id} onClick={() => setZone(g.id)} label={g.short} title={g.label} />
            ))}
          </div>
        </ColumnSection>

        <ColumnSection title="Pick by">
          <MetricSelect value={metricSort} onChange={setMetricSort} scope="all" loading={loadingKeys.has(metricSort)} />
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {chips.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1.5 h-6 pl-1 pr-1.5 text-[10.5px] border border-[var(--rule-strong)] text-[var(--text)] max-w-full"
                >
                  <button
                    onClick={() => { setActiveScope(c.scope); setFiltersOpen(true); setShowFiltersMobile(true); }}
                    className="px-1.5 h-4 font-mono text-[9px] font-bold bg-[var(--paper)] text-[var(--ink)] shrink-0"
                    title="Go to tab"
                  >
                    {c.tag}
                  </button>
                  <span className="truncate">{c.text}</span>
                  <button onClick={c.clear} className="text-[var(--text-dim)] hover:text-[var(--text)] shrink-0" aria-label="Remove filter">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </ColumnSection>

        <ColumnSection title="My 11">
          <div
            className="text-xs font-semibold text-[var(--text)] truncate"
            title={currentSave ? `Saved ${fmtSaveDate(currentSave.savedAt)}` : "Not saved yet"}
          >
            {currentSave ? currentSave.name : "Unsaved 11"}
            <span className="block font-mono text-[9.5px] uppercase font-normal text-[var(--text-dim)] truncate">
              {currentSave
                ? `Saved ${fmtSaveDate(currentSave.savedAt)}${currentSave.updatedByName || currentSave.createdByName ? ` by ${currentSave.updatedByName || currentSave.createdByName}` : ""}`
                : "Not saved yet"}
            </span>
          </div>
          <div className="relative flex gap-1 mt-1.5">
            <HeaderButton onClick={() => setSaveDialog(true)} label="Save" primary />
            <HeaderButton onClick={() => setGamesOpen((v) => !v)} label={`Saved ${saves.length}`} active={gamesOpen} />
            <HeaderButton onClick={newGame} label="New" />
            <HeaderButton onClick={() => setMyMenu((v) => !v)} label="More" icon={<MoreHorizontal className="w-3.5 h-3.5" />} active={myMenu} narrow />
            {myMenu && (
              <div className="absolute right-0 top-[calc(100%+4px)] z-40 w-[190px] border border-[var(--rule-strong)] bg-[#131312] py-1 shadow-2xl" onMouseLeave={() => setMyMenu(false)}>
                {([
                  [<Wand2 key="i" className="w-3.5 h-3.5" />, "From filters", rebuildFromFilters],
                  [<Eraser key="i" className="w-3.5 h-3.5" />, "Empty", clearAll],
                  [<NotebookPen key="i" className="w-3.5 h-3.5" />, teamNote.trim() ? "Notes •" : "Notes", () => setTeamNoteOpen(true)],
                ] as [React.ReactNode, string, () => void][]).map(([icon, label, fn]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setMyMenu(false);
                      fn();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] text-[var(--text-muted)] hover:bg-white/[0.04] hover:text-[var(--text)]"
                  >
                    {icon} {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {savesError && <p className="mt-1.5 text-[10px] leading-snug text-rose-300">{savesError}</p>}
          {gamesOpen && (
            <GamesPanel saves={saves} currentId={currentSaveId} onLoad={loadGame} onDelete={deleteGame} onClose={() => setGamesOpen(false)} />
          )}
          <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-snug text-[var(--text-dim)]">
            <span className="px-1 border border-[var(--panel-border)] font-mono text-[8px] uppercase text-[var(--text-muted)] shrink-0">Auto</span>
            Follows the filters. Edit a position (order, replace, remove) to make it yours.
          </p>
        </ColumnSection>

        <div className="pt-2 border-t border-[var(--rule)]">
          {filtersPanel}
        </div>
        </>
        )}
      </aside>
      )}

      <BoardHistoryDrawer
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        history={boardHistory}
        onRestore={(entry) => {
          pushUndo(`Restored version from ${formatRelativeTime(entry.timestamp)}`);
          setFormation((entry.snapshot.formation as FormationKey) || formation);
          setMyTeam(entry.snapshot.team || {});
          setBoardFilters(normalizeBoardFilters(entry.snapshot.filters));
          setBoardScoreMode(entry.snapshot.scoreMode || "league");
          setHistoryOpen(false);
        }}
      />

      <BoardShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        boardName={boardName}
        shares={boardShares}
        onChangeShares={(next) => {
          setBoardShares(next);
          setBoardTouched(true);
        }}
      />

      {/* Posición del 11 (vista de titulares): sus 10 jugadoras */}
      {roleDialog && team[roleDialog] && (
        <Modal onClose={() => setRoleDialog(null)} className="max-w-xl p-5">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm font-black uppercase" style={{ color: GROUP_BY_ID[ROLE_META[roleDialog].group].color }}>
              {roleDialog}
            </span>
            <span className="text-xs text-slate-400">{GROUP_BY_ID[ROLE_META[roleDialog].group].label}</span>
            <button onClick={() => setRoleDialog(null)} className="ml-auto p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mb-3">
            Nº 1 is the starter. Drag or use the arrows to reorder, click a name to add notes.
          </p>
          <div style={{ height: listH(displayByView.lists) }}>
            <RoleList
              display={displayByView.lists}
              role={roleDialog}
              color={GROUP_BY_ID[ROLE_META[roleDialog].group].color}
              list={team[roleDialog]}
              auto={!myTeam[roleDialog]}
              notes={notes}
              colors={colors}
              scoreMode={boardScoreMode}
              actionsAlways
              onOpenPlayer={(p) => setSelected({ player: p, role: roleDialog })}
              onAdd={() => setAddTarget({ role: roleDialog })}
              onNoCandidates={() => { setRoleDialog(null); openFiltersFor(ROLE_META[roleDialog].group); }}
              onDropPlayer={(from, id, i) => dropInRole(roleDialog, from, id, i)}
              onMove={(id, i) => moveInRole(roleDialog, id, i)}
              onRemove={(id) => removeFromRole(roleDialog, id)}
              onReplace={(i) => setAddTarget({ role: roleDialog, replaceIndex: i })}
              onReset={() => resetRole(roleDialog)}
            />
          </div>
        </Modal>
      )}

      {/* Añadir o sustituir una jugadora */}
      {addTarget && team[addTarget.role] && (
        <AddPlayerDialog
          role={addTarget.role}
          color={GROUP_BY_ID[ROLE_META[addTarget.role].group].color}
          scoreMode={boardScoreMode}
          replacing={addTarget.replaceIndex != null ? team[addTarget.role][addTarget.replaceIndex] : undefined}
          current={team[addTarget.role]}
          suggested={suggestedFor(addTarget.role)}
          allPlayers={allByRating}
          rolesOf={rolesOf}
          sortLabel={LABELS[sortKeyFor(addTarget.role)] || sortKeyFor(addTarget.role)}
          valueOf={(p) => getVal(p, sortKeyFor(addTarget.role))}
          format={BASIC_BY_KEY[sortKeyFor(addTarget.role)]?.format}
          onPick={(p) => {
            if (addTarget.replaceIndex != null) replaceInRole(addTarget.role, addTarget.replaceIndex, p);
            else addToRole(addTarget.role, p);
            setAddTarget(null);
          }}
          onClose={() => setAddTarget(null)}
        />
      )}

      {/* Ficha rápida: notas y, si viene de una posición, orden / sustituir / quitar */}
      {selected && (() => {
        const sp = selected.player;
        const role = selected.role;
        const list = role ? team[role] || [] : [];
        const idx = role ? list.findIndex((x) => x.id === sp.id) : -1;
        const roleColor = role ? GROUP_BY_ID[ROLE_META[role].group].color : "#10b981";
        return (
          <Modal onClose={() => setSelected(null)} className="max-w-lg p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 max-h-[92dvh] overflow-y-auto">
            <button onClick={() => setSelected(null)} className="absolute top-3 right-3 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
            <div className="shrink-0 w-[180px] bg-[#0C0C0C] border border-[var(--panel-border)] overflow-hidden">
              <div className="px-2.5 py-1.5 border-b border-[var(--rule)] flex items-baseline justify-between leading-none">
                <span
                  className="font-score text-lg font-bold"
                  style={{ color: modeScore(sp, scoreMode).v != null ? scoreColor(modeScore(sp, scoreMode).v, 100) : "var(--text-muted)" }}
                >
                  {modeScore(sp, scoreMode).text}
                </span>
                <span className="font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                  {sp.position || role || "—"}
                </span>
              </div>
              <div className="relative aspect-[4/5] bg-[#1B1B1A] overflow-hidden">
                {sp.photoUrl ? (
                  <img
                    src={sp.photoUrl}
                    alt={sp.name}
                    className="w-full h-full object-cover object-top mono-photo"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center font-display text-5xl font-bold text-[var(--text-dim)]">
                    {(sp.matchName || sp.name || "?").slice(0, 1)}
                  </div>
                )}
              </div>
              <div className="p-2.5 border-t border-[var(--rule)] flex items-center gap-1.5 font-mono text-[9.5px] uppercase text-[var(--text-muted)]">
                {sp.country && <Bandera country={sp.country} size="xs" className="shrink-0" />}
                <EscudoEquipo teamId={sp.teamId} badgeUrl={sp.badgeUrl} name={sp.teamName} size={14} />
                <span className="truncate">{sp.teamName}</span>
              </div>
            </div>
            <div className="w-full flex-1 space-y-3">
              <div className="pr-6">
                <h3 className="text-xl font-black text-white">{sp.name}</h3>
                <p className="text-xs text-slate-400">{[sp.teamName, sp.leagueName].filter(Boolean).join(" • ")}</p>
              </div>
              {role && idx >= 0 && (
                <div className="rounded-lg border p-2" style={{ borderColor: `${roleColor}44`, background: `${roleColor}0f` }}>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1.5">
                    <span style={{ color: roleColor }}>{role}</span> · {idx === 0 ? "Starter" : `Nº ${idx + 1}`} of {list.length}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {idx > 0 && <SmallButton onClick={() => moveInRole(role, sp.id, 0)} icon={<Crown className="w-3 h-3" />} label="Make starter" />}
                    {idx > 0 && <SmallButton onClick={() => moveInRole(role, sp.id, idx - 1)} icon={<ChevronUp className="w-3 h-3" />} label="Up" />}
                    {idx < list.length - 1 && (
                      <SmallButton onClick={() => moveInRole(role, sp.id, idx + 1)} icon={<ChevronDown className="w-3 h-3" />} label="Down" />
                    )}
                    <SmallButton
                      onClick={() => { setSelected(null); setAddTarget({ role, replaceIndex: idx }); }}
                      icon={<Replace className="w-3 h-3" />}
                      label="Replace"
                    />
                    <SmallButton
                      onClick={() => { removeFromRole(role, sp.id); setSelected(null); }}
                      icon={<Trash2 className="w-3 h-3" />}
                      label="Remove"
                      danger
                    />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  ["Attack", sp.notaAtaque],
                  ["Build-Up", sp.notaConstruccion],
                  ["Defense", sp.notaDefensa],
                  ["Physical EA", sp.notaFisico],
                ].map(([label, v]) => (
                  <div key={label as string} className="p-2.5 bg-[#0C0C0C] border border-[var(--panel-border)]">
                    <span className="font-mono text-[9px] text-[var(--text-dim)] block uppercase tracking-[0.1em]">{label}</span>
                    <span
                      className="font-score text-base font-bold mt-0.5 block"
                      style={{ color: v != null ? scoreColor(Number(v), 100) : "var(--text-dim)" }}
                    >
                      {v != null ? Number(v).toFixed(1) : "—"}
                    </span>
                  </div>
                ))}
              </div>
              {metricSort !== "nota_global" && (
                <p className="text-[11px] text-slate-400">
                  {LABELS[metricSort] || metricSort}: <b className="text-white">{getVal(sp, metricSort)?.toFixed(1) ?? "—"}</b>
                </p>
              )}
              <div>
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  <Palette className="w-3 h-3" /> Colour on the board
                </span>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {MARK_COLORS.map((c) => {
                    const on = colors[sp.id] === c.id;
                    return (
                      <button
                        key={c.id}
                        onClick={() => setColor(sp.id, on ? null : c.id)}
                        title={c.label}
                        aria-label={c.label}
                        aria-pressed={on}
                        className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${on ? "border-white scale-110" : "border-white/20"}`}
                        style={{ background: c.id }}
                      />
                    );
                  })}
                  {colors[sp.id] && (
                    <button onClick={() => setColor(sp.id, null)} className="ml-1 text-[10px] text-slate-400 hover:text-white">
                      No colour
                    </button>
                  )}
                </div>
              </div>
              <label className="block">
                <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  <StickyNote className="w-3 h-3" /> Notes
                </span>
                <textarea
                  value={notes[sp.id] || ""}
                  onChange={(e) => setNote(sp.id, e.target.value)}
                  placeholder="Your notes on this player (saved with the 11)"
                  rows={3}
                  className="mt-1 w-full rounded-lg bg-black/30 border border-white/10 focus:border-amber-400/60 outline-none p-2 text-xs text-slate-100 placeholder:text-slate-500 resize-y"
                />
              </label>
              <Link
                href={`/players/${sp.id}`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--paper)] hover:opacity-90 text-[var(--ink)] font-mono font-bold text-[10.5px] uppercase tracking-[0.1em] transition-opacity"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Full Scouting Dossier</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </Modal>
        );
      })()}
      {teamNoteOpen && (
        <Modal onClose={() => setTeamNoteOpen(false)} className="max-w-lg p-5 space-y-3">
          <div className="flex items-center gap-2">
            <NotebookPen className="w-4 h-4 text-amber-300" />
            <h3 className="text-sm font-black uppercase tracking-wider text-white">Team notes</h3>
            <button onClick={() => setTeamNoteOpen(false)} className="ml-auto p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label="Close">
              <X className="w-4 h-4" />
            </button>
          </div>
          <textarea
            autoFocus
            value={teamNote}
            onChange={(e) => setTeamNote(e.target.value)}
            placeholder="Plan, ideas, priorities… (saved with the 11)"
            rows={10}
            className="w-full rounded-lg bg-black/30 border border-white/10 focus:border-amber-400/60 outline-none p-3 text-sm text-slate-100 placeholder:text-slate-500 resize-y"
          />
          <p className="text-[10px] text-slate-500">Player notes and colours: click a player on the pitch.</p>
        </Modal>
      )}
      {saveDialog && (
        <SaveDialog
          saving={saving}
          current={currentSave}
          defaultName={currentSave?.name || `11 ${new Date().toLocaleDateString("en-GB")}`}
          onSave={saveGame}
          onClose={() => setSaveDialog(false)}
        />
      )}
    </div>
  );
}

/* ─────────────────────────── Piezas ─────────────────────────── */

function Modal({ onClose, className = "", children }: { onClose: () => void; className?: string; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Portal: por encima de la barra de navegación
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in-0 duration-150"
      onClick={onClose}
    >
      <div
        className={`relative w-full  border border-white/15 bg-[#131312] shadow-2xl ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

const MONO_LABEL = "font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]";

/** v3.9 §7: boxed buttons, the active one in paper (no green fills) */
function HeaderButton({
  onClick, icon, label, active, primary, narrow,
}: { onClick: () => void; icon?: React.ReactNode; label: string; active?: boolean; primary?: boolean; narrow?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`${narrow ? "w-9 shrink-0" : "flex-1 px-2"} inline-flex items-center justify-center gap-1.5 h-8 border font-mono text-[10.5px] uppercase tracking-[0.04em] transition-colors cursor-pointer ${
        primary
          ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold hover:bg-white"
          : active
            ? "border-[var(--text-muted)] text-[var(--text)]"
            : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--text-muted)]"
      }`}
    >
      {icon ?? <span className="truncate">{label}</span>}
    </button>
  );
}

function Boxed({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <div className="grid border border-[var(--rule-strong)] gap-px bg-[var(--rule-strong)]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

function BoxedButton({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={`h-8 font-mono text-[11px] tabular-nums transition-colors cursor-pointer ${on ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "bg-[#131312] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
    >
      {children}
    </button>
  );
}

function Switch({ label, on, onClick, dim }: { label: string; on: boolean; onClick: () => void; dim?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className={`w-full flex items-center justify-between py-0.5 cursor-pointer ${dim ? "text-[11px]" : "text-[12.5px]"} text-[var(--text-muted)] hover:text-[var(--text)]`}>
      <span className={on ? "text-[var(--text)]" : ""}>{label}</span>
      <span className={`w-8 h-[18px] rounded-full p-[2px] transition-colors flex items-center ${on ? "bg-[var(--paper)] justify-end" : "bg-[var(--track)] justify-start"}`}>
        <span className={`w-[14px] h-[14px] rounded-full ${on ? "bg-[var(--ink)]" : "bg-[var(--text-muted)]"}`} />
      </span>
    </button>
  );
}

function ColumnSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="pt-2.5 border-t border-[var(--rule)]">
      <div className={`${MONO_LABEL} mb-1.5`}>{title}</div>
      {children}
    </div>
  );
}

function SmallButton({ onClick, icon, label, danger }: { onClick: () => void; icon: React.ReactNode; label: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-semibold transition-colors ${danger
        ? "border-rose-400/30 text-rose-300 hover:bg-rose-500/15"
        : "border-white/10 text-slate-200 hover:text-white hover:border-white/30 bg-black/20"
        }`}
    >
      {icon} {label}
    </button>
  );
}

function ZoneButton({ on, onClick, label, title }: { on: boolean; onClick: () => void; label: string; color?: string; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={`h-7 px-2.5 border font-mono text-[10.5px] uppercase tracking-[0.04em] transition-colors cursor-pointer ${
        on ? "border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)] font-bold" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"
      }`}
    >
      {label}
    </button>
  );
}

function Avatar({ p, size }: { p: any; size: number }) {
  return (
    <div
      className="rounded-full overflow-hidden bg-white/5 border border-white/15 shrink-0 flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {p.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={p.photoUrl}
          alt=""
          className="w-full h-full object-cover object-top scale-125"
          loading="lazy"
        />
      ) : (
        <span className="font-bold text-slate-500" style={{ fontSize: size * 0.42 }}>
          {(p.matchName || p.name || "?").slice(0, 1)}
        </span>
      )}
    </div>
  );
}

const readTeamDrag = (e: React.DragEvent): { role: string; id: string } | null => {
  try {
    return JSON.parse(e.dataTransfer.getData(TEAM_DRAG_TYPE));
  } catch {
    return null;
  }
};
const isTeamDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(TEAM_DRAG_TYPE);

interface SlotProps {
  role: string;
  color: string;
  list: any[];
  /** Sigue a los filtros (aún no editada) */
  auto: boolean;
  notes: Record<string, string>;
  /** Color de cada jugadora en la pizarra */
  colors: Record<string, string>;
  onOpenPlayer: (p: any) => void;
  onAdd: () => void;
  onNoCandidates: () => void;
  onDropPlayer: (fromRole: string, id: string, index: number) => void;
}

/** Vista de titulares: la carta del nº 1 y, debajo, la posición con sus alternativas */
function StarterSlot({ role, color, list, auto, notes, colors, display, scoreMode, onOpenPlayer, onAdd, onNoCandidates, onDropPlayer, onEdit }: SlotProps & { display?: CardDisplayOptions; scoreMode?: BoardScoreMode; onEdit: () => void }) {
  const scale = usePitchScale();
  const [over, setOver] = useState(false);
  const starter = list[0];
  return (
    <div
      onDragOver={(e) => {
        if (!isTeamDrag(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const d = readTeamDrag(e);
        if (d) onDropPlayer(d.role, d.id, 0);
      }}
      className="relative w-full h-full flex flex-col items-center justify-center"
    >
      {starter ? (
        <div
          className="relative transition-shadow"
          style={
            over
              ? { boxShadow: `0 0 0 3px ${color}` }
              : colors[starter.id]
                ? { boxShadow: `0 0 0 3px ${colors[starter.id]}, 0 0 22px ${colors[starter.id]}88` }
                : undefined
          }
        >
          {display?.showRole !== false && !display?.photoOnly && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              title={`${role}: open candidates`}
              className="absolute -top-[9px] -left-[9px] z-30 px-2 py-[3px] rounded-full bg-black text-white border border-white/40 font-mono text-[9.5px] font-black tracking-wider uppercase leading-none shadow-[0_2px_8px_rgba(0,0,0,0.8)] hover:bg-white hover:text-black hover:border-white transition-colors"
            >
              {role}
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            title={`${role}: ${list.length}/${TEAM_SLOT_MAX} candidates`}
            className="absolute -bottom-[10px] left-1/2 -translate-x-1/2 z-30 px-2 py-[2px] rounded-full bg-white text-black border border-black/20 font-mono text-[9.5px] font-black tabular-nums leading-none shadow-[0_2px_8px_rgba(0,0,0,0.65)] hover:bg-neutral-200 transition-colors"
          >
            {list.length}/{TEAM_SLOT_MAX}
          </button>
          <PitchScaleContext.Provider value={1}>
            <PitchCard
              player={starter}
              assignedRole={role}
              note={notes[starter.id]}
              textScale={scale}
              display={display}
              scoreMode={scoreMode}
              onClick={() => onOpenPlayer(starter)}
              onDragStart={(e) => {
                e.dataTransfer.setData(TEAM_DRAG_TYPE, JSON.stringify({ role, id: starter.id }));
                e.dataTransfer.effectAllowed = "move";
              }}
            />
          </PitchScaleContext.Provider>
        </div>
      ) : (
        <button
          onClick={auto ? onNoCandidates : onAdd}
          className="w-[120px] h-[160px]  border-2 border-dashed bg-black/45 backdrop-blur-sm p-2 flex flex-col items-center justify-center gap-2 text-center hover:bg-black/65 transition-colors"
          style={{ borderColor: over ? color : `${color}77` }}
        >
          <span className="text-xs font-black uppercase" style={{ color }}>{role}</span>
          <Plus className="w-5 h-5 text-slate-300" />
          <span className="text-[10px] leading-tight text-slate-400">{auto ? "No candidate matches these filters" : "Add player"}</span>
        </button>
      )}
    </div>
  );
}

/** Vista de listas: las 10 de la posición, en orden (nº 1 = titular); se ven 5 y se desplaza para el resto.
 *  v3.9 §7: black position tag + ↻ + on top, 36 px rows (44 with Details): rank · crest 18 or B/W photo 24 ·
 *  name (Big Shoulders 18) · score (Unbounded 17, scale colour). No colour lines or bars. */
function RoleList({
  role, list, auto, notes, colors, display, scoreMode: propScoreMode, actionsAlways, onOpenPlayer, onAdd, onNoCandidates, onDropPlayer, onMove, onRemove, onReplace, onReset,
}: SlotProps & {
  display?: CardDisplayOptions;
  scoreMode?: BoardScoreMode;
  actionsAlways?: boolean;
  onMove: (id: string, toIndex: number) => void;
  onRemove: (id: string) => void;
  onReplace: (index: number) => void;
  onReset: () => void;
}) {
  const opts = { ...DEFAULT_CARD_DISPLAY, ...display };
  const isLight = Boolean(opts.lightMode);
  const details = listDetails(opts);
  const rowH = listRowH(opts);
  const { scoreMode: ctxScoreMode } = useScoreMode();
  const scoreMode = propScoreMode || ctxScoreMode;
  const [over, setOver] = useState(false);
  const full = list.length >= TEAM_SLOT_MAX;
  const drop = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const d = readTeamDrag(e);
    if (d) onDropPlayer(d.role, d.id, index);
  };
  const muted = isLight ? "text-[#8A8780]" : "text-[var(--text-dim)]";

  return (
    <div
      onDragOver={(e) => {
        if (!isTeamDrag(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => drop(e, list.length)}
      className={`w-full h-full border flex flex-col overflow-hidden transition-colors shadow-[0_12px_32px_-6px_rgba(0,0,0,0.85)] ${
        isLight ? "bg-[#F2F1EC] text-[#111110]" : "bg-[#131312]"
      }`}
      style={{
        borderColor: over ? (isLight ? "#111110" : "var(--text)") : isLight ? "#CFCBC2" : "var(--panel-border)",
        borderStyle: auto ? "dashed" : "solid",
      }}
    >
      {/* Header: black position tag · ↻ (back to filter picks) · + (add) */}
      <div className="h-[30px] shrink-0 flex items-center justify-between px-2 select-none">
        {opts.showRole ? (
          <span className="px-[7px] py-[3px] bg-[#050505] text-white font-mono text-[11px] font-bold uppercase leading-none shadow-[inset_0_0_0_1px_#3A3A38]" title={auto ? "Auto-filled from filters" : "Edited by you"}>
            {role}
          </span>
        ) : (
          <span />
        )}
        <span className="flex items-center gap-1.5">
          <button
            onClick={onReset}
            disabled={auto}
            className={`${muted} enabled:hover:text-[var(--text)] disabled:opacity-40 disabled:cursor-default p-0.5`}
            title={auto ? "Following the filters" : "Back to filter picks"}
            aria-label="Back to filter picks"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
          {!full && (
            <button onClick={onAdd} className={`${muted} hover:text-[var(--text)] p-0.5`} title="Add player" aria-label="Add player">
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </span>
      </div>

      <div className="flex-1 flex flex-col min-h-0 px-1.5 pb-1.5">
        {list.length === 0 && auto ? (
          <button
            onClick={onNoCandidates}
            className="flex-1 flex flex-col items-center justify-center gap-1.5 px-3 text-center text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <Plus className="w-4 h-4" />
            No candidate matches these filters
          </button>
        ) : (
          <ol className="flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain pr-0.5 [scrollbar-width:thin]">
            {list.map((p, i) => {
              const { text, v } = modeScore(p, scoreMode);
              const disp = shortPlayerName(p.matchName || p.name);
              const cats = [
                ["ATT", to100(p.notaAtaque)],
                ["BLD", to100(p.notaConstruccion)],
                ["DEF", to100(p.notaDefensa)],
              ].filter(([, x]) => x != null) as [string, number][];
              return (
                <li
                  key={p.id}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.setData(TEAM_DRAG_TYPE, JSON.stringify({ role, id: p.id }));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => isTeamDrag(e) && e.preventDefault()}
                  onDrop={(e) => drop(e, i)}
                  className={`group relative shrink-0 flex items-center gap-2 pl-1 pr-1.5 cursor-grab active:cursor-grabbing transition-colors border-b ${
                    isLight ? "border-[#E0DDD5] hover:bg-white" : "border-[var(--rule)] hover:bg-white/[0.03]"
                  }`}
                  style={{
                    height: rowH,
                    ...(colors[p.id] ? { background: `${colors[p.id]}22`, boxShadow: `inset 3px 0 0 ${colors[p.id]}` } : {}),
                  }}
                >
                  <span className={`w-4 shrink-0 text-center font-mono text-[11px] tabular-nums ${muted}`}>{i + 1}</span>

                  {/* B/W photo 24 or crest 18 */}
                  {opts.showPhoto || opts.photoOnly ? (
                    <span className={`relative w-6 h-6 shrink-0 rounded-full overflow-hidden ${isLight ? "bg-[#E4E2DC]" : "bg-[#1B1B1A]"}`}>
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl} alt="" loading="lazy" className="w-full h-full object-cover object-top mono-photo" />
                      ) : (
                        <PlayerSilhouette className={`w-full h-full translate-y-[8%] ${isLight ? "text-[#9A9890]" : "text-[var(--text-dim)]"}`} />
                      )}
                    </span>
                  ) : opts.showCrest ? (
                    <span className="w-6 shrink-0 flex items-center justify-center">
                      <EscudoEquipo teamId={p.teamId} badgeUrl={p.badgeUrl} name={p.teamName} size={18} />
                    </span>
                  ) : null}

                  <button
                    onClick={() => onOpenPlayer(p)}
                    className="min-w-0 flex-1 text-left"
                    title={`${p.name}${p.teamName ? ` · ${p.teamName}` : ""}${notes[p.id] ? `\n\n${notes[p.id]}` : ""}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {opts.showFlag && p.country && <Bandera country={p.country} size="xs" className="shrink-0" />}
                      <span className={`font-display text-[18px] font-extrabold uppercase leading-none tracking-[0.02em] truncate ${isLight ? "text-[#111110]" : "text-[var(--text)]"}`}>
                        {disp}
                      </span>
                      {notes[p.id] && (
                        <span className="shrink-0 w-3.5 h-3.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[8px] font-bold flex items-center justify-center" aria-label="Has notes">
                          N
                        </span>
                      )}
                    </span>
                    {(details || (opts.showStats && cats.length > 0)) && !opts.photoOnly && (
                      <span className={`mt-[3px] flex items-center gap-1 min-w-0 font-mono text-[10px] uppercase leading-none ${isLight ? "text-[#555550]" : "text-[var(--text-muted)]"}`}>
                        {details && (
                          <span className="truncate">
                            {[opts.showClub ? p.teamName : null, opts.showAge && p._age != null ? p._age : null].filter((x) => x != null && x !== "").join(" · ")}
                          </span>
                        )}
                        {opts.showStats && cats.length > 0 && (
                          <span className="shrink-0 ml-auto pl-1 tabular-nums">
                            {cats.map(([k, x]) => (
                              <span key={k} className="ml-1.5">
                                {k} <span style={{ color: scoreColor(x, 100) }}>{x}</span>
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    )}
                  </button>

                  {!opts.photoOnly && (
                    <span className="shrink-0 font-num text-[17px] tabular-nums leading-none" style={{ color: v != null ? scoreColor(v, 100) : isLight ? "#8A8780" : "#5A5A57" }}>
                      {text}
                    </span>
                  )}

                  {/* Quick actions popup */}
                  <div
                    className={`${actionsAlways ? "flex" : "hidden group-hover:flex absolute right-1.5 top-1/2 -translate-y-1/2 shadow-xl"
                      } items-center gap-0.5 bg-[#131312] border border-[var(--rule-strong)] p-0.5 shrink-0 z-30`}
                  >
                    <IconButton onClick={() => onMove(p.id, i - 1)} disabled={i === 0} label="Move up">
                      <ChevronUp className="w-3.5 h-3.5" />
                    </IconButton>
                    <IconButton onClick={() => onMove(p.id, i + 1)} disabled={i === list.length - 1} label="Move down">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </IconButton>
                    <IconButton onClick={() => onReplace(i)} label="Replace">
                      <Replace className="w-3.5 h-3.5" />
                    </IconButton>
                    <IconButton onClick={() => onRemove(p.id)} label="Remove" danger>
                      <X className="w-3.5 h-3.5" />
                    </IconButton>
                  </div>
                </li>
              );
            })}

            {/* Empty slots */}
            {Array.from({ length: TEAM_SLOT_MAX - list.length }, (_, k) => (
              <li
                key={`free-${k}`}
                onDragOver={(e) => isTeamDrag(e) && e.preventDefault()}
                onDrop={(e) => drop(e, list.length)}
                className="shrink-0 py-[3px]"
                style={{ height: rowH }}
              >
                <button
                  onClick={onAdd}
                  className="w-full h-full flex items-center gap-2 pl-1 pr-2 border border-dashed border-[var(--rule-strong)] font-mono text-[10px] uppercase text-[var(--text-dim)] hover:text-[var(--text)] hover:border-[var(--text-muted)] transition-colors"
                  title="Search and pick a player"
                >
                  <span className="w-4 text-center font-mono text-[11px] tabular-nums">{list.length + k + 1}</span>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add player</span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function IconButton({
  onClick, label, danger, disabled, children,
}: { onClick: () => void; label: string; danger?: boolean; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`w-5 h-5 rounded flex items-center justify-center transition-colors disabled:opacity-25 disabled:pointer-events-none ${danger ? "text-slate-400 hover:text-rose-300 hover:bg-rose-500/15" : "text-slate-300 hover:text-white hover:bg-white/10"
        }`}
    >
      {children}
    </button>
  );
}

/** Ventana para elegir jugadora (añadir o sustituir): por nombre, por tus filtros o por toda la base de datos */
function AddPlayerDialog({
  role, color, scoreMode: propScoreMode, replacing, current, suggested, allPlayers, rolesOf, sortLabel, valueOf, format, onPick, onClose,
}: {
  role: string;
  color: string;
  scoreMode?: BoardScoreMode;
  replacing?: any;
  current: any[];
  suggested: any[];
  allPlayers: any[];
  rolesOf: Map<string, string[]>;
  sortLabel: string;
  valueOf: (p: any) => number | null;
  format?: (v: number) => string;
  onPick: (p: any) => void;
  onClose: () => void;
}) {
  const roleGroup = ROLE_META[role].group;
  const { scoreMode: ctxScoreMode } = useScoreMode();
  const scoreMode = propScoreMode || ctxScoreMode;
  const [source, setSource] = useState<"suggested" | "all">("suggested");
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string>(roleGroup);
  const [league, setLeague] = useState("");
  const [teamName, setTeamName] = useState("");
  const [country, setCountry] = useState("");
  const [foot, setFoot] = useState("");
  const [ageMin, setAgeMin] = useState("");
  const [ageMax, setAgeMax] = useState("");
  const [minRating, setMinRating] = useState("");
  const [sort, setSort] = useState<"metric" | "rating" | "young" | "value">("metric");
  const inRole = new Set(current.map((p) => p.id));

  // Opciones de los desplegables (de toda la base de datos)
  const options = useMemo(() => {
    const leagues = new Set<string>(), countries = new Set<string>();
    for (const p of allPlayers) {
      if (p.leagueName) leagues.add(p.leagueName);
      if (p.country) countries.add(p.country);
    }
    return { leagues: Array.from(leagues).sort(), countries: Array.from(countries).sort() };
  }, [allPlayers]);
  // Equipos (de la liga elegida, si hay)
  const teamOptions = useMemo(() => {
    const teams = new Set<string>();
    for (const p of allPlayers) if (p.teamName && (!league || p.leagueName === league)) teams.add(p.teamName);
    return Array.from(teams).sort((a, b) => a.localeCompare(b));
  }, [allPlayers, league]);

  const filtered = useMemo(() => {
    const nq = normalize(q.trim());
    const aLo = ageMin ? Number(ageMin) : null, aHi = ageMax ? Number(ageMax) : null, rMin = minRating ? Number(minRating) : null;
    const list = (source === "suggested" ? suggested : allPlayers).filter((p) => {
      if (nq && !normalize(`${p.name} ${p.matchName || ""} ${p.teamName || ""} ${p.leagueName || ""} ${p.country || ""}`).includes(nq)) return false;
      if (group && p.grupoDemarcacion !== group) return false;
      if (league && p.leagueName !== league) return false;
      if (teamName && p.teamName !== teamName) return false;
      if (country && p.country !== country) return false;
      if (foot && p.preferredFoot !== foot) return false;
      if (aLo != null && (p._age == null || p._age < aLo)) return false;
      if (aHi != null && (p._age == null || p._age > aHi)) return false;
      if (rMin != null && (p.notaGlobal == null || p.notaGlobal < rMin)) return false;
      return true;
    });
    const by: Record<typeof sort, (p: any) => number> = {
      metric: (p) => valueOf(p) ?? -Infinity,
      rating: (p) => p.notaGlobal ?? -Infinity,
      young: (p) => (p._age == null ? -Infinity : -p._age),
      value: (p) => p._mv ?? -Infinity,
    };
    return [...list].sort((a, b) => by[sort](b) - by[sort](a));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, q, group, league, teamName, country, foot, ageMin, ageMax, minRating, sort, suggested, allPlayers]);
  const shown = filtered.slice(0, 150);
  const fmt = (v: number | null) => (v == null ? "—" : format ? format(v) : Number.isInteger(v) ? String(v) : v.toFixed(1));
  const anyFilter = q || group !== roleGroup || league || teamName || country || foot || ageMin || ageMax || minRating;
  const reset = () => {
    setQ(""); setGroup(roleGroup); setLeague(""); setTeamName(""); setCountry(""); setFoot(""); setAgeMin(""); setAgeMax(""); setMinRating("");
  };

  const field = "h-8 w-full rounded-lg bg-black/30 border border-white/10 focus:border-[var(--text-muted)] outline-none px-2 text-xs text-white";
  const label = "text-[9px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5";

  return (
    <Modal onClose={onClose} className="max-w-3xl flex flex-col h-[92dvh] sm:h-[86dvh] overflow-hidden">
      <div className="p-4 pb-3 border-b border-white/10 space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-black uppercase" style={{ color }}>{role}</span>
          <span className="text-sm font-bold text-white truncate">
            {replacing ? `Replace ${replacing.matchName || replacing.name}` : "Pick a player"}
          </span>
          <button onClick={onClose} className="ml-auto p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-2.5 top-2.5 pointer-events-none" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, team, league or nationality…"
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-black/30 border border-white/10 focus:border-[var(--text-muted)] outline-none text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ["suggested", `Matching my filters (${suggested.length})`],
            ["all", `Whole database (${allPlayers.length})`],
          ] as const).map(([id, text]) => (
            <button
              key={id}
              onClick={() => setSource(id)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold border ${source === id ? "border-[var(--text-muted)] bg-white/[0.08] text-[var(--text)]" : "border-white/10 text-slate-400 hover:text-white"
                }`}
            >
              {text}
            </button>
          ))}
          {anyFilter && (
            <button onClick={reset} className="ml-auto text-[10px] font-semibold text-rose-300 hover:text-rose-200 flex items-center gap-1">
              <RotateCcw className="w-3 h-3" /> Reset search
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label>
            <span className={label}>Position</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)} className={field}>
              <option value="">Any position</option>
              {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>League</span>
            <select value={league} onChange={(e) => { setLeague(e.target.value); setTeamName(""); }} className={field}>
              <option value="">All leagues</option>
              {options.leagues.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Team</span>
            <select value={teamName} onChange={(e) => setTeamName(e.target.value)} className={field}>
              <option value="">All teams</option>
              {teamOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Nationality</span>
            <select value={country} onChange={(e) => setCountry(e.target.value)} className={field}>
              <option value="">All nations</option>
              {options.countries.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Foot</span>
            <select value={foot} onChange={(e) => setFoot(e.target.value)} className={field}>
              <option value="">Any</option>
              {FEET.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <label>
            <span className={label}>Age</span>
            <div className="flex items-center gap-1">
              <input inputMode="numeric" value={ageMin} onChange={(e) => setAgeMin(e.target.value.replace(/\D/g, ""))} placeholder="min" className={field} />
              <span className="text-slate-500">–</span>
              <input inputMode="numeric" value={ageMax} onChange={(e) => setAgeMax(e.target.value.replace(/\D/g, ""))} placeholder="max" className={field} />
            </div>
          </label>
          <label>
            <span className={label}>Min. rating</span>
            <input inputMode="numeric" value={minRating} onChange={(e) => setMinRating(e.target.value.replace(/\D/g, ""))} placeholder="0–100" className={field} />
          </label>
          <label>
            <span className={label}>Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={field}>
              <option value="metric">{sortLabel}</option>
              <option value="rating">Overall rating</option>
              <option value="young">Youngest first</option>
              <option value="value">Market value</option>
            </select>
          </label>
        </div>
      </div>

      <div className="px-4 py-1.5 text-[10px] text-slate-500 border-b border-white/5">
        {filtered.length} players{filtered.length > shown.length ? ` · showing the first ${shown.length}` : ""} · click one to put her in {role}
      </div>
      <ul className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {shown.length === 0 && <li className="px-3 py-10 text-center text-xs text-slate-500">No players found. Try the whole database or fewer filters.</li>}
        {shown.map((p) => {
          const taken = inRole.has(p.id);
          const elsewhere = (rolesOf.get(p.id) || []).filter((r) => r !== role);
          return (
            <li key={p.id}>
              <button
                disabled={taken}
                onClick={() => onPick(p)}
                className="w-full flex items-center gap-3 px-2 py-1.5 rounded-lg text-left hover:bg-white/[0.06] disabled:opacity-40 disabled:hover:bg-transparent transition-colors"
              >
                <Avatar p={p} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-white truncate">{p.name}</div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400 min-w-0">
                    {p.badgeUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.badgeUrl} alt="" className="w-3 h-3 object-contain shrink-0" loading="lazy" />
                    )}
                    <span className="truncate">{[p.teamName, p.leagueName].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {[p.position, p._age != null ? `${p._age} y` : null, p.country, p._mv != null ? fmtMoney(p._mv) : null].filter(Boolean).join(" · ")}
                  </div>
                </div>
                {taken ? (
                  <span className="text-[9px] font-bold uppercase text-slate-400">In {role}</span>
                ) : elsewhere.length ? (
                  <span className="text-[9px] font-bold uppercase text-sky-300">In {elsewhere.join(", ")}</span>
                ) : null}
                <div className="w-14 text-right leading-tight">
                  <div className="text-sm font-black tabular-nums whitespace-nowrap" style={{ color: modeScore(p, scoreMode).v != null ? scoreColor(modeScore(p, scoreMode).v, 100) : "var(--text-dim)" }}>{modeScore(p, scoreMode).text}</div>
                  {sort === "metric" && sortLabel !== "Overall rating" && (
                    <div className="text-[9px] tabular-nums text-slate-400">{fmt(valueOf(p))}</div>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** 11 Builders guardados: cargar o borrar */
function GamesPanel({
  saves, currentId, onLoad, onDelete, onClose,
}: {
  saves: SavedTeam[];
  currentId: string | null;
  onLoad: (g: SavedTeam) => void;
  onDelete: (id: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const count = (g: SavedTeam) => new Set(Object.values(g.team).flat().map((p) => p.id)).size;
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="relative mt-2 z-50 w-full  border border-white/15 bg-[#131312] backdrop-blur-xl shadow-2xl overflow-hidden">
        <div className="px-3 py-2 border-b border-white/10 text-[10px] font-black uppercase tracking-wider text-slate-300">Saved 11 Builders</div>
        {saves.length === 0 ? (
          <div className="px-3 py-5 text-center text-[11px] text-slate-500">No saved teams yet. Use “Save”.</div>
        ) : (
          <ul className="max-h-80 overflow-y-auto p-1.5 space-y-1">
            {[...saves].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map((g) => (
              <li
                key={g.id}
                className={`flex items-center gap-2 p-2 rounded-lg border ${g.id === currentId ? "border-[var(--text-muted)] bg-white/[0.05]" : "border-transparent hover:bg-white/[0.05]"
                  }`}
              >
                <button onClick={() => onLoad(g)} className="min-w-0 flex-1 text-left">
                  <div className="text-xs font-bold text-white truncate">{g.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {fmtSaveDate(g.savedAt)} · {g.formation} · {count(g)} players
                    {Object.keys(g.notes || {}).length ? ` · ${Object.keys(g.notes).length} notes` : ""}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    by {g.updatedByName || g.createdByName || "—"}
                  </div>
                </button>
                <button
                  onClick={() => {
                    if (window.confirm(`Delete “${g.name}”?`)) onDelete(g.id);
                  }}
                  className="p-1 text-slate-500 hover:text-rose-300"
                  aria-label="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** Guardar el equipo en curso: sobrescribir la partida cargada o crear una nueva */
function SaveDialog({
  current, defaultName, saving, onSave, onClose,
}: {
  current: SavedTeam | null;
  saving?: boolean;
  defaultName: string;
  onSave: (name: string, asNew: boolean) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(defaultName);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-sm  border border-white/15 bg-[#131312] p-5 shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
          <Save className="w-4 h-4 text-[var(--text-muted)]" /> Save team
        </h3>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !saving && onSave(name, !current)}
          placeholder="Team name"
          className="w-full h-9 rounded-lg bg-black/30 border border-white/10 focus:border-[var(--text-muted)] outline-none px-3 text-sm text-white"
        />
        <p className="text-[10px] text-slate-500">Saved with today’s date, your user, the system, the players, your notes and colours.</p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="h-8 px-3 rounded-lg text-xs text-slate-300 hover:text-white">Cancel</button>
          {current && (
            <button
              onClick={() => onSave(name, true)}
              className="h-8 px-3 rounded-lg border border-white/15 text-xs font-semibold text-slate-200 hover:border-white/30"
            >
              Save as new
            </button>
          )}
          <button
            onClick={() => onSave(name, !current)}
            disabled={saving}
            className="h-8 px-3 rounded-lg bg-[var(--paper)] hover:bg-white disabled:opacity-60 text-[var(--ink)] text-xs font-bold flex items-center gap-1.5"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {current ? `Update “${current.name}”` : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}


function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.12em] mb-2">{title}</h3>
      {children}
    </div>
  );
}

/** Select de métrica de orden: general, categorías, subcategorías y todas las métricas */
function MetricSelect({
  value, onChange, scope, allowInherit, loading,
}: { value: string; onChange: (v: string) => void; scope: ScopeId; allowInherit?: boolean; loading?: boolean }) {
  const hierarchy = hierarchyForScope(scope);
  return (
    <div className="relative w-full">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-8 pl-3 pr-8 rounded-lg border border-white/10 bg-[#0C0C0C] text-xs text-[var(--text)] font-semibold focus:outline-none focus:border-[var(--text)] appearance-none"
      >
        {allowInherit && <option value="" className="bg-[#131312] text-white">Same as global</option>}
        <optgroup label="General" className="bg-[#131312]">
          <option value="nota_global">Overall rating</option>
          <option value="nota_fisico">Physical (EA)</option>
          <option value="minutes">Minutes played</option>
          <option value="matches">Matches played</option>
          <option value="marketValue">Market value</option>
        </optgroup>
        <optgroup label="Categories" className="bg-[#131312]">
          {hierarchy.map((c) => (
            <option key={c.noteKey} value={c.noteKey}>{c.name}</option>
          ))}
        </optgroup>
        <optgroup label="Subcategories" className="bg-[#131312]">
          {hierarchy.flatMap((c) => c.subcategories.map((s) => (
            <option key={s.id} value={`_sub_${s.id}`}>{c.name} › {s.name}</option>
          )))}
        </optgroup>
        {hierarchy.flatMap((c) => c.subcategories.map((s) => (
          <optgroup key={`m-${c.id}-${s.id}`} label={`Metrics · ${c.name} › ${s.name}`} className="bg-[#131312]">
            {s.metrics.map((m) => (
              <option key={m.key} value={m.key}>{m.name}</option>
            ))}
          </optgroup>
        )))}
      </select>
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 text-[var(--text-muted)] animate-spin absolute right-2.5 top-2.5 pointer-events-none" />
      ) : (
        <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-2.5 top-2.5 pointer-events-none" />
      )}
    </div>
  );
}

/** Bloque de una categoría: su nota, sus subcategorías y las métricas añadidas */
function CategoryBlock({
  cat, filters, loadingKeys, onRange, onAddMetric, onRemoveMetric, dimmed,
}: {
  cat: CategoryDef;
  filters: FilterSet;
  loadingKeys: Set<string>;
  onRange: (key: string, v: Range | null) => void;
  onAddMetric: (key: string) => void;
  onRemoveMetric: (key: string) => void;
  dimmed?: string;
}) {
  const subKeys = cat.subcategories.map((s) => `_sub_${s.id}`);
  const metricKeys = new Set(cat.subcategories.flatMap((s) => s.metrics.map((m) => m.key)));
  const shownMetrics = Array.from(new Set([
    ...filters.extraMetrics.filter((k) => metricKeys.has(k)),
    ...Object.keys(filters.ranges).filter((k) => metricKeys.has(k)),
  ]));
  const active = [cat.noteKey, ...subKeys, ...Array.from(metricKeys)].filter((k) => filters.ranges[k]).length;
  const [open, setOpen] = useState(active > 0);
  const [picker, setPicker] = useState(false);
  const [q, setQ] = useState("");

  return (
    <div className=" border border-white/10 bg-black/20 overflow-hidden" style={{ borderLeft: `3px solid ${cat.color}` }}>
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center justify-between px-3 py-2 hover:bg-white/[0.03]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white">{cat.name}</span>
          {active > 0 && (
            <span className="px-1.5 h-4 rounded-full text-[9px] font-bold flex items-center text-gray-950" style={{ background: cat.color }}>{active}</span>
          )}
          {dimmed && <span className="text-[9px] text-slate-500" title={dimmed}>· outfield</span>}
        </div>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="px-2.5 pb-2.5 space-y-1.5">
          <RangeSlider label={`${cat.name} (category)`} min={0} max={100} value={filters.ranges[cat.noteKey] || null} onChange={(v) => onRange(cat.noteKey, v)} color={cat.color} compact />
          <div className="pl-2 border-l border-white/10 space-y-1.5">
            {cat.subcategories.map((s) => {
              const key = `_sub_${s.id}`;
              return (
                <RangeSlider
                  key={key}
                  label={`${s.name}${loadingKeys.has(key) ? " …" : ""}`}
                  min={0}
                  max={100}
                  value={filters.ranges[key] || null}
                  onChange={(v) => onRange(key, v)}
                  color={cat.color}
                  compact
                />
              );
            })}
            {shownMetrics.map((k) => (
              <RangeSlider
                key={k}
                label={`${LABELS[k] || k}${loadingKeys.has(k) ? " …" : ""}`}
                hint="Metric rating 0–100 (compared with her position and league)"
                min={0}
                max={100}
                value={filters.ranges[k] || null}
                onChange={(v) => onRange(k, v)}
                onRemove={() => onRemoveMetric(k)}
                color={cat.color}
                compact
              />
            ))}
          </div>

          <div className="relative">
            <button
              onClick={() => setPicker((v) => !v)}
              className="w-full h-7 rounded-lg border border-dashed border-white/15 text-[10.5px] text-slate-400 hover:text-white hover:border-white/30 flex items-center justify-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add {cat.name} metric
            </button>
            {picker && (
              <div className="absolute z-40 left-0 right-0 mt-1  border border-white/15 bg-[#131312] backdrop-blur-xl shadow-2xl overflow-hidden">
                <div className="p-2 border-b border-white/10">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
                    <input
                      autoFocus
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search metric…"
                      className="w-full h-7 pl-8 pr-2 bg-black/40 border border-white/10 rounded-md text-xs text-white focus:outline-none focus:border-[var(--text)]"
                    />
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto p-1.5">
                  {cat.subcategories.map((s) => {
                    const ms = s.metrics.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()));
                    if (!ms.length) return null;
                    return (
                      <div key={s.id} className="mb-1">
                        <div className="px-2 pt-1 pb-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500">{s.name}</div>
                        {ms.map((m) => {
                          const added = shownMetrics.includes(m.key);
                          return (
                            <button
                              key={m.key}
                              disabled={added}
                              onClick={() => { onAddMetric(m.key); setPicker(false); setQ(""); }}
                              className={`w-full text-left px-2 py-1 rounded-md text-xs ${added ? "text-slate-600" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}
                            >
                              {m.name}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function BuilderPage() {
  return (
    <Suspense fallback={<LoadingState message="Loading 11 Builder..." />}>
      <BuilderContent />
    </Suspense>
  );
}
