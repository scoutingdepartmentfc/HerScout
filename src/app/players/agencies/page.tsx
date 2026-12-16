"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StatusStates";
import { Chip, FilterPill, PopFooter, PopLabel } from "@/components/players/FilterBar";
import { NationalityPopover } from "@/components/players/FilterPopovers";
import { AgencyCreateForm } from "@/components/agencies/AgencyCreateForm";
import { BTN_LINE, BTN_MAIN, Flag, InitialsBox, TopModal } from "@/components/agencies/bits";
import { useAgencies } from "@/lib/agencies/useAgencies";
import { agencyStats } from "@/lib/agencies/stats";
import { matchesText } from "@/lib/agencies/names";
import { countryByName } from "@/lib/agencies/countries";
import { usePlayersList } from "@/lib/playersList";
import { scoreColor } from "@/lib/scorePalette";

type TypeFilter = "all" | "agency" | "independent";
const TYPES: [TypeFilter, string][] = [["all", "All"], ["agency", "Agency"], ["independent", "Independent"]];

function ChoicePopover<T extends string>({ title, options, value, onApply, close }: { title: string; options: [T, string][]; value: T; onApply: (v: T) => void; close: () => void }) {
  const [d, setD] = useState(value);
  return (
    <div>
      <PopLabel className="mb-2.5">{title}</PopLabel>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([id, label]) => (
          <Chip key={id} on={d === id} onClick={() => setD(id)}>
            {label}
          </Chip>
        ))}
      </div>
      <PopFooter onApply={() => (onApply(d), close())} />
    </div>
  );
}

function LeaguePopover({ options, value, onApply, close }: { options: string[]; value: string[]; onApply: (v: string[]) => void; close: () => void }) {
  const [d, setD] = useState(value);
  return (
    <div>
      <PopLabel className="mb-2.5">Leagues of their players</PopLabel>
      <div className="flex max-h-[260px] flex-wrap gap-1.5 overflow-y-auto">
        {options.map((l) => (
          <Chip key={l} on={d.includes(l)} onClick={() => setD(d.includes(l) ? d.filter((x) => x !== l) : [...d, l])}>
            {l}
          </Chip>
        ))}
        {!options.length && <span className="text-[12px] text-[var(--text-muted)]">No leagues yet.</span>}
      </div>
      <PopFooter onClear={() => setD([])} onApply={() => (onApply(d), close())} />
    </div>
  );
}

/** Agencies (15e): reached from Player Database. */
export default function AgenciesPage() {
  const router = useRouter();
  const { agencies, reps, loading, error, reload } = useAgencies();
  const { players, loading: playersLoading } = usePlayersList("all");
  const [q, setQ] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [type, setType] = useState<TypeFilter>("all");
  const [leagues, setLeagues] = useState<string[]>([]);
  const [soon, setSoon] = useState<"any" | "yes">("any");
  const [creating, setCreating] = useState(false);

  const rows = useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const ids = new Map<string, string[]>();
    for (const r of reps) {
      const l = ids.get(r.agencyId);
      if (l) l.push(r.playerId);
      else ids.set(r.agencyId, [r.playerId]);
    }
    return agencies.map((agency) => ({ agency, stats: agencyStats(ids.get(agency.id) || [], byId) })).sort((a, b) => b.stats.players - a.stats.players || a.agency.name.localeCompare(b.agency.name));
  }, [agencies, reps, players]);

  const shown = useMemo(
    () =>
      rows.filter(
        ({ agency: a, stats }) =>
          (!q.trim() || matchesText(a.name, q) || a.agents.some((g) => matchesText(g.name, q))) &&
          (!countries.length || (!!a.country && countries.includes(a.country))) &&
          (type === "all" || a.isIndependent === (type === "independent")) &&
          (!leagues.length || stats.leagues.some((l) => leagues.includes(l))) &&
          (soon === "any" || stats.contracts12m > 0)
      ),
    [rows, q, countries, type, leagues, soon]
  );

  const countryOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const a of agencies) if (a.country) n.set(a.country, (n.get(a.country) || 0) + 1);
    return Array.from(n, ([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
  }, [agencies]);
  const leagueOptions = useMemo(() => Array.from(new Set(rows.flatMap((r) => r.stats.leagues))).sort(), [rows]);
  const agents = agencies.reduce((n, a) => n + a.agents.length, 0);
  const open = (id: string) => router.push(`/players/agencies/${id}`);

  return (
    <div className="space-y-5 text-[var(--text)]">
      <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
        <Link href="/players" className="hover:text-[var(--text)]">Player Database</Link> / Agencies
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Agencies</h1>
          <p className="page-subtitle mt-2">Agencies and agents of the players in Sponda. Built by your team, shared across the organisation.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/players" className={BTN_LINE}>← Players</Link>
          <button type="button" onClick={() => setCreating(true)} className={BTN_MAIN}>+ New agency</button>
        </div>
      </div>

      <div className="relative z-30 flex min-h-[58px] flex-wrap items-center gap-2 border border-[var(--rule)] bg-[var(--panel)] px-3 py-2.5">
        <div className="flex h-[36px] w-[300px] max-w-full items-center gap-2 rounded-[2px] border border-[var(--rule-strong)] px-2.5 focus-within:border-[#5A5A57]">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agency or agent…" aria-label="Search agency or agent" className="w-full bg-transparent text-[13.5px] outline-none placeholder:text-[var(--text-muted)]" />
        </div>
        <FilterPill
          label="Country"
          value={!countries.length ? "All" : countries.length === 1 ? countries[0] : `${countries.length} countries`}
          active={countries.length > 0}
          popoverWidth={300}
          popover={(close) => <NationalityPopover options={countryOptions} value={countries} onApply={setCountries} close={close} />}
        />
        <FilterPill
          label="Type"
          value={TYPES.find(([id]) => id === type)![1]}
          active={type !== "all"}
          popoverWidth={280}
          popover={(close) => <ChoicePopover title="Type" options={TYPES} value={type} onApply={setType} close={close} />}
        />
        <FilterPill
          label="League"
          value={!leagues.length ? "All" : leagues.length === 1 ? leagues[0] : `${leagues.length} leagues`}
          active={leagues.length > 0}
          popoverWidth={340}
          popover={(close) => <LeaguePopover options={leagueOptions} value={leagues} onApply={setLeagues} close={close} />}
        />
        <FilterPill
          label="Contracts ≤ 12 m"
          value={soon === "any" ? "Any" : "With some"}
          active={soon !== "any"}
          popoverWidth={260}
          popover={(close) => <ChoicePopover title="Players with ≤ 12 months left" options={[["any", "Any"], ["yes", "With some"]]} value={soon} onApply={setSoon} close={close} />}
        />
        <span className="ml-auto font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
          {agencies.length} {agencies.length === 1 ? "agency" : "agencies"} · {agents} {agents === 1 ? "agent" : "agents"}
        </span>
      </div>

      <div className="overflow-x-auto border border-[var(--rule)] bg-[var(--panel)]">
        {loading ? (
          <LoadingState message="Loading agencies…" />
        ) : error ? (
          <ErrorState title="Agencies unavailable" message={error} onRetry={reload} />
        ) : !shown.length ? (
          <EmptyState
            title={agencies.length ? "No agencies match" : "No agencies yet"}
            description={agencies.length ? "Try another search or filter." : "Create the first one here, or from a player's profile."}
            actionLabel={agencies.length ? undefined : "+ New agency"}
            onAction={agencies.length ? undefined : () => setCreating(true)}
          />
        ) : (
          <table className="w-full min-w-[900px] text-[13.5px]">
            <thead>
              <tr className="border-b border-[var(--rule-strong)] font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)] [&>th]:px-3 [&>th]:py-3 [&>th]:font-normal">
                <th className="text-left">Agency</th>
                <th className="text-left">Type</th>
                <th>Players</th>
                <th className="text-left">Leagues</th>
                <th>Avg LGE</th>
                <th>Contracts ≤ 12 m</th>
                <th>Portfolios</th>
                <th aria-label="Open" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)]">
              {shown.map(({ agency: a, stats }) => (
                <tr key={a.id} onClick={() => open(a.id)} className="cursor-pointer hover:bg-white/[0.03] [&>td]:px-3 [&>td]:py-3">
                  <td>
                    <div className="flex items-center gap-3">
                      <InitialsBox name={a.name} size={36} />
                      <div className="min-w-0">
                        <Link href={`/players/agencies/${a.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">
                          {a.name}
                        </Link>
                        {a.country && (
                          <div className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-[var(--text-muted)]">
                            <Flag country={countryByName(a.country)} />
                            {a.country}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-[var(--text-muted)]">
                    {a.isIndependent ? "Independent" : `Agency · ${a.agents.length} ${a.agents.length === 1 ? "agent" : "agents"}`}
                  </td>
                  <td className="text-center font-num text-[17px] tabular-nums">{stats.players}</td>
                  <td className="text-[var(--text-muted)]" title={stats.leagues.join(" · ")}>
                    {stats.leagues.slice(0, 3).join(" · ") || "—"}
                    {stats.leagues.length > 3 && ` · +${stats.leagues.length - 3}`}
                  </td>
                  <td className="text-center font-num text-[17px] tabular-nums" style={stats.avgLeague != null ? { color: scoreColor(stats.avgLeague, 100) } : undefined}>
                    {stats.avgLeague ?? (playersLoading && stats.players ? "…" : "—")}
                  </td>
                  <td className={`text-center font-num text-[17px] tabular-nums ${stats.contracts12m ? "text-[var(--alert)]" : "text-[var(--text-dim)]"}`}>{stats.contracts12m || "—"}</td>
                  <td className="text-center font-mono text-[12px] text-[var(--text-muted)]">{a.portfolios ? `${a.portfolios} PDF` : "—"}</td>
                  <td className="text-right">
                    <span aria-hidden="true" className="inline-flex h-[28px] w-[28px] items-center justify-center border border-[var(--rule-strong)]">→</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <TopModal isOpen={creating} onClose={() => setCreating(false)} title="New agency" size="sm">
        {creating && <AgencyCreateForm submitLabel="Create agency" onCreated={(a) => open(a.id)} onUseExisting={open} onCancel={() => setCreating(false)} />}
      </TopModal>
    </div>
  );
}
