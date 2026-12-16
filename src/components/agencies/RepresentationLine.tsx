"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useScopedFetch } from "@/lib/useScopedFetch";
import { agenciesChanged, useAgencies } from "@/lib/agencies/useAgencies";
import { countryByName } from "@/lib/agencies/countries";
import { agencyKey, matchesText } from "@/lib/agencies/names";
import type { Agency, Agent, RepHistoryRow } from "@/lib/agencies/types";
import { AgencyCreateForm } from "./AgencyCreateForm";
import { AgentForm } from "./AgentForm";
import { BTN_LINE, BTN_MAIN, BTN_TEXT, ContactButtons, ErrorLine, FIELD, Flag, InitialsBox, LABEL, useDismiss } from "./bits";

type RepData = { current: { agency: Agency; agent: Agent | null; since: string } | null; history: RepHistoryRow[] };

/** Profile header line (15a): AGENCY [WS] Wasserman · Laura Ruiz · ☎ ✉ ✎. Not printed: contact data stays inside. */
export function RepresentationLine({ playerId }: { playerId: string }) {
  const { call } = useScopedFetch();
  const [data, setData] = useState<RepData | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    let off = false;
    setFailed(false);
    call<RepData>(`/api/players/${encodeURIComponent(playerId)}/representation`).then(
      (d) => !off && setData(d),
      () => !off && setFailed(true)
    );
    return () => {
      off = true;
    };
  }, [call, playerId]);
  useEffect(() => {
    setData(null);
    setOpen(false);
    return load();
  }, [load]);

  const cur = data?.current;
  return (
    <div ref={line} className="mt-2 flex min-h-[30px] flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] print:hidden">
      <span className={LABEL}>Agency</span>
      {failed ? (
        <button type="button" onClick={load} className={BTN_TEXT}>
          Could not load · Retry
        </button>
      ) : !data ? (
        <span className="text-[var(--text-dim)]">…</span>
      ) : cur ? (
        <>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className={`inline-flex items-center gap-2 rounded-[2px] border px-1 py-0.5 text-left ${open ? "border-[var(--paper)]" : "border-transparent hover:border-[var(--rule-strong)]"}`}
          >
            <InitialsBox name={cur.agency.name} size={24} />
            <span className="font-semibold text-[var(--text)]">{cur.agency.name}</span>
            {cur.agent && cur.agent.name !== cur.agency.name && <span className="text-[var(--text-muted)]">{cur.agent.name}</span>}
          </button>
          <ContactButtons phone={cur.agent?.phone || cur.agency.phones[0]} email={cur.agent?.email || cur.agency.emails[0]} who={cur.agent?.name || cur.agency.name} />
          <button type="button" onClick={() => setOpen(!open)} aria-label="Edit representation" title="Edit representation" className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[2px] border border-[var(--rule-strong)] text-[13px] text-[var(--text-muted)] hover:border-[#5A5A57] hover:text-[var(--text)]">
            ✎
          </button>
        </>
      ) : (
        <>
          <span className="text-[var(--text-dim)]">—</span>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={BTN_TEXT}>
            + Add
          </button>
        </>
      )}
      {open && data && (
        <RepresentationPopover
          anchor={line}
          playerId={playerId}
          data={data}
          onClose={() => setOpen(false)}
          onSaved={(d) => {
            setData(d);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB");

function RepresentationPopover({
  anchor,
  playerId,
  data,
  onClose,
  onSaved,
}: {
  anchor: React.RefObject<HTMLDivElement>;
  playerId: string;
  data: RepData;
  onClose: () => void;
  onSaved: (d: RepData) => void;
}) {
  const { call } = useScopedFetch();
  const { agencies, reps, loading, error: listError } = useAgencies();
  const [agencyId, setAgencyId] = useState<string | null>(data.current?.agency.id ?? null);
  const [agentId, setAgentId] = useState<string | null>(data.current?.agent?.id ?? null);
  const [query, setQuery] = useState(data.current?.agency.name ?? "");
  const [listOpen, setListOpen] = useState(!data.current);
  const [mode, setMode] = useState<"pick" | "create" | "agent" | "history">("pick");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useDismiss(true, onClose, box, anchor);

  // In <body>, under the line: the header cuts whatever sticks out of it
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + window.scrollY + 6, left: Math.max(12, Math.min(r.left, window.innerWidth - 442)) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  const players = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of reps) n.set(r.agencyId, (n.get(r.agencyId) || 0) + 1);
    return n;
  }, [reps]);
  const agency = agencies.find((a) => a.id === agencyId);
  const shown = useMemo(() => {
    const q = query.trim();
    const list = q && !(agency && q === agency.name) ? agencies.filter((a) => matchesText(a.name, q) || a.agents.some((g) => matchesText(g.name, q))) : agencies;
    return list.slice().sort((a, b) => (players.get(b.id) || 0) - (players.get(a.id) || 0)).slice(0, 8);
  }, [agencies, agency, query, players]);

  const pick = (a: { id: string; name: string }) => {
    setAgencyId(a.id);
    setAgentId(agencies.find((x) => x.id === a.id)?.agents.length === 1 ? agencies.find((x) => x.id === a.id)!.agents[0].id : null);
    setQuery(a.name);
    setListOpen(false);
    setMode("pick");
    setError(null);
  };

  const save = async (agencyTo: string | null, agentTo: string | null) => {
    setBusy(true);
    setError(null);
    try {
      const d = await call<RepData>(`/api/players/${encodeURIComponent(playerId)}/representation`, { method: "PUT", body: { agencyId: agencyTo, agentId: agentTo } });
      agenciesChanged();
      onSaved(d);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  const typed = query.trim();
  const unresolved = !agency || typed !== agency.name; // typed something without choosing it
  const changed = agencyId !== (data.current?.agency.id ?? null) || agentId !== (data.current?.agent?.id ?? null);

  if (!pos) return null;
  return createPortal(
    <div
      ref={box}
      role="dialog"
      aria-label="Representation"
      style={{ top: pos.top, left: pos.left }}
      className="absolute z-[60] w-[430px] max-w-[calc(100vw-24px)] rounded-[3px] border border-[#3A3A38] bg-[#161615] p-4 text-[var(--text)] shadow-[0_18px_40px_rgba(0,0,0,.6)] print:hidden"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="font-mono text-[12px] uppercase tracking-[0.05em]">{mode === "create" ? "New agency" : "Representation"}</span>
        <span className="flex items-center gap-3">
          {data.history.length > 0 && mode !== "create" && (
            <button type="button" onClick={() => setMode(mode === "history" ? "pick" : "history")} className={BTN_TEXT}>
              {mode === "history" ? "← Back" : `History (${data.history.length})`}
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className={BTN_TEXT}>
            ✕
          </button>
        </span>
      </div>

      {mode === "history" ? (
        <ul className="max-h-[300px] divide-y divide-[var(--rule)] overflow-y-auto">
          {data.history.map((h) => (
            <li key={h.id} className="flex items-baseline justify-between gap-3 py-2 text-[13.5px]">
              <span className="min-w-0 truncate">
                {h.agency}
                {h.agent && h.agent !== h.agency && <span className="text-[var(--text-muted)]"> · {h.agent}</span>}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                {day(h.since)} – {day(h.until!)}
              </span>
            </li>
          ))}
        </ul>
      ) : mode === "create" ? (
        <AgencyCreateForm
          initialName={typed}
          submitLabel="Create & link"
          onCreated={(a) => save(a.id, a.agentId)}
          onUseExisting={(id) => {
            const a = agencies.find((x) => x.id === id);
            if (a) pick(a);
          }}
          onCancel={() => setMode("pick")}
        />
      ) : (
        <>
          <span className={`${LABEL} mb-1.5 block`}>Agency</span>
          <input
            autoFocus={!data.current && !agencyId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setListOpen(true);
            }}
            onFocus={(e) => {
              e.target.select();
              setListOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && listOpen && typed) {
                e.preventDefault();
                const exact = shown.find((a) => agencyKey(a.name) === agencyKey(typed)) || (shown.length === 1 ? shown[0] : null);
                if (exact) pick(exact);
              }
            }}
            placeholder="Search agency or agent…"
            aria-label="Agency"
            className={FIELD}
          />
          {listOpen && (
            <div onMouseDown={(e) => e.preventDefault()} className="max-h-[260px] overflow-y-auto border border-t-0 border-[var(--rule-strong)]">
              {loading && <div className="px-3 py-2.5 text-[12.5px] text-[var(--text-muted)]">Loading…</div>}
              {shown.map((a) => (
                <button key={a.id} type="button" onClick={() => pick(a)} className={`flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-[13.5px] hover:bg-white/[0.06] ${a.id === agencyId ? "bg-white/[0.04]" : ""}`}>
                  <InitialsBox name={a.name} size={26} />
                  <span className="truncate">{a.name}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 font-mono text-[11px] uppercase text-[var(--text-muted)]">
                    <Flag country={countryByName(a.country)} />
                    {players.get(a.id) || 0} {players.get(a.id) === 1 ? "player" : "players"}
                  </span>
                </button>
              ))}
              {typed && unresolved && !loading && (
                <button type="button" onClick={() => setMode("create")} className="flex w-full items-center gap-2.5 border-t border-[var(--rule)] px-2.5 py-2 text-left text-[13.5px] hover:bg-white/[0.06]">
                  <span className="inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center border border-[var(--rule-strong)] font-mono text-[12px]">+</span>
                  <span className="truncate">Create agency “{typed}”</span>
                </button>
              )}
              {!loading && !typed && !shown.length && <div className="px-3 py-2.5 text-[12.5px] text-[var(--text-muted)]">No agencies yet. Type a name to create the first one.</div>}
            </div>
          )}

          {agency && !unresolved && (
            <div className="mt-3.5">
              <span className={`${LABEL} mb-1.5 block`}>Agent · from {agency.name}</span>
              {mode === "agent" ? (
                <AgentForm
                  agencyId={agency.id}
                  country={agency.country}
                  onCancel={() => setMode("pick")}
                  onSaved={(id) => {
                    setAgentId(id);
                    setMode("pick");
                  }}
                />
              ) : (
                <select
                  value={agentId ?? ""}
                  onChange={(e) => (e.target.value === "+" ? setMode("agent") : setAgentId(e.target.value || null))}
                  aria-label="Agent"
                  className={`${FIELD} [&>option]:bg-[#161615]`}
                >
                  <option value="">No agent</option>
                  {agency.agents.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                  <option value="+">+ New agent</option>
                </select>
              )}
              <p className="mt-3 text-[12px] leading-snug text-[var(--text-muted)]">
                Contact details come from the agency.{" "}
                <Link href={`/players/agencies/${agency.id}`} className="underline underline-offset-2 hover:text-[var(--text)]">
                  Edit them on its page
                </Link>
              </p>
            </div>
          )}
          <div className="mt-3">
            <ErrorLine>{error || listError}</ErrorLine>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2">
            {data.current && (
              <button type="button" disabled={busy} onClick={() => save(null, null)} className={`${BTN_TEXT} mr-auto`}>
                Remove agency
              </button>
            )}
            <button type="button" onClick={onClose} className={BTN_LINE}>
              Cancel
            </button>
            <button type="button" disabled={busy || !agency || unresolved || !changed || mode === "agent"} onClick={() => save(agencyId, agentId)} className={BTN_MAIN}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
