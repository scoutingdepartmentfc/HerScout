"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PILLAR_POSITIONS, defaultAllTemplates, type PillarPosition, type PositionPillarTemplate } from "@/lib/ratingPillars";

export function RatingPillarsManager() {
  const [pos, setPos] = useState<PillarPosition>("W");
  const [version, setVersion] = useState(1);
  const [configs, setConfigs] = useState<Record<PillarPosition, PositionPillarTemplate>>(defaultAllTemplates);
  const [origConfigs, setOrigConfigs] = useState<Record<PillarPosition, PositionPillarTemplate>>(defaultAllTemplates);
  const [library, setLibrary] = useState<Record<PillarPosition, { name: string; description: string }[]>>({} as any);
  const [affectedReports, setAffectedReports] = useState(0);
  const [affectedPlayers, setAffectedPlayers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // New pillar modal
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  // Save + mapping dialog (31j)
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [reviewScope, setReviewScope] = useState<"active" | "all" | "none">("active");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/report-pillars", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setVersion(d.version || 1);
        setConfigs(d.configs || defaultAllTemplates());
        setOrigConfigs(d.configs || defaultAllTemplates());
        setLibrary(d.library || {});
        setAffectedReports(d.affectedReportsCount || 0);
        setAffectedPlayers(d.affectedPlayersCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cur = configs[pos];
  const totalWeight = [...cur.base, ...cur.position].reduce((s, p) => s + Number(p.weight || 0), 0);

  const updateWeight = (kind: "base" | "position", idx: number, w: number) => {
    setConfigs((prev) => {
      const next = { ...prev, [pos]: { ...prev[pos], [kind]: [...prev[pos][kind]] } };
      next[pos][kind][idx] = { ...next[pos][kind][idx], weight: Math.max(0, Math.min(100, w)) };
      return next;
    });
  };

  const updatePositionPillar = (idx: number, name: string) => {
    const libEntry = (library[pos] || []).find((l) => l.name === name);
    setConfigs((prev) => {
      const next = { ...prev, [pos]: { ...prev[pos], position: [...prev[pos].position] } };
      next[pos].position[idx] = {
        ...next[pos].position[idx],
        name,
        description: libEntry?.description || "",
      };
      return next;
    });
  };

  const addLibraryPillar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await fetch("/api/admin/report-pillars", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "addPillar", position: pos, name: newName.trim(), description: newDesc.trim() }),
    });
    setNewOpen(false);
    setNewName("");
    setNewDesc("");
    await load();
  };

  const saveVersion = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/report-pillars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", configs, mapping, reviewScope }),
      });
      if (res.ok) {
        setMappingOpen(false);
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
        <div>
          <CardTitle>Scouting · Report Template · Rating Pillars (v{version})</CardTitle>
          <CardDescription>
            3 base pillars + 3 position pillars per role (weights must sum to 100%). Old reports keep their template version.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await fetch("/api/admin/report-pillars", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "reset" }),
              });
              await load();
            }}
          >
            Reset to Sponda default
          </Button>
          <Button size="sm" disabled={totalWeight !== 100} onClick={() => setMappingOpen(true)}>
            Save (v{version + 1})
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="text-xs text-[var(--text-dim)]">Loading pillars...</div>
        ) : (
          <>
            {/* Position tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {PILLAR_POSITIONS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPos(p)}
                    className={`px-3 py-1 border font-mono text-xs uppercase cursor-pointer ${
                      pos === p
                        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                        : "border-[var(--panel-border)] text-[var(--text-muted)] hover:text-white"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setNewOpen((v) => !v)}
                className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[10.5px] uppercase text-[var(--text)] hover:border-white cursor-pointer"
              >
                + New pillar…
              </button>
            </div>

            {newOpen && (
              <form onSubmit={addLibraryPillar} className="border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 flex flex-wrap gap-2 items-center">
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={`New ${pos} pillar name...`}
                  className="px-2.5 py-1 bg-[var(--panel)] border border-[var(--panel-border)] text-xs text-white"
                />
                <input
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short description shown to scouts..."
                  className="flex-1 min-w-[200px] px-2.5 py-1 bg-[var(--panel)] border border-[var(--panel-border)] text-xs text-white"
                />
                <Button type="submit" size="xs">Add to {pos} library</Button>
              </form>
            )}

            {/* Table */}
            <div className="border border-[var(--panel-border)] divide-y divide-[var(--rule)]">
              <div className="px-3 py-2 bg-[#1A1A19] grid grid-cols-[90px_1fr_1fr_90px] font-mono text-[10px] uppercase text-[var(--text-dim)]">
                <span>TYPE</span>
                <span>PILLAR</span>
                <span>DESCRIPTION</span>
                <span className="text-right">WEIGHT %</span>
              </div>
              {cur.base.map((b, i) => (
                <div key={b.name} className="px-3 py-2 grid grid-cols-[90px_1fr_1fr_90px] items-center gap-2 text-xs">
                  <span className="font-mono text-[10px] uppercase text-[var(--text-dim)]">Base</span>
                  <span className="font-semibold text-white">{b.name}</span>
                  <span className="text-[var(--text-dim)] truncate">{b.description}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={b.weight}
                    onChange={(e) => updateWeight("base", i, Number(e.target.value))}
                    className="w-16 ml-auto px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-right font-mono text-white"
                  />
                </div>
              ))}
              {cur.position.map((p, i) => (
                <div key={`pos-${i}`} className="px-3 py-2 grid grid-cols-[90px_1fr_1fr_90px] items-center gap-2 text-xs">
                  <span className="font-mono text-[10px] uppercase text-[var(--text-dim)]">{pos} #{i + 1}</span>
                  <select
                    value={p.name}
                    onChange={(e) => updatePositionPillar(i, e.target.value)}
                    className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white"
                  >
                    {(library[pos] || []).map((opt) => (
                      <option key={opt.name} value={opt.name}>{opt.name}</option>
                    ))}
                  </select>
                  <span className="text-[var(--text-dim)] truncate">{p.description}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={p.weight}
                    onChange={(e) => updateWeight("position", i, Number(e.target.value))}
                    className="w-16 ml-auto px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-right font-mono text-white"
                  />
                </div>
              ))}
              <div className="px-3 py-2 grid grid-cols-[90px_1fr_1fr_90px] items-center gap-2 text-xs bg-[#0E0E0D]">
                <span className="font-mono text-[10px] uppercase text-[var(--text-dim)]">Mentality</span>
                <span className="text-white">Mentality</span>
                <select
                  value={cur.mentalityMode}
                  onChange={(e) =>
                    setConfigs((prev) => ({
                      ...prev,
                      [pos]: { ...prev[pos], mentalityMode: e.target.value as "comment" | "rated" },
                    }))
                  }
                  className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white w-fit"
                >
                  <option value="comment">Comment only (not rated)</option>
                  <option value="rated">Rated</option>
                </select>
                <span
                  className="text-right font-mono font-bold"
                  style={{ color: totalWeight === 100 ? "#6EE891" : "#D21F12" }}
                >
                  {totalWeight}%
                </span>
              </div>
            </div>
          </>
        )}

        {/* Mapping & review modal (31j) */}
        {mappingOpen && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="w-full max-w-lg border border-[var(--rule-strong)] bg-[#131312] p-5 space-y-4">
              <div className="font-display text-xl font-extrabold uppercase text-white">
                SAVE TEMPLATE v{version + 1}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                This change affects <b>{affectedReports} reports</b> on <b>{affectedPlayers} players</b>. Old reports keep their pillars and scores.
              </p>

              <div className="space-y-2 border-t border-b border-[var(--rule)] py-3">
                <div className="font-mono text-[10px] uppercase text-[var(--text-dim)]">
                  MAP CHANGED {pos} PILLARS (FOR REVIEW PREFILL)
                </div>
                {origConfigs[pos].position.map((oldP) => (
                  <div key={oldP.name} className="grid grid-cols-[1fr_20px_1fr] items-center gap-2 text-xs">
                    <span className="text-[var(--text-muted)] truncate">{oldP.name}</span>
                    <span className="text-center text-[var(--text-dim)]">→</span>
                    <select
                      value={mapping[oldP.name] || ""}
                      onChange={(e) => setMapping((m) => ({ ...m, [oldP.name]: e.target.value }))}
                      className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white"
                    >
                      <option value="">Not rated yet (no equivalent)</option>
                      {cur.position.map((np) => (
                        <option key={np.name} value={np.name}>{np.name}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="font-mono text-[10px] uppercase text-[var(--text-dim)]">ASK AUTHORS TO REVIEW</div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["active", "Active players only (12m)"],
                      ["all", "All reports"],
                      ["none", "None"],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setReviewScope(id)}
                      className={`px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                        reviewScope === id ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setMappingOpen(false)}>Cancel</Button>
                <Button size="sm" isLoading={saving} onClick={saveVersion}>Confirm &amp; Save</Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
