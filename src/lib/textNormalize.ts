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
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`´.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
