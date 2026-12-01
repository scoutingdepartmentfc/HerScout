"use client";

import React, { useState } from "react";
import { BookOpen, Check, Copy, Upload } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

const OPTA_URL =
  "https://theanalyst.com/articles/who-are-the-best-football-team-in-the-world-opta-power-rankings?type=womens";

const CONSOLE_SCRIPT = `(async () => {
  const pag0 = document.querySelector("div[class*='pagination-container']");
  // Always rewind to page 1 before scraping
  while (true) {
    const btns = pag0 ? pag0.querySelectorAll("button") : [];
    const prevBtn = btns[0];
    const lbl = pag0?.querySelector("span")?.innerText || "";
    if (!prevBtn || prevBtn.disabled || lbl.startsWith("1 ")) break;
    prevBtn.click();
    await new Promise((r) => setTimeout(r, 150));
  }
  const rows = [["opta_id,team,rating,global_rank"]];
  const seen = new Set();
  while (true) {
    for (const tr of document.querySelectorAll("table tbody tr")) {
      const tds = tr.querySelectorAll("td");
      if (tds.length < 4) continue;
      const img = tds[1].querySelector("img");
      let id = "";
      try { if (img?.src) id = new URL(img.src).searchParams.get("id") || ""; } catch {}
      const team = tds[1].innerText.trim().replace(/"/g, '""');
      const rating = tds[2].innerText.trim();
      const rk = tds[3].innerText.trim().replace(/\\D/g, "");
      const k = id || team.toLowerCase();
      if (team && !seen.has(k)) { seen.add(k); rows.push([\`"\${id}","\${team}",\${rating},\${rk}\`]); }
    }
    const pag = document.querySelector("div[class*='pagination-container']");
    const btns = pag ? pag.querySelectorAll("button") : [];
    const next = btns[btns.length - 1];
    const pageLabel = pag?.querySelector("span")?.innerText || "";
    if (!next || next.disabled || (pageLabel.includes(" of ") && pageLabel.split(" of ")[0] === pageLabel.split(" of ")[1])) break;
    next.click();
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 150));
      if ((pag?.querySelector("span")?.innerText || "") !== pageLabel) break;
    }
  }
  console.log("Total teams extracted:", rows.length - 1);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\\uFEFF" + rows.join("\\n")], { type: "text/csv;charset=utf-8;" }));
  a.download = "opta_womens_rankings.csv";
  a.click();
})();`;

export function OptaRankingsImport() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; updated: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(CONSOLE_SCRIPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    setProgress(null);
    try {
      const text = (await file.text()).replace(/^\uFEFF/, "");
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) throw new Error("CSV has no data rows");

      const header = lines[0];
      const dataLines = lines.slice(1);
      const total = dataLines.length;
      const chunkSize = 150;
      let done = 0;
      let totalParsed = 0;
      let totalUpdated = 0;

      setProgress({ done: 0, total, updated: 0 });

      for (let i = 0; i < total; i += chunkSize) {
        const chunk = dataLines.slice(i, i + chunkSize);
        const csv = [header, ...chunk].join("\n");
        const res = await fetch("/api/admin/opta-rankings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ csv }),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || "Import failed");
        done += chunk.length;
        totalParsed += Number(j.parsed) || 0;
        totalUpdated += Number(j.updated) || 0;
        setProgress({ done, total, updated: totalUpdated });
      }

      setMsg(`Imported ${totalParsed} rows · updated ${totalUpdated} clubs in database.`);
    } catch (e: any) {
      setErr(e.message || "Import failed");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Card>
      <CardHeader className="py-3 flex flex-wrap flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Opta Women&apos;s Power Rankings (CSV)</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Upload <code className="font-mono">opta_womens_rankings.csv</code> to update Opta club ratings and global ranks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTutorial((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/40 hover:bg-secondary/70 px-3 py-1.5 text-xs font-semibold text-white transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            CSV Download Tutorial
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-md border border-primary/50 bg-primary/15 hover:bg-primary/25 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {busy ? `Importing ${pct}%...` : "Upload CSV"}
            <input type="file" accept=".csv,text/csv" onChange={onFile} disabled={busy} className="hidden" />
          </label>
        </div>
      </CardHeader>

      {(showTutorial || progress || msg || err) && (
        <CardContent className="pt-0 pb-3 space-y-3">
          {showTutorial && (
            <div className="rounded-lg border border-border/60 bg-secondary/20 p-3 space-y-2.5 text-xs text-slate-200">
              <div className="font-bold text-white uppercase tracking-wider text-[11px]">
                How to download Opta Women&apos;s Power Rankings CSV
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground">
                <li>
                  Open{" "}
                  <a href={OPTA_URL} target="_blank" rel="noopener noreferrer" className="text-sky-400 underline">
                    Opta Power Rankings (Women&apos;s)
                  </a>{" "}
                  in your browser and wait until the table is visible.
                </li>
                <li>
                  Open DevTools (<code className="font-mono text-white">Cmd + Option + J</code> on Mac or{" "}
                  <code className="font-mono text-white">Ctrl + Shift + J</code> on Windows), click the{" "}
                  <strong className="text-white">Inspect element</strong> arrow icon (top-left of DevTools), and click directly on{" "}
                  <strong className="text-white">&quot;Barcelona&quot;</strong> in the table so DevTools switches into the table&apos;s iframe.
                </li>
                <li>
                  Switch to the <strong className="text-white">Console</strong> tab (if Chrome prompts for pasting, type{" "}
                  <code className="font-mono text-white">allow pasting</code> and press Enter), paste the script below, and press{" "}
                  <strong className="text-white">Enter</strong>.
                </li>
                <li>
                  Wait ~35–40 seconds while it paginates all pages. <code className="font-mono text-white">opta_womens_rankings.csv</code>{" "}
                  will download automatically — then click <strong className="text-white">Upload CSV</strong> above.
                </li>
              </ol>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-semibold text-white">Console Script</span>
                <button
                  type="button"
                  onClick={copyScript}
                  className="inline-flex items-center gap-1 rounded border border-border bg-secondary/50 hover:bg-secondary px-2 py-1 text-[11px] font-semibold text-white"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied!" : "Copy script"}
                </button>
              </div>
              <pre className="max-h-36 overflow-auto rounded bg-black/50 p-2 text-[10.5px] font-mono text-slate-300 border border-white/10">
                {CONSOLE_SCRIPT}
              </pre>
            </div>
          )}

          {progress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  {progress.done} / {progress.total} rows processed · {progress.updated} clubs matched
                </span>
                <span className="font-mono font-semibold text-white">{pct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-secondary/60 overflow-hidden">
                <div className="h-full bg-primary transition-all duration-200" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
          {err && <p className="text-xs text-rose-400">{err}</p>}
        </CardContent>
      )}
    </Card>
  );
}
