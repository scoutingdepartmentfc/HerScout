"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Table, TableBody, TableHeader } from "@/components/ui/Table";
import { ErrorState, LoadingState } from "@/components/ui/StatusStates";
import { PlayerListHeader, PlayerListRow, ageFromBirthDate, type PlayerListItem, type PlayerListSortKey } from "@/components/players/PlayerListRow";
import { FilterPill, RangePopover, rangeLabel } from "@/components/players/FilterBar";
import { ContractPopover, LevelPopover, NationalityPopover } from "@/components/players/FilterPopovers";
import { PositionPopover, positionsLabel } from "@/components/players/PitchPositionPicker";
import { ScoreModeSwitch } from "@/components/scouting/ScoreModeSwitch";
import { AgencyEditForm } from "@/components/agencies/AgencyEditForm";
import { AgentForm } from "@/components/agencies/AgentForm";
import { PortfoliosCard } from "@/components/agencies/PortfoliosCard";
import { BTN_LINE, BTN_TEXT, ContactButtons, ErrorLine, Flag, InitialsBox, LABEL, TopModal } from "@/components/agencies/bits";
import { useThemeContext } from "@/context/ThemeContext";
import { useScoreMode } from "@/context/ScoreModeContext";
import { agenciesChanged, useAgencies } from "@/lib/agencies/useAgencies";
import { agencyStats } from "@/lib/agencies/stats";
import { countryByName, phoneCountry } from "@/lib/agencies/countries";
import { formatPhone } from "@/lib/agencies/phone";
import type { Agency, Portfolio } from "@/lib/agencies/types";
import { EMPTY_CONTRACT, contractActive, contractLabel, levelsLabel, matchesContract, matchesLevel, matchesNationality, type ContractFilter } from "@/lib/playerFilters";
import { usePlayersList } from "@/lib/playersList";
import { sortPlayers } from "@/lib/playerSort";
import { scoreColor } from "@/lib/scorePalette";
import { useScopedFetch } from "@/lib/useScopedFetch";

type AgencyData = { agency: Agency; portfolios: Portfolio[]; reps: { playerId: string; agentId: string | null }[] };
const CARD = "rounded-[3px] border border-[var(--rule)] bg-[var(--panel)] p-5";
const CARD_TITLE = "font-mono text-[12px] uppercase tracking-[0.05em]";

const Stat = ({ label, children, color }: { label: string; children: React.ReactNode; color?: string }) => (
  <div>
    <div className={LABEL}>{label}</div>
    <div className="mt-1 font-num text-[28px] leading-none tabular-nums" style={{ color }}>{children}</div>
  </div>
);

/** Agency page (15f): contact, agents, PDFs and its players with the Player Database row. */
export default function AgencyPage() {
  const id = String(useParams()?.id || "");
  const router = useRouter();
  const { call } = useScopedFetch();
  const { isPlatformAdmin } = useThemeContext();
  const { scoreMode } = useScoreMode();
  const { agencies } = useAgencies();
  const { players, loading: playersLoading } = usePlayersList("all");
  const [data, setData] = useState<AgencyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [agentForm, setAgentForm] = useState<string | null>(null); // agent id or "new"

  const load = useCallback(() => {
    call<AgencyData>(`/api/agencies/${id}`).then(
      (d) => {
        setData(d);
        setError(null);
      },
      (e) => setError(e.message)
    );
  }, [call, id]);
  useEffect(load, [load]);

  const [positions, setPositions] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [nat, setNat] = useState<string[]>([]);
  const [contract, setContract] = useState<ContractFilter>(EMPTY_CONTRACT);
  const [age, setAge] = useState<[number, number]>([15, 42]);
  const [agentIds, setAgentIds] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: PlayerListSortKey; dir: "asc" | "desc" }>({ key: "nota_global", dir: "desc" });

  const agentOf = useMemo(() => new Map((data?.reps || []).map((r) => [r.playerId, r.agentId])), [data]);
  const own = useMemo(() => players.filter((p) => agentOf.has(p.id)), [players, agentOf]);
  const stats = useMemo(() => agencyStats(Array.from(agentOf.keys()), new Map(own.map((p) => [p.id, p]))), [agentOf, own]);
  const natOptions = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of own) if (p.country) n.set(p.country, (n.get(p.country) || 0) + 1);
    return Array.from(n, ([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
  }, [own]);
  const shown = useMemo(() => {
    const wanted = positions.map((x) => x.toLowerCase());
    const list = own.filter((p) => {
      const pos = (p.position || "").toLowerCase();
      const grp = (p.grupoDemarcacion || "").toLowerCase();
      if (wanted.length && !wanted.some((w) => pos.includes(w) || grp.includes(w))) return false;
      if (!matchesLevel(p.leagueLevel, levels) || !matchesNationality(p.country, nat) || !matchesContract(p.contractUntil, contract)) return false;
      if (agentIds && agentOf.get(p.id) !== agentIds) return false;
      const years = ageFromBirthDate(p.birthDate);
      return !((age[0] > 15 && (years == null || years < age[0])) || (age[1] < 42 && (years == null || years > age[1])));
    });
    return sortPlayers(list as unknown as PlayerListItem[], sort.key, sort.dir);
  }, [own, positions, levels, nat, contract, agentIds, agentOf, age, sort]);

  if (error && !data) return <ErrorState title="Agency unavailable" message={error} onRetry={load} />;
  if (!data) return <LoadingState message="Loading agency…" />;

  const a = data.agency;
  const perAgent = (agentId: string) => data.reps.filter((r) => r.agentId === agentId).length;
  const agent = a.agents.find((g) => g.id === agentIds);
  const closeForm = () => {
    setAgentForm(null);
    load();
  };
  const removeAgent = async (agentId: string, name: string) => {
    if (!window.confirm(`Delete ${name}? Their players stay with ${a.name}, without an agent.`)) return;
    setAgentError(null);
    try {
      await call(`/api/agencies/${a.id}/agents?agentId=${agentId}`, { method: "DELETE" });
      if (agentIds === agentId) setAgentIds(null);
      agenciesChanged();
      load();
    } catch (e: any) {
      setAgentError(e.message);
    }
  };

  return (
    <div className="space-y-5 text-[var(--text)]">
      <nav aria-label="Breadcrumb" className="font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--text-muted)]">
        <Link href="/players" className="hover:text-[var(--text)]">Player Database</Link> /{" "}
        <Link href="/players/agencies" className="hover:text-[var(--text)]">Agencies</Link> / {a.name}
      </nav>

      <header className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-5">
          <InitialsBox name={a.name} size={72} />
          <div className="min-w-0">
            <h1 className="page-title break-words">{a.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11.5px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              <Flag country={countryByName(a.country)} />
              {a.country && <span>{a.country} ·</span>}
              <span>{a.isIndependent ? "Independent" : `Agency · ${a.agents.length} ${a.agents.length === 1 ? "agent" : "agents"}`}</span>
              {a.website && (
                <a href={a.website} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--text)]">
                  · {a.website.replace(/^https?:\/\/(www\.)?/, "")} ↗
                </a>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-7">
          <Stat label="Players">{stats.players}</Stat>
          <Stat label="Avg LGE" color={stats.avgLeague != null ? scoreColor(stats.avgLeague, 100) : undefined}>{stats.avgLeague ?? "—"}</Stat>
          <Stat label="Leagues">{stats.leagues.length}</Stat>
          <Stat label="Contracts ≤ 12 m" color={stats.contracts12m ? "var(--alert)" : undefined}>{stats.contracts12m}</Stat>
          <button type="button" onClick={() => setEditing(true)} className={BTN_LINE}>✎ Edit</button>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3 print:hidden">
        <section className={CARD}>
          <h2 className={`${CARD_TITLE} border-b border-[var(--rule)] pb-3`}>Contact</h2>
          <div className="divide-y divide-[var(--rule)]">
            {a.phones.map((p) => (
              <div key={p} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                <span className={`${LABEL} w-[58px]`}>Phone</span>
                <Flag country={phoneCountry(p)} />
                <span className="font-mono">{formatPhone(p)}</span>
                <span className="ml-auto"><ContactButtons phone={p} who={a.name} /></span>
              </div>
            ))}
            {a.emails.map((m) => (
              <div key={m} className="flex items-center gap-3 py-2.5 text-[13.5px]">
                <span className={`${LABEL} w-[58px]`}>Email</span>
                <span className="min-w-0 truncate">{m}</span>
                <span className="ml-auto"><ContactButtons email={m} who={a.name} /></span>
              </div>
            ))}
          </div>
          {!a.phones.length && !a.emails.length && (
            <button type="button" onClick={() => setEditing(true)} className={`${BTN_TEXT} mt-3`}>+ Add phone or email</button>
          )}
          {a.notes && <p className="mt-3 whitespace-pre-wrap text-[13px] text-[var(--text-muted)]">{a.notes}</p>}
        </section>

        <section className={CARD}>
          <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
            <h2 className={CARD_TITLE}>Agents · {a.agents.length}</h2>
            <button type="button" onClick={() => setAgentForm("new")} className={BTN_TEXT}>+ Add</button>
          </div>
          <ul className="divide-y divide-[var(--rule)]">
            {a.agents.map((g) => (
              <li key={g.id} className="py-3">
                {agentForm === g.id ? (
                  <AgentForm agencyId={a.id} country={a.country} agent={g} onSaved={closeForm} onCancel={() => setAgentForm(null)} />
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13.5px] font-semibold">{g.name}</span>
                      <span className="shrink-0 font-mono text-[11px] uppercase text-[var(--text-muted)]">{perAgent(g.id)} {perAgent(g.id) === 1 ? "player" : "players"}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words font-mono text-[12px] text-[var(--text-muted)]">{[g.phone && formatPhone(g.phone), g.email].filter(Boolean).join(" · ") || "No contact details"}</span>
                      <ContactButtons phone={g.phone} email={g.email} who={g.name} />
                    </div>
                    <div className="mt-1.5 flex gap-3">
                      <button type="button" onClick={() => setAgentForm(g.id)} className={BTN_TEXT}>Edit</button>
                      {isPlatformAdmin && <button type="button" onClick={() => removeAgent(g.id, g.name)} className={BTN_TEXT}>Delete</button>}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          {agentForm === "new" && <div className="mt-3"><AgentForm agencyId={a.id} country={a.country} onSaved={closeForm} onCancel={() => setAgentForm(null)} /></div>}
          {!a.agents.length && agentForm !== "new" && <p className="mt-3 text-[13px] text-[var(--text-muted)]">No agents yet.</p>}
          <div className="mt-2"><ErrorLine>{agentError}</ErrorLine></div>
        </section>

        <PortfoliosCard agencyId={a.id} portfolios={data.portfolios} isAdmin={isPlatformAdmin} onChanged={load} />
      </div>

      <section className="border border-[var(--rule)] bg-[var(--panel)]">
        <div className="relative z-20 flex flex-wrap items-center gap-2 border-b border-[var(--rule)] px-4 py-3">
          <h2 className={`${CARD_TITLE} mr-2`}>Players · {shown.length === own.length ? stats.players : `${shown.length} of ${stats.players}`}</h2>
          <FilterPill label="Position" value={positionsLabel(positions)} active={positions.length > 0} popoverWidth={360} popover={(close) => <PositionPopover value={positions} onApply={setPositions} close={close} />} />
          <FilterPill label="Level" value={levelsLabel(levels)} active={levels.length > 0} popoverWidth={260} popover={(close) => <LevelPopover value={levels} onApply={setLevels} close={close} />} />
          <FilterPill label="Nationality" value={!nat.length ? "Any" : nat.length === 1 ? nat[0] : `${nat.length} countries`} active={nat.length > 0} popoverWidth={300} popover={(close) => <NationalityPopover options={natOptions} value={nat} onApply={setNat} close={close} />} />
          <FilterPill label="Contract" value={contractLabel(contract)} active={contractActive(contract)} popoverWidth={330} popover={(close) => <ContractPopover value={contract} onApply={setContract} close={close} />} />
          <FilterPill label="Age" value={rangeLabel(age[0], age[1], 15, 42)} active={age[0] > 15 || age[1] < 42} popoverWidth={300} popover={(close) => <RangePopover title="Age" min={15} max={42} lo={age[0]} hi={age[1]} close={close} onApply={(lo, hi) => setAge([lo, hi])} />} />
          {a.agents.length > 1 && (
            <select value={agentIds ?? ""} onChange={(e) => setAgentIds(e.target.value || null)} aria-label="Agent" className={`h-[34px] rounded-full border bg-transparent px-3 text-[13px] outline-none [&>option]:bg-[#161615] ${agent ? "border-[var(--paper)]" : "border-[var(--rule-strong)]"}`}>
              <option value="">All agents</option>
              {a.agents.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
          <span className="ml-auto flex items-center gap-4">
            <ScoreModeSwitch />
            <Link href={`/players?agency=${a.id}`} className={BTN_TEXT}>All filters in Player Database →</Link>
          </span>
        </div>
        {!stats.players ? (
          <p className="px-4 py-10 text-center text-[13px] text-[var(--text-muted)]">No players yet. Link them from their profile, next to “Agency”.</p>
        ) : playersLoading && !own.length ? (
          <LoadingState message="Loading players…" />
        ) : !shown.length ? (
          <p className="px-4 py-10 text-center text-[13px] text-[var(--text-muted)]">No player matches these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <PlayerListHeader scoreMode={scoreMode} sortBy={sort.key} sortOrder={sort.dir} onSort={(key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))} />
              </TableHeader>
              <TableBody className="divide-y divide-[var(--rule)]">
                {shown.map((p) => <PlayerListRow key={p.id} player={p} scoreMode={scoreMode} />)}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <TopModal isOpen={editing} onClose={() => setEditing(false)} title="Edit agency" size="md">
        {editing && (
          <AgencyEditForm
            agency={a}
            others={agencies.filter((x) => x.id !== a.id)}
            isAdmin={isPlatformAdmin}
            onCancel={() => setEditing(false)}
            onDeleted={() => router.push("/players/agencies")}
            onSaved={() => {
              setEditing(false);
              load();
            }}
          />
        )}
      </TopModal>
    </div>
  );
}
