"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Crest, hubStyles as s, Tile, TileBody, useHub, useTileData } from "./HubContext";

/** Must-watch today (SPEC_HUB §5, 12a / 12d). The highlighted (paper) tile. */

const fmtTime = (iso: string, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const fmtDay = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "2-digit", month: "short" }).format(new Date(iso)).replace(",", "");

function AssignChip({ a }: { a: any }) {
  return (
    <span className={`${s.asg} ${s.asgDone}`} title={`${a.scoutName} · ${a.mode}`}>
      <span className={s.ini}>{a.initials}</span>
      {a.scoutName.split(/\s+/).length > 1 ? `${a.scoutName.split(/\s+/)[0][0]}. ${a.scoutName.split(/\s+/).slice(1).join(" ")}` : a.scoutName} · {a.mode}
    </span>
  );
}

function AssignPopover({ match, tz, anchor, onClose, onDone }: { match: any; tz: string; anchor: DOMRect; onClose: () => void; onDone: () => void }) {
  const { call } = useHub();
  const [opts, setOpts] = useState<any>(null);
  const [scout, setScout] = useState<string | null>(match.assignment?.scoutId || null);
  const [mode, setMode] = useState<"video" | "live">(match.assignment?.mode || "video");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: anchor.bottom + 6, left: Math.max(12, anchor.right - 340) });

  useEffect(() => {
    call(`/api/hub/assign?matchId=${encodeURIComponent(match.id)}`).then(setOpts).catch((e) => setError(e.message));
  }, [call, match.id]);
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight || 0;
    if (anchor.bottom + 6 + h > window.innerHeight - 8) setPos((p) => ({ ...p, top: Math.max(8, anchor.top - h - 6) }));
  }, [opts, anchor]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onClose, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onClose);
    };
  }, [onClose]);

  const submit = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setError(null);
    try {
      if (method === "POST") await call("/api/hub/assign", { method, body: { matchId: match.id, scoutId: scout, mode } });
      else await call(`/api/hub/assign?matchId=${encodeURIComponent(match.id)}`, { method });
      onDone();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className={s.pop} style={{ position: "fixed", top: pos.top, left: pos.left }} role="dialog" aria-label="Assign scout">
      <div className={`${s.sec} !mt-0`}>
        Assign · {match.home.name} – {match.away.name} · {fmtTime(match.date, tz)}
      </div>
      {!opts && !error && <p className={s.empty}>Loading scouts…</p>}
      {opts?.scouts?.length === 0 && <p className={s.empty}>No scouts yet · add them in Settings</p>}
      <div className="max-h-[300px] overflow-y-auto">
        {opts?.scouts?.map((sc: any) => (
          <button key={sc.id} type="button" className={`${s.popSr} ${scout === sc.id ? s.popSrOn : ""}`} onClick={() => setScout(sc.id)} aria-pressed={scout === sc.id}>
            <span className={s.popIni}>{sc.initials}</span>
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-semibold">{sc.name}</span>
              <span className={`${s.sb} block`}>
                {sc.load}
                {sc.baseCity ? ` · lives in ${sc.baseCity}` : ""}
              </span>
            </span>
            {scout === sc.id ? (
              <span className={s.check}>
                <Check className="h-3.5 w-3.5" />
              </span>
            ) : (
              <span />
            )}
          </button>
        ))}
      </div>
      {error && <p className={`${s.mono} ${s.alert} mt-2`}>{error}</p>}
      <div className="mt-3 flex items-center gap-2 border-t border-[var(--rule)] pt-3">
        {(["video", "live"] as const).map((m) => (
          <button key={m} type="button" className={`${s.btn} ${mode === m ? s.btnPri : ""}`} onClick={() => setMode(m)} aria-pressed={mode === m}>
            {m}
          </button>
        ))}
        <span className="flex-1" />
        {match.assignment && (
          <button type="button" className={s.btn} disabled={busy} onClick={() => submit("DELETE")}>
            Unassign
          </button>
        )}
        <button type="button" className={`${s.btn} ${s.btnPri}`} disabled={busy || !scout} onClick={() => submit("POST")}>
          {match.assignment ? "Re-assign" : "Assign"}
        </button>
      </div>
    </div>
  );
}

export function MustWatchTile() {
  const { expanded, refresh, ctx } = useHub();
  const { data, loading, error } = useTileData<any>("mustwatch", {}, { full: expanded === "mustwatch" });
  const [pop, setPop] = useState<{ match: any; rect: DOMRect } | null>(null);
  const tz = data?.timezone || ctx?.profile?.timezone || "Europe/Madrid";
  const [first, ...rest] = data?.matches || [];
  const open = (match: any) => (e: React.MouseEvent<HTMLButtonElement>) => setPop({ match, rect: e.currentTarget.getBoundingClientRect() });
  const assignBtn = (m: any) =>
    m.assignment ? (
      <button type="button" onClick={open(m)} className="contents" title="Re-assign or unassign">
        <AssignChip a={m.assignment} />
      </button>
    ) : (
      <button type="button" className={s.asg} onClick={open(m)}>
        Assign ▾
      </button>
    );
  return (
    <Tile k="mustwatch" title="Must-watch today" small={fmtDay(new Date().toISOString(), tz)} href="/matches" paper tall footer="Ranked by targets + match level · Calendar →">
      <TileBody loading={loading} error={error} empty={first ? null : "No matches today in your leagues"}>
        {first && (
          <div>
            <div className={s.meta1}>
              #1 · {[first.league?.code, first.matchday ? `MD${first.matchday}` : null, first.timeConfirmed ? fmtTime(first.date, tz) : "TBC", first.venue].filter(Boolean).join(" · ")}
            </div>
            <div className={s.vs}>
              <Link href={`/clubs/${encodeURIComponent(first.home.id)}`} className={s.vsTm}>
                <Crest url={first.home.badgeUrl} code={first.home.code} size={44} />
                {first.home.name}
              </Link>
              <span className={s.vsK}>VS</span>
              <Link href={`/clubs/${encodeURIComponent(first.away.id)}`} className={s.vsTm}>
                <Crest url={first.away.badgeUrl} code={first.away.code} size={44} />
                {first.away.name}
              </Link>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <span className={s.eye}>
                ◉ {first.targets} target{first.targets === 1 ? "" : "s"} · {first.priority} priority
              </span>
              {assignBtn(first)}
            </div>
          </div>
        )}
        {rest.length > 0 && (
          <ul className={s.today}>
            {rest.map((m: any) => (
              <li key={m.id}>
                <span className={s.rk}>{m.rank}</span>
                <span className={`${s.mono} text-[#555]`}>{m.timeConfirmed ? fmtTime(m.date, tz) : "TBC"}</span>
                <span className="truncate">
                  {m.home.name} – {m.away.name}
                  <span className={`${s.mono} ml-1 text-[#888]`}>· {m.league?.code}</span>
                </span>
                <span className={s.eye} title={`${m.targets} targets · ${m.priority} priority`}>
                  ◉ {m.targets}
                </span>
                {assignBtn(m)}
              </li>
            ))}
          </ul>
        )}
      </TileBody>
      {pop && (
        <AssignPopover
          match={pop.match}
          tz={tz}
          anchor={pop.rect}
          onClose={() => setPop(null)}
          onDone={() => {
            setPop(null);
            refresh();
          }}
        />
      )}
    </Tile>
  );
}
