import { test } from "node:test";
import assert from "node:assert/strict";
import { agencyStats } from "../../src/lib/agencies/stats.ts";

test("agency stats: average without empty scores, leagues by players, contracts ≤ 12 m or expired", () => {
  const now = Date.parse("2026-12-16");
  const by = new Map<string, any>([
    ["a", { notaGlobal: 80, leagueName: "WSL", contractUntil: "2027-06-30" }],
    ["b", { notaGlobal: 71, leagueName: "Liga F", contractUntil: "2026-06-30" }],
    ["c", { notaGlobal: null, leagueName: "Liga F", contractUntil: "2029-06-30" }],
    ["d", { notaGlobal: 70, leagueName: null, contractUntil: null }],
  ]);
  assert.deepEqual(agencyStats(["a", "b", "c", "d", "gone"], by, now), { players: 5, avgLeague: 74, leagues: ["Liga F", "WSL"], contracts12m: 2 });
  assert.equal(agencyStats([], by, now).avgLeague, null);
});

test("PDF: pages from the file, null when unknown; only PDFs up to 25 MB", async () => {
  const { countPdfPages, pdfProblem } = await import("../../src/lib/agencies/pdf.ts");
  const b = (s: string) => new TextEncoder().encode(s);
  assert.equal(countPdfPages(b("%PDF-1.4 << /Type /Pages /Kids [3 0 R] /Count 24 >> << /Type /Pages /Count 12 >>")), 24);
  assert.equal(countPdfPages(b("<< /Count 9 /Type /Pages >>")), 9);
  assert.equal(countPdfPages(b("%PDF-1.7 stream")), null);
  assert.equal(pdfProblem({ type: "image/png", name: "a.png", size: 5 }), "Only PDF files");
  assert.equal(pdfProblem({ type: "application/pdf", name: "a.pdf", size: 26 * 1024 * 1024 }), "The PDF can be up to 25 MB");
  assert.equal(pdfProblem({ type: "application/pdf", name: "a.pdf", size: 5 }), null);
});
