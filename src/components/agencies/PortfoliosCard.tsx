"use client";

import React, { useRef, useState } from "react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { agenciesChanged } from "@/lib/agencies/useAgencies";
import { countPdfPages, pdfProblem } from "@/lib/agencies/pdf";
import type { Portfolio } from "@/lib/agencies/types";
import { BTN_LINE, BTN_MAIN, BTN_TEXT, ErrorLine, FIELD, LABEL, TopModal } from "./bits";

/** Agency PDFs (15f): upload straight to the private bucket, inline preview, delete (admins). */
export function PortfoliosCard({ agencyId, portfolios, isAdmin, onChanged }: { agencyId: string; portfolios: Portfolio[]; isAdmin: boolean; onChanged: () => void }) {
  const { call } = useScopedFetch();
  const url = `/api/agencies/${agencyId}/portfolios`;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [season, setSeason] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string | null } | null>(null);

  const choose = (f: File | undefined) => {
    if (!f) return;
    const problem = pdfProblem(f);
    setError(problem);
    if (problem) return;
    setFile(f);
    setTitle(f.name.slice(0, 200));
    setSeason("");
  };

  const upload = async () => {
    if (!file || progress != null || !title.trim()) return;
    setProgress(0);
    setError(null);
    try {
      const pages = countPdfPages(new Uint8Array(await file.arrayBuffer()));
      const signed = await call<{ path: string; url: string }>(url, { method: "POST", body: { action: "sign", size: file.size } });
      await new Promise<void>((done, fail) => {
        const x = new XMLHttpRequest();
        x.open("PUT", signed.url);
        x.setRequestHeader("Content-Type", "application/pdf");
        x.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        x.onload = () => (x.status < 300 ? done() : fail(new Error("The upload failed. Try again.")));
        x.onerror = () => fail(new Error("The upload failed. Check your connection and try again."));
        x.send(file);
      });
      await call(url, { method: "POST", body: { action: "save", path: signed.path, title, seasonLabel: season, pages } });
      setFile(null);
      agenciesChanged();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
  };

  const show = async (p: Portfolio) => {
    setError(null);
    setPreview({ title: p.title, url: null });
    try {
      const r = await call<{ url: string }>(`${url}?portfolioId=${p.id}`);
      setPreview((cur) => cur && { ...cur, url: r.url });
    } catch (e: any) {
      setPreview(null);
      setError(e.message);
    }
  };

  const remove = async (p: Portfolio) => {
    if (!window.confirm(`Delete "${p.title}"? This cannot be undone.`)) return;
    setError(null);
    try {
      await call(`${url}?portfolioId=${p.id}`, { method: "DELETE" });
      agenciesChanged();
      onChanged();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <section className="rounded-[3px] border border-[var(--rule)] bg-[var(--panel)] p-5">
      <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
        <h2 className="font-mono text-[12px] uppercase tracking-[0.05em]">Portfolios · {portfolios.length}</h2>
        <button type="button" onClick={() => input.current?.click()} className={BTN_TEXT}>+ Upload PDF</button>
      </div>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <ul className="divide-y divide-[var(--rule)]">
        {portfolios.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-3">
            <span aria-hidden="true" className="flex h-[42px] w-[34px] shrink-0 items-end justify-center border border-[var(--rule-strong)] pb-1 font-mono text-[9px] text-[var(--text-muted)]">PDF</span>
            <div className="min-w-0">
              <div className="truncate text-[13.5px]" title={p.title}>{p.title}</div>
              <div className="mt-0.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                {[p.seasonLabel, p.pages && `${p.pages} ${p.pages === 1 ? "page" : "pages"}`, new Date(p.uploadedAt).toLocaleDateString("en-GB")].filter(Boolean).join(" · ")}
              </div>
            </div>
            <span className="ml-auto flex shrink-0 gap-3">
              <button type="button" onClick={() => show(p)} className={BTN_TEXT}>Preview</button>
              {isAdmin && <button type="button" onClick={() => remove(p)} className={BTN_TEXT}>Delete</button>}
            </span>
          </li>
        ))}
      </ul>
      {file ? (
        <div className="mt-3 space-y-2 rounded-[2px] border border-[var(--rule-strong)] p-3">
          <label className="block">
            <span className={`${LABEL} mb-1.5 block`}>Title</span>
            <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
          </label>
          <label className="block">
            <span className={`${LABEL} mb-1.5 block`}>Season</span>
            <input value={season} maxLength={40} onChange={(e) => setSeason(e.target.value)} placeholder="2026/27" className={FIELD} />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" disabled={progress != null} onClick={() => setFile(null)} className={BTN_LINE}>Cancel</button>
            <button type="button" disabled={progress != null || !title.trim()} onClick={upload} className={BTN_MAIN}>
              {progress == null ? "Upload" : `Uploading ${progress} %`}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            choose(e.dataTransfer.files[0]);
          }}
          className={`mt-3 flex h-[58px] w-full items-center justify-center border border-dashed font-mono text-[11px] uppercase tracking-[0.05em] ${over ? "border-[var(--paper)] text-[var(--text)]" : "border-[#4A4A47] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
        >
          Drop PDF here · up to 25 MB
        </button>
      )}
      <div className="mt-2"><ErrorLine>{error}</ErrorLine></div>
      <TopModal
        isOpen={!!preview}
        onClose={() => setPreview(null)}
        title={preview?.title || ""}
        size="screen"
        headerActions={preview?.url && <a href={preview.url} target="_blank" rel="noopener noreferrer" className={`${BTN_TEXT} mr-2`}>Open in a new tab</a>}
      >
        {preview?.url ? <iframe src={preview.url} title={preview.title} className="h-full min-h-[70vh] w-full border-0 bg-[#1B1B1A]" /> : <p className="text-[13px] text-[var(--text-muted)]">Loading PDF…</p>}
      </TopModal>
    </section>
  );
}
