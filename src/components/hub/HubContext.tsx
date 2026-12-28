"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { ArrowRight, Maximize2, X } from "lucide-react";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { idbGet, idbSet } from "@/lib/idbCache";
import { TileKey, TileLayout, TileSize } from "@/lib/hub/logic";
import { scoreColor } from "@/lib/scorePalette";
import s from "./hub.module.css";

export interface HubLeague {
  id: string;
  name: string;
  code: string;
  country: string | null;
  tier: string | null;
}
export interface HubContextData {
  leagues: HubLeague[];
  watchlists: { id: string; name: string }[];
  profile: { name: string | null; timezone: string; baseCity: string | null } | null;
  layout: TileLayout[];
  standingsTabs: string[] | null;
  /** Country / competition picked in Team of the week */
  totw?: { country: string | null; league: string | null } | null;
  filters: { leagues: string[] | null; watchlists: string[] | null };
  flags: { briefAudio?: boolean };
}
export interface HubFilters {
  leagues: string[] | null;
  watchlists: string[] | null;
}

interface HubState {
  ctx: HubContextData | null;
  call: ReturnType<typeof useScopedFetch>["call"];
  scoutId: string | null;
  filters: HubFilters;
  setFilters: (f: HubFilters) => void;
  /** Query string of the global filters (lg, wl), stable while they don't change */
  qs: string;
  expanded: TileKey | null;
  setExpanded: (k: TileKey | null) => void;
  /** Bumps to make every tile reload (assignment made, source toggled…) */
  version: number;
  refresh: () => void;
  // customise (§8)
  editing: boolean;
  layout: TileLayout[];
  setTile: (key: TileKey, patch: Partial<TileLayout>) => void;
  dragFrom: React.MutableRefObject<TileKey | null>;
  dropOn: (key: TileKey) => void;
}

const Ctx = createContext<HubState | null>(null);
export const useHub = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useHub outside HubProvider");
  return v;
};

export function HubProvider({
  ctx,
  editing,
  layout,
  setTile,
  dropOn,
  filters,
  setFilters,
  children,
}: {
  ctx: HubContextData | null;
  editing: boolean;
  layout: TileLayout[];
  setTile: (key: TileKey, patch: Partial<TileLayout>) => void;
  dropOn: (from: TileKey, to: TileKey) => void;
  filters: HubFilters;
  setFilters: (f: HubFilters) => void;
  children: React.ReactNode;
}) {
  const { call, scoutId } = useScopedFetch();
  const [expanded, setExpanded] = useState<TileKey | null>(null);
  const [version, setVersion] = useState(0);
  const dragFrom = useRef<TileKey | null>(null);
  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (filters.leagues?.length) p.set("lg", filters.leagues.join(","));
    if (filters.watchlists?.length) p.set("wl", filters.watchlists.join(","));
    return p.toString();
  }, [filters]);
  const value: HubState = {
    ctx,
    call,
    scoutId,
    filters,
    setFilters,
    qs,
    expanded,
    setExpanded,
    version,
    refresh: useCallback(() => setVersion((v) => v + 1), []),
    editing,
    layout,
    setTile,
    dragFrom,
    dropOn: (to) => {
      if (dragFrom.current && dragFrom.current !== to) dropOn(dragFrom.current, to);
      dragFrom.current = null;
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// In-memory + IndexedDB cache for Hub tiles: renders instantly across navigation, reloads, and new tabs
const memoryTileCache = new Map<string, any>();

/** Load one tile's JSON (with the global filters); reloads when filters, expansion or `version` change. */
export function useTileData<T = any>(tile: string, extra: Record<string, string | null | undefined> = {}, opts: { full?: boolean; skip?: boolean; reload?: number } = {}) {
  const { call, qs, version, scoutId } = useHub();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const extraKey = JSON.stringify(extra);
  useEffect(() => {
    if (opts.skip) return;
    let alive = true;
    const p = new URLSearchParams(qs);
    for (const [k, v] of Object.entries(JSON.parse(extraKey) as Record<string, string | null>)) if (v) p.set(k, v);
    if (opts.full) p.set("full", "1");
    const base = `${tile.startsWith("/") ? tile : `/api/hub/tiles/${tile}`}?${p.toString()}`;
    const cacheKey = `hub:${scoutId || "anon"}:${base}`;

    let hasCached = false;
    const mem = memoryTileCache.get(cacheKey);
    if (mem && version === 0) {
      hasCached = true;
      setData(mem);
      setLoading(false);
    } else {
      setLoading(true);
      if (version === 0) {
        void idbGet<T>(cacheKey).then((stored) => {
          if (!alive || !stored) return;
          hasCached = true;
          memoryTileCache.set(cacheKey, stored);
          setData((prev) => prev ?? stored);
          setLoading(false);
        });
      }
    }

    call<T>(version ? `${base}&v=${version}` : base)
      .then((j) => {
        if (!alive) return;
        setData(j);
        setError(null);
        memoryTileCache.set(cacheKey, j);
        void idbSet(cacheKey, j);
      })
      .catch((e) => alive && !hasCached && setError(e.message || "Failed to load"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [call, qs, tile, extraKey, opts.full, opts.skip, opts.reload, version, scoutId]);
  return { data, error, loading, setData };
}

const FEED_CHECK_MS = 15 * 60e3;

/**
 * Keeps a feed (news, videos) up to date while the Hub is open: on load, every 15 min and when coming back to
 * the tab. Returns a counter for useTileData's `reload`, bumped when the sources were read again.
 */
export function useFeedRefresh(what: "news" | "videos"): number {
  const { call } = useHub();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    let last = 0;
    const check = () => {
      if (document.hidden || Date.now() - last < FEED_CHECK_MS) return;
      last = Date.now();
      call<{ ran: number }>(`/api/hub/refresh?what=${what}`, { method: "POST" })
        .then((r) => alive && r.ran > 0 && setReload((n) => n + 1))
        .catch(() => {}); // the tile keeps what it has
    };
    check();
    const t = setInterval(check, 60e3);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, [call, what]);
  return reload;
}

// ───────────────────────────── Tile shell (§1 anatomy) ─────────────────────────────

const SIZES: TileSize[] = ["S", "M", "L"];

export function Tile({
  k,
  title,
  small,
  sub,
  href,
  footer,
  footerHref,
  chip,
  dots,
  paper,
  image,
  tall,
  onExpand,
  children,
}: {
  k: TileKey;
  title: string;
  small?: React.ReactNode;
  sub?: React.ReactNode;
  href: string;
  footer?: React.ReactNode;
  footerHref?: string;
  chip?: React.ReactNode;
  dots?: { n: number; i: number; onSelect: (i: number) => void };
  paper?: boolean;
  image?: React.ReactNode;
  tall?: boolean;
  /** Custom ⤢ (News / Highlights open an overlay); default = this tile in a pop-up window */
  onExpand?: () => void;
  children: React.ReactNode;
}) {
  const hub = useHub();
  const me = hub.layout.find((t) => t.key === k);
  const isExpanded = hub.expanded === k && !onExpand;
  const { setExpanded } = hub;
  const tileRef = useRef<HTMLElement>(null);
  const slotHeight = useRef<number>();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isExpanded) return;
    const back = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(null);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      back?.focus?.();
    };
  }, [isExpanded, setExpanded]);
  const [over, setOver] = useState(false);
  const cls = [
    s.tile,
    tall ? s.tileTall : "",
    paper ? s.paper : "",
    image ? s.img : "",
    hub.editing ? s.editing : "",
    over ? s.dragOver : "",
    hub.editing && me?.hidden ? s.off : "",
    isExpanded ? s.modal : "",
  ].join(" ");
  const section = (
    <section
      ref={tileRef}
      className={cls}
      role={isExpanded ? "dialog" : undefined}
      aria-modal={isExpanded || undefined}
      draggable={hub.editing && !isExpanded}
      onDragStart={() => (hub.dragFrom.current = k)}
      onDragOver={(e) => {
        if (!hub.editing) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        hub.dropOn(k);
      }}
      aria-label={title}
    >
      {image}
      <div className={image ? s.in : "flex flex-1 flex-col min-h-0"}>
        {hub.editing && <span className={s.grip} aria-hidden>⠿⠿</span>}
        <div className={s.th}>
          <div className="min-w-0">
            <Link href={href} className={s.tt}>
              {title}
              {small && <small>{small}</small>}
            </Link>
            {sub && <div className={s.sub}>{sub}</div>}
          </div>
          <div className={s.icons}>
            {chip}
            <button
              type="button"
              className={s.ic}
              ref={closeRef}
              title={isExpanded ? "Close" : "Expand"}
              aria-label={isExpanded ? "Close" : "Expand"}
              onClick={() => {
                if (onExpand) return onExpand();
                slotHeight.current = tileRef.current?.offsetHeight;
                setExpanded(isExpanded ? null : k);
              }}
            >
              {isExpanded ? <X className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
            </button>
            <Link href={href} className={s.ic} title="Open section" aria-label="Open section">
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
        <div className={`flex min-h-0 flex-1 flex-col ${isExpanded ? s.modalBody : ""}`}>{children}</div>
        {(footer || dots) && (
          <div className={s.ft}>
            {footer ? (
              <Link href={footerHref || href} className={s.link}>
                {footer}
              </Link>
            ) : (
              <span />
            )}
            {dots && dots.n > 1 && (
              <div className={s.dots}>
                {Array.from({ length: dots.n }).map((_, i) => (
                  <button key={i} type="button" aria-label={`Item ${i + 1}`} className={i === dots.i ? s.on : ""} onClick={() => dots.onSelect(i)} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {hub.editing && me && (
        <div className={s.eh}>
          {me.hidden ? (
            <button type="button" onClick={() => hub.setTile(k, { hidden: false })}>
              Show
            </button>
          ) : (
            <>
              {SIZES.map((z) => (
                <button key={z} type="button" className={me.size === z ? s.on : ""} onClick={() => hub.setTile(k, { size: z })}>
                  {z}
                </button>
              ))}
              <button type="button" onClick={() => hub.setTile(k, { hidden: true })}>
                Hide
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
  if (!isExpanded) return section;
  // The slot keeps its size in the grid; the window goes to <body> (the app's <main> is under the header)
  return (
    <>
      <div className={`${s.tile} ${paper ? s.paper : ""}`} style={{ height: slotHeight.current }} aria-hidden />
      {createPortal(
        <>
          <div className={s.ov} onClick={() => setExpanded(null)} aria-hidden />
          <div className={s.modalWrap}>{section}</div>
        </>,
        document.body
      )}
    </>
  );
}

// ───────────────────────────── Small shared bits ─────────────────────────────

export function TileBody({ loading, error, empty, children }: { loading: boolean; error: string | null; empty: string | null; children: React.ReactNode }) {
  if (loading)
    return (
      <div className={s.skel} aria-busy>
        <i />
        <i />
        <i />
      </div>
    );
  if (error) return <p className={s.empty}>Could not load · {error}</p>;
  if (empty) return <p className={s.empty}>{empty}</p>;
  return <>{children}</>;
}

/** Rating in the scale colour (scale 10 = match ratings 1–10, 100 = season ratings). */
export function Rating({ v, scale = 10, className = "" }: { v: number | null | undefined; scale?: 10 | 100; className?: string }) {
  if (v == null || !Number.isFinite(v)) return <span className={className}>—</span>;
  return (
    <span className={className} style={{ color: scoreColor(v, scale) }}>
      {scale === 10 ? v.toFixed(1) : Math.round(v)}
    </span>
  );
}

export function TierTag({ tier }: { tier: string | null | undefined }) {
  if (!tier) return <span className={`${s.tier} ${s.t7}`}>—</span>;
  const n = Number(String(tier).replace(/\D/g, "")) || 7;
  return <span className={`${s.tier} ${(s as any)[`t${Math.min(7, Math.max(1, n))}`]}`}>{tier.toUpperCase()}</span>;
}

/** Club badge in B/W, or a neutral shield with the club code. */
export function Crest({ url, code, size = 22 }: { url?: string | null; code: string; size?: number }) {
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={s.crestImg} style={{ width: size, height: size * 1.18 }} loading="lazy" />;
  return (
    <span className={s.crest} style={{ width: size, height: size * 1.18, fontSize: Math.max(6, size / 4) }}>
      {code}
    </span>
  );
}

/** Dropdown anchored to its button; closes on outside click / Escape. */
export function Dropdown({ label, children, align = "right", className, caret = true }: { label: React.ReactNode; children: (close: () => void) => React.ReactNode; align?: "left" | "right"; className?: string; caret?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" className={className || s.btn} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {label} {caret && <span aria-hidden>▾</span>}
      </button>
      {open && (
        <div className={s.menu} style={{ [align]: 0, top: "calc(100% + 4px)" } as React.CSSProperties}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export { s as hubStyles };
