"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import {
  Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, Trash2, RefreshCw, Sparkles, X, Loader2, Clock, ChevronDown,
} from "lucide-react";

interface ManualLeague {
  id: string;
  name: string;
  country: string;
  active_season_id: string | null;
  teams: number;
  crests: number;
  players: number;
  photos: number;
  linked: number;
  seasons: { name: string; players: number; active: boolean }[];
  updated_at: string;
}

interface ImportSummary {
  archivo?: string;
  competition_id: string;
  league_name: string;
  players: number;
  vinculadas?: number;
  nuevas?: number;
  teams: number;
  crests_matched: number;
  photos_found: number;
  top_sample: { name: string; rating: number }[];
}

type Status = "pending" | "running" | "done" | "error";

interface QueueItem {
  key: string;
  file: File;
  status: Status;
  pct: number;
  step: string;
  detail?: string;
  summary?: ImportSummary;
  error?: string;
}

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;

/** Importa un archivo y va informando del progreso (NDJSON del importador Python). */
async function importOne(
  file: File,
  extra: Record<string, string>,
  onProgress: (p: { pct: number; step: string; detail?: string }) => void,
): Promise<ImportSummary> {
  const form = new FormData();
  form.append("file", file);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  const res = await fetch("/api/admin/wyscout-import", { method: "POST", body: form });
  if (!res.body || (!res.ok && res.headers.get("content-type")?.includes("application/json"))) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Error importando Excel");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let summary: ImportSummary | null = null;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const evt = JSON.parse(line);
      if (evt.type === "progress") onProgress({ pct: evt.pct ?? 0, step: evt.step ?? "", detail: evt.detail ?? "" });
      else if (evt.type === "done") summary = evt.summary;
      else if (evt.type === "error") throw new Error(evt.error || "Error importando Excel");
    }
  }
  if (!summary) throw new Error("El importador no devolvió resultado");
  return summary;
}

function Bar({ pct, tone = "emerald", thin = false }: { pct: number; tone?: "emerald" | "red" | "muted"; thin?: boolean }) {
  const color = tone === "red" ? "bg-red-500" : tone === "muted" ? "bg-white/20" : "bg-emerald-500";
  return (
    <div className={`${thin ? "h-1.5" : "h-2.5"} w-full overflow-hidden rounded-full bg-white/10`}>
      <div className={`h-full rounded-full ${color} transition-all duration-300`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export function WyscoutManualImport() {
  const [leagues, setLeagues] = useState<ManualLeague[]>([]);
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [showManual, setShowManual] = useState(false);
  // Solo para archivos cuyo nombre no se reconoce (las NCAA y las ligas de LIGAS se detectan solas)
  const [leagueName, setLeagueName] = useState("");
  const [conference, setConference] = useState("");
  const [country, setCountry] = useState("");
  const [seasonName, setSeasonName] = useState("");
  const [espnUrl, setEspnUrl] = useState("https://www.espn.com/soccer/teams/_/league/usa.ncaa.w.1");
  const [fetchPhotos, setFetchPhotos] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/wyscout-import");
      const data = await res.json();
      if (res.ok) setLeagues(data.leagues || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const files = Array.from(list).filter((f) => /\.xlsx?$/i.test(f.name) && !f.name.startsWith("~$") && !/^00_/.test(f.name));
    setQueue((q) => {
      const seen = new Set(q.map((i) => i.key));
      const nuevos = files
        .filter((f) => !seen.has(fileKey(f)))
        .map((f) => ({ key: fileKey(f), file: f, status: "pending" as Status, pct: 0, step: "En cola" }));
      // Orden por nombre: cada liga con sus temporadas seguidas (25_26 antes que 26_27)
      return [...q, ...nuevos].sort((a, b) =>
        a.status === "pending" && b.status === "pending" ? a.file.name.localeCompare(b.file.name) : 0);
    });
  };

  const update = (key: string, patch: Partial<QueueItem>) =>
    setQueue((q) => q.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const run = async () => {
    const pendientes = queue.filter((i) => i.status === "pending" || i.status === "error");
    if (!pendientes.length) return;
    setRunning(true);
    const extra = {
      leagueName: leagueName.trim(), conference: conference.trim(), country: country.trim(),
      seasonName: seasonName.trim(), espnUrl: espnUrl.trim(), fetchPhotos: fetchPhotos ? "true" : "false",
    };
    for (const item of pendientes) {
      update(item.key, { status: "running", pct: 2, step: "Subiendo archivo...", error: undefined, summary: undefined });
      try {
        const summary = await importOne(item.file, extra, (p) => update(item.key, { pct: p.pct, step: p.step, detail: p.detail }));
        update(item.key, { status: "done", pct: 100, step: "Completado", summary });
      } catch (e: any) {
        update(item.key, { status: "error", step: "Error", error: e?.message || "Error importando Excel" });
      }
    }
    setRunning(false);
    await load();
  };

  const remove = async (competitionId: string) => {
    if (!confirm("¿Eliminar esta liga importada y todas sus estadísticas Wyscout?")) return;
    const res = await fetch("/api/admin/wyscout-import", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ competitionId }),
    });
    if (res.ok) await load();
  };

  const total = queue.length;
  const finished = queue.filter((i) => i.status === "done" || i.status === "error").length;
  const current = queue.find((i) => i.status === "running");
  const globalPct = total ? ((finished + (current ? current.pct / 100 : 0)) / total) * 100 : 0;
  const errors = queue.filter((i) => i.status === "error").length;
  const pendingCount = queue.filter((i) => i.status === "pending" || i.status === "error").length;

  return (
    <Card className="border-white/10 bg-[#0d111a]">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg text-white">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            Importar estadísticas Wyscout (Excel)
          </CardTitle>
          <CardDescription>
            Arrastra uno o varios Excel de Wyscout. La liga y la temporada se detectan por el nombre del archivo
            (<span className="font-mono">Belgium_super_league_25_26.xlsx</span>, <span className="font-mono">NCAA SEC_…_2026.xlsx</span>),
            cada jugadora se vincula con su ficha y se calcula el rating tipo Opta. Volver a importar una temporada la actualiza.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />}>
          Actualizar
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
          onClick={() => !running && inputRef.current?.click()}
          className={`cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition ${
            dragging ? "border-emerald-400 bg-emerald-500/10" : "border-white/15 bg-white/[0.02] hover:border-white/30"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls"
            multiple
            className="hidden"
            onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
          />
          <Upload className="w-7 h-7 mx-auto mb-2 text-emerald-400" />
          <div className="text-sm text-muted-foreground">
            Arrastra aquí los archivos <span className="text-white font-medium">.xlsx</span> de Wyscout (puedes soltar varios a la vez) o haz clic para seleccionarlos
          </div>
        </div>

        {total > 0 && (
          <div className="rounded-md border border-white/10 bg-black/30 p-3 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white">
                  {running
                    ? `Importando ${Math.min(finished + 1, total)} de ${total}${current ? ` · ${current.file.name}` : ""}`
                    : finished === total
                      ? `Terminado: ${total - errors} de ${total} importados${errors ? ` · ${errors} con error` : ""}`
                      : `${total} archivo${total > 1 ? "s" : ""} en cola`}
                </span>
                <span className="font-mono font-semibold text-emerald-400">{Math.round(globalPct)}%</span>
              </div>
              <Bar pct={globalPct} />
            </div>

            <div className="max-h-[360px] overflow-y-auto divide-y divide-white/5 rounded border border-white/5">
              {queue.map((it) => (
                <div key={it.key} className="px-3 py-2 text-xs space-y-1">
                  <div className="flex items-center gap-2">
                    {it.status === "done" && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />}
                    {it.status === "error" && <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-400" />}
                    {it.status === "running" && <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-emerald-400" />}
                    {it.status === "pending" && <Clock className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />}
                    <span className="truncate text-white">{it.file.name}</span>
                    <span className="ml-auto shrink-0 text-muted-foreground">
                      {it.status === "running" ? `${it.step} · ${it.pct}%` : it.status === "done" ? it.summary?.league_name : it.status === "pending" ? "En cola" : ""}
                    </span>
                    {!running && it.status !== "running" && (
                      <button
                        className="shrink-0 text-muted-foreground hover:text-white"
                        onClick={() => setQueue((q) => q.filter((i) => i.key !== it.key))}
                        title="Quitar de la cola"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {it.status === "running" && (
                    <>
                      <Bar pct={it.pct} thin />
                      {it.detail && <div className="text-[11px] text-muted-foreground">{it.detail}</div>}
                    </>
                  )}
                  {it.status === "done" && it.summary && (
                    <div className="pl-5 text-[11px] text-emerald-200/80">
                      {it.summary.players} jugadoras
                      {it.summary.vinculadas != null && ` (${it.summary.vinculadas} vinculadas a su ficha, ${it.summary.nuevas ?? 0} nuevas)`}
                      {" · "}{it.summary.teams} equipos
                      {it.summary.top_sample?.length > 0 &&
                        ` · Top: ${it.summary.top_sample.slice(0, 3).map((s) => `${s.name} (${s.rating.toFixed(1)})`).join(", ")}`}
                    </div>
                  )}
                  {it.status === "error" && <div className="pl-5 text-[11px] text-red-300 break-words">{it.error}</div>}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" disabled={running} onClick={() => setQueue((q) => q.filter((i) => i.status !== "done"))}>
                Limpiar completados
              </Button>
              <Button onClick={run} disabled={running || !pendingCount} leftIcon={running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}>
                {running ? "Importando y calculando ratings..." : `Importar ${pendingCount} archivo${pendingCount === 1 ? "" : "s"}`}
              </Button>
            </div>
          </div>
        )}

        <div className="rounded-md border border-white/10">
          <button
            className="flex w-full items-center justify-between px-3 py-2 text-xs text-muted-foreground hover:text-white"
            onClick={() => setShowManual((v) => !v)}
          >
            <span>Opciones NCAA y archivos con nombre no reconocido</span>
            <ChevronDown className={`w-3.5 h-3.5 transition ${showManual ? "rotate-180" : ""}`} />
          </button>
          {showManual && (
            <div className="space-y-3 border-t border-white/10 p-3">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground block mb-1">Liga</label>
                  <Input value={leagueName} onChange={(e) => setLeagueName(e.target.value)} placeholder="Ej. NCAA" />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground block mb-1">Conferencia</label>
                  <Input value={conference} onChange={(e) => setConference(e.target.value)} placeholder="Ej. Ivy League" />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground block mb-1">País</label>
                  <Input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="USA" />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground block mb-1">Temporada</label>
                  <Input value={seasonName} onChange={(e) => setSeasonName(e.target.value)} placeholder="2026" />
                </div>
                <div>
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground block mb-1">URL equipos ESPN (escudos NCAA)</label>
                  <Input value={espnUrl} onChange={(e) => setEspnUrl(e.target.value)} />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fetchPhotos}
                  onChange={(e) => setFetchPhotos(e.target.checked)}
                  className="rounded border-white/20 bg-black/40 text-emerald-500"
                />
                NCAA: buscar fotos de jugadoras nuevas en SIDEARM Sports, FotMob, 365scores y ceroacero
              </label>
              <p className="text-[11px] text-muted-foreground">
                Los campos de liga se usan solo si el nombre del archivo no se reconoce como una NCAA ni como una liga de la lista
                (<span className="font-mono">pipeline/wyscout_ligas.py</span>, LIGAS).
              </p>
            </div>
          )}
        </div>

        {leagues.length > 0 && (
          <div className="border-t border-white/10 pt-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Ligas con datos Wyscout ({leagues.length})
            </div>
            <div className="divide-y divide-white/5 rounded-md border border-white/10 bg-black/20">
              {leagues.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-white truncate">{l.name}</span>
                    <Badge variant="outline" size="sm">{l.country}</Badge>
                    {(l.seasons || []).map((s) => (
                      <Badge key={s.name} variant={s.active ? "default" : "outline"} size="sm" title={`${s.players} jugadoras`}>
                        {s.name}
                      </Badge>
                    ))}
                    <span className="text-muted-foreground">
                      {l.players} jugadoras ({l.linked} vinculadas) · {l.teams} equipos · {l.photos} fotos
                    </span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => remove(l.id)} title="Eliminar liga importada">
                    <Trash2 className="w-3.5 h-3.5 text-red-400" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
