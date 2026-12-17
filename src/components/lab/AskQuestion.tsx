"use client";

// v3.9 §5: Insights · Ask a question. Replaces "Build your own question" in the bottom panel of Insights.
// The text is the source of truth: pills, summary and the question are derived from it, and editing a pill
// rewrites the words in the text box.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCw, Search, X } from "lucide-react";
import { Dropdown, Segmented, mono } from "./controls";
import type { LabPlayer } from "./labData";
import { Question, Shortcut, answer } from "./insightsQuestions";
import {
  KEYWORDS,
  KEYWORD_GROUPS,
  Keyword,
  Match,
  SINGLE_SLOTS,
  Slot,
  addKeyword,
  buildDictionary,
  complete,
  draftToQuestion,
  dynamicKeywords,
  effective,
  fragmentAt,
  parse,
  questionToText,
  removeMatches,
  replaceMatch,
  summary,
  toDraft,
  isContractKeyword,
} from "./askKeywords";

type GroupBy = "none" | "league" | "country" | "club";

interface HistoryItem {
  text: string;
  count: number;
  at: string;
}

const HISTORY_MAX = 50;
const HISTORY_STORE = "herscout:ask-history";

/** Questions asked, per user (user_view_prefs 'app'.ask_history, cached in localStorage), newest first. */
function useAskHistory(): [HistoryItem[], (items: HistoryItem[]) => void] {
  const [items, setItems] = useState<HistoryItem[]>([]);
  useEffect(() => {
    try {
      const local = JSON.parse(localStorage.getItem(HISTORY_STORE) || "null");
      if (Array.isArray(local)) setItems(local);
    } catch {}
    fetch("/api/user/prefs?key=ask_history")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!Array.isArray(j?.value?.items)) return;
        setItems(j.value.items);
        try {
          localStorage.setItem(HISTORY_STORE, JSON.stringify(j.value.items));
        } catch {}
      })
      .catch(() => {});
  }, []);
  const save = useCallback((next: HistoryItem[]) => {
    const capped = next.slice(0, HISTORY_MAX);
    setItems(capped);
    try {
      localStorage.setItem(HISTORY_STORE, JSON.stringify(capped));
    } catch {}
    fetch("/api/user/prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "ask_history", value: { items: capped } }),
    }).catch(() => {});
  }, []);
  return [items, save];
}

function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const h = ms / 36e5;
  if (h < 1) return `${Math.max(1, Math.round(ms / 6e4))} m`;
  if (h < 24) return `${Math.round(h)} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} d`;
  return `${Math.floor(d / 7)} w`;
}

const PILLS: { slot: Slot; label: string }[] = [
  { slot: "age", label: "Age" },
  { slot: "position", label: "Position" },
  { slot: "standsOut", label: "Stands out in" },
  { slot: "howGood", label: "How good" },
  { slot: "where", label: "Where" },
  { slot: "market", label: "Market" },
  { slot: "nationality", label: "Nationality" },
];
const MORE: { slot: Slot; label: string; options: string[] }[] = [
  { slot: "foot", label: "Foot", options: ["left", "right"] },
  { slot: "minutes", label: "Minutes", options: ["450+ minutes", "900+ minutes", "1350+ minutes"] },
];

const norm1 = (s: string) => s.trim().toLowerCase();

export function AskQuestion({
  data,
  pcts,
  rise,
  loading,
  editing,
  groupBy,
  onGroupBy,
  onRun,
  onSave,
  onDelete,
}: {
  data: LabPlayer[];
  pcts: Map<string, Record<string, number | null>>;
  rise: Map<string, number>;
  loading: boolean;
  /** shortcut being edited (⋯ › Edit question) */
  editing: Shortcut | null;
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  onRun: (q: Question) => void;
  onSave: (name: string, q: Question) => void;
  onDelete?: () => void;
}) {
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [sel, setSel] = useState(0);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [history, setHistory] = useAskHistory();
  const inputRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // Editing a shortcut: its words (or best-effort words for shortcuts made before §5)
  useEffect(() => {
    if (!editing) return;
    setText(editing.question.text ?? questionToText(editing.question));
    setName(editing.name);
    setNaming(true);
  }, [editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Names from the data are keywords too
  const names = useMemo(() => {
    const count = (f: (p: LabPlayer) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const p of data) {
        const v = f(p);
        if (v && v !== "—") m.set(v, (m.get(v) || 0) + 1);
      }
      return Array.from(m.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);
    };
    return {
      leagues: count((p) => p.compName),
      countries: count((p) => p.compCountry),
      clubs: count((p) => p.teamName),
      nationalities: count((p) => p.country),
    };
  }, [data]);
  const dict = useMemo(() => buildDictionary(dynamicKeywords(names)), [names]);

  const matches = useMemo(() => parse(text, dict), [text, dict]);
  const eff = useMemo(() => effective(matches), [matches]);
  const draft = useMemo(() => toDraft(matches), [matches]);
  const baseQuestion = useMemo(() => {
    // Keep what an older shortcut had that keywords cannot say (metric, top %, club tiers…)
    if (!editing) return {};
    const { metric, topPct, peers, clubTiers, likeTier, rise: r } = editing.question;
    return editing.question.text != null ? {} : { metric, topPct, peers, clubTiers, likeTier, rise: r };
  }, [editing]);
  const question: Question = useMemo(() => {
    const q = draftToQuestion(draft, text.trim());
    const extra = Object.fromEntries(Object.entries(baseQuestion).filter(([, v]) => v != null));
    return { ...q, ...extra, metric: draft.standsOut.length ? q.metric : (extra.metric as string) || q.metric };
  }, [draft, text, baseQuestion]);
  const count = useMemo(() => (loading || !matches.length ? null : answer(question, data, pcts, rise).players.length), [question, data, pcts, rise, loading, matches.length]);

  const frag = focused ? fragmentAt(text, caret, matches) : null;
  const suggestions = useMemo(() => (frag ? complete(frag.text, dict) : []), [frag?.text, dict]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSel(0), [frag?.text]);

  const setTextAndCaret = (t: string, c = t.length) => {
    setText(t);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(c, c);
      setCaret(c);
      syncScroll();
    });
  };
  const syncScroll = () => {
    if (overlayRef.current && inputRef.current) overlayRef.current.style.transform = `translateX(${-inputRef.current.scrollLeft}px)`;
  };

  const pick = (kw: Keyword) => {
    if (!frag) return;
    const before = text.slice(0, frag.start);
    const after = text.slice(caret);
    const t = `${before}${kw.label}${after.startsWith(" ") || after.startsWith(",") ? "" : " "}${after}`;
    setTextAndCaret(t, before.length + kw.label.length + 1);
  };

  const slotMatches = (slot: Slot) =>
    slot === "market" ? eff.filter((m) => m.kw.slot === "market") : eff.filter((m) => m.kw.slot === slot);

  /** Pill option clicked: one-value slots replace, the others toggle. */
  const choose = (slot: Slot, kw: Keyword) => {
    const ms = slotMatches(slot);
    const same = matches.filter((m) => m.kw.id === kw.id);
    if (same.length && !SINGLE_SLOTS.has(slot)) return setTextAndCaret(removeMatches(text, same));
    const contractKw = isContractKeyword(kw);
    const replaceable = SINGLE_SLOTS.has(slot) ? ms[0] : contractKw ? ms.find((m) => isContractKeyword(m.kw)) : undefined;
    if (replaceable) return setTextAndCaret(replaceMatch(text, replaceable, kw));
    setTextAndCaret(addKeyword(text, kw));
  };
  const clearSlot = (slot: Slot) => setTextAndCaret(removeMatches(text, matches.filter((m) => m.kw.slot === slot)));

  const record = (t: string, n: number | null) => {
    const clean = t.trim();
    if (!clean) return;
    setHistory([{ text: clean, count: n ?? 0, at: new Date().toISOString() }, ...history.filter((h) => norm1(h.text) !== norm1(clean))]);
  };
  const run = () => {
    if (!matches.length) return;
    record(text, count);
    onRun(question);
  };
  const runText = (t: string) => {
    setText(t);
    const q = draftToQuestion(toDraft(parse(t, dict)), t);
    record(t, loading ? null : answer(q, data, pcts, rise).players.length);
    onRun(q);
  };

  const optionsFor = (slot: Slot, search: string): Keyword[] => {
    const fixed = KEYWORDS.filter((k) => k.slot === slot && (k.listed || slot === "position"));
    if (slot !== "where" && slot !== "nationality") return fixed;
    const s = norm1(search);
    const dyn = dict.keywords.filter((k) => k.slot === slot && k.id.includes(":") && (!s || norm1(k.value).includes(s)));
    return [...(slot === "where" && !s ? fixed : fixed.filter((k) => !s || norm1(k.label).includes(s))), ...dyn.slice(0, 40)];
  };

  const empty = !text.trim();
  const keywordChips = (groupId: string): Keyword[] => {
    const g = KEYWORD_GROUPS.find((x) => x.id === groupId)!;
    const fixed = KEYWORDS.filter((k) => k.listed && g.slots.includes(k.slot));
    if (groupId !== "where") return fixed;
    const dyn = dict.keywords.filter((k) => k.slot === "where" && k.id.includes(":"));
    const top = (prefix: string, n: number) => names[prefix === "country" ? "countries" : "leagues"].slice(0, n).map((v) => dyn.find((k) => k.id === `${prefix}:${v}`)).filter(Boolean) as Keyword[];
    return [...fixed, ...top("country", 2), ...top("league", 2)];
  };

  return (
    <div className="space-y-4 border-t border-[var(--rule)] px-5 py-5">
      {/* Recent + All history */}
      {history.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${mono} w-16 shrink-0 text-[11px] text-[var(--text-dim)]`}>Recent</span>
          {history.slice(0, 4).map((h, i) => (
            <button
              key={`${h.text}-${h.at}`}
              type="button"
              onClick={() => runText(h.text)}
              title={`${h.count} players · run it again`}
              className={`flex h-9 max-w-[340px] items-center gap-2 border px-3 text-[13.5px] ${i === 0 ? "border-[var(--text-muted)] text-[var(--text)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
            >
              {i === 0 && <RotateCw className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{i === 0 ? `Last: ${h.text}` : h.text}</span>
              <span className={`${mono} shrink-0 text-[10px] text-[var(--text-dim)]`}>{ago(h.at)}</span>
            </button>
          ))}
          <span className="ml-auto">
            <Dropdown value={<span className={`${mono} text-[11px]`}>All history</span>} pill={false} width={420} align="right">
              {(close) => (
                <div className="max-h-[360px] overflow-y-auto">
                  {history.map((h) => (
                    <div key={`${h.text}-${h.at}`} className="group flex items-center gap-2 px-1 hover:bg-[var(--hi)]">
                      <button
                        type="button"
                        onClick={() => {
                          runText(h.text);
                          close();
                        }}
                        className="min-w-0 flex-1 py-1.5 text-left text-[13.5px] text-[var(--text-muted)] hover:text-[var(--text)]"
                      >
                        <span className="block truncate">{h.text}</span>
                        <span className={`${mono} text-[10px] text-[var(--text-dim)]`}>
                          {h.count} players · {ago(h.at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistory(history.filter((x) => x !== h))}
                        className="p-1 text-[var(--text-dim)] opacity-0 hover:text-[var(--text)] group-hover:opacity-100"
                        aria-label="Delete from history"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      close();
                    }}
                    className={`${mono} mt-1 w-full border-t border-[var(--rule)] px-1 pt-2 text-left text-[11px] text-[var(--alert)]`}
                  >
                    Clear all
                  </button>
                </div>
              )}
            </Dropdown>
          </span>
        </div>
      )}

      {/* Text box: recognised keywords underlined (overlay behind a transparent input) */}
      <div className="relative">
        <div className="relative flex h-14 items-center overflow-hidden border border-[var(--rule-strong)] bg-black/30 pl-11 pr-4 focus-within:border-[var(--text-muted)]">
          <Search className="pointer-events-none absolute left-4 h-4 w-4 text-[var(--text-muted)]" />
          <div className="pointer-events-none absolute inset-y-0 left-11 right-4 flex items-center overflow-hidden">
            <div ref={overlayRef} className="whitespace-pre text-[19px]">
              {(() => {
                const out: React.ReactNode[] = [];
                let at = 0;
                matches.forEach((m, i) => {
                  if (m.start > at) out.push(<span key={`t${i}`} className="text-[var(--text-muted)]">{text.slice(at, m.start)}</span>);
                  out.push(
                    <span key={`m${i}`} className="text-[var(--text)] underline decoration-[var(--text-muted)] decoration-1 underline-offset-[7px]">
                      {text.slice(m.start, m.end)}
                    </span>
                  );
                  at = m.end;
                });
                if (at < text.length) out.push(<span key="tail" className="text-[var(--text-muted)]">{text.slice(at)}</span>);
                return out;
              })()}
            </div>
          </div>
          <input
            ref={inputRef}
            value={text}
            placeholder="e.g. young midfielders who score a lot, in top leagues, contract ending"
            onChange={(e) => {
              setText(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
              requestAnimationFrame(syncScroll);
            }}
            onSelect={(e) => setCaret((e.target as HTMLInputElement).selectionStart ?? 0)}
            onScroll={syncScroll}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (suggestions.length) {
                if (e.key === "ArrowDown") return e.preventDefault(), setSel((s) => (s + 1) % suggestions.length);
                if (e.key === "ArrowUp") return e.preventDefault(), setSel((s) => (s - 1 + suggestions.length) % suggestions.length);
                if (e.key === "Tab" || (e.key === "Enter" && frag)) return e.preventDefault(), pick(suggestions[sel]);
                if (e.key === "Escape") return setFocused(false);
              }
              if (e.key === "Enter") run();
            }}
            spellCheck={false}
            className="relative h-full w-full bg-transparent text-[19px] text-transparent caret-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
            aria-label="Ask a question"
          />
          {!empty && (
            <button type="button" onClick={() => setTextAndCaret("")} className="relative ml-2 text-[var(--text-dim)] hover:text-[var(--text)]" aria-label="Clear">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {suggestions.length > 0 && (
          <div className="absolute left-11 top-[calc(100%+4px)] z-50 w-[380px] max-w-[calc(100vw-48px)] border border-[var(--rule-strong)] bg-[var(--panel)] py-1 shadow-2xl">
            <div className={`${mono} px-3 py-1.5 text-[10.5px] text-[var(--text-dim)]`}>Keywords</div>
            {suggestions.map((kw, i) => (
              <button
                key={kw.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setSel(i)}
                onClick={() => pick(kw)}
                className={`block w-full px-3 py-2 text-left ${i === sel ? "bg-[var(--hi)]" : ""}`}
              >
                <span className="block text-[15px] font-semibold text-[var(--text)]">{kw.label}</span>
                <span className="block font-mono text-[12px] text-[var(--text-muted)]">{kw.meaning}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {!empty && (
        <>
          {/* Sponda understood */}
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${mono} w-24 shrink-0 text-[10.5px] leading-tight text-[var(--text-dim)]`}>Sponda understood</span>
            {PILLS.map(({ slot, label }) => (
              <SlotPill key={slot} slot={slot} label={label} active={slotMatches(slot)} options={(s) => optionsFor(slot, s)} searchable={slot === "where" || slot === "nationality"} onChoose={(kw) => choose(slot, kw)} onClear={() => clearSlot(slot)} />
            ))}
            {MORE.filter((m) => slotMatches(m.slot).length).map((m) => (
              <SlotPill
                key={m.slot}
                slot={m.slot}
                label={m.label}
                active={slotMatches(m.slot)}
                options={() => m.options.map((o) => parse(o, dict)[0]?.kw || dict.keywords.find((k) => k.id === o)!).filter(Boolean) as Keyword[]}
                onChoose={(kw) => choose(m.slot, kw)}
                onClear={() => clearSlot(m.slot)}
              />
            ))}
            <Dropdown value="+ More" pill width={260}>
              {(close) => (
                <div>
                  {MORE.map((m) => (
                    <div key={m.slot} className="py-1">
                      <div className={`${mono} px-2 py-1 text-[10.5px] text-[var(--text-dim)]`}>{m.label}</div>
                      {m.options.map((o) => {
                        const kw = m.slot === "foot" ? dict.byId.get(o) : parse(o, dict)[0]?.kw;
                        if (!kw) return null;
                        return (
                          <button
                            key={o}
                            type="button"
                            onClick={() => {
                              choose(m.slot, kw);
                              close();
                            }}
                            className="block w-full px-2 py-1.5 text-left text-[13.5px] text-[var(--text-muted)] hover:bg-[var(--hi)] hover:text-[var(--text)]"
                          >
                            {kw.label} <span className="text-[11px] text-[var(--text-dim)]">· {kw.meaning}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </Dropdown>
          </div>

          {/* Plain-words summary + actions */}
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-[15px] font-semibold text-[var(--text)]">
              {matches.length ? summary(draft) : <span className="font-normal text-[var(--text-muted)]">No keyword recognised yet: pick one from the list below.</span>}
              {count != null && <span className="ml-2 font-normal text-[var(--text-muted)]">→ {count} players</span>}
            </p>
            <span className="flex items-center gap-2">
              <span className={`${mono} text-[11px] text-[var(--text-muted)]`}>Group by</span>
              <Segmented
                value={groupBy}
                options={[
                  { id: "none", label: "None" },
                  { id: "league", label: "League" },
                  { id: "country", label: "Country" },
                  { id: "club", label: "Club" },
                ]}
                onChange={onGroupBy}
              />
            </span>
            <button type="button" disabled={!matches.length} onClick={run} className={`${mono} h-10 bg-[var(--paper)] px-5 text-[11.5px] font-bold text-[var(--ink)] disabled:opacity-40`}>
              Show players
            </button>
            {naming ? (
              <span className="flex items-center gap-2">
                <input
                  autoFocus={!editing}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && name.trim() && matches.length && onSave(name.trim(), question)}
                  placeholder="Shortcut name"
                  maxLength={80}
                  className="h-10 w-56 border border-[var(--rule-strong)] bg-black/30 px-3 text-[14px] outline-none focus:border-[var(--text-muted)]"
                />
                <button type="button" disabled={!name.trim() || !matches.length} onClick={() => onSave(name.trim(), question)} className={`${mono} h-10 border border-[var(--rule-strong)] px-4 text-[11.5px] disabled:opacity-40`}>
                  {editing ? "Save changes" : "Save"}
                </button>
                {!editing && (
                  <button type="button" onClick={() => setNaming(false)} className={`${mono} h-10 px-2 text-[11px] text-[var(--text-muted)]`}>
                    Cancel
                  </button>
                )}
              </span>
            ) : (
              <button
                type="button"
                disabled={!matches.length}
                onClick={() => {
                  const t = text.trim();
                  setName(t ? (t[0].toUpperCase() + t.slice(1)).slice(0, 80) : "");
                  setNaming(true);
                }}
                className={`${mono} h-10 border border-[var(--rule-strong)] px-4 text-[11.5px] disabled:opacity-40`}
              >
                Save as shortcut
              </button>
            )}
            {onDelete && (
              <button type="button" onClick={onDelete} className={`${mono} h-10 px-3 text-[11.5px] text-[var(--alert)]`}>
                Delete shortcut
              </button>
            )}
          </div>
          {editing && Object.values(baseQuestion).some((v) => v != null && v !== "@ovr") && (
            <p className="text-[12px] text-[var(--text-dim)]">This shortcut was made before keywords: its ranking, top % and club tiers are kept.</p>
          )}
        </>
      )}

      {/* Keywords you can use */}
      <div className="border-t border-[var(--rule)] pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className={`${mono} text-[11.5px] text-[var(--text)]`}>Keywords you can use</span>
          <span className={`${mono} text-[10.5px] text-[var(--text-dim)]`}>Click one to add it · English or Spanish</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-6">
          {KEYWORD_GROUPS.map((g) => (
            <div key={g.id}>
              <div className={`${mono} mb-2 text-[10.5px] text-[var(--text-dim)]`}>{g.label}</div>
              <div className="flex flex-col items-start gap-1.5">
                {keywordChips(g.id).map((kw) => {
                  const used = eff.some((m) => m.kw.id === kw.id);
                  return (
                    <button
                      key={kw.id}
                      type="button"
                      onClick={() => setTextAndCaret(addKeyword(text, kw))}
                      title={kw.meaning}
                      className={`border px-3 py-1.5 text-left text-[13.5px] transition-colors ${used ? "border-[var(--text-muted)] text-[var(--text)]" : "border-[var(--rule-strong)] text-[var(--text-muted)] hover:text-[var(--text)]"}`}
                    >
                      {kw.label}
                      {kw.slot === "age" || kw.id === "top_leagues" || kw.id === "cheap" ? <span className="text-[var(--text-dim)]"> · {kw.value}</span> : null}
                    </button>
                  );
                })}
                {g.id === "where" && (
                  <button type="button" onClick={() => inputRef.current?.focus()} className="border border-dashed border-[var(--rule-strong)] px-3 py-1.5 text-[13.5px] text-[var(--text-dim)] hover:text-[var(--text)]" title="Type a club, league or country name">
                    any club …
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SlotPill({
  slot,
  label,
  active,
  options,
  searchable,
  onChoose,
  onClear,
}: {
  slot: Slot;
  label: string;
  active: Match[];
  options: (search: string) => Keyword[];
  searchable?: boolean;
  onChoose: (kw: Keyword) => void;
  onClear: () => void;
}) {
  const [search, setSearch] = useState("");
  const on = active.length > 0;
  const value = on ? Array.from(new Set(active.map((m) => m.kw.value))).join(", ") : "Any";
  const ids = new Set(active.map((m) => m.kw.id));
  const many = !SINGLE_SLOTS.has(slot) && slot !== "market";
  return (
    <span className={on ? "" : "[&>div>button]:border-dashed"}>
      <Dropdown
        label={label}
        value={<span className={on ? "text-[var(--text)]" : "text-[var(--text-muted)]"}>{value}</span>}
        active={on}
        onClear={on ? onClear : undefined}
        width={280}
      >
        {(close) => (
          <div>
            {searchable && (
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search…"
                className="mb-2 h-8 w-full border border-[var(--rule-strong)] bg-black/30 px-2 text-[13px] outline-none"
              />
            )}
            <div className="max-h-[300px] overflow-y-auto">
              {options(search).map((kw) => (
                <button
                  key={kw.id}
                  type="button"
                  onClick={() => {
                    onChoose(kw);
                    if (!many) close();
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-[13.5px] hover:bg-[var(--hi)] ${ids.has(kw.id) ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}
                >
                  <span>
                    {ids.has(kw.id) ? "✓ " : ""}
                    {kw.value}
                  </span>
                  <span className="truncate text-[11px] text-[var(--text-dim)]">{kw.meaning}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </Dropdown>
    </span>
  );
}
