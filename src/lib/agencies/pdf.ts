export const PORTFOLIO_MAX_BYTES = 25 * 1024 * 1024;

/** Pages written in the file, or null when it keeps them compressed: better no number than a wrong one. */
export function countPdfPages(bytes: Uint8Array): number | null {
  const text = new TextDecoder("latin1").decode(bytes);
  const counts = Array.from(text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g), (m) => Number(m[1] || m[2]));
  const max = Math.max(0, ...counts);
  return max > 0 ? max : null;
}

export function pdfProblem(file: { type: string; name: string; size: number }): string | null {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return "Only PDF files";
  if (file.size > PORTFOLIO_MAX_BYTES) return "The PDF can be up to 25 MB";
  return file.size === 0 ? "The file is empty" : null;
}
