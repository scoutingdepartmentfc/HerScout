/**
 * The Hub (SPEC_HUB §2–§5, §8): pure business rules, no imports, so `node --test` can run them directly.
 */

// ───────────────────────────── Time & text ─────────────────────────────

/** "5 M", "2 H", "YESTERDAY", "3 D", or the date for older items (mono labels are upper-case). */
export function ago(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 60) return `${Math.max(1, min)} M`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} H`;
  const d = Math.floor(h / 24);
  if (d === 1) return "YESTERDAY";
  if (d < 7) return `${d} D`;
  const dt = new Date(t);
  return `${String(dt.getUTCDate()).padStart(2, "0")}/${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Lower-case, no accents, punctuation → spaces (used for aliases and title matching). */
export function norm(s: string | null | undefined): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/gi, "o")
    .replace(/æ/gi, "ae")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** "Natalia Tekin" → "N. Tekin"; one-word names stay as they are. */
export function shortName(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || "";
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/** Surname for the brief / pitch labels: last word, or "de Graaf" style particles kept. */
export function surname(name: string | null | undefined): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || "";
  const particles = new Set(["de", "da", "van", "von", "der", "den", "di", "del", "le", "la", "dos", "das"]);
  let i = parts.length - 1;
  while (i > 1 && particles.has(parts[i - 1].toLowerCase())) i--;
  return parts.slice(i).join(" ");
}

const LEAGUE_CODES: [RegExp, string][] = [
  [/liga f\b|primera division femenina/, "LIGA F"],
  [/primera federacion/, "1FED"],
  [/^2 (frauen )?bundesliga/, "FBL 2"],
  [/women s super league 2|^wsl 2|women s championship/, "WSL 2"],
  [/women s super league|^wsl$|barclays/, "WSL"],
  [/premiere ligue|d1 arkema|division 1 feminine|arkema/, "D1A"],
  [/seconde ligue/, "D2F"],
  [/damallsvenskan/, "DAM"],
  [/elitettan/, "ELI"],
  [/serie a/, "SERIE A"],
  [/serie b/, "SERIE B"],
  [/frauen bundesliga|^bundesliga/, "FBL"],
  [/nwsl|national women s soccer/, "NWSL"],
  [/uefa women s champions league|^champions league/, "UWCL"],
  [/toppserien/, "TOPP"],
  [/eredivisie/, "ERE"],
  [/liga femenil|liga mx/, "LMX"],
  [/^a league/, "ALW"],
  [/^we league/, "WEL"],
  [/usl super league/, "USL"],
  [/northern super league/, "NSL"],
  [/brasileiro/, "BRA A1"],
];

/** Short league label for chips and rows ("Liga F" → "LIGA F", "Première Ligue" → "D1A"). */
export function leagueCode(name: string | null | undefined): string {
  const n = norm(name);
  if (!n) return "—";
  for (const [re, code] of LEAGUE_CODES) if (re.test(n)) return code;
  const words = n.split(" ").filter((w) => w.length > 2 || /\d/.test(w));
  if (n.length <= 10) return n.toUpperCase();
  return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase() || n.slice(0, 4).toUpperCase();
}

const CLUB_NOISE = /\b(women|woman|ladies|femenino|femeni|femenina|feminines|feminin|frauen|damen|dam|femminile|w|wfc|lfc|fc|cf|sd|cd|ud|sc|ac|afc|club|de|futbol|football|bk|if|ff|kif|fk|sk|vfl|tsg|sv|ss|as|us|rcd|sl|cff|ol)\b/g;

/** 2–3 letter club code for the ticker ("BK Häcken" → "HAC", "Real Madrid" → "RM"). */
export function clubCode(name: string | null | undefined): string {
  const raw = (name || "").trim();
  const words = norm(raw).replace(CLUB_NOISE, " ").split(" ").filter(Boolean);
  if (!words.length) return norm(raw).replace(/\s/g, "").slice(0, 3).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join("").toUpperCase();
}

// ───────────────────────────── Contracts (§2) ─────────────────────────────

/** Months from `now` to a date (negative when past). */
export function monthsUntil(dateIso: string, now: Date = new Date()): number {
  const d = new Date(dateIso);
  return (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth()) + (d.getDate() - now.getDate()) / 30;
}

/** Contract window of the tile: ends today or later and within `months`. */
export function inContractWindow(dateIso: string | null | undefined, months = 12, now: Date = new Date()): boolean {
  if (!dateIso) return false;
  const m = monthsUntil(dateIso, now);
  return m >= 0 && m <= months;
}

/** "2027-06-30" → "06/2027" */
export const monthYear = (dateIso: string | null | undefined) =>
  dateIso ? `${dateIso.slice(5, 7)}/${dateIso.slice(0, 4)}` : "";

// ───────────────────────────── Standings (§2) ─────────────────────────────

export interface ResultRow {
  homeId: string;
  awayId: string;
  homeScore: number | null;
  awayScore: number | null;
}
export interface StandingRow {
  teamId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
}

/** League table from played matches: 3 / 1 / 0, then goal difference, goals for. */
export function computeStandings(rows: ResultRow[]): StandingRow[] {
  const t = new Map<string, StandingRow>();
  const get = (id: string) => {
    let r = t.get(id);
    if (!r) t.set(id, (r = { teamId: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, pts: 0 }));
    return r;
  };
  for (const m of rows) {
    if (m.homeScore == null || m.awayScore == null || !m.homeId || !m.awayId) continue;
    const h = get(m.homeId);
    const a = get(m.awayId);
    h.played++;
    a.played++;
    h.gf += m.homeScore;
    h.ga += m.awayScore;
    a.gf += m.awayScore;
    a.ga += m.homeScore;
    if (m.homeScore > m.awayScore) {
      h.won++;
      a.lost++;
      h.pts += 3;
    } else if (m.homeScore < m.awayScore) {
      a.won++;
      h.lost++;
      a.pts += 3;
    } else {
      h.drawn++;
      a.drawn++;
      h.pts++;
      a.pts++;
    }
  }
  const out = Array.from(t.values());
  for (const r of out) r.gd = r.gf - r.ga;
  return out.sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.teamId.localeCompare(y.teamId));
}

// ───────────────────────────── Must-watch (§5) ─────────────────────────────

export interface MustWatchWeights {
  priority: number;
  target: number;
  league: Record<string, number> & { other: number };
  top6: number;
}
export const DEFAULT_WEIGHTS: MustWatchWeights = { priority: 3, target: 1, league: { L1: 3, L2: 2, other: 1 }, top6: 1 };

/** Merge stored OrgSettings.mustwatch_weights over the defaults (missing keys keep the default). */
export function weightsFrom(raw: any): MustWatchWeights {
  const w = raw && typeof raw === "object" ? raw : {};
  const num = (v: any, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    priority: num(w.priority, DEFAULT_WEIGHTS.priority),
    target: num(w.target, DEFAULT_WEIGHTS.target),
    top6: num(w.top6, DEFAULT_WEIGHTS.top6),
    league: { ...DEFAULT_WEIGHTS.league, ...(w.league && typeof w.league === "object" ? w.league : {}) },
  };
}

/**
 * score = Σ targets playing (Priority = 3, other active statuses = 1) + league level (T1 = 3, T2 = 2, T3+ = 1)
 *         + 1 if both teams are in the top 6.  League tiers are stored as L1–L5.
 */
export function watchScore(
  m: { priority: number; others: number; leagueTier: string | null | undefined; bothTop6: boolean },
  w: MustWatchWeights = DEFAULT_WEIGHTS
): number {
  const tier = (m.leagueTier || "").toUpperCase().replace(/^T/, "L");
  const lvl = w.league[tier] ?? w.league.other;
  return m.priority * w.priority + m.others * w.target + lvl + (m.bothTop6 ? w.top6 : 0);
}

/** Rank today's matches: score desc, then kick-off time asc. */
export function rankMatches<T extends { score: number; date: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
}

// ───────────────────────────── Form ticker (§4) ─────────────────────────────

export interface FormRow {
  playerId: string;
  competitionId: string;
  matchday: string; // round key ("13") or the match date when there are no rounds
  date: string;
  rating: number; // 1–10
  minutes: number;
}
export interface FormDelta {
  playerId: string;
  recent: number;
  previous: number;
  delta: number;
}

/**
 * Delta = average rating of the last 3 matchdays − average of the 3 before (per competition rounds).
 * Only players with ≥ 45' in at least 2 of the last 3, and at least 2 rated games (≥ 45') in the 3 before.
 */
export function formDeltas(rows: FormRow[], minMinutes = 45): FormDelta[] {
  // Matchdays of each competition, most recent first
  const mdDate = new Map<string, Map<string, string>>();
  for (const r of rows) {
    let m = mdDate.get(r.competitionId);
    if (!m) mdDate.set(r.competitionId, (m = new Map()));
    const prev = m.get(r.matchday);
    if (!prev || r.date > prev) m.set(r.matchday, r.date);
  }
  const mdIndex = new Map<string, Map<string, number>>();
  for (const [comp, m] of Array.from(mdDate.entries())) {
    const ordered = Array.from(m.entries()).sort((a, b) => b[1].localeCompare(a[1]));
    mdIndex.set(comp, new Map(ordered.map(([md], i) => [md, i])));
  }
  const acc = new Map<string, { a: number[]; b: number[] }>();
  for (const r of rows) {
    if (r.minutes < minMinutes || !Number.isFinite(r.rating)) continue;
    const i = mdIndex.get(r.competitionId)?.get(r.matchday);
    if (i == null || i > 5) continue;
    let p = acc.get(r.playerId);
    if (!p) acc.set(r.playerId, (p = { a: [], b: [] }));
    (i < 3 ? p.a : p.b).push(r.rating);
  }
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const out: FormDelta[] = [];
  for (const [playerId, p] of Array.from(acc.entries())) {
    if (p.a.length < 2 || p.b.length < 2) continue;
    const recent = avg(p.a);
    const previous = avg(p.b);
    out.push({ playerId, recent: round1(recent), previous: round1(previous), delta: round1(recent - previous) });
  }
  return out;
}

/** Top `n` risers (delta > 0) and fallers (delta < 0). */
export function topMovers(deltas: FormDelta[], n = 10): { risers: FormDelta[]; fallers: FormDelta[] } {
  return {
    risers: deltas.filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta || b.recent - a.recent).slice(0, n),
    fallers: deltas.filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta || a.recent - b.recent).slice(0, n),
  };
}

/** Interleave risers and fallers for the marquee so both kinds are visible early. */
export function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return out;
}

/** Is the latest 3-game average the best 3-game run of the sample (needs ≥ 5 games, avg ≥ 7)? */
export function inBestFormRun(ratingsOldestFirst: number[], minAvg = 7): boolean {
  if (ratingsOldestFirst.length < 5) return false;
  const win: number[] = [];
  for (let i = 2; i < ratingsOldestFirst.length; i++)
    win.push((ratingsOldestFirst[i] + ratingsOldestFirst[i - 1] + ratingsOldestFirst[i - 2]) / 3);
  const last = win[win.length - 1];
  return last >= minAvg && win.every((w) => w <= last + 1e-9);
}

export const round1 = (x: number) => Math.round(x * 10) / 10;

// ───────────────────────────── Team of the week (§2) ─────────────────────────────

export interface TotwCandidate {
  playerId: string;
  name: string;
  teamId?: string | null;
  group: string; // Porteros, Centrales, Laterales, Medios, Mediapuntas, Extremos, Delanteros
  position: string; // demarcación ("Lateral Izquierdo"…)
  rating: number;
  minutes: number;
}
export interface TotwSlot extends TotwCandidate {
  role: string;
}

/** 4-3-3 roles, same keys as the 11 Builder, with the groups that can fill each one (best fit first). */
const TOTW_SLOTS: { role: string; groups: string[]; side?: "izq" | "der"; pref?: RegExp }[] = [
  { role: "GK", groups: ["Porteros"] },
  { role: "ST", groups: ["Delanteros", "Extremos"] },
  { role: "LW", groups: ["Extremos", "Delanteros", "Mediapuntas"], side: "izq" },
  { role: "RW", groups: ["Extremos", "Delanteros", "Mediapuntas"], side: "der" },
  { role: "LB", groups: ["Laterales", "Centrales"], side: "izq" },
  { role: "RB", groups: ["Laterales", "Centrales"], side: "der" },
  { role: "LCB", groups: ["Centrales"] },
  { role: "RCB", groups: ["Centrales"] },
  { role: "CDM", groups: ["Medios"], pref: /defensiv|pivote/i },
  { role: "LCM", groups: ["Medios", "Mediapuntas"] },
  { role: "RCM", groups: ["Medios", "Mediapuntas"] },
];

export interface TotwMatch {
  id: string;
  week: string | number | null;
  date: string;
}

/** First day (UTC, yyyy-mm-dd) of the football week of a date: Tuesday to Monday, so Monday games stay with their weekend. */
export function footballWeek(dateIso: string): string {
  const d = new Date(dateIso);
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 5) % 7));
  return x.toISOString().slice(0, 10);
}

/**
 * Matches the team of the week is picked from (give it the rated matches of the last weeks).
 * One league: its latest matchday; several: the latest football week. Postponed games don't count as a new
 * matchday (a matchday is dated by its median game), and a round only just started (less than half the
 * games of the biggest one) waits until it has enough.
 */
export function totwRound(matches: TotwMatch[], oneLeague: boolean): { ids: string[]; matchday: string | null; from: string; to: string } | null {
  const groups = new Map<string, TotwMatch[]>();
  for (const m of matches) {
    const k = oneLeague && m.week ? `md:${m.week}` : footballWeek(m.date);
    groups.set(k, [...(groups.get(k) || []), m]);
  }
  const max = Math.max(0, ...Array.from(groups.values()).map((g) => g.length));
  const rounds = Array.from(groups.entries())
    .filter(([, g]) => g.length * 2 >= max)
    .map(([k, g]) => {
      const dates = g.map((m) => new Date(m.date).toISOString()).sort();
      return { k, g, mid: dates[Math.floor((dates.length - 1) / 2)] };
    })
    .sort((a, b) => b.mid.localeCompare(a.mid));
  const r = rounds[0];
  if (!r) return null;
  if (r.k.startsWith("md:")) {
    // Dates of the round itself, without its postponed games
    const near = r.g.map((m) => new Date(m.date).toISOString()).filter((d) => Math.abs(Date.parse(d) - Date.parse(r.mid)) <= 4 * 864e5).sort();
    return { ids: r.g.map((m) => m.id), matchday: r.k.slice(3), from: near[0].slice(0, 10), to: near[near.length - 1].slice(0, 10) };
  }
  const end = new Date(Date.parse(r.k) + 6 * 864e5).toISOString().slice(0, 10);
  return { ids: r.g.map((m) => m.id), matchday: null, from: r.k, to: end };
}

/** "8–14 Dec", "29 Nov–5 Dec", "12 Dec" */
export function dateRange(from: string, to: string): string {
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const p = (s: string) => ({ d: Number(s.slice(8, 10)), m: M[Number(s.slice(5, 7)) - 1] });
  const a = p(from);
  const b = p(to);
  if (from === to) return `${a.d} ${a.m}`;
  return a.m === b.m ? `${a.d}–${b.d} ${b.m}` : `${a.d} ${a.m}–${b.d} ${b.m}`;
}

/** Best XI (4-3-3) by match rating. Each player once (her best game); ≥ 45' unless nobody else fits. */
export function teamOfTheWeek(cands: TotwCandidate[], minMinutes = 45): TotwSlot[] {
  const best = new Map<string, TotwCandidate>();
  for (const c of cands) {
    const prev = best.get(c.playerId);
    if (!prev || c.rating > prev.rating) best.set(c.playerId, c);
  }
  const pool = Array.from(best.values()).sort((a, b) => b.rating - a.rating || b.minutes - a.minutes);
  const used = new Set<string>();
  const out: TotwSlot[] = [];
  for (const s of TOTW_SLOTS) {
    const fits = (c: TotwCandidate, strict: boolean) => {
      if (used.has(c.playerId)) return false;
      const gi = s.groups.indexOf(c.group);
      if (gi < 0 || (strict && gi > 0)) return false;
      if (strict && s.side && !new RegExp(s.side === "izq" ? "izquierd|left" : "derech|right", "i").test(c.position)) return false;
      if (strict && s.pref && !s.pref.test(c.position)) return false;
      return true;
    };
    const pick =
      pool.find((c) => c.minutes >= minMinutes && fits(c, true)) ||
      pool.find((c) => c.minutes >= minMinutes && fits(c, false)) ||
      pool.find((c) => fits(c, false));
    if (pick) {
      used.add(pick.playerId);
      out.push({ ...pick, role: s.role });
    }
  }
  return out;
}

// ───────────────────────────── Layout & Customise (§1, §8) ─────────────────────────────

export type TileSize = "S" | "M" | "L";
export type TileKey =
  | "mustwatch"
  | "news"
  | "highlights"
  | "contracts"
  | "reports"
  | "standings"
  | "totw"
  | "picks"
  | "spotted"
  | "activity"
  | "moves";
export interface TileLayout {
  key: TileKey;
  order: number;
  size: TileSize;
  hidden: boolean;
}

/** Columns of each size: S = 3, M = 4–5, L = 6–8 (per tile, so the default rows add up to 12). */
export const TILE_SPANS: Record<TileKey, Record<TileSize, number>> = {
  mustwatch: { S: 3, M: 4, L: 6 },
  news: { S: 3, M: 4, L: 6 },
  highlights: { S: 3, M: 4, L: 6 },
  contracts: { S: 3, M: 4, L: 6 },
  reports: { S: 3, M: 4, L: 6 },
  standings: { S: 3, M: 4, L: 6 },
  totw: { S: 3, M: 4, L: 6 },
  picks: { S: 3, M: 4, L: 6 },
  spotted: { S: 3, M: 5, L: 8 },
  activity: { S: 3, M: 4, L: 6 },
  moves: { S: 3, M: 4, L: 6 },
};

/** Default of §1: rows 4·4·4 / 3·3·3·3 / 3·3·3·3. */
export const DEFAULT_LAYOUT: TileLayout[] = (
  [
    ["mustwatch", "M"],
    ["news", "M"],
    ["highlights", "M"],
    ["contracts", "S"],
    ["reports", "S"],
    ["standings", "S"],
    ["totw", "S"],
    ["picks", "S"],
    ["spotted", "S"],
    ["activity", "S"],
    ["moves", "S"],
  ] as [TileKey, TileSize][]
).map(([key, size], order) => ({ key, size, order, hidden: false }));

/** Saved layout over the default: unknown keys dropped, new tiles appended, orders renumbered. */
export function mergeLayout(saved: unknown): TileLayout[] {
  const known = new Map(DEFAULT_LAYOUT.map((t) => [t.key, t]));
  const rows = Array.isArray(saved) ? saved : [];
  const out: TileLayout[] = [];
  const seen = new Set<string>();
  const hasPicks = rows.some((r: any) => r?.key === "picks");
  for (const r of rows as any[]) {
    if (!r || !known.has(r.key) || seen.has(r.key)) continue;
    seen.add(r.key);
    let size = r.size === "S" || r.size === "M" || r.size === "L" ? r.size : known.get(r.key)!.size;
    if (!hasPicks && (r.key === "spotted" || r.key === "activity")) size = "S";
    out.push({
      key: r.key,
      order: Number.isFinite(r.order) ? r.order : out.length,
      size,
      hidden: !!r.hidden,
    });
  }
  out.sort((a, b) => a.order - b.order);
  for (const d of DEFAULT_LAYOUT) if (!seen.has(d.key)) out.push({ ...d });
  return out.map((t, i) => ({ ...t, order: i }));
}

/** Move a tile to another tile's position (drag & drop). */
export function moveTile(layout: TileLayout[], from: TileKey, to: TileKey): TileLayout[] {
  const list = [...layout].sort((a, b) => a.order - b.order);
  const i = list.findIndex((t) => t.key === from);
  const j = list.findIndex((t) => t.key === to);
  if (i < 0 || j < 0 || i === j) return list;
  const [it] = list.splice(i, 1);
  list.splice(j, 0, it);
  return list.map((t, k) => ({ ...t, order: k }));
}

// ───────────────────────────── Dates in the user's timezone ─────────────────────────────

/** Local date (YYYY-MM-DD) and minutes since midnight in a timezone. */
export function localParts(tz: string, at: Date = new Date()): { date: string; minutes: number } {
  let parts: Record<string, string> = {};
  try {
    parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(at)
        .map((p) => [p.type, p.value])
    );
  } catch {
    return localParts("UTC", at);
  }
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** UTC instants [start, end) of a local day in a timezone. */
export function localDayRange(tz: string, at: Date = new Date()): { start: string; end: string } {
  const { date, minutes } = localParts(tz, at);
  // Offset = local wall time − UTC wall time of the same instant
  const wallUtc = at.getUTCHours() * 60 + at.getUTCMinutes();
  let offset = minutes - wallUtc;
  const localDate = new Date(`${date}T00:00:00Z`);
  const utcDate = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  offset += Math.round((localDate.getTime() - utcDate.getTime()) / 60000);
  const start = new Date(localDate.getTime() - offset * 60000);
  return { start: start.toISOString(), end: new Date(start.getTime() + 864e5).toISOString() };
}

// ───────────────────────────── Morning brief (§3) ─────────────────────────────

export type BriefKind = "injury" | "move" | "renewal" | "rating" | "status" | "contract" | "today";
/** Text with player names (bold + linked in the UI). */
export type BriefPart = string | { playerId: string; name: string };
export interface BriefItem {
  kind: BriefKind;
  at: string;
  playerId?: string;
  rating?: number;
  parts: BriefPart[];
}

export const BRIEF_HOUR = 7 * 60 + 30; // 07:30 local
const KIND_ORDER: BriefKind[] = ["injury", "move", "renewal", "rating", "status", "contract", "today"];
const groupOf = (k: BriefKind) => (k === "contract" ? 2 : k === "today" ? 3 : 1);

/**
 * Up to `max` items: 1) watchlist events (injury, move, renewal, rating ≥ 8, colleague's status change),
 * 2) contracts entering the ≤ 12 m window, 3) today's priority targets. One item per player.
 */
export function rankBrief(items: BriefItem[], max = 4): BriefItem[] {
  const sorted = [...items].sort(
    (a, b) =>
      groupOf(a.kind) - groupOf(b.kind) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      String(b.at).localeCompare(String(a.at)),
  );
  const seen = new Set<string>();
  const out: BriefItem[] = [];
  for (const it of sorted) {
    if (it.playerId) {
      if (seen.has(it.playerId)) continue;
      seen.add(it.playerId);
    }
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
}

export function briefText(items: BriefItem[]): string {
  return items.map((it) => it.parts.map((p) => (typeof p === "string" ? p : p.name)).join("")).join(" / ");
}

/** Which brief the user sees now: today's from 07:30 local, before that yesterday's. */
export function briefDate(tz: string, at: Date = new Date()): { date: string; due: boolean } {
  const { date, minutes } = localParts(tz, at);
  if (minutes >= BRIEF_HOUR) return { date, due: true };
  return { date: localParts(tz, new Date(at.getTime() - 864e5)).date, due: false };
}
