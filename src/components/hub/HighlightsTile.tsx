"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { ago } from "@/lib/hub/logic";
import { Dropdown, hubStyles as s, Tile, TileBody, useHub, useFeedRefresh, useTileData } from "./HubContext";
import { AddTeam, Switch } from "./NewsTile";

/** Highlights (SPEC_HUB §5 tile, §7 expanded view 12c). One video per match, from the user's first channel. */

interface Video {
  id: string;
  youtubeId: string;
  title: string;
  label: string | null;
  league: { id: string; code: string };
  matchday: string | null;
  publishedAt: string;
  duration: string | null;
  thumbnailUrl: string;
  kind: string;
  channel: string;
}
interface ChannelGroup {
  league: { id: string; code: string; name: string };
  channels: { id: string; name: string; url: string; on: boolean; mixed: boolean; own: boolean; lastError: string | null }[];
}
interface VideoData {
  items: Video[];
  newToday: number;
  leagues: { id: string; code: string; name: string; count: number }[];
  channels: ChannelGroup[];
}
interface VideoPrefs {
  tileLeague?: string | null;
  league?: string[] | null;
  teams?: { id: string; name: string }[];
  kinds?: string[];
}

const KINDS: [string, string][] = [
  ["highlights", "Highlights"],
  ["interview", "Interviews"],
  ["press", "Press conferences"],
];

function useVideoPrefs() {
  const { call, scoutId } = useHub();
  const [prefs, setPrefsState] = useState<VideoPrefs | null>(null);
  useEffect(() => {
    let alive = true;
    call<{ prefs: VideoPrefs }>("/api/hub/prefs?view=hub.video")
      .then((j) => alive && setPrefsState(j.prefs || {}))
      .catch(() => alive && setPrefsState({}));
    return () => {
      alive = false;
    };
  }, [call, scoutId]);
  const save = useCallback(
    (patch: Partial<VideoPrefs>) => {
      setPrefsState((p) => ({ ...(p || {}), ...patch }));
      call("/api/hub/prefs", { method: "PUT", body: { view: "hub.video", patch } }).catch(() => {});
    },
    [call],
  );
  return { prefs, save };
}

/** In-app YouTube embed; "Watch on YouTube ↗" stays under it for videos that can't be embedded (geo / rights). */
function Player({ v }: { v: Video }) {
  return (
    <div>
      <div className={s.embed}>
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${v.youtubeId}?autoplay=1&rel=0&modestbranding=1`}
          title={v.label || v.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      </div>
      <a href={`https://www.youtube.com/watch?v=${v.youtubeId}`} target="_blank" rel="noopener noreferrer" className={`${s.link} mt-2 inline-block`}>
        Watch on YouTube ↗
      </a>
    </div>
  );
}

// ───────────────────────────── Tile ─────────────────────────────

export function HighlightsTile() {
  const { ctx } = useHub();
  const { prefs, save } = useVideoPrefs();
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const league = prefs?.tileLeague || null;
  const reload = useFeedRefresh("videos");
  const { data, loading, error } = useTileData<VideoData>("/api/hub/videos", { limit: "4", league }, { skip: prefs === null, reload });
  const items = data?.items || [];
  const [i, setI] = useState(0);
  const paused = useRef(false);
  useEffect(() => setI(0), [items.length, league]);
  useEffect(() => {
    if (items.length < 2 || playing) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => !paused.current && setI((x) => (x + 1) % items.length), 8000);
    return () => clearInterval(t);
  }, [items.length, playing]);
  const v = items[i];
  const leagueOpts = data?.channels.map((g) => g.league) || [];
  const leagueName = league ? leagueOpts.find((l) => l.id === league)?.code || ctx?.leagues.find((l) => l.id === league)?.code || "League" : "My leagues";

  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col [&>section]:flex-1" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}>
        <Tile
          k="highlights"
          title="Highlights"
          small={data ? `${data.newToday} new today` : undefined}
          href="/hub"
          tall
          onExpand={() => setOpen(true)}
          image={
            playing ? undefined : (
              <>
                {items.map((x, n) => (
                  <div key={x.id} className={s.bgi} style={{ backgroundImage: `url("${x.thumbnailUrl}")`, opacity: n === i ? 1 : 0 }} aria-hidden />
                ))}
                <div className={s.shade} aria-hidden />
              </>
            )
          }
          chip={
            <Dropdown label={leagueName} className={s.chip}>
              {(close) => (
                <>
                  <button type="button" className={s.menuItem} onClick={() => (save({ tileLeague: null }), close())}>
                    My leagues {!league && <span aria-hidden>✓</span>}
                  </button>
                  {leagueOpts.map((l) => (
                    <button key={l.id} type="button" className={s.menuItem} onClick={() => (save({ tileLeague: l.id }), close())}>
                      <span className="truncate">{l.name}</span> {league === l.id && <span aria-hidden>✓</span>}
                    </button>
                  ))}
                </>
              )}
            </Dropdown>
          }
          dots={playing ? undefined : { n: items.length, i, onSelect: setI }}
        >
          <TileBody loading={loading && !data} error={error} empty={data && !items.length ? "No highlights in the last 30 days" : null}>
            {v && playing === v.id ? (
              <>
                <Player v={v} />
                <button type="button" className={`${s.link} mt-1 self-start`} onClick={() => setPlaying(null)}>
                  Close video
                </button>
              </>
            ) : (
              v && (
                <>
                  <button type="button" className={s.play} onClick={() => setPlaying(v.id)} aria-label={`Play ${v.label || v.title}`}>
                    <i />
                  </button>
                  <div className="mt-auto">
                    <div className="font-mono text-[11px] uppercase text-[var(--text-muted)]">
                      {[v.league.code, v.matchday, ago(v.publishedAt)].filter(Boolean).join(" · ")}
                      {v.duration && <span className={`${s.dur} ml-2`}>{v.duration}</span>}
                    </div>
                    <button type="button" className={`${s.hl} mt-1 text-left`} onClick={() => setPlaying(v.id)}>
                      {v.label || v.title}
                    </button>
                    <div className="mt-1 font-mono text-[11px] uppercase text-[var(--text-muted)]">▶ {v.channel}</div>
                  </div>
                </>
              )
            )}
          </TileBody>
        </Tile>
      </div>
      {open && prefs && createPortal(<HighlightsOverlay prefs={prefs} save={save} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

// ───────────────────────────── Expanded view (12c) ─────────────────────────────

function HighlightsOverlay({ prefs, save, onClose }: { prefs: VideoPrefs; save: (p: Partial<VideoPrefs>) => void; onClose: () => void }) {
  const { call, qs, refresh } = useHub();
  const league = prefs.league || null;
  const teams = prefs.teams || [];
  const kinds = prefs.kinds?.length ? prefs.kinds : ["highlights"];
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [data, setData] = useState<VideoData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const [playing, setPlaying] = useState<string | null>(null);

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
    p.set("limit", "48");
    p.set("kinds", kinds.join(","));
    if (league?.length) p.set("league", league.join(","));
    if (teams.length) p.set("teams", teams.map((t) => t.id).join(","));
    if (q.trim()) p.set("q", q.trim());
    setLoading(true);
    const t = setTimeout(
      () =>
        call<VideoData>(`/api/hub/videos?${p.toString()}`)
          .then((j) => alive && (setData(j), setError(null)))
          .catch((e) => alive && setError(e.message || "Failed to load"))
          .finally(() => alive && setLoading(false)),
      q ? 250 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [call, qs, league?.join(","), teams.map((t) => t.id).join(","), kinds.join(","), q, bump]); // eslint-disable-line react-hooks/exhaustive-deps

  const channelOp = async (body: Record<string, unknown>) => {
    await call("/api/hub/videos/channels", { method: "PUT", body }).catch(() => {});
    setBump((b) => b + 1);
    refresh();
  };
  const groups = data?.channels || [];
  const withVideos = new Map((data?.leagues || []).map((l) => [l.id, l.count]));
  const leagueChips = groups.map((g) => g.league).sort((a, b) => (withVideos.get(b.id) || 0) - (withVideos.get(a.id) || 0));
  const kindLabel = kinds.length === 1 ? `${KINDS.find((k) => k[0] === kinds[0])?.[1]} only` : `${kinds.length} kinds`;

  return (
    <>
      <div className={s.ov} onClick={onClose} aria-hidden />
      <div className={s.xp} role="dialog" aria-modal="true" aria-label="Highlights">
        <div className="flex items-start justify-between gap-3">
          <h2 className={s.xpT}>Highlights</h2>
          <div className="flex items-center gap-2">
            {searching ? (
              <input autoFocus className={`${s.inp} w-[220px]`} placeholder="Search videos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search videos" />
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

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className={s.frow}>
              <span className={s.frowLb}>Leagues</span>
              {[{ id: null as string | null, code: "All my leagues" }, ...leagueChips].map((l) => {
                const on = l.id === null ? !league?.length : !!league?.includes(l.id);
                return (
                  <button
                    key={l.id || "all"}
                    type="button"
                    className={`${s.chip} ${on ? s.chipOn : ""}`}
                    aria-pressed={on}
                    onClick={() => {
                      if (l.id === null) return save({ league: null });
                      const next = new Set(league || []);
                      if (next.has(l.id)) next.delete(l.id);
                      else next.add(l.id);
                      save({ league: next.size ? Array.from(next) : null });
                    }}
                  >
                    {l.code}
                  </button>
                );
              })}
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
          <Dropdown label={kindLabel} className={`${s.chip} border-transparent`}>
            {() =>
              KINDS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={s.menuItem}
                  onClick={() => {
                    const next = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k];
                    save({ kinds: next.length ? next : ["highlights"] });
                  }}
                >
                  {label} {kinds.includes(k) && <span aria-hidden>✓</span>}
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
              <p className={s.empty}>No videos with these filters</p>
            ) : (
              <div className={s.vg}>
                {data.items.map((v) => (
                  <div key={v.id} className="min-w-0">
                    {playing === v.id ? (
                      <Player v={v} />
                    ) : (
                      <button type="button" className={`${s.vth} w-full`} onClick={() => setPlaying(v.id)} aria-label={`Play ${v.label || v.title}`}>
                        <span className={s.bgi} style={{ backgroundImage: `url("${v.thumbnailUrl}")` }} aria-hidden />
                        <span className={`${s.play} ${s.playSm} relative`} aria-hidden>
                          <i />
                        </span>
                        {v.duration && <span className={s.dur}>{v.duration}</span>}
                      </button>
                    )}
                    <div className="mt-2 font-mono text-[11px] uppercase text-[var(--text-muted)]">{[v.league.code, v.matchday, ago(v.publishedAt)].filter(Boolean).join(" · ")}</div>
                    <div className="mt-1 text-[16px] font-semibold leading-tight" title={v.title}>
                      {v.label || v.title}
                    </div>
                    <div className="mt-1 font-mono text-[11px] uppercase text-[var(--text-muted)]">▶ {v.channel}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <aside className={s.side}>
            <div className={s.sec}>Channels · in order of preference</div>
            {groups.map((g) => (
              <div key={g.league.id}>
                <div className="mt-3 font-mono text-[11px] uppercase tracking-wider text-[var(--text)]">{g.league.code}</div>
                {g.channels.map((c, n) => (
                  <div key={c.id} className={s.srow}>
                    <span className="min-w-0 truncate" title={c.lastError ? `Last fetch failed: ${c.lastError}` : c.mixed ? "Broadcaster: only matches of this league are kept" : undefined}>
                      <span className="mr-2 font-mono text-[var(--text-muted)]">{n + 1}</span>
                      {c.name}
                    </span>
                    <span className="flex flex-none items-center gap-1">
                      <button type="button" className={s.ic} disabled={n === 0} aria-label={`Move ${c.name} up`} onClick={() => channelOp({ channelId: c.id, move: -1 })}>
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button type="button" className={s.ic} disabled={n === g.channels.length - 1} aria-label={`Move ${c.name} down`} onClick={() => channelOp({ channelId: c.id, move: 1 })}>
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <Switch on={c.on} label={`Show ${c.name}`} onClick={() => channelOp({ channelId: c.id, on: !c.on })} />
                    </span>
                  </div>
                ))}
              </div>
            ))}
            <AddChannel leagues={groups.map((g) => g.league)} onAdded={() => setBump((b) => b + 1)} />
            <p className="mt-3 font-mono text-[11px] leading-relaxed text-[var(--text-muted)]">Same match on two channels → only the first one is shown.</p>
          </aside>
        </div>
      </div>
    </>
  );
}

function AddChannel({ leagues, onAdded }: { leagues: { id: string; code: string; name: string }[]; onAdded: () => void }) {
  const { call, ctx } = useHub();
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [leagueId, setLeagueId] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const options = [...leagues, ...(ctx?.leagues || []).filter((l) => !leagues.some((x) => x.id === l.id))];
  const add = async () => {
    setBusy(true);
    setErr(null);
    try {
      await call("/api/hub/videos/channels", { method: "POST", body: { url, leagueId } });
      setUrl("");
      setAdding(false);
      onAdded();
    } catch (e: any) {
      setErr(e.message || "Could not add the channel");
    } finally {
      setBusy(false);
    }
  };
  if (!adding)
    return (
      <button type="button" className={`${s.chip} mt-3 w-full justify-center`} onClick={() => setAdding(true)}>
        + Add channel (YouTube URL)
      </button>
    );
  return (
    <div className="mt-3 flex flex-col gap-2">
      <input autoFocus className={s.inp} placeholder="youtube.com/@channel" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="YouTube channel URL" />
      <select className={s.inp} value={leagueId} onChange={(e) => setLeagueId(e.target.value)} aria-label="League of the channel">
        <option value="">Which league?</option>
        {options.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      {err && <p className="font-mono text-[11px] uppercase text-[var(--text-muted)]">{err}</p>}
      <div className="flex gap-2">
        <button type="button" className={`${s.chip} ${s.chipOn}`} disabled={!url || !leagueId || busy} onClick={add}>
          {busy ? "Checking…" : "Add"}
        </button>
        <button type="button" className={s.chip} onClick={() => (setAdding(false), setErr(null))}>
          Cancel
        </button>
      </div>
    </div>
  );
}
