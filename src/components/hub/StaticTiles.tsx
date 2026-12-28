"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Circle, FileText, Plus, Star, Timer, UserPlus } from "lucide-react";
import { Avatar } from "@/components/watchlist/bits";
import { ago, clubCode, shortName } from "@/lib/hub/logic";
import { Crest, Dropdown, hubStyles as s, Rating, TierTag, Tile, TileBody, useHub, useTileData } from "./HubContext";

const playerHref = (id: string) => `/players/${encodeURIComponent(id)}`;

// ───────────────────────────── Contracts ─────────────────────────────

export function ContractsTile() {
  const { expanded } = useHub();
  const full = expanded === "contracts";
  const { data, loading, error } = useTileData<any>("contracts", {}, { full });
  const rows = data ? [...data.expiring, ...data.renewed] : [];
  return (
    <Tile
      k="contracts"
      title="Contracts"
      href="/players?sortBy=contract&order=asc"
      sub={
        data && (
          <>
            <span className={s.alert}>{data.expiringCount} expire ≤ 12 m</span> · {data.renewedCount} renewed
          </>
        )
      }
      footer="All contracts →"
    >
      <TileBody loading={loading} error={error} empty={rows.length ? null : "No contracts ending in the next 12 months"}>
        <div className={s.ls}>
          {rows.map((r: any) => (
            <div key={`${r.kind}-${r.playerId}`} className={s.it}>
              <Avatar url={r.photoUrl} size={34} />
              <div className="min-w-0">
                <Link href={playerHref(r.playerId)} className={`${s.nm} block`}>
                  {r.watched && <Star className="mr-1.5 inline-block h-3 w-3 align-[-1px]" aria-label="In your watchlists" />}
                  {r.name}
                </Link>
                <div className={s.sb}>{[r.club, r.position].filter(Boolean).join(" · ")}</div>
              </div>
              {r.kind === "renewed" ? <span className={s.tag}>Renewed {r.date}</span> : <span className={`${s.mono} ${s.alert}`}>{r.date}</span>}
            </div>
          ))}
        </div>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── New reports ─────────────────────────────

export function ReportsTile() {
  const { expanded, call } = useHub();
  const full = expanded === "reports";
  const { data, loading, error, setData } = useTileData<any>("reports", {}, { full });
  const open = (id: string) => {
    call("/api/hub/reports", { method: "POST", body: { reportId: id } }).catch(() => {});
    setData((d: any) => (d ? { ...d, unread: Math.max(0, d.unread - (d.reports.find((r: any) => r.id === id)?.unread ? 1 : 0)), reports: d.reports.map((r: any) => (r.id === id ? { ...r, unread: false } : r)) } : d));
  };
  return (
    <Tile k="reports" title="New reports" href="/reports" sub={data && `${data.weekCount} this week · ${data.unread} unread`} footer="Reports & Analysis →">
      <TileBody loading={loading} error={error} empty={data?.reports?.length ? null : "No new reports this week"}>
        <div className={s.ls}>
          {data?.reports.map((r: any) => (
            <div key={r.id} className={s.it}>
              <Avatar url={r.photoUrl} size={34} />
              <div className="min-w-0">
                <Link href={`/reports/${r.id}`} onClick={() => open(r.id)} className={`${s.nm} block`}>
                  {r.unread && <span aria-label="Unread" className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--text)] align-middle" />}
                  {r.name}
                </Link>
                <div className={s.sb}>{[r.club, r.position, r.scout, ago(r.createdAt)].filter(Boolean).join(" · ")}</div>
              </div>
              <Rating v={r.rating} className={s.num} />
            </div>
          ))}
        </div>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── Standings ─────────────────────────────

export function StandingsTile() {
  const { expanded, ctx, call, filters } = useHub();
  const full = expanded === "standings";
  const leagues = ctx?.leagues || [];
  const scoped = filters.leagues ? leagues.filter((l) => filters.leagues!.includes(l.id)) : leagues;
  const [tabs, setTabs] = useState<string[]>([]);
  const [league, setLeague] = useState<string | null>(null);
  useEffect(() => {
    const saved = (ctx?.standingsTabs || []).filter((id) => leagues.some((l) => l.id === id));
    const t = (saved.length ? saved : scoped.slice(0, 3).map((l) => l.id)).filter((id) => !filters.leagues || filters.leagues.includes(id));
    const next = t.length ? t : scoped.slice(0, 3).map((l) => l.id);
    setTabs(next);
    setLeague((cur) => (cur && next.includes(cur) ? cur : next[0] || null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, filters.leagues]);
  const { data, loading, error } = useTileData<any>("standings", { league }, { full, skip: !league && leagues.length > 0 });
  const addTab = (id: string) => {
    const next = Array.from(new Set([...tabs, id]));
    setTabs(next);
    setLeague(id);
    call("/api/hub/prefs", { method: "PUT", body: { view: "hub", patch: { standings: next } } }).catch(() => {});
  };
  const removeTab = (id: string) => {
    const next = tabs.filter((t) => t !== id);
    setTabs(next);
    if (league === id) setLeague(next[0] || null);
    call("/api/hub/prefs", { method: "PUT", body: { view: "hub", patch: { standings: next } } }).catch(() => {});
  };
  const byId = new Map(leagues.map((l) => [l.id, l]));
  const others = scoped.filter((l) => !tabs.includes(l.id));
  return (
    <Tile k="standings" title="Standings" href="/clubs" footer="Full table →">
      <div className={s.tabs}>
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            className={`${s.chip} ${league === id ? s.chipOn : ""}`}
            onClick={() => setLeague(id)}
            onDoubleClick={() => tabs.length > 1 && removeTab(id)}
            title={`${byId.get(id)?.name || ""}${tabs.length > 1 ? " · double-click to remove" : ""}`}
          >
            {byId.get(id)?.code || "—"}
          </button>
        ))}
        {others.length > 0 && (
          <Dropdown label={<Plus className="h-3 w-3" aria-label="Add league" />} className={s.chip} align="left" caret={false}>
            {(close) =>
              others.map((l) => (
                <button key={l.id} type="button" className={s.menuItem} onClick={() => (addTab(l.id), close())}>
                  {l.name} <span className={`${s.mono} ${s.dim}`}>{l.code}</span>
                </button>
              ))
            }
          </Dropdown>
        )}
      </div>
      <TileBody loading={loading && !!league} error={error} empty={!league ? "No leagues loaded" : data?.rows?.length ? null : "No results this season yet"}>
        <table className={s.st}>
          <thead>
            <tr>
              <th />
              <th>Club</th>
              <th>Pld</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r: any) => (
              <tr key={r.teamId}>
                <td>{r.pos}</td>
                <td>
                  <Link href={`/clubs/${encodeURIComponent(r.teamId)}`} className="inline-flex min-w-0 items-center gap-2 hover:underline">
                    <Crest url={r.badgeUrl} code={clubCode(r.name)} size={18} />
                    <span className="truncate">{r.name}</span>
                  </Link>
                </td>
                <td className={s.n}>{r.played}</td>
                <td className={s.p}>{r.pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── Team of the week ─────────────────────────────

const PITCH: Record<string, [number, number]> = {
  LW: [17, 14], ST: [50, 9], RW: [83, 14],
  LCM: [22, 39], CDM: [50, 45], RCM: [78, 39],
  LB: [12, 64], LCB: [37, 69], RCB: [63, 69], RB: [88, 64],
  GK: [50, 88],
};

export function TotwTile() {
  const { ctx, call, filters } = useHub();
  const leagues = (ctx?.leagues || []).filter((l) => !filters.leagues || filters.leagues.includes(l.id));
  const [pick, setPick] = useState<{ country: string | null; league: string | null } | null>(null);
  const wanted = pick || ctx?.totw || { country: null, league: null };
  // A remembered choice only counts while its leagues are among the ones on screen
  const league = leagues.find((l) => l.id === wanted.league) || null;
  const country = leagues.some((l) => l.country === wanted.country) ? wanted.country : null;
  const countries = Array.from(new Set(leagues.map((l) => l.country).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b));
  const inCountry = leagues.filter((l) => !country || l.country === country);
  const only = league ? [league.id] : country ? inCountry.map((l) => l.id) : null;
  const choose = (next: { country: string | null; league: string | null }) => {
    setPick(next);
    call("/api/hub/prefs", { method: "PUT", body: { view: "hub", patch: { totw: next } } }).catch(() => {});
  };
  const { data, loading, error } = useTileData<any>("totw", { league: only?.join(",") }, { skip: !ctx });
  const xi = data?.players || [];
  const builderHref = xi.length ? `/builder?xi=${encodeURIComponent(xi.map((p: any) => `${p.role}:${p.playerId}`).join(","))}` : "/builder";
  return (
    <Tile
      k="totw"
      title="Team of the week"
      href={builderHref}
      small={data?.dates && <span className="whitespace-nowrap text-[14px] text-[var(--text)]">{data.matchday ? `MD${data.matchday}` : data.dates}</span>}
      sub={data && [data.matchday ? data.dates : "Best of the week", data.label, "1–10"].filter(Boolean).join(" · ")}
      footer="Open in 11 Builder →"
    >
      <div className={s.tabs}>
        <Dropdown label={<span className="max-w-[130px] truncate">{country || "All countries"}</span>} className={`${s.chip} ${country ? s.chipOn : ""}`} align="left">
          {(close) =>
            [null, ...countries].map((c) => (
              <button key={c || "all"} type="button" className={s.menuItem} onClick={() => (choose({ country: c, league: null }), close())}>
                <span className="truncate">{c || "All countries"}</span> {country === c && <span aria-hidden>✓</span>}
              </button>
            ))
          }
        </Dropdown>
        <Dropdown label={<span className="max-w-[150px] truncate">{league?.name || "All competitions"}</span>} className={`${s.chip} ${league ? s.chipOn : ""}`} align="left">
          {(close) => (
            <>
              <button type="button" className={s.menuItem} onClick={() => (choose({ country, league: null }), close())}>
                All competitions {!league && <span aria-hidden>✓</span>}
              </button>
              {inCountry.map((l) => (
                <button key={l.id} type="button" className={s.menuItem} onClick={() => (choose({ country: country && l.country, league: l.id }), close())}>
                  <span className="truncate">{l.name}</span> {league?.id === l.id ? <span aria-hidden>✓</span> : <span className={`${s.mono} ${s.dim}`}>{l.code}</span>}
                </button>
              ))}
            </>
          )}
        </Dropdown>
      </div>
      <TileBody
        loading={loading}
        error={error}
        empty={xi.length >= 7 ? null : only ? "No player ratings for this selection yet" : "No matchday played in the last 3 weeks"}
      >
        <div className={s.pitch}>
          <svg
            viewBox="0 0 400 300"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <pattern id="totw-net" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <path d="M 0 0 L 0 6 M 0 0 L 6 0" stroke="rgba(255,255,255,0.22)" strokeWidth="0.7" />
              </pattern>
            </defs>

            {/* Touchlines & goal lines */}
            <rect x="12" y="14" width="376" height="272" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />

            {/* Halfway line, center circle & spot */}
            <line x1="12" y1="150" x2="388" y2="150" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <circle cx="200" cy="150" r="34" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <circle cx="200" cy="150" r="2.2" fill="rgba(255,255,255,0.35)" />

            {/* Top penalty area, 6-yard box, penalty spot & arc */}
            <rect x="108" y="14" width="184" height="52" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <rect x="154" y="14" width="92" height="20" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <circle cx="200" cy="48" r="1.8" fill="rgba(255,255,255,0.32)" />
            <path d="M 168 66 A 36 36 0 0 0 232 66" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />

            {/* Bottom penalty area, 6-yard box, penalty spot & arc */}
            <rect x="108" y="234" width="184" height="52" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
            <rect x="154" y="266" width="92" height="20" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <circle cx="200" cy="252" r="1.8" fill="rgba(255,255,255,0.32)" />
            <path d="M 168 234 A 36 36 0 0 1 232 234" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />

            {/* Corner arcs */}
            <path d="M 12 22 A 8 8 0 0 0 20 14" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <path d="M 380 14 A 8 8 0 0 0 388 22" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <path d="M 12 278 A 8 8 0 0 1 20 286" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
            <path d="M 380 286 A 8 8 0 0 1 388 278" fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />

            {/* Top goal with net */}
            <polygon points="172,14 176,3 224,3 228,14" fill="rgba(0,0,0,0.45)" />
            <polygon points="172,14 176,3 224,3 228,14" fill="url(#totw-net)" stroke="rgba(255,255,255,0.32)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line x1="172" y1="14" x2="176" y2="3" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <line x1="228" y1="14" x2="224" y2="3" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <line x1="172" y1="14" x2="228" y2="14" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />

            {/* Bottom goal with net */}
            <polygon points="172,286 176,297 224,297 228,286" fill="rgba(0,0,0,0.45)" />
            <polygon points="172,286 176,297 224,297 228,286" fill="url(#totw-net)" stroke="rgba(255,255,255,0.32)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line x1="172" y1="286" x2="176" y2="297" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <line x1="228" y1="286" x2="224" y2="297" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
            <line x1="172" y1="286" x2="228" y2="286" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
          </svg>
          {xi.map((p: any) => {
            const [x, y] = PITCH[p.role] || [50, 50];
            return (
              <Link key={p.role} href={playerHref(p.playerId)} className={s.pl} style={{ left: `${x}%`, top: `${y}%` }} title={`${p.role} · ${p.name}`}>
                <div className={s.plTop}>
                  <Crest url={p.badgeUrl} code={p.clubCode || ""} size={22} />
                  <b>
                    <Rating v={p.rating} />
                  </b>
                </div>
                <span>{p.name}</span>
              </Link>
            );
          })}
        </div>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── Sponda spotted ─────────────────────────────

export function SpottedTile() {
  const { data, loading, error } = useTileData<any>("spotted");
  return (
    <Tile k="spotted" title="Sponda spotted" href="/lab?view=insights">
      <TileBody loading={loading} error={error} empty={data?.cards?.length || data?.shortcuts?.length ? null : "Nothing spotted this week"}>
        {data?.cards?.length > 0 && (
          <div className={s.kp}>
            {data.cards.map((c: any) => (
              <Link key={c.key} href="/lab?view=insights">
                <div className={s.kpN} style={c.highlight ? { color: "var(--s-80)" } : undefined}>
                  {c.value}
                </div>
                <div className={s.kpL}>{c.label}</div>
                <div className={s.faces}>
                  {c.faces.map((f: any) => (
                    <span key={f.id} className={s.av}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {f.photoUrl && <img src={f.photoUrl} alt="" loading="lazy" />}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        )}
        <div className={s.sct}>
          {data?.shortcuts?.map((x: any) => (
            <Link key={x.id} href={`/lab?view=insights&shortcut=${x.id}`} className={s.chip}>
              {x.name}
            </Link>
          ))}
          <Link href="/lab?view=insights" className={`${s.chip} ml-auto`}>
            The Lab →
          </Link>
        </div>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── Watchlist activity ─────────────────────────────

const EVENT_ICON: Record<string, React.ReactNode> = {
  rating: <Star className="h-3.5 w-3.5" />,
  injury: <Plus className="h-3.5 w-3.5" />,
  move: <ArrowLeftRight className="h-3.5 w-3.5" />,
  status: <Circle className="h-3 w-3" />,
  added: <UserPlus className="h-3.5 w-3.5" />,
  contract: <Timer className="h-3.5 w-3.5" />,
  report: <FileText className="h-3.5 w-3.5" />,
};

export function ActivityTile() {
  const { expanded } = useHub();
  const { data, loading, error } = useTileData<any>("activity", {}, { full: expanded === "activity" });
  return (
    <Tile k="activity" title="Watchlist activity" href="/watchlist" footer="Watchlists →">
      <TileBody loading={loading} error={error} empty={data?.events?.length ? null : "No watchlist activity yet"}>
        <div className={s.ls}>
          {data?.events.map((e: any) => (
            <div key={e.id} className={s.ev}>
              <span className={s.evTm}>{ago(e.at)}</span>
              <span className={s.ico}>{EVENT_ICON[e.icon] || <Circle className="h-3 w-3" />}</span>
              <span className={s.evTx}>
                <Link href={playerHref(e.playerId)}>
                  <b>{shortName(e.name)}</b>
                </Link>{" "}
                {e.text}
              </span>
              <span>
                {e.rating != null ? (
                  <Rating v={e.rating} className="font-num text-[15px]" />
                ) : e.tag ? (
                  <span className={`${s.mono} ${s.alert}`}>{e.tag}</span>
                ) : e.tier ? (
                  <TierTag tier={e.tier} />
                ) : e.scout ? (
                  <span className={s.tag}>{e.scout}</span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      </TileBody>
    </Tile>
  );
}

// ───────────────────────────── Moves ─────────────────────────────

const moveDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function MovesTile() {
  const { expanded } = useHub();
  const { data, loading, error } = useTileData<any>("moves", {}, { full: expanded === "moves" });
  return (
    <Tile k="moves" title="Moves" href="/clubs?tab=moves" sub={data && `Last 30 days and upcoming · ${data.count}`}>
      <TileBody loading={loading} error={error} empty={data?.moves?.length ? null : "No moves in the last 30 days"}>
        <div className={s.ls}>
          {data?.moves.map((m: any) => (
            <div key={m.id} className={s.it} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
              <Avatar url={m.photoUrl} size={34} />
              <div className="min-w-0">
                <Link href={playerHref(m.playerId)} className={`${s.nm} block`}>
                  {shortName(m.name)}
                </Link>
                <div className={s.sb} style={{ whiteSpace: "normal" }}>
                  {m.from} → {m.to}
                  <span className={s.dim}>
                    {" "}
                    · {moveDay(m.date)}
                    {m.loanEnd ? " · back from loan" : m.loan ? " · loan" : ""}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5">
                <TierTag tier={m.fromTier} />
                <span className={s.dim}>→</span>
                <TierTag tier={m.toTier} />
              </span>
            </div>
          ))}
        </div>
      </TileBody>
    </Tile>
  );
}
