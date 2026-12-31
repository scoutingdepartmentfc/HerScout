import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { callLlmJson, detectLanguageSimple } from "@/lib/llmServer";
import { LAB_METRICS } from "@/components/lab/labData";

export const runtime = "nodejs";

export interface AskSpondaStructured {
  interpretation: string;
  detectedLang: "es" | "en";
  metric: string;
  sortDir: "desc" | "asc";
  derived?: { label: string; formula: string; numKey: string; denKey: string } | null;
  positions?: string[];
  levels?: string[];
  compNames?: string[];
  ageMax?: number | null;
  ageMin?: number | null;
  minMinutes: number;
  minGoals?: number | null;
  rising?: boolean;
  rocket?: boolean;
  suggestedName: string;
  unmeasurableNote?: string | null;
}

function deterministicParse(q: string): AskSpondaStructured {
  const s = q.toLowerCase();
  const lang = detectLanguageSimple(q);

  const positions: string[] = [];
  if (/\b(cb|central|centrales|centre-back)\b/.test(s)) positions.push("Centrales");
  if (/\b(fb|lb|rb|lateral|laterales|full-back)\b/.test(s)) positions.push("Laterales");
  if (/\b(gk|porter|goalkeeper)\b/.test(s)) positions.push("Porteros");
  if (/\b(w|winger|extremo|extremos)\b/.test(s)) positions.push("Extremos");
  if (/\b(am|mediapunta|attacking mid)\b/.test(s)) positions.push("Mediapuntas");
  if (/\b(st|cf|delantera|striker)\b/.test(s)) positions.push("Delanteros");
  if (/\b(dm|cm|medio|midfield)\b/.test(s)) positions.push("Medios");

  const compNames: string[] = [];
  if (/liga española|liga f|primera división|spain|españa/.test(s)) compNames.push("Primera División Femenina");
  if (/wsl|england|english/.test(s)) compNames.push("Women’s Super League");
  if (/nwsl|usa|american/.test(s)) compNames.push("NWSL");
  if (/bundesliga|germany|alemania/.test(s)) compNames.push("Frauen-Bundesliga");
  if (/arkema|première ligue|france|francia/.test(s)) compNames.push("Première Ligue");

  const levels: string[] = [];
  for (const lv of ["L1", "L2", "L3", "L4", "L5"]) {
    if (new RegExp(`\\b${lv.toLowerCase()}\\b`).test(s)) levels.push(lv);
  }

  let ageMax: number | null = null;
  const uMatch = s.match(/\bu[- ]?(\d{2})\b|sub[- ]?(\d{2})|under (\d{2})|menores de (\d{2})/);
  if (uMatch) ageMax = Number(uMatch[1] || uMatch[2] || uMatch[3] || uMatch[4]);

  const rising = /\b(rising|subiendo|emergente)\b/.test(s);
  const rocket = /\b(rocket|cohete)\b/.test(s);

  // Derived ratio: goals with fewest touches in box
  if (/toques en el área|touches in (the )?box/.test(s) && /gol|goal/.test(s)) {
    return {
      interpretation:
        lang === "es"
          ? "Buscando jugadoras con mejor ratio de goles sin penalti por toque en el área (mínimo 450′ y 3 goles)."
          : "Looking for players with the highest non-penalty goals per touch in the box (minimum 450′ and 3 goals).",
      detectedLang: lang,
      metric: "of_goles_sin_penalti_p90",
      sortDir: "desc",
      derived: {
        label: "NP goals ÷ touches in box",
        formula: "of_goles_sin_penalti_p90 ÷ of_toques_area_rival_p90",
        numKey: "of_goles_sin_penalti_p90",
        denKey: "of_toques_area_rival_p90",
      },
      positions: positions.length ? positions : undefined,
      levels: levels.length ? levels : undefined,
      compNames: compNames.length ? compNames : undefined,
      ageMax,
      minMinutes: 450,
      minGoals: 3,
      rising,
      rocket,
      suggestedName: compNames[0] ? `Clinical · ${compNames[0].split(" ")[0]}` : "Clinical in box",
      unmeasurableNote: null,
    };
  }

  let metric = "@ovr";
  if (/g\+a|goal contribution|goles y asistencias/.test(s)) metric = "rt_goal_contrib_p90";
  else if (/assist|asistenc|xa\b/.test(s)) metric = "of_xA_p90";
  else if (/finish|conversi|efectiv/.test(s)) metric = "of_conversion_pct";
  else if (/gol|goal|scorer|goleador/.test(s)) metric = "of_goles_sin_penalti_p90";
  else if (/dribbl|regate/.test(s)) metric = "of_regates_p90";
  else if (/cross|centro/.test(s)) metric = "of_centros_buenos_p90";
  else if (/aerial|aéreo/.test(s)) metric = "def_aereos_ganados_pct";
  else if (/intercep/.test(s)) metric = "def_intercepciones_p90";
  else if (/progres/.test(s)) metric = "of_progresivos_p90";

  return {
    interpretation:
      lang === "es"
        ? `Ordenando por ${metric}${compNames.length ? ` en ${compNames.join(", ")}` : ""}${positions.length ? ` (${positions.join(", ")})` : ""}, con mínimo 450′ jugados.`
        : `Ranking by ${metric}${compNames.length ? ` in ${compNames.join(", ")}` : ""}${positions.length ? ` (${positions.join(", ")})` : ""}, minimum 450′ played.`,
    detectedLang: lang,
    metric,
    sortDir: "desc",
    derived: null,
    positions: positions.length ? positions : undefined,
    levels: levels.length ? levels : undefined,
    compNames: compNames.length ? compNames : undefined,
    ageMax,
    minMinutes: 450,
    minGoals: null,
    rising,
    rocket,
    suggestedName: [ageMax ? `U${ageMax}` : "", positions[0] || "Players", compNames[0] || ""].filter(Boolean).join(" · ") || "Custom search",
    unmeasurableNote: null,
  };
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const question = String(body.question || "").trim();
  if (!question) return NextResponse.json({ error: "Question is required" }, { status: 400 });

  const catalogueSummary = LAB_METRICS.slice(0, 45).map((m) => ({
    key: m.key,
    name: m.name,
    short: m.short,
    isPct: !!m.isPct,
    lowerBetter: !!m.invert,
  }));

  const sys = [
    "You translate a football scouting natural-language question into a structured query against Sponda's metric catalogue.",
    "NEVER invent metrics, numbers, or player names. Only use keys from the provided catalogue.",
    `Metric catalogue: ${JSON.stringify(catalogueSummary)}`,
    "Positions valid values: Porteros, Centrales, Laterales, Medios, Mediapuntas, Extremos, Delanteros.",
    "Levels valid values: L1, L2, L3, L4, L5.",
    "Write `interpretation` in the EXACT language of the user's question (Spanish if Spanish, English if English, etc.).",
    "Always include sensible minimums (e.g. minMinutes: 450, and minGoals: 3 if using a scoring/conversion ratio).",
    "Return ONLY valid JSON matching AskSpondaStructured.",
  ].join("\n");

  const llm = await callLlmJson<AskSpondaStructured>(sys, question);
  const parsed = llm && llm.metric ? llm : deterministicParse(question);

  // Anonymous log
  const db = supabaseAdmin as any;
  if (db) {
    await db
      .from("ask_sponda_logs")
      .insert({
        question: question.slice(0, 500),
        detected_lang: parsed.detectedLang || detectLanguageSimple(question),
        interpreted_query: parsed,
      })
      .catch(() => {});
  }

  return NextResponse.json({ query: parsed });
}
