import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { detectLanguageSimple, hashText, translateTextsWithGlossary } from "@/lib/llmServer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const targetLang: "en" | "es" = body.targetLang === "es" ? "es" : "en";
  const texts: string[] = Array.isArray(body.texts)
    ? body.texts.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0)
    : [];

  if (!texts.length) return NextResponse.json({ results: [] });

  const db = supabaseAdmin as any;
  const hashes = texts.map(hashText);
  const cachedMap = new Map<string, { sourceLang: string; translated: string }>();

  if (db) {
    const { data: cached } = await db
      .from("text_translations")
      .select("text_hash, source_lang, translated_text")
      .eq("target_lang", targetLang)
      .in("text_hash", hashes);
    for (const c of cached || []) {
      cachedMap.set(c.text_hash, {
        sourceLang: c.source_lang || "en",
        translated: c.translated_text,
      });
    }
  }

  const missingIdx: number[] = [];
  texts.forEach((_, i) => {
    if (!cachedMap.has(hashes[i])) missingIdx.push(i);
  });

  if (missingIdx.length > 0) {
    const toTranslate = missingIdx.map((i) => texts[i]);
    const translated = await translateTextsWithGlossary(toTranslate, targetLang);
    const toInsert: any[] = [];
    missingIdx.forEach((origIdx, k) => {
      const res = translated[k];
      cachedMap.set(hashes[origIdx], {
        sourceLang: res.sourceLang,
        translated: res.translated,
      });
      if (res.translated !== res.original) {
        toInsert.push({
          text_hash: hashes[origIdx],
          source_lang: res.sourceLang,
          target_lang: targetLang,
          original_text: res.original,
          translated_text: res.translated,
        });
      }
    });
    if (db && toInsert.length > 0) {
      await db.from("text_translations").upsert(toInsert, { onConflict: "text_hash,target_lang" }).catch(() => {});
    }
  }

  return NextResponse.json({
    results: texts.map((orig, i) => {
      const hit = cachedMap.get(hashes[i]);
      return {
        original: orig,
        sourceLang: hit?.sourceLang || detectLanguageSimple(orig),
        translated: hit?.translated || orig,
      };
    }),
  });
}
