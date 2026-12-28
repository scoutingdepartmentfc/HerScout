/**
 * Normalize text for accent- and special-character-insensitive search.
 * Handles combining diacritics (NFD), Nordic/European ligatures (ø, æ, ß, ł, đ),
 * and punctuation/hyphens.
 */
export function normalizeSearchText(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/ß/g, "ss")
    .replace(/ł/g, "l")
    .replace(/[đð]/g, "d")
    .replace(/þ/g, "th")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’‘ʼ`´.‐‑–-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ways a name can be typed: accents off, apostrophes/hyphens dropped ("oneill"), and ö/ø → oe, ü → ue, ä → ae, å → aa. */
function searchForms(input: string): string[] {
  const joined = input.replace(/['’‘ʼ`´.‐‑–-]/g, "");
  const digraphs = input
    .toLowerCase()
    .normalize("NFC")
    .replace(/[öø]/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ä/g, "ae")
    .replace(/å/g, "aa");
  return Array.from(new Set([input, joined, digraphs].map(normalizeSearchText))).filter(Boolean);
}

// Names repeat on every keystroke: keep their forms
const formsCache = new Map<string, string[]>();
function cachedForms(text: string): string[] {
  let f = formsCache.get(text);
  if (!f) {
    if (formsCache.size > 100_000) formsCache.clear();
    f = searchForms(text);
    formsCache.set(text, f);
  }
  return f;
}

/**
 * Search test that ignores accents and look-alike letters: "oneill" finds O'Neill, "yildiz" finds Yıldız and
 * "mueller" / "muller" find Müller. All the words must be in the same field, in any order. Build it once per query.
 */
export function searchMatcher(query: string | null | undefined): (...fields: (string | null | undefined)[]) => boolean {
  const queries = searchForms(query || "").map((q) => ({ q, words: q.split(" ") }));
  if (!queries.length) return () => true;
  return (...fields) =>
    fields.some(
      (field) => !!field && cachedForms(field).some((text) => queries.some(({ q, words }) => text.includes(q) || words.every((w) => ` ${text}`.includes(` ${w}`))))
    );
}
