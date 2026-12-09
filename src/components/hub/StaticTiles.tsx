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
  const { data, loading, error } = useTileData<any>("totw");
  const xi = data?.players || [];
  const builderHref = xi.length ? `/builder?xi=${encodeURIComponent(xi.map((p: any) => `${p.role}:${p.playerId}`).join(","))}` : "/builder";
  return (
    <Tile
      k="totw"
      title="Team of the week"
      href={builderHref}
      sub={data && `${data.matchday ? `MD${data.matchday}` : "Last matchday"} · ${data.label || "All leagues"} · 1–10`}
      footer="Open in 11 Builder →"
    >
      <TileBody loading={loading} error={error} empty={xi.length >= 7 ? null : "No matchday played in the last 3 weeks"}>
        <div className={s.pitch}>
          {xi.map((p: any) => {
            const [x, y] = PITCH[p.role] || [50, 50];
            return (
              <Link key={p.role} href={playerHref(p.playerId)} className={s.pl} style={{ left: `${x}%`, top: `${y}%` }} title={`${p.role} · ${p.name}`}>
                <div className={s.plTop}>
                  <Crest url={p.badgeUrl} code={p.clubCode || ""} size={15} />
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

export function MovesTile() {
  const { expanded } = useHub();
  const { data, loading, error } = useTileData<any>("moves", {}, { full: expanded === "moves" });
  return (
    <Tile k="moves" title="Moves" href="/clubs?tab=moves" sub={data && `Detected this week · ${data.count}`}>
      <TileBody loading={loading} error={error} empty={data?.moves?.length ? null : "No moves detected this week"}>
        <div className={s.ls}>
          {data?.moves.map((m: any) => (
            <div key={m.id} className={s.it} style={{ gridTemplateColumns: "34px minmax(0,1fr) auto" }}>
              <Avatar url={m.photoUrl} size={34} />
              <div className="min-w-0">
                <Link href={playerHref(m.playerId)} className={`${s.nm} block`}>
                  {shortName(m.name)}
                </Link>
                <div className={s.sb}>
                  {m.from} → {m.to}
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
