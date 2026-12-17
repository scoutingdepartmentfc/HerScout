"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { ago } from "@/lib/hub/logic";
import { Dropdown, hubStyles as s, Tile, TileBody, useHub, useFeedRefresh, useTileData } from "./HubContext";

/** News (SPEC_HUB §5 tile, §6 expanded view 12b). Titles and short summaries only; the article opens at the source. */

interface NewsItem {
  id: string;
  url: string;
  source: { id: string; name: string };
  lang: string;
  langTag: string | null;
  title: string;
  summary: string | null;
  original: { title: string; summary: string | null } | null;
  imageUrl: string | null;
  publishedAt: string;
  topic: string;
  saved: boolean;
  players: { id: string; name: string; photoUrl: string | null; watched: boolean }[];
}
interface NewsSourceRow {
  id: string;
  name: string;
  language: string;
  kind: string;
  on: boolean;
  enabled: boolean;
  own: boolean;
  lastError: string | null;
}
interface NewsData {
  items: NewsItem[];
  counts: Record<string, number>;
  leagues: { id: string; count: number }[];
  sources: NewsSourceRow[];
  keepLanguages: string[];
  newToday: number;
}
interface NewsPrefs {
  tileLeague?: string | null;
  league?: string[] | null;
  teams?: { id: string; name: string }[];
  topic?: string;
  period?: string;
  watchOnly?: boolean;
  womenOnly?: boolean;
}

const TOPICS: [string, string][] = [
  ["all", "All"],
  ["watchlists", "My watchlists"],
  ["transfers", "Transfers"],
  ["contracts", "Contracts"],
  ["injuries", "Injuries"],
  ["national", "National teams"],
];
const TOPIC_LABEL: Record<string, string> = { transfers: "Transfers", contracts: "Contracts", injuries: "Injuries", national: "National teams", other: "" };
const PERIODS: [string, string][] = [
  ["today", "Today"],
  ["3d", "Last 3 days"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
];

function useNewsPrefs() {
  const { call, scoutId } = useHub();
  const [prefs, setPrefsState] = useState<NewsPrefs | null>(null);
  useEffect(() => {
    let alive = true;
    call<{ prefs: NewsPrefs }>("/api/hub/prefs?view=hub.news")
      .then((j) => alive && setPrefsState(j.prefs || {}))
      .catch(() => alive && setPrefsState({}));
    return () => {
      alive = false;
    };
  }, [call, scoutId]);
  const save = useCallback(
    (patch: Partial<NewsPrefs>) => {
      setPrefsState((p) => ({ ...(p || {}), ...patch }));
      call("/api/hub/prefs", { method: "PUT", body: { view: "hub.news", patch } }).catch(() => {});
    },
    [call],
  );
  return { prefs, save };
}

function SourcePill({ it, onImage }: { it: NewsItem; onImage?: boolean }) {
  return (
    <span className={`${s.pill} ${onImage ? s.pillO : ""}`}>
      {it.source.name}
      {it.langTag && ` · ${it.langTag}`}
    </span>
  );
}

function PlayerChip({ p }: { p: NewsItem["players"][number] }) {
  return (
    <Link href={`/players/${encodeURIComponent(p.id)}`} className={s.ptag} title={p.watched ? "In your watchlists" : undefined}>
      {p.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.photoUrl} alt="" className={`${s.av} rounded-full object-cover grayscale`} />
      ) : (
        <span className={`${s.av} rounded-full bg-[#2E2E2C]`} aria-hidden />
      )}
      {p.name}
    </Link>
  );
}

// ───────────────────────────── Tile ─────────────────────────────

export function NewsTile() {
  const { ctx } = useHub();
  const { prefs, save } = useNewsPrefs();
  const [open, setOpen] = useState(false);
  const league = prefs?.tileLeague || null;
  const reload = useFeedRefresh("news");
  const { data, loading, error } = useTileData<NewsData>("/api/hub/news", { period: "3d", limit: "5", league }, { skip: prefs === null, reload });
  const items = data?.items || [];
  const [i, setI] = useState(0);
  const paused = useRef(false);
  useEffect(() => setI(0), [items.length, league]);
  useEffect(() => {
    if (items.length < 2) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const t = setInterval(() => !paused.current && setI((x) => (x + 1) % items.length), 8000);
    return () => clearInterval(t);
  }, [items.length]);
  const it = items[i];
  const leagueName = league ? ctx?.leagues.find((l) => l.id === league)?.code || "League" : "My leagues";

  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col [&>section]:flex-1" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}>
        <Tile
          k="news"
          title="News"
          small={data ? `${data.newToday} new today` : undefined}
          href="/hub"
          tall
          onExpand={() => setOpen(true)}
          image={
            <>
              {items.map((x, n) => (
                <div key={x.id} className={s.bgi} style={{ backgroundImage: x.imageUrl ? `url("${x.imageUrl}")` : undefined, opacity: n === i ? 1 : 0 }} aria-hidden />
              ))}
              <div className={s.shade} aria-hidden />
            </>
          }
          chip={
            <Dropdown label={leagueName} className={s.chip}>
              {(close) => (
                <>
                  <button type="button" className={s.menuItem} onClick={() => (save({ tileLeague: null }), close())}>
                    My leagues {!league && <span aria-hidden>✓</span>}
                  </button>
                  {(ctx?.leagues || []).map((l) => (
                    <button key={l.id} type="button" className={s.menuItem} onClick={() => (save({ tileLeague: l.id }), close())}>
                      <span className="truncate">{l.name}</span> {league === l.id && <span aria-hidden>✓</span>}
                    </button>
                  ))}
                </>
              )}
            </Dropdown>
          }
          dots={{ n: items.length, i, onSelect: setI }}
        >
          <TileBody loading={loading && !data} error={error} empty={data && !items.length ? "No news in your leagues in the last 3 days" : null}>
            {it && (
              <>
                <a href={it.url} target="_blank" rel="noopener noreferrer" className={s.hl}>
                  {it.title}
                </a>
                <div className={s.srcRow}>
                  <SourcePill it={it} onImage />
                  <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                    {ago(it.publishedAt)}
                    {TOPIC_LABEL[it.topic] && ` · ${TOPIC_LABEL[it.topic]}`}
                  </span>
                  {it.players.slice(0, 1).map((p) => (
                    <PlayerChip key={p.id} p={p} />
                  ))}
                </div>
              </>
            )}
          </TileBody>
        </Tile>
      </div>
      {/* Portal: the app's <main> is its own stacking context (z-10), under the header */}
      {open && prefs && createPortal(<NewsOverlay prefs={prefs} save={save} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

// ───────────────────────────── Expanded view (12b) ─────────────────────────────

function NewsOverlay({ prefs, save, onClose }: { prefs: NewsPrefs; save: (p: Partial<NewsPrefs>) => void; onClose: () => void }) {
  const { ctx, call, qs, refresh } = useHub();
  const league = prefs.league || null;
  const teams = prefs.teams || [];
  const topic = prefs.topic || "all";
  const period = prefs.period || "3d";
  const watchOnly = !!prefs.watchOnly;
  const womenOnly = prefs.womenOnly !== false;
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [data, setData] = useState<NewsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    const p = new URLSearchParams(qs);
    p.set("period", period);
    p.set("topic", topic);
    p.set("limit", "60");
    if (league?.length) p.set("league", league.join(","));
    if (teams.length) p.set("teams", teams.map((t) => t.id).join(","));
    if (watchOnly) p.set("watch", "1");
    if (!womenOnly) p.set("women", "0");
    if (q.trim()) p.set("q", q.trim());
    setLoading(true);
    const t = setTimeout(
      () =>
        call<NewsData>(`/api/hub/news?${p.toString()}`)
          .then((j) => alive && (setData(j), setError(null)))
          .catch((e) => alive && setError(e.message || "Failed to load"))
          .finally(() => alive && setLoading(false)),
      q ? 250 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [call, qs, period, topic, league?.join(","), teams.map((t) => t.id).join(","), watchOnly, womenOnly, q, bump]); // eslint-disable-line react-hooks/exhaustive-deps

  // League chips: leagues with news in the period (most first) + the ones selected; the rest under "+ N more"
  const withNews = new Map((data?.leagues || []).map((l) => [l.id, l.count]));
  const all = ctx?.leagues || [];
  const shownLeagues = all.filter((l) => withNews.has(l.id) || league?.includes(l.id)).sort((a, b) => (withNews.get(b.id) || 0) - (withNews.get(a.id) || 0)).slice(0, 10);
  const shownIds = new Set(shownLeagues.map((l) => l.id));
  const moreLeagues = all.filter((l) => !shownIds.has(l.id));

  const toggleSave = async (it: NewsItem) => {
    setData((d) => d && { ...d, items: d.items.map((x) => (x.id === it.id ? { ...x, saved: !x.saved } : x)) });
    await call("/api/hub/news/save", { method: "POST", body: { id: it.id, saved: !it.saved } }).catch(() => setBump((b) => b + 1));
  };
  const toggleSource = async (src: NewsSourceRow) => {
    setData((d) => d && { ...d, sources: d.sources.map((x) => (x.id === src.id ? { ...x, on: !x.on } : x)) });
    await call("/api/hub/news/sources", { method: "PUT", body: { sourceId: src.id, on: !src.on } }).catch(() => {});
    setBump((b) => b + 1);
    refresh();
  };
  const leagueChip = (id: string | null, label: string) => {
    const on = id === null ? !league?.length : !!league?.includes(id);
    return (
      <button
        key={id || "all"}
        type="button"
        className={`${s.chip} ${on ? s.chipOn : ""}`}
        aria-pressed={on}
        onClick={() => {
          if (id === null) return save({ league: null });
          const next = new Set(league || []);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          save({ league: next.size ? Array.from(next) : null });
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <>
      <div className={s.ov} onClick={onClose} aria-hidden />
      <div className={s.xp} role="dialog" aria-modal="true" aria-label="News">
        <div className="flex items-start justify-between gap-3">
          <h2 className={s.xpT}>News</h2>
          <div className="flex items-center gap-2">
            {searching ? (
              <input autoFocus className={`${s.inp} w-[220px]`} placeholder="Search headlines" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search headlines" />
            ) : (
              <button type="button" className={s.chip} onClick={() => setSearching(true)}>
                <Search className="h-3 w-3" /> Search
              </button>
            )}
            <button type="button" className={s.chip} onClick={onClose}>
              <X className="h-3 w-3" /> Close
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className={s.frow}>
            <span className={s.frowLb}>Leagues</span>
            {leagueChip(null, "All my leagues")}
            {shownLeagues.map((l) => leagueChip(l.id, l.code))}
            {moreLeagues.length > 0 && (
              <Dropdown label={`+ ${moreLeagues.length} more`} caret={false} align="left" className={s.chip}>
                {(close) =>
                  moreLeagues.map((l) => (
                    <button key={l.id} type="button" className={s.menuItem} onClick={() => (save({ league: [...(league || []), l.id] }), close())}>
                      <span className="truncate">{l.name}</span>
                    </button>
                  ))
                }
              </Dropdown>
            )}
          </div>
          <div className={s.frow}>
            <span className={s.frowLb}>Teams</span>
            {teams.map((t) => (
              <button key={t.id} type="button" className={`${s.chip} ${s.chipOn}`} onClick={() => save({ teams: teams.filter((x) => x.id !== t.id) })} aria-label={`Remove ${t.name}`}>
                {t.name} <X className="h-3 w-3" />
              </button>
            ))}
            <AddTeam onPick={(t) => !teams.some((x) => x.id === t.id) && save({ teams: [...teams, t] })} />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={s.frow}>
            {TOPICS.map(([k, label]) => (
              <button key={k} type="button" className={`${s.chip} ${topic === k ? s.chipOn : ""}`} aria-pressed={topic === k} onClick={() => save({ topic: k })}>
                {label} {data && <span>{data.counts[k] ?? 0}</span>}
              </button>
            ))}
          </div>
          <Dropdown label={PERIODS.find((p) => p[0] === period)?.[1] || "Period"} className={`${s.chip} border-transparent`}>
            {(close) =>
              PERIODS.map(([k, label]) => (
                <button key={k} type="button" className={s.menuItem} onClick={() => (save({ period: k }), close())}>
                  {label} {period === k && <span aria-hidden>✓</span>}
                </button>
              ))
            }
          </Dropdown>
        </div>

        <div className={s.nw}>
          <div className={s.scroll}>
            {loading && !data ? (
              <div className={s.skel} aria-busy>
                <i />
                <i />
                <i />
              </div>
            ) : error ? (
              <p className={s.empty}>{error}</p>
            ) : !data?.items.length ? (
              <p className={s.empty}>No news with these filters</p>
            ) : (
              data.items.map((it) => <Article key={it.id} it={it} onSave={() => toggleSave(it)} />)
            )}
          </div>
          <aside className={s.side}>
            <SourcesPanel sources={data?.sources || []} onToggle={toggleSource} onAdded={() => setBump((b) => b + 1)} />
            <LanguagesPanel keep={data?.keepLanguages || ["en", "es"]} onSaved={() => setBump((b) => b + 1)} />
            <div className={s.sec}>Show only</div>
            <div className={s.srow}>
              Players in my watchlists
              <Switch on={watchOnly} label="Players in my watchlists" onClick={() => save({ watchOnly: !watchOnly })} />
            </div>
            <div className={s.srow}>
              Women&apos;s football only
              <Switch on={womenOnly} label="Women's football only" onClick={() => save({ womenOnly: !womenOnly })} />
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

export function Switch({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`${s.sw} ${on ? "" : s.swOff}`} onClick={onClick} />;
}

function Article({ it, onSave }: { it: NewsItem; onSave: () => void }) {
  const [orig, setOrig] = useState(false);
  const title = orig && it.original ? it.original.title : it.title;
  const summary = orig && it.original ? it.original.summary : it.summary;
  return (
    <article className={s.na}>
      <a href={it.url} target="_blank" rel="noopener noreferrer" className={s.naPh} style={{ backgroundImage: it.imageUrl ? `url("${it.imageUrl}")` : undefined }} aria-hidden tabIndex={-1} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SourcePill it={it} />
            <span className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
              {ago(it.publishedAt)}
              {TOPIC_LABEL[it.topic] && ` · ${TOPIC_LABEL[it.topic]}`}
            </span>
            {it.original && (
              <button type="button" className={s.link} onClick={() => setOrig((o) => !o)}>
                {orig ? "Show English" : "Show original"}
              </button>
            )}
          </div>
          <a href={it.url} target="_blank" rel="noopener noreferrer" className={s.link}>
            Open source ↗
          </a>
        </div>
        <h4>
          <a href={it.url} target="_blank" rel="noopener noreferrer" lang={orig || !it.original ? it.lang : "en"}>
            {title}
          </a>
        </h4>
        {summary && <p lang={orig || !it.original ? it.lang : "en"}>{summary}</p>}
        <div className={s.tg}>
          {it.players.map((p) => (
            <PlayerChip key={p.id} p={p} />
          ))}
          <button type="button" className={s.ptag} style={{ paddingLeft: 8 }} onClick={onSave} aria-pressed={it.saved}>
            {it.saved ? "★ Saved" : "☆ Save"}
          </button>
        </div>
      </div>
    </article>
  );
}

export function AddTeam({ onPick }: { onPick: (t: { id: string; name: string }) => void }) {
  const { call } = useHub();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setRes([]);
    let alive = true;
    const t = setTimeout(() => call<{ clubs: { id: string; name: string }[] }>(`/api/hub/news/clubs?q=${encodeURIComponent(q.trim())}`).then((j) => alive && setRes(j.clubs || [])).catch(() => {}), 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, call]);
  return (
    <Dropdown label="+ Add team" caret={false} align="left" className={s.chip}>
      {(close) => (
        <div className="w-[240px]">
          <input autoFocus className={s.inp} placeholder="Club name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Club name" />
          <div className="mt-1 max-h-[240px] overflow-y-auto">
            {res.map((c) => (
              <button
                key={c.id}
                type="button"
                className={s.menuItem}
                onClick={() => {
                  onPick({ id: c.id, name: c.name });
                  setQ("");
                  close();
                }}
              >
                <span className="truncate">{c.name}</span>
              </button>
            ))}
            {q.trim().length >= 2 && !res.length && <p className={`${s.empty} px-2`}>No clubs</p>}
          </div>
        </div>
      )}
    </Dropdown>
  );
}

function SourcesPanel({ sources, onToggle, onAdded }: { sources: NewsSourceRow[]; onToggle: (s: NewsSourceRow) => void; onAdded: () => void }) {
  const { call } = useHub();
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      await call("/api/hub/news/sources", { method: "POST", body: { url } });
      setUrl("");
      setAdding(false);
      onAdded();
    } catch (e: any) {
      setErr(e.message || "Could not add the source");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className={s.sec}>Sources</div>
      {sources
        .filter((x) => x.enabled)
        .map((x) => (
          <div key={x.id} className={s.srow}>
            <span className="min-w-0 truncate" title={x.lastError ? `Last fetch failed: ${x.lastError}` : undefined}>
              {x.name}
              {x.lastError && <span className="ml-2 font-mono text-[10px] uppercase text-[var(--text-muted)]">· error</span>}
            </span>
            <Switch on={x.on} label={`Show ${x.name}`} onClick={() => onToggle(x)} />
          </div>
        ))}
      {adding ? (
        <div className="mt-2 flex flex-col gap-2">
          <input autoFocus className={s.inp} placeholder="Feed or page URL" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && url && add()} aria-label="Feed or page URL" />
          {err && <p className="font-mono text-[11px] uppercase text-[var(--text-muted)]">{err}</p>}
          <div className="flex gap-2">
            <button type="button" className={`${s.chip} ${s.chipOn}`} disabled={!url || busy} onClick={add}>
              {busy ? "Checking…" : "Add"}
            </button>
            <button type="button" className={s.chip} onClick={() => (setAdding(false), setErr(null))}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={`${s.chip} mt-2 w-full justify-center`} onClick={() => setAdding(true)}>
          + Add source (RSS / URL)
        </button>
      )}
    </>
  );
}

const LANG_NAMES: Record<string, string> = { en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian", sv: "Swedish", pt: "Portuguese", nl: "Dutch", no: "Norwegian", da: "Danish" };

function LanguagesPanel({ keep, onSaved }: { keep: string[]; onSaved: () => void }) {
  const { call } = useHub();
  const [langs, setLangs] = useState(keep);
  useEffect(() => setLangs(keep), [keep.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = async (next: string[]) => {
    setLangs(next);
    await call("/api/hub/news/languages", { method: "PUT", body: { keep: next } }).catch(() => {});
    onSaved();
  };
  return (
    <>
      <div className={s.sec}>Languages</div>
      <div className={s.srow}>
        Keep original
        <div className="flex flex-wrap justify-end gap-1">
          {langs.map((l) => (
            <button key={l} type="button" className={`${s.chip} ${s.chipOn}`} disabled={l === "en"} title={l === "en" ? "English is always kept" : `Translate ${LANG_NAMES[l] || l} to English`} onClick={() => put(langs.filter((x) => x !== l))}>
              {l}
            </button>
          ))}
          <Dropdown label="+" caret={false} className={s.chip}>
            {(close) =>
              Object.entries(LANG_NAMES)
                .filter(([k]) => !langs.includes(k))
                .map(([k, name]) => (
                  <button key={k} type="button" className={s.menuItem} onClick={() => (put([...langs, k]), close())}>
                    {name}
                  </button>
                ))
            }
          </Dropdown>
        </div>
      </div>
      <div className={s.srow}>
        Translate the rest to
        <span className={s.tag}>EN</span>
      </div>
    </>
  );
}
