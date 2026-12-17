// v3.9 §5: Insights · Ask a question. Keyword dictionary + parser: plain words (English, plus Spanish synonyms)
// → recognised keywords → a Question. Unknown words are ignored, never guessed. Pure module (no React), tested
// in tests/lab/askKeywords.test.ts.
import type { Question } from "./insightsQuestions";
import type { LabPlayer } from "./labData";

export type Slot = "position" | "foot" | "age" | "standsOut" | "howGood" | "where" | "market" | "nationality" | "minutes";

export interface Keyword {
  id: string;
  slot: Slot;
  /** canonical phrase written in the text box (also recognised) */
  label: string;
  /** what it means, shown in the autocomplete */
  meaning: string;
  /** extra phrases that mean the same (English variants, Spanish) */
  synonyms?: string[];
  /** label of the value on the pill ("Under 23", "Midfielders"…) */
  value: string;
  /** shown in "Keywords you can use" */
  listed?: boolean;
  apply: (q: Draft) => void;
}

/** Market keywords about the contract: one at a time. "cheap" and "bargain" are about the value and go with any. */
export const isContractKeyword = (k: Keyword) => k.slot === "market" && k.id !== "cheap" && k.id !== "bargain";

/** Filters a question collects before it becomes a Question. */
export interface Draft {
  positions: string[];
  foot?: "left" | "right";
  ageMin?: number;
  ageMax?: number;
  standsOut: string[];
  scoreMin?: number;
  scoreMax?: number;
  scoreScope?: "league" | "world";
  inForm?: boolean;
  levels: string[];
  leagueCountries: string[];
  compNames: string[];
  clubs: string[];
  nationalities: string[];
  freeAgent?: boolean;
  freeNextWindow?: boolean;
  contractMonths?: number;
  maxValue?: number;
  bargain?: boolean;
  minMinutes?: number;
}

const emptyDraft = (): Draft => ({ positions: [], standsOut: [], levels: [], leagueCountries: [], compNames: [], clubs: [], nationalities: [] });

// ── Stands out in: metrics that must be in the top 20 % of her league (same position group) ──────────────
export const STANDS_OUT: Record<string, { label: string; metrics: string[] }> = {
  scores: { label: "Goals", metrics: ["of_goles_p90", "of_xG_p90"] },
  creative: { label: "Creativity", metrics: ["of_xA_p90", "of_asistencias_p90"] },
  passer: { label: "Passing", metrics: ["of_progresivos_p90", "of_pases_pct"] },
  dribbler: { label: "Dribbling", metrics: ["of_regates_p90"] },
  defender: { label: "Defending", metrics: ["def_duelos_ganados_p90", "def_intercepciones_p90"] },
  aerial: { label: "Aerial duels", metrics: ["def_aereos_ganados_p90"] },
  shot_stopper: { label: "Shot-stopping", metrics: ["def_paradas_pct", "@goals_prevented"] },
};
export const STANDS_OUT_KEYS = Array.from(new Set(Object.values(STANDS_OUT).flatMap((s) => s.metrics)));
export const STANDS_OUT_TOP_PCT = 20;

const pos = (ids: string[]) => (q: Draft) => {
  q.positions = Array.from(new Set([...q.positions, ...ids]));
};
const stand = (id: string) => (q: Draft) => {
  if (!q.standsOut.includes(id)) q.standsOut.push(id);
};

/** The fixed keywords (the mapping table of §5). Dynamic ones (leagues, countries, clubs) come from the data. */
export const KEYWORDS: Keyword[] = [
  // Who
  { id: "gk", slot: "position", label: "goalkeepers", value: "Goalkeepers", meaning: "Position: goalkeeper", synonyms: ["goalkeeper", "keeper", "keepers", "gk", "porteras", "portera", "porteros", "portero"], listed: true, apply: pos(["Porteros"]) },
  { id: "cb", slot: "position", label: "centre-backs", value: "Centre-backs", meaning: "Position: centre-back", synonyms: ["centre-back", "centre back", "centre backs", "center back", "center backs", "center-back", "center-backs", "cb", "centrales", "central", "defensa central"], listed: true, apply: pos(["Centrales"]) },
  { id: "fb", slot: "position", label: "full-backs", value: "Full-backs", meaning: "Position: full-back", synonyms: ["full-back", "full back", "full backs", "fullback", "fullbacks", "laterales", "lateral"], listed: true, apply: pos(["Laterales"]) },
  { id: "mf", slot: "position", label: "midfielders", value: "Midfielders", meaning: "Position: central or attacking midfielder", synonyms: ["midfielder", "midfield", "centrocampistas", "centrocampista", "mediocentros", "mediocentro", "medios"], listed: true, apply: pos(["Medios", "Mediapuntas"]) },
  { id: "am", slot: "position", label: "attacking midfielders", value: "Attacking mids", meaning: "Position: attacking midfielder (10)", synonyms: ["attacking midfielder", "number 10", "playmakers", "playmaker", "mediapuntas", "mediapunta"], apply: pos(["Mediapuntas"]) },
  { id: "w", slot: "position", label: "wingers", value: "Wingers", meaning: "Position: winger", synonyms: ["winger", "wide players", "extremos", "extremo", "extremas", "extrema"], listed: true, apply: pos(["Extremos"]) },
  { id: "st", slot: "position", label: "strikers", value: "Forwards", meaning: "Position: centre-forward", synonyms: ["striker", "forwards", "forward", "centre-forwards", "centre-forward", "nines", "delanteras", "delantera", "delanteros", "delantero", "nueves"], listed: true, apply: pos(["Delanteros"]) },
  { id: "left", slot: "foot", label: "left-footed", value: "Left", meaning: "Her stronger foot is the left", synonyms: ["left footed", "left-footer", "left footer", "zurdas", "zurda"], listed: true, apply: (q) => void (q.foot = "left") },
  { id: "right", slot: "foot", label: "right-footed", value: "Right", meaning: "Her stronger foot is the right", synonyms: ["right footed", "diestras", "diestra"], apply: (q) => void (q.foot = "right") },
  // Age
  { id: "young", slot: "age", label: "young", value: "Under 23", meaning: "Under 23", synonyms: ["youngsters", "jovenes", "joven"], listed: true, apply: (q) => ((q.ageMin = undefined), (q.ageMax = 22)) },
  { id: "u21", slot: "age", label: "under 21", value: "Under 21", meaning: "Aged 20 or less", synonyms: ["u21", "u-21", "sub 21", "sub-21", "sub21"], listed: true, apply: (q) => ((q.ageMin = undefined), (q.ageMax = 20)) },
  { id: "u19", slot: "age", label: "under 19", value: "Under 19", meaning: "Aged 18 or less", synonyms: ["u19", "u-19", "sub 19", "sub-19", "sub19"], listed: true, apply: (q) => ((q.ageMin = undefined), (q.ageMax = 18)) },
  { id: "u23", slot: "age", label: "under 23", value: "Under 23", meaning: "Aged 22 or less", synonyms: ["u23", "u-23", "sub 23", "sub-23", "sub23"], apply: (q) => ((q.ageMin = undefined), (q.ageMax = 22)) },
  { id: "experienced", slot: "age", label: "experienced", value: "28+", meaning: "Aged 28 or more", synonyms: ["veterans", "veteran", "veteranas", "veterana", "experimentadas", "experimentada"], listed: true, apply: (q) => ((q.ageMin = 28), (q.ageMax = undefined)) },
  // Stands out in
  { id: "scores", slot: "standsOut", label: "score a lot", value: "Goals", meaning: "Top 20 % of her league in goals /90 and xG /90", synonyms: ["scores a lot", "scoring", "goalscorers", "goalscorer", "goleadoras", "goleadora", "marcan mucho", "marca mucho", "goles"], listed: true, apply: stand("scores") },
  { id: "creative", slot: "standsOut", label: "creative", value: "Creativity", meaning: "Top 20 % of her league in xA /90 and key passes /90", synonyms: ["creators", "creator", "creativas", "creativa"], listed: true, apply: stand("creative") },
  { id: "passer", slot: "standsOut", label: "passers", value: "Passing", meaning: "Top 20 % of her league in progressive passes /90 and pass %", synonyms: ["passer", "good passers", "pasadoras", "pasadora", "buen pase"], listed: true, apply: stand("passer") },
  { id: "dribbler", slot: "standsOut", label: "dribblers", value: "Dribbling", meaning: "Top 20 % of her league in dribbles /90", synonyms: ["dribbler", "regateadoras", "regateadora", "regate"], listed: true, apply: stand("dribbler") },
  { id: "defender", slot: "standsOut", label: "defensive", value: "Defending", meaning: "Top 20 % of her league in duels won /90 and interceptions /90", synonyms: ["good defenders", "defensivas", "defensiva", "defend well"], listed: true, apply: stand("defender") },
  { id: "aerial", slot: "standsOut", label: "aerial", value: "Aerial duels", meaning: "Top 20 % of her league in aerial duels won /90", synonyms: ["good in the air", "strong in the air", "juego aereo", "aereas", "aerea"], listed: true, apply: stand("aerial") },
  { id: "shot_stopper", slot: "standsOut", label: "shot-stoppers", value: "Shot-stopping", meaning: "Top 20 % of her league in save % and goals prevented", synonyms: ["shot-stopper", "shot stoppers", "shot stopper", "paradoras", "paradora", "buenas paradas"], listed: true, apply: stand("shot_stopper") },
  // How good
  { id: "world_class", slot: "howGood", label: "world-class", value: "World 90+", meaning: "World score 90+ (same stats, adjusted by league strength)", synonyms: ["world class", "clase mundial"], listed: true, apply: (q) => ((q.scoreMin = 90), (q.scoreMax = undefined), (q.scoreScope = "world")) },
  { id: "elite", slot: "howGood", label: "elite", value: "Elite 90+", meaning: "League score 90+", synonyms: ["top players", "elite players"], listed: true, apply: (q) => ((q.scoreMin = 90), (q.scoreMax = undefined), (q.scoreScope = "league")) },
  { id: "very_good", slot: "howGood", label: "very good", value: "Very good 80–89", meaning: "League score 80–89", synonyms: ["muy buenas", "muy buena"], listed: true, apply: (q) => ((q.scoreMin = 80), (q.scoreMax = 89), (q.scoreScope = "league")) },
  { id: "good", slot: "howGood", label: "good", value: "Good 72–79", meaning: "League score 72–79", synonyms: ["solid", "buenas", "buena"], listed: true, apply: (q) => ((q.scoreMin = 72), (q.scoreMax = 79), (q.scoreScope = "league")) },
  { id: "in_form", slot: "howGood", label: "in form", value: "In form", meaning: "Average match rating 7.0+ in her last 5 matches", synonyms: ["on form", "en forma", "en racha"], listed: true, apply: (q) => void (q.inForm = true) },
  // Where
  { id: "top_leagues", slot: "where", label: "top leagues", value: "L1", meaning: "Leagues of level L1", synonyms: ["best leagues", "l1", "mejores ligas", "ligas top"], listed: true, apply: (q) => void (q.levels = Array.from(new Set([...q.levels, "L1"]))) },
  { id: "l1_l2", slot: "where", label: "L1–L2", value: "L1–L2", meaning: "Leagues of level L1 or L2", synonyms: ["l1-l2", "l1 l2", "l1 or l2", "l1 and l2", "first two levels"], listed: true, apply: (q) => void (q.levels = Array.from(new Set([...q.levels, "L1", "L2"]))) },
  // Market
  { id: "free_agent", slot: "market", label: "free agent", value: "Free agent", meaning: "Contract ends this season (or has already ended)", synonyms: ["free agents", "agente libre", "agentes libres", "libres", "libre"], listed: true, apply: (q) => void (q.freeAgent = true) },
  { id: "free_next_window", slot: "market", label: "free next window", value: "Free next window", meaning: "Contract ends before the next transfer window of her league", synonyms: ["free in the next window", "libre el proximo mercado", "libre en el proximo mercado"], listed: true, apply: (q) => void (q.freeNextWindow = true) },
  { id: "contract_ending", slot: "market", label: "contract ending", value: "≤ 12 m", meaning: "Contract ends within 12 months", synonyms: ["contract ends", "expiring contract", "expiring", "fin de contrato", "acaba contrato", "contrato acaba", "termina contrato"], listed: true, apply: (q) => void (q.contractMonths = 12) },
  { id: "cheap", slot: "market", label: "cheap", value: "< €100k", meaning: "Market value under €100k", synonyms: ["low cost", "baratas", "barata", "economicas", "economica"], listed: true, apply: (q) => void (q.maxValue = 100_000) },
  { id: "bargain", slot: "market", label: "bargain", value: "Bargain", meaning: "Performs like players worth much more than her market value", synonyms: ["bargains", "underpriced", "undervalued", "ganga", "gangas", "chollo", "chollos", "infravaloradas", "infravalorada"], listed: true, apply: (q) => void (q.bargain = true) },
];

export const KEYWORD_GROUPS: { id: string; label: string; slots: Slot[] }[] = [
  { id: "who", label: "Who", slots: ["position", "foot"] },
  { id: "age", label: "Age", slots: ["age"] },
  { id: "stands", label: "Stands out in", slots: ["standsOut"] },
  { id: "good", label: "How good", slots: ["howGood"] },
  { id: "where", label: "Where", slots: ["where"] },
  { id: "market", label: "Market", slots: ["market"] },
];

/** One value per slot: a later keyword replaces an earlier one. Other slots add up. */
export const SINGLE_SLOTS = new Set<Slot>(["foot", "age", "howGood", "minutes"]);

/** Names from the data that are keywords too: league names, league countries, clubs, nationalities. */
export interface DynamicNames {
  leagues: string[];
  countries: string[];
  clubs: string[];
  nationalities: string[];
}

export function dynamicKeywords(n: DynamicNames): Keyword[] {
  const out: Keyword[] = [];
  const seen = new Set<string>();
  const add = (k: Keyword) => {
    if (seen.has(k.id)) return;
    seen.add(k.id);
    out.push(k);
  };
  for (const name of n.leagues)
    if (name && name.length >= 4)
      add({ id: `league:${name}`, slot: "where", label: name, value: name, meaning: "League", apply: (q) => void (q.compNames = Array.from(new Set([...q.compNames, name]))) });
  for (const c of n.countries)
    if (c && c.length >= 4 && c !== "World")
      add({ id: `country:${c}`, slot: "where", label: c, value: c, meaning: `Leagues in ${c}`, apply: (q) => void (q.leagueCountries = Array.from(new Set([...q.leagueCountries, c]))) });
  for (const c of n.nationalities)
    if (c && c.length >= 4)
      add({ id: `nat:${c}`, slot: "nationality", label: `from ${c}`, value: c, meaning: `Nationality: ${c}`, synonyms: [`de ${c}`], apply: (q) => void (q.nationalities = Array.from(new Set([...q.nationalities, c]))) });
  for (const club of n.clubs)
    if (club && club.length >= 5)
      add({ id: `club:${club}`, slot: "where", label: club, value: club, meaning: "Club", apply: (q) => void (q.clubs = Array.from(new Set([...q.clubs, club]))) });
  return out;
}

// ── Parsing ───────────────────────────────────────────────────────────────────────────────────────────
/** Lowercase, accents removed, same length as the input (so match positions map back to the text). */
export function norm(s: string): string {
  let out = "";
  for (const ch of s.split("")) out += (ch.toLowerCase().normalize("NFD")[0] || ch).replace(/[’‘]/g, "'");
  return out.replace(/[–—]/g, "-");
}
const isWordChar = (c: string | undefined) => !!c && /[a-z0-9€]/.test(c);

export interface Match {
  kw: Keyword;
  start: number;
  end: number;
}

export interface Dictionary {
  keywords: Keyword[];
  byId: Map<string, Keyword>;
  /** normalised phrase → keyword, longest first per first character */
  index: Map<string, { phrase: string; kw: Keyword }[]>;
}

export function buildDictionary(dynamic: Keyword[] = []): Dictionary {
  const keywords = [...KEYWORDS, ...dynamic];
  const index = new Map<string, { phrase: string; kw: Keyword }[]>();
  const taken = new Set<string>();
  for (const kw of keywords)
    for (const p of [kw.label, ...(kw.synonyms || [])]) {
      const phrase = norm(p).trim();
      if (!phrase || taken.has(phrase)) continue; // fixed keywords win over data names
      taken.add(phrase);
      const arr = index.get(phrase[0]) || [];
      arr.push({ phrase, kw });
      index.set(phrase[0], arr);
    }
  for (const arr of Array.from(index.values())) arr.sort((a, b) => b.phrase.length - a.phrase.length);
  return { keywords, byId: new Map(keywords.map((k) => [k.id, k])), index };
}

// Patterns with a number: "under 25", "sub 20", "u17", "older than 30", "900+ minutes", "28+"
const AGE_UNDER = /^(?:under|sub|u|menores de|menos de)[ -]?(\d{2})\b/;
const AGE_OVER = /^(?:over|older than|mayores de|mas de)[ -]?(\d{2})(?! ?min)\b/;
const MINUTES = /^(\d{3,4}) ?\+? ?(?:minutes|mins|min|minutos)\b/;

function numberKeyword(rest: string): { kw: Keyword; len: number } | null {
  let m = rest.match(AGE_UNDER);
  if (m) {
    const n = Number(m[1]);
    if (n >= 15 && n <= 40)
      return { len: m[0].length, kw: { id: `under:${n}`, slot: "age", label: `under ${n}`, value: `Under ${n}`, meaning: `Aged ${n - 1} or less`, apply: (q) => ((q.ageMin = undefined), (q.ageMax = n - 1)) } };
  }
  m = rest.match(AGE_OVER);
  if (m) {
    const n = Number(m[1]);
    if (n >= 15 && n <= 40)
      return { len: m[0].length, kw: { id: `over:${n}`, slot: "age", label: `over ${n}`, value: `${n + 1}+`, meaning: `Aged ${n + 1} or more`, apply: (q) => ((q.ageMin = n + 1), (q.ageMax = undefined)) } };
  }
  m = rest.match(MINUTES);
  if (m) {
    const n = Number(m[1]);
    return { len: m[0].length, kw: { id: `minutes:${n}`, slot: "minutes", label: `${n}+ minutes`, value: `${n}′+`, meaning: `At least ${n} minutes this season`, apply: (q) => void (q.minMinutes = n) } };
  }
  return null;
}

/** Recognised keywords, left to right, longest phrase first, never overlapping. */
export function parse(text: string, dict: Dictionary): Match[] {
  const t = norm(text);
  const out: Match[] = [];
  let i = 0;
  while (i < t.length) {
    if (!isWordChar(t[i]) || (i > 0 && isWordChar(t[i - 1]))) {
      i++;
      continue;
    }
    const num = numberKeyword(t.slice(i));
    if (num) {
      out.push({ kw: num.kw, start: i, end: i + num.len });
      i += num.len;
      continue;
    }
    let hit: Match | null = null;
    for (const { phrase, kw } of dict.index.get(t[i]) || []) {
      if (t.startsWith(phrase, i) && !isWordChar(t[i + phrase.length])) {
        hit = { kw, start: i, end: i + phrase.length };
        break;
      }
    }
    if (hit) {
      out.push(hit);
      i = hit.end;
    } else i++;
  }
  return out;
}

/** The keywords that count: for one-value slots only the last one. */
export function effective(matches: Match[]): Match[] {
  const lastOfSlot = new Map<Slot, number>();
  matches.forEach((m, i) => {
    if (SINGLE_SLOTS.has(m.kw.slot)) lastOfSlot.set(m.kw.slot, i);
  });
  // "free agent" / "free next window" / "contract ending" all describe the contract: keep the last one; cheap adds
  let lastContract = -1;
  matches.forEach((m, i) => {
    if (isContractKeyword(m.kw)) lastContract = i;
  });
  return matches.filter((m, i) => {
    if (SINGLE_SLOTS.has(m.kw.slot)) return lastOfSlot.get(m.kw.slot) === i;
    if (isContractKeyword(m.kw)) return i === lastContract;
    return true;
  });
}

export function toDraft(matches: Match[]): Draft {
  const d = emptyDraft();
  for (const m of effective(matches)) m.kw.apply(d);
  return d;
}

/** The question that runs: ranked by the first "stands out in" metric, else by score. */
export function draftToQuestion(d: Draft, text: string): Question {
  const q: Question = { metric: d.standsOut.length ? STANDS_OUT[d.standsOut[0]].metrics[0] : "@ovr", minMinutes: d.minMinutes ?? 450, text };
  if (d.positions.length) q.positions = d.positions;
  if (d.foot) q.foot = d.foot;
  if (d.ageMin != null) q.ageMin = d.ageMin;
  if (d.ageMax != null) q.ageMax = d.ageMax;
  if (d.standsOut.length) q.standsOut = d.standsOut;
  if (d.scoreMin != null) q.scoreMin = d.scoreMin;
  if (d.scoreMax != null) q.scoreMax = d.scoreMax;
  if (d.scoreScope) q.scoreScope = d.scoreScope;
  if (d.inForm) q.inForm = true;
  if (d.levels.length) q.levels = d.levels;
  if (d.leagueCountries.length) q.leagueCountries = d.leagueCountries;
  if (d.compNames.length) q.compNames = d.compNames;
  if (d.clubs.length) q.clubs = d.clubs;
  if (d.nationalities.length) q.nationalities = d.nationalities;
  if (d.freeAgent) q.freeAgent = true;
  if (d.freeNextWindow) q.freeNextWindow = true;
  if (d.contractMonths != null) q.contractMonths = d.contractMonths;
  if (d.maxValue != null) q.maxValue = d.maxValue;
  if (d.bargain) q.bargain = true;
  return q;
}

// ── Plain-words summary ───────────────────────────────────────────────────────────────────────────────
const POSITION_WORDS: Record<string, string> = {
  Porteros: "goalkeepers",
  Centrales: "centre-backs",
  Laterales: "full-backs",
  Medios: "midfielders",
  Mediapuntas: "attacking midfielders",
  Extremos: "wingers",
  Delanteros: "forwards",
};
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function summary(d: Draft): string {
  let who = d.positions.includes("Medios") && d.positions.includes("Mediapuntas") ? ["midfielders", ...d.positions.filter((p) => p !== "Medios" && p !== "Mediapuntas").map((p) => POSITION_WORDS[p])] : d.positions.map((p) => POSITION_WORDS[p] || p);
  if (!who.length) who = ["players"];
  let s = `${d.foot ? `${d.foot === "left" ? "Left" : "Right"}-footed ` : ""}${list(who)}`;
  s = s[0].toUpperCase() + s.slice(1);
  if (d.ageMax != null && d.ageMin == null) s += ` under ${d.ageMax + 1}`;
  else if (d.ageMin != null && d.ageMax == null) s += ` aged ${d.ageMin}+`;
  else if (d.ageMin != null && d.ageMax != null) s += ` aged ${d.ageMin}–${d.ageMax}`;
  const parts: string[] = [];
  if (d.standsOut.length) parts.push(`who stand out in ${list(d.standsOut.map((x) => STANDS_OUT[x].label.toLowerCase()))}`);
  if (d.scoreMin != null) parts.push(`with a ${d.scoreScope === "world" ? "World" : "League"} score of ${d.scoreMin}${d.scoreMax != null ? `–${d.scoreMax}` : "+"}`);
  if (d.inForm) parts.push("in form (7.0+ over her last 5 matches)");
  const where: string[] = [];
  if (d.levels.length) where.push(`${d.levels.join("–")} leagues`);
  where.push(...d.leagueCountries, ...d.compNames, ...d.clubs);
  if (where.length) parts.push(`in ${list(where)}`);
  if (d.nationalities.length) parts.push(`from ${list(d.nationalities)}`);
  if (d.freeAgent) parts.push("whose contract ends this season");
  if (d.freeNextWindow) parts.push("free before the next transfer window");
  if (d.contractMonths != null) parts.push(`with a contract ending within ${d.contractMonths} months`);
  if (d.bargain) parts.push("who are bargains");
  if (d.maxValue != null) parts.push(`valued under €${Math.round(d.maxValue / 1000)}k`);
  if (d.minMinutes != null) parts.push(`with ${d.minMinutes}+ minutes`);
  return `${[s, ...parts].join(", ")}.`;
}

// ── Text ↔ pills ──────────────────────────────────────────────────────────────────────────────────────
function tidy(text: string): string {
  return text
    .replace(/\s+,/g, ",")
    .replace(/,(\s*,)+/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,]+/, "")
    .replace(/[\s,]+$/, "");
}

export function addKeyword(text: string, kw: Keyword): string {
  const t = text.trim();
  if (!t) return kw.label;
  return `${t.replace(/,\s*$/, "")}, ${kw.label}`;
}

export function removeMatches(text: string, ms: Match[]): string {
  let out = text;
  for (const m of [...ms].sort((a, b) => b.start - a.start)) out = out.slice(0, m.start) + out.slice(m.end);
  return tidy(out);
}

export function replaceMatch(text: string, m: Match, kw: Keyword): string {
  return text.slice(0, m.start) + kw.label + text.slice(m.end);
}

/** Keywords that complete the word being typed (2+ letters), best first. */
export function complete(fragment: string, dict: Dictionary, limit = 6): Keyword[] {
  const f = norm(fragment).trim();
  if (f.length < 2) return [];
  const starts: Keyword[] = [];
  const contains: Keyword[] = [];
  const seen = new Set<string>();
  for (const kw of dict.keywords) {
    if (seen.has(kw.id)) continue;
    const phrases = [kw.label, ...(kw.synonyms || [])].map((p) => norm(p));
    if (phrases.some((p) => p.startsWith(f))) {
      starts.push(kw);
      seen.add(kw.id);
    } else if (f.length >= 3 && phrases.some((p) => p.includes(f))) {
      contains.push(kw);
      seen.add(kw.id);
    }
  }
  const rank = (k: Keyword) => (k.id.includes(":") ? 1 : 0); // fixed keywords before data names
  return [...starts.sort((a, b) => rank(a) - rank(b)), ...contains.sort((a, b) => rank(a) - rank(b))].slice(0, limit);
}

/** The partial word at the caret that is not part of a recognised keyword. */
export function fragmentAt(text: string, caret: number, matches: Match[]): { start: number; text: string } | null {
  const before = text.slice(0, caret);
  const m = before.match(/([^\s,.;]+(?: [^\s,.;]+)?)$/);
  if (!m) return null;
  let start = caret - m[1].length;
  // Do not reach into a recognised keyword: only the words after it
  for (const mm of matches) if (mm.end > start && mm.end <= caret) start = Math.max(start, mm.end);
  const frag = text.slice(start, caret).trimStart();
  if (!frag) return null;
  if (matches.some((mm) => mm.start <= start && mm.end >= caret)) return null;
  return { start: caret - frag.length, text: frag };
}

/** Best-effort words for a saved question that has no text (shortcuts made before §5). */
export function questionToText(q: Question): string {
  const words: string[] = [];
  const g = q.positions || [];
  if (g.includes("Medios") && g.includes("Mediapuntas")) words.push("midfielders");
  for (const p of g) if (!(g.includes("Medios") && g.includes("Mediapuntas") && (p === "Medios" || p === "Mediapuntas"))) words.push(POSITION_WORDS[p] === "forwards" ? "strikers" : POSITION_WORDS[p] || "");
  if (q.ageMax != null && q.ageMin == null) words.push(`under ${q.ageMax + 1}`);
  if (q.ageMin != null && q.ageMax == null) words.push(`over ${q.ageMin - 1}`);
  if (q.freeNextWindow) words.push("free next window");
  if (q.minMinutes != null && q.minMinutes !== 450) words.push(`${q.minMinutes}+ minutes`);
  return words.filter(Boolean).join(", ");
}

// ── Filters of an asked question (used by insightsQuestions.answer) ───────────────────────────────────
/** First day of the next main window of a league: summer leagues → 1 July, winter / calendar-year → 1 January. */
export function nextWindowStart(window: string | null, now = new Date()): Date {
  const y = now.getFullYear();
  if (window === "winter" || window === "calendar") return new Date(y + 1, 0, 1);
  const jul = new Date(y, 6, 1);
  return now < jul ? jul : new Date(y + 1, 6, 1);
}

const lc = (x?: string | null) => (x || "").trim().toLowerCase();

/** v3.9 §5: players in the top 20 % of their league (same position group) in every metric of each "stands out in". */
export function standOutFilter(ids: string[], data: LabPlayer[], minMinutes: number): (p: LabPlayer) => boolean {
  const metrics = Array.from(new Set(ids.flatMap((id) => STANDS_OUT[id]?.metrics || [])));
  const cut = (vals: number[]) => {
    const v = vals.sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(v.length * (1 - STANDS_OUT_TOP_PCT / 100)))];
  };
  // metric → pool key ("league|group" or "*|group") → value at the 80th percentile
  const cuts = new Map<string, Map<string, number>>();
  for (const k of metrics) {
    const byLeague = new Map<string, number[]>();
    const byGroup = new Map<string, number[]>();
    for (const x of data) {
      const v = x.v[k];
      if (x.minutes < minMinutes || v == null) continue;
      const lk = `${x.compId}|${x.grupo}`;
      byLeague.set(lk, [...(byLeague.get(lk) || []), v]);
      byGroup.set(x.grupo, [...(byGroup.get(x.grupo) || []), v]);
    }
    const m = new Map<string, number>();
    for (const [key, vals] of Array.from(byLeague.entries())) if (vals.length >= 10) m.set(key, cut(vals));
    // Small leagues: compare with her position group in every league
    for (const [g, vals] of Array.from(byGroup.entries())) m.set(`*|${g}`, cut(vals));
    cuts.set(k, m);
  }
  return (p) =>
    metrics.every((k) => {
      const v = p.v[k];
      const m = cuts.get(k)!;
      const c = m.get(`${p.compId}|${p.grupo}`) ?? m.get(`*|${p.grupo}`);
      return v != null && c != null && v >= c;
    });
}

function monthsTo(until: string | null): number | null {
  if (!until) return null;
  const t = new Date(until).getTime();
  return isNaN(t) ? null : (t - Date.now()) / (30.4375 * 864e5);
}

/** The §5 filters of a question (foot, score, form, where, nationality, contract, value). */
export function passesAsked(q: Question, p: LabPlayer): boolean {
  if (q.foot && lc(p.row.preferredFoot as string) !== q.foot) return false;
  if (q.scoreMin != null || q.scoreMax != null) {
    const sc = q.scoreScope === "world" ? (p.row.notaWorld ?? null) : (p.ovrLeague ?? null);
    if (sc == null || (q.scoreMin != null && sc < q.scoreMin) || (q.scoreMax != null && Math.round(sc) > q.scoreMax)) return false;
  }
  if (q.inForm) {
    const l5 = p.last5 || [];
    if (l5.length < 3 || l5.reduce((a, b) => a + b, 0) / l5.length < 7) return false;
  }
  if (q.levels?.length && !q.levels.includes((p.compTier || (p.row.leagueLevel as string) || "").toUpperCase())) return false;
  if (q.leagueCountries?.length && !q.leagueCountries.some((c) => lc(c) === lc(p.compCountry))) return false;
  if (q.compNames?.length && !q.compNames.some((c) => lc(c) === lc(p.compName) || lc(c) === lc(p.leagueName))) return false;
  if (q.clubs?.length && !q.clubs.some((c) => lc(c) === lc(p.teamName))) return false;
  if (q.nationalities?.length && !q.nationalities.some((c) => lc(c) === lc(p.country))) return false;
  if (q.freeAgent) {
    if (!p.contractUntil) return false;
    const end = new Date(p.contractUntil);
    if (isNaN(end.getTime()) || end.getTime() > nextWindowStart(p.compWindow).getTime() + 864e5) return false;
  }
  if (q.contractMonths != null) {
    const m = monthsTo(p.contractUntil);
    if (m == null || m < 0 || m > q.contractMonths) return false;
  }
  if (q.bargain && !p.row.bargain) return false;
  if (q.maxValue != null && !(p.marketValue != null && p.marketValue > 0 && p.marketValue < q.maxValue)) return false;
  return true;
}
