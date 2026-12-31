import crypto from "crypto";

export const FOOTBALL_GLOSSARY = [
  "lateral -> full-back",
  "carrilero / carrilera -> wing-back",
  "mediapunta -> attacking midfielder",
  "pivote / mediocentro defensivo -> defensive midfielder",
  "interior / mediocentro -> central midfielder",
  "extremo -> winger",
  "delantero / delantera / punta -> striker",
  "central -> centre-back",
  "portero / portera -> goalkeeper",
  "desmarque de ruptura -> run in behind",
  "entre líneas -> between the lines",
  "balón parado -> set piece",
  "presión tras pérdida -> counter-pressing",
  "salida de balón -> build-up",
];

export function detectLanguageSimple(text: string): "es" | "en" {
  const s = ` ${text.toLowerCase()} `;
  if (/[áéíóúñ¿¡]/.test(s) || /\b(que|con|para|pero|por|una|jugadora|partido|buena|muy|sin|entre|área|goles)\b/.test(s)) {
    return "es";
  }
  return "en";
}

export function hashText(text: string): string {
  return crypto.createHash("sha256").update(text.trim()).digest("hex").slice(0, 32);
}

/**
 * Calls Anthropic or OpenAI if configured in env, otherwise returns null so callers can fall back cleanly.
 */
export async function callLlmJson<T = any>(system: string, user: string): Promise<T | null> {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (anthropicKey) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-latest",
          max_tokens: 1200,
          system,
          messages: [{ role: "user", content: user }],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const txt = j?.content?.[0]?.text || "";
        const m = txt.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
        if (m) return JSON.parse(m[0]) as T;
      }
    } catch {}
  }

  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const txt = j?.choices?.[0]?.message?.content || "";
        if (txt) return JSON.parse(txt) as T;
      }
    } catch {}
  }

  return null;
}

export async function translateTextsWithGlossary(
  texts: string[],
  targetLang: "en" | "es"
): Promise<{ original: string; sourceLang: string; translated: string }[]> {
  if (!texts.length) return [];
  const sys = [
    `You are a football scouting translator. Translate each string into ${targetLang === "es" ? "Spanish" : "English"}.`,
    `Preserve football terminology using this glossary: ${FOOTBALL_GLOSSARY.join("; ")}.`,
    `Return ONLY valid JSON: { "items": [{ "sourceLang": "es|en|other", "translated": "..." }] } in the exact same order.`,
  ].join("\n");

  const llm = await callLlmJson<{ items: { sourceLang: string; translated: string }[] }>(
    sys,
    JSON.stringify({ texts })
  );

  if (llm?.items && llm.items.length === texts.length) {
    return texts.map((orig, i) => ({
      original: orig,
      sourceLang: llm.items[i].sourceLang || detectLanguageSimple(orig),
      translated: llm.items[i].translated || orig,
    }));
  }

  // Fallback when no LLM API key is configured: keep original text & detected language
  return texts.map((orig) => ({
    original: orig,
    sourceLang: detectLanguageSimple(orig),
    translated: orig,
  }));
}
