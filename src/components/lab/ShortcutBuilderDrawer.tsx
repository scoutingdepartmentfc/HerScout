"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { LAB_METRICS, LabPlayer, metricOf } from "./labData";
import { Question } from "./insightsQuestions";

const POS_CHIPS: { code: string; grupo: string }[] = [
  { code: "GK", grupo: "Porteros" },
  { code: "CB", grupo: "Centrales" },
  { code: "FB", grupo: "Laterales" },
  { code: "DM", grupo: "Medios" },
  { code: "CM", grupo: "Medios" },
  { code: "AM", grupo: "Mediapuntas" },
  { code: "W", grupo: "Extremos" },
  { code: "ST", grupo: "Delanteros" },
];

type RuleOp = "gte" | "lte" | "top" | "bottom";
interface MetricRule {
  id: string;
  key: string;
  op: RuleOp;
  val: number;
}

export function ShortcutBuilderDrawer({
  isOpen,
  onClose,
  initialQuestion,
  initialName,
  data,
  pcts,
  onPreview,
  onSave,
}: {
  isOpen: boolean;
  onClose: () => void;
  initialQuestion: Question;
  initialName?: string;
  data: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  onPreview: (q: Question) => void;
  onSave: (name: string, q: Question, pinToHub: boolean) => Promise<void>;
}) {
  const [selectedPos, setSelectedPos] = useState<string[]>([]);
  const [selectedLeagues, setSelectedLeagues] = useState<string[]>([]);
  const [leagueDrop, setLeagueDrop] = useState(false);
  const [levels, setLevels] = useState<string[]>([]);
  const [ageMin, setAgeMin] = useState<number>(16);
  const [ageMax, setAgeMax] = useState<number>(38);
  const [minMinutes, setMinMinutes] = useState<number>(900);
  const [rules, setRules] = useState<MetricRule[]>([{ id: "r1", key: "@ovr", op: "top", val: 20 }]);
  const [maxValueK, setMaxValueK] = useState<string>("");
  const [includeEst, setIncludeEst] = useState(true);
  const [contractMaxM, setContractMaxM] = useState<string>("");
  const [pinToHub, setPinToHub] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const q = initialQuestion;
    const posCodes = POS_CHIPS.filter((c) => (q.positions || []).includes(c.grupo)).map((c) => c.code);
    setSelectedPos(posCodes);
    setSelectedLeagues(q.compNames || []);
    setLevels(q.levels || []);
    setAgeMin(q.ageMin ?? 16);
    setAgeMax(q.ageMax ?? 38);
    setMinMinutes(q.minMinutes ?? 900);
    setRules([
      {
        id: "r1",
        key: q.metric || "@ovr",
        op: q.topPct != null ? "top" : q.scoreMin != null ? "gte" : "top",
        val: q.topPct ?? q.scoreMin ?? 20,
      },
    ]);
    setMaxValueK(q.maxValue != null ? String(Math.round(q.maxValue / 1000)) : "");
    setContractMaxM(q.contractMonths != null ? String(q.contractMonths) : "");
    setName(initialName || "");
  }, [isOpen, initialQuestion, initialName]);

  const leaguesList = useMemo(() => {
    const s = new Set<string>();
    for (const p of data) if (p.compName) s.add(p.compName);
    return Array.from(s).sort();
  }, [data]);

  const liveMatches = useMemo(() => {
    const grupos = new Set(POS_CHIPS.filter((c) => selectedPos.includes(c.code)).map((c) => c.grupo));
    const maxVal = maxValueK ? Number(maxValueK) * 1000 : null;
    const cMax = contractMaxM ? Number(contractMaxM) : null;
    const now = Date.now();
    return data.filter((p) => {
      if (grupos.size > 0 && !grupos.has(p.grupo)) return false;
      if (selectedLeagues.length > 0 && !selectedLeagues.includes(p.compName)) return false;
      if (levels.length > 0 && !levels.includes(p.compTier || "")) return false;
      if (p.age != null && (p.age < ageMin || p.age > ageMax)) return false;
      if (p.minutes < minMinutes) return false;
      if (maxVal != null) {
        const mv = p.marketValue ?? (includeEst ? (p as any).estimatedValue : null);
        if (mv == null || mv > maxVal) return false;
      }
      if (cMax != null) {
        if (!p.contractUntil) return false;
        const m = (new Date(p.contractUntil).getTime() - now) / (30.44 * 24 * 3600 * 1000);
        if (m < 0 || m > cMax) return false;
      }
      for (const r of rules) {
        const v = r.key === "@ovr" ? p.ovr : p.v[r.key];
        const pc = pcts.get(p.id)?.[r.key];
        if (r.op === "gte" && (v == null || v < r.val)) return false;
        if (r.op === "lte" && (v == null || v > r.val)) return false;
        if (r.op === "top" && (pc == null || pc < 100 - r.val)) return false;
        if (r.op === "bottom" && (pc == null || pc > r.val)) return false;
      }
      return true;
    });
  }, [data, pcts, selectedPos, selectedLeagues, levels, ageMin, ageMax, minMinutes, maxValueK, includeEst, contractMaxM, rules]);

  const suggestions = useMemo(() => {
    const ageTag = ageMax <= 21 ? "U21" : ageMax <= 23 ? "U23" : "";
    const posWord = selectedPos.length === 1 ? selectedPos[0] : selectedPos.includes("GK") ? "Keepers" : "Players";
    const lgWord = selectedLeagues.length === 1 ? selectedLeagues[0] : levels.includes("L1") ? "Top leagues" : "All leagues";
    const mName = metricOf(rules[0]?.key || "@ovr").short.replace(" /90", "");
    const primary = [ageTag, posWord, "·", lgWord].filter(Boolean).join(" ");
    return {
      primary,
      alts: [
        [ageTag, posWord, "·", mName].filter(Boolean).join(" "),
        maxValueK ? `Value ${posWord} ≤ €${maxValueK}k` : `${mName} · ${levels.join("-") || "All"}`,
      ],
    };
  }, [ageMax, selectedPos, selectedLeagues, levels, rules, maxValueK]);

  const toQuestion = (): Question => {
    const grupos = Array.from(new Set(POS_CHIPS.filter((c) => selectedPos.includes(c.code)).map((c) => c.grupo)));
    const first = rules[0] || { key: "@ovr", op: "top", val: 20 };
    return {
      metric: first.key,
      positions: grupos.length ? grupos : undefined,
      compNames: selectedLeagues.length ? selectedLeagues : undefined,
      levels: levels.length ? levels : undefined,
      ageMin: ageMin > 16 ? ageMin : undefined,
      ageMax: ageMax < 38 ? ageMax : undefined,
      minMinutes,
      topPct: first.op === "top" ? first.val : undefined,
      scoreMin: first.op === "gte" ? first.val : undefined,
      maxValue: maxValueK ? Number(maxValueK) * 1000 : undefined,
      contractMonths: contractMaxM ? Number(contractMaxM) : undefined,
    };
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end" onClick={onClose}>
      <div
        className="w-full max-w-[440px] bg-[#131312] border-l border-[var(--rule-strong)] h-full overflow-y-auto p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[var(--rule)] pb-3">
          <div>
            <div className="font-display text-2xl font-extrabold uppercase text-white">NEW SHORTCUT</div>
            <div className="font-mono text-[10px] text-[var(--text-muted)]">Pick filters. No question to type.</div>
          </div>
          <button type="button" onClick={onClose} className="font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer">
            ESC ×
          </button>
        </div>

        {/* Position chips */}
        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">POSITION</div>
          <div className="flex flex-wrap gap-1">
            {POS_CHIPS.map((c) => {
              const on = selectedPos.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => setSelectedPos((prev) => (on ? prev.filter((x) => x !== c.code) : [...prev, c.code]))}
                  className={`px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    on ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {c.code}
                </button>
              );
            })}
          </div>
        </div>

        {/* Leagues + Level */}
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <div className="space-y-1 relative">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">LEAGUES</div>
            <button
              type="button"
              onClick={() => setLeagueDrop((v) => !v)}
              className="w-full px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-left font-mono text-[10.5px] text-white truncate cursor-pointer"
            >
              {selectedLeagues.length ? selectedLeagues.join(", ") : "Any league ▾"}
            </button>
            {leagueDrop && (
              <div className="absolute z-20 mt-1 w-full max-h-44 overflow-y-auto bg-[#0C0C0C] border border-[var(--rule-strong)] p-1">
                {leaguesList.map((l) => {
                  const on = selectedLeagues.includes(l);
                  return (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setSelectedLeagues((prev) => (on ? prev.filter((x) => x !== l) : [...prev, l]))}
                      className={`w-full text-left px-2 py-1 text-[11px] flex justify-between ${on ? "text-white font-bold" : "text-[var(--text-muted)]"}`}
                    >
                      <span className="truncate">{l}</span>
                      <span>{on ? "✓" : ""}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">LEVEL</div>
            <div className="flex gap-1">
              {["L1", "L2", "L3", "L4", "L5"].map((lv) => {
                const on = levels.includes(lv);
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevels((prev) => (on ? prev.filter((x) => x !== lv) : [...prev, lv]))}
                    className={`px-2 py-1.5 border font-mono text-[10px] cursor-pointer ${
                      on ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                    }`}
                  >
                    {lv}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Age & Minutes */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
              <span>AGE</span>
              <span className="text-white">{ageMin} – {ageMax}</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <input type="number" min={15} max={42} value={ageMin} onChange={(e) => setAgeMin(Number(e.target.value) || 15)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white" />
              <input type="number" min={15} max={42} value={ageMax} onChange={(e) => setAgeMax(Number(e.target.value) || 38)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white" />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
              <span>MINUTES</span>
              <span className="text-white">≥ {minMinutes}&apos;</span>
            </div>
            <input type="range" min={0} max={2500} step={90} value={minMinutes} onChange={(e) => setMinMinutes(Number(e.target.value))} className="w-full accent-white" />
          </div>
        </div>

        {/* Metric Rules */}
        <div className="space-y-2">
          <div className="flex justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
            <span>METRIC RULES</span>
            <span>ALL MUST MATCH</span>
          </div>
          {rules.map((r, idx) => (
            <div key={r.id} className="grid grid-cols-[1fr_72px_74px_24px] gap-1.5 items-center">
              <select
                value={r.key}
                onChange={(e) => setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
                className="px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11px] text-white"
              >
                <option value="@ovr">Score · League</option>
                {LAB_METRICS.slice(0, 80).map((m) => (
                  <option key={m.key} value={m.key}>{m.short}</option>
                ))}
              </select>
              <select
                value={r.op}
                onChange={(e) => setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, op: e.target.value as RuleOp } : x)))}
                className="px-1.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[10.5px] text-white"
              >
                <option value="gte">≥</option>
                <option value="lte">≤</option>
                <option value="top">Top %</option>
                <option value="bottom">Bot %</option>
              </select>
              <input
                type="number"
                step="0.01"
                value={r.val}
                onChange={(e) => setRules((prev) => prev.map((x, i) => (i === idx ? { ...x, val: Number(e.target.value) } : x)))}
                className="px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
              />
              <button
                type="button"
                disabled={rules.length <= 1}
                onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}
                className="text-[var(--text-dim)] hover:text-[#D21F12] disabled:opacity-20"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setRules((prev) => [...prev, { id: `r_${Date.now()}`, key: LAB_METRICS[0]?.key || "@ovr", op: "gte", val: 0.1 }])}
            className="px-2.5 py-1 border border-[var(--panel-border)] font-mono text-[9.5px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
          >
            + ADD METRIC RULE
          </button>
        </div>

        {/* Market value & Contract */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">MARKET VALUE ≤ €K</div>
            <input
              type="number"
              placeholder="Any"
              value={maxValueK}
              onChange={(e) => setMaxValueK(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white"
            />
            <label className="flex items-center gap-1.5 font-mono text-[9px] text-[var(--text-muted)]">
              <input type="checkbox" checked={includeEst} onChange={(e) => setIncludeEst(e.target.checked)} className="accent-white" />
              incl. est.
            </label>
          </div>
          <div className="space-y-1">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">CONTRACT</div>
            <select
              value={contractMaxM}
              onChange={(e) => setContractMaxM(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] text-xs text-white"
            >
              <option value="">Any</option>
              <option value="6">≤ 6 months</option>
              <option value="12">≤ 12 months</option>
              <option value="24">≤ 24 months</option>
            </select>
          </div>
        </div>

        {/* Live Match Count */}
        <div className="border border-[var(--rule-strong)] bg-[#0C0C0C] p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="font-score text-[28px] font-bold text-white leading-none tabular-nums">{liveMatches.length}</span>
            <span className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">PLAYERS MATCH · LIVE</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex -space-x-1.5">
              {liveMatches.slice(0, 3).map((p) => (
                <div key={p.id} className="w-6 h-6 rounded-full overflow-hidden border border-[#0C0C0C] bg-[#1B1B1A]">
                  {p.photoUrl && <img src={p.photoUrl} alt="" className="w-full h-full object-cover object-top mono-photo" />}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onPreview(toQuestion());
                onClose();
              }}
              className="font-mono text-[10px] uppercase text-white underline cursor-pointer"
            >
              PREVIEW →
            </button>
          </div>
        </div>

        {/* Name + Suggested Alternatives */}
        <div className="space-y-1.5">
          <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">NAME</div>
          <input
            value={name || suggestions.primary}
            onChange={(e) => setName(e.target.value)}
            placeholder={suggestions.primary}
            className="w-full px-3 py-2 bg-[#0C0C0C] border border-[var(--paper)] text-[13px] font-bold text-white outline-none"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {suggestions.alts.map((alt) => (
              <button
                key={alt}
                type="button"
                onClick={() => setName(alt)}
                className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-[9px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                {alt}
              </button>
            ))}
          </div>
        </div>

        {/* Pin + Save */}
        <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 font-mono text-[10px] uppercase text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={pinToHub} onChange={(e) => setPinToHub(e.target.checked)} className="accent-white" />
            PIN TO THE HUB
          </label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)] cursor-pointer">
              CANCEL
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave((name || suggestions.primary).trim(), toQuestion(), pinToHub);
                  onClose();
                } finally {
                  setSaving(false);
                }
              }}
              className="px-4 py-1.5 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              {saving ? "SAVING..." : "SAVE SHORTCUT"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
