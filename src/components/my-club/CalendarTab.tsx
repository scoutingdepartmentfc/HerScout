"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import type { RosterPlayerRow } from "./RosterTab";

interface CalendarMatch {
  id: string;
  date: string;
  status: string;
  week: number | null;
  venue: string | null;
  competition: string | null;
  isHome: boolean;
  homeScore: number | null;
  awayScore: number | null;
  rivalId: string | null;
  rivalName: string;
  rivalFullName: string;
  rivalBadgeUrl: string | null;
}

interface CalendarMeeting {
  id: string;
  with_type: "player" | "agent" | "other";
  player_id: string | null;
  agent_id: string | null;
  other_name: string | null;
  meeting_at: string;
  location: string | null;
  meeting_type: string;
  topics_before: string | null;
  summary_after: string | null;
  displayName: string;
  playerName: string | null;
  agentName: string | null;
  photoUrl: string | null;
}

interface CalendarTrip {
  id: string;
  match_id: string | null;
  title: string;
  out_at: string;
  out_transport: string;
  out_from: string | null;
  out_to: string | null;
  back_at: string | null;
  back_transport: string | null;
  back_from: string | null;
  back_to: string | null;
  hotel_name: string | null;
  hotel_nights: number | null;
  players_count: number | null;
  staff_count: number | null;
  cost: number;
}

function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function downloadIcs(m: CalendarMatch, clubName: string) {
  const start = new Date(m.date);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const title = m.isHome ? `${clubName} vs ${m.rivalFullName}` : `${m.rivalFullName} vs ${clubName}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sponda//MyClub//EN",
    "BEGIN:VEVENT",
    `UID:${m.id}@sponda`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${title}`,
    m.venue ? `LOCATION:${m.venue}` : "",
    m.competition ? `DESCRIPTION:${m.competition}${m.week ? ` · MD${m.week}` : ""}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${m.rivalName.replace(/\s+/g, "_")}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function CalendarTab({
  orgQuery,
  clubName,
  hasFinanceAccess,
  meetTarget,
  onClearMeetTarget,
  onOpenOpponent,
  onOpenFinance,
}: {
  orgQuery: string;
  clubName: string;
  hasFinanceAccess: boolean;
  meetTarget: RosterPlayerRow | null;
  onClearMeetTarget: () => void;
  onOpenOpponent: (rivalId: string | null) => void;
  onOpenFinance: () => void;
}) {
  const [cursor, setCursor] = useState(() => new Date());
  const [matches, setMatches] = useState<CalendarMatch[]>([]);
  const [meetings, setMeetings] = useState<CalendarMeeting[]>([]);
  const [trips, setTrips] = useState<CalendarTrip[]>([]);
  const [loading, setLoading] = useState(true);

  const [showMatches, setShowMatches] = useState(true);
  const [showMeetings, setShowMeetings] = useState(true);
  const [showTrips, setShowTrips] = useState(true);

  const [selectedMatch, setSelectedMatch] = useState<CalendarMatch | null>(null);
  const [selectedMeeting, setSelectedMeeting] = useState<CalendarMeeting | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<CalendarTrip | null>(null);

  const [addMenu, setAddMenu] = useState(false);
  const [creating, setCreating] = useState<"meeting" | "trip" | null>(null);

  // Meeting form state
  const [rosterOptions, setRosterOptions] = useState<RosterPlayerRow[]>([]);
  const [mWithType, setMWithType] = useState<"player" | "agent" | "other">("player");
  const [mPlayerId, setMPlayerId] = useState<string>("");
  const [mAgentId, setMAgentId] = useState<string>("");
  const [mOtherName, setMOtherName] = useState("");
  const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mTime, setMTime] = useState("10:30");
  const [mLocation, setMLocation] = useState("Club office");
  const [mType, setMType] = useState<"contract" | "1on1" | "medical" | "scouting" | "other">("1on1");
  const [mTopics, setMTopics] = useState("");

  // Trip form state
  const [tTitle, setTTitle] = useState("");
  const [tOutDate, setTOutDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tOutTime, setTOutTime] = useState("14:00");
  const [tOutTransport, setTOutTransport] = useState<"plane" | "train" | "bus">("plane");
  const [tOutFrom, setTOutFrom] = useState("");
  const [tOutTo, setTOutTo] = useState("");
  const [tBackDate, setTBackDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tBackTime, setTBackTime] = useState("10:00");
  const [tHotel, setTHotel] = useState("");
  const [tNights, setTNights] = useState(1);
  const [tPlayers, setTPlayers] = useState(22);
  const [tStaff, setTStaff] = useState(9);
  const [tCost, setTCost] = useState("");

  const month = monthKeyOf(cursor);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sep = orgQuery ? "&" : "?";
      const res = await fetch(`/api/my-club/calendar${orgQuery}${sep}month=${month}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMatches(data.matches || []);
        setMeetings(data.meetings || []);
        setTrips(data.trips || []);
        if (data.matches?.length && !selectedMatch) setSelectedMatch(data.matches[0]);
      }
    } finally {
      setLoading(false);
    }
  }, [orgQuery, month]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  // Load roster options for the meeting form
  useEffect(() => {
    if (creating !== "meeting" && !meetTarget) return;
    fetch(`/api/my-club/roster${orgQuery}`)
      .then((r) => (r.ok ? r.json() : { roster: [] }))
      .then((d) => setRosterOptions(d.roster || []))
      .catch(() => {});
  }, [creating, meetTarget, orgQuery]);

  // Pre-fill meeting form when opened from Roster -> Meet
  useEffect(() => {
    if (!meetTarget) return;
    setCreating("meeting");
    setMWithType("player");
    setMPlayerId(meetTarget.id);
    setMAgentId(meetTarget.agentId || "");
    setMType("contract");
    setMTopics("");
    onClearMeetTarget();
  }, [meetTarget, onClearMeetTarget]);

  const calendarCells = useMemo(() => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const first = new Date(y, m, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: { day: number | null; key: string | null }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ day: null, key: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        key: `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, key: null });
    return cells;
  }, [cursor]);

  const saveMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    const iso = new Date(`${mDate}T${mTime}:00`).toISOString();
    const res = await fetch(`/api/my-club/calendar${orgQuery}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "meeting",
        withType: mWithType,
        playerId: mWithType === "player" ? mPlayerId || null : null,
        agentId: mWithType === "agent" ? mAgentId || null : null,
        otherName: mWithType === "other" ? mOtherName : null,
        meetingAt: iso,
        location: mLocation,
        meetingType: mType,
        topicsBefore: mTopics,
      }),
    });
    if (res.ok) {
      setCreating(null);
      await load();
    }
  };

  const saveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/my-club/calendar${orgQuery}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "trip",
        title: tTitle || `Trip · ${tOutFrom} → ${tOutTo}`,
        outAt: new Date(`${tOutDate}T${tOutTime}:00`).toISOString(),
        outTransport: tOutTransport,
        outFrom: tOutFrom,
        outTo: tOutTo,
        backAt: tBackDate ? new Date(`${tBackDate}T${tBackTime}:00`).toISOString() : null,
        backTransport: tOutTransport,
        backFrom: tOutTo,
        backTo: tOutFrom,
        hotelName: tHotel,
        hotelNights: tNights,
        playersCount: tPlayers,
        staffCount: tStaff,
        cost: Number(tCost || 0),
      }),
    });
    if (res.ok) {
      setCreating(null);
      await load();
    }
  };

  const updateMeetingSummary = async (id: string, summaryAfter: string) => {
    await fetch(`/api/my-club/calendar${orgQuery}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "meeting", id, summaryAfter }),
    });
    await load();
  };

  const selectedPlayerForMeet = rosterOptions.find((p) => p.id === mPlayerId);
  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" }).toUpperCase();

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4 items-start">
      {/* Month grid */}
      <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-2xl font-extrabold uppercase text-white">{monthLabel}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
                className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-xs text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
                className="px-2 py-0.5 border border-[var(--panel-border)] font-mono text-xs text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                ›
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 relative">
            {[
              { label: "MATCHES", on: showMatches, toggle: () => setShowMatches((v) => !v) },
              { label: "MEETINGS", on: showMeetings, toggle: () => setShowMeetings((v) => !v) },
              { label: "TRIPS", on: showTrips, toggle: () => setShowTrips((v) => !v) },
            ].map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={f.toggle}
                className={`px-2.5 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                  f.on
                    ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
                    : "border-[var(--panel-border)] text-[var(--text-dim)]"
                }`}
              >
                {f.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setAddMenu((v) => !v)}
              className="px-3 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              + ADD ▾
            </button>
            {addMenu && (
              <div className="absolute right-0 top-full mt-1 z-20 w-36 border border-[var(--rule-strong)] bg-[#0E0E0D] p-1 space-y-0.5">
                <button
                  type="button"
                  onClick={() => { setCreating("meeting"); setAddMenu(false); }}
                  className="w-full text-left px-2.5 py-1.5 font-mono text-[10.5px] uppercase text-white hover:bg-white/10"
                >
                  + Meeting
                </button>
                <button
                  type="button"
                  onClick={() => { setCreating("trip"); setAddMenu(false); }}
                  className="w-full text-left px-2.5 py-1.5 font-mono text-[10.5px] uppercase text-white hover:bg-white/10"
                >
                  + Trip
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Grid header */}
        <div className="grid grid-cols-7 border-t border-l border-[var(--rule)] font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
          {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
            <div key={d} className="px-2 py-1.5 border-r border-b border-[var(--rule)]">
              {d}
            </div>
          ))}
          {calendarCells.map((cell, idx) => {
            if (!cell.key) {
              return <div key={`e-${idx}`} className="min-h-[96px] border-r border-b border-[var(--rule)] bg-[#0C0C0C]/50" />;
            }
            const dayMatches = showMatches ? matches.filter((m) => dayKey(m.date) === cell.key) : [];
            const dayMeetings = showMeetings ? meetings.filter((m) => dayKey(m.meeting_at) === cell.key) : [];
            const dayTrips = showTrips ? trips.filter((t) => dayKey(t.out_at) === cell.key) : [];
            return (
              <div key={cell.key} className="min-h-[96px] border-r border-b border-[var(--rule)] p-1.5 space-y-1">
                <div className="font-mono text-[10px] text-[var(--text-dim)]">{cell.day}</div>

                {dayMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { setSelectedMatch(m); setSelectedMeeting(null); setSelectedTrip(null); }}
                    className="w-full text-left px-1.5 py-1 bg-[var(--paper)] text-[var(--ink)] flex items-center gap-1.5 text-[10px] font-bold cursor-pointer"
                  >
                    <EscudoEquipo teamName={m.rivalName} badgeUrl={m.rivalBadgeUrl || undefined} size="xs" className="shrink-0" />
                    <span className="truncate">{m.rivalName} · {hhmm(m.date)}</span>
                  </button>
                ))}

                {dayMeetings.map((mt) => {
                  const past = new Date(mt.meeting_at).getTime() <= Date.now();
                  const needsSummary = past && !mt.summary_after;
                  return (
                    <button
                      key={mt.id}
                      type="button"
                      onClick={() => { setSelectedMeeting(mt); setSelectedMatch(null); setSelectedTrip(null); }}
                      className="w-full text-left px-1.5 py-1 border border-[var(--panel-border)] bg-[#0E0E0D] text-[10px] text-[var(--text)] hover:border-white cursor-pointer"
                    >
                      <div className="truncate font-semibold">{mt.displayName} · {hhmm(mt.meeting_at)}</div>
                      {needsSummary && <div className="font-mono text-[8.5px] uppercase text-[#F4C35C]">ADD SUMMARY</div>}
                    </button>
                  );
                })}

                {dayTrips.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => { setSelectedTrip(tr); setSelectedMatch(null); setSelectedMeeting(null); }}
                    className="w-full text-left px-1.5 py-1 border border-dashed border-[var(--rule-strong)] text-[10px] text-[var(--text-muted)] hover:text-white cursor-pointer"
                  >
                    <div className="truncate">✈ {tr.out_from || "Trip"} → {tr.out_to || ""} · {hhmm(tr.out_at)}</div>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        {loading && <div className="font-mono text-[10px] text-[var(--text-dim)]">Updating calendar...</div>}
      </div>

      {/* Right detail / create panel */}
      <div className="space-y-4">
        {creating === "meeting" && (
          <form onSubmit={saveMeeting} className="border border-[var(--rule-strong)] bg-[var(--panel)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-display text-xl font-extrabold uppercase text-white">NEW MEETING</div>
              <button type="button" onClick={() => setCreating(null)} className="font-mono text-[10px] text-[var(--text-dim)]">ESC ×</button>
            </div>

            <div className="flex flex-wrap gap-1">
              {(["player", "agent", "other"] as const).map((wt) => (
                <button
                  key={wt}
                  type="button"
                  onClick={() => setMWithType(wt)}
                  className={`px-2 py-1 border font-mono text-[10px] uppercase cursor-pointer ${
                    mWithType === wt ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {wt}
                </button>
              ))}
            </div>

            {mWithType === "player" && (
              <div className="space-y-1">
                <select
                  value={mPlayerId}
                  onChange={(e) => {
                    setMPlayerId(e.target.value);
                    const pl = rosterOptions.find((x) => x.id === e.target.value);
                    if (pl?.agentId) setMAgentId(pl.agentId);
                  }}
                  className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
                >
                  <option value="">Select player...</option>
                  {rosterOptions.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.position})</option>
                  ))}
                </select>
                {selectedPlayerForMeet?.agentId && (
                  <button
                    type="button"
                    onClick={() => setMWithType("agent")}
                    className="font-mono text-[10px] underline text-[var(--text-muted)] hover:text-white"
                  >
                    Switch to her agent ({selectedPlayerForMeet.agentName})
                  </button>
                )}
              </div>
            )}

            {mWithType === "agent" && (
              <input
                value={mOtherName}
                onChange={(e) => setMOtherName(e.target.value)}
                placeholder={selectedPlayerForMeet?.agentName || "Agent name..."}
                className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
              />
            )}

            {mWithType === "other" && (
              <input
                required
                value={mOtherName}
                onChange={(e) => setMOtherName(e.target.value)}
                placeholder="Name (board, physio, etc.)"
                className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white"
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={mDate} onChange={(e) => setMDate(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="time" value={mTime} onChange={(e) => setMTime(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>

            <input value={mLocation} onChange={(e) => setMLocation(e.target.value)} placeholder="Where (place or link)" className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />

            <div className="flex flex-wrap gap-1">
              {(["contract", "1on1", "medical", "scouting", "other"] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setMType(tp)}
                  className={`px-2 py-0.5 border font-mono text-[9.5px] uppercase cursor-pointer ${
                    mType === tp ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold" : "border-[var(--panel-border)] text-[var(--text-muted)]"
                  }`}
                >
                  {tp === "1on1" ? "1:1" : tp}
                </button>
              ))}
            </div>

            <textarea rows={2} value={mTopics} onChange={(e) => setMTopics(e.target.value)} placeholder="Topics to discuss (before)..." className="w-full p-2 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreating(null)} className="px-2.5 py-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">CANCEL</button>
              <button type="submit" className="px-3 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase">SAVE TO CALENDAR</button>
            </div>
          </form>
        )}

        {creating === "trip" && (
          <form onSubmit={saveTrip} className="border border-[var(--rule-strong)] bg-[var(--panel)] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="font-display text-xl font-extrabold uppercase text-white">NEW TRIP</div>
              <button type="button" onClick={() => setCreating(null)} className="font-mono text-[10px] text-[var(--text-dim)]">ESC ×</button>
            </div>
            <input required value={tTitle} onChange={(e) => setTTitle(e.target.value)} placeholder="Title (e.g. Sevilla FC · Copa QF)" className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            <div className="grid grid-cols-2 gap-2">
              <input value={tOutFrom} onChange={(e) => setTOutFrom(e.target.value)} placeholder="From (Madrid)" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input value={tOutTo} onChange={(e) => setTOutTo(e.target.value)} placeholder="To (Sevilla)" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={tOutDate} onChange={(e) => setTOutDate(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="time" value={tOutTime} onChange={(e) => setTOutTime(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={tBackDate} onChange={(e) => setTBackDate(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="time" value={tBackTime} onChange={(e) => setTBackTime(e.target.value)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select value={tOutTransport} onChange={(e) => setTOutTransport(e.target.value as any)} className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white">
                <option value="plane">Plane</option>
                <option value="train">Train</option>
                <option value="bus">Bus</option>
              </select>
              <input type="number" min={0} value={tNights} onChange={(e) => setTNights(Number(e.target.value))} placeholder="Nights" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="number" min={0} value={tCost} onChange={(e) => setTCost(e.target.value)} placeholder="Cost (€)" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <input value={tHotel} onChange={(e) => setTHotel(e.target.value)} placeholder="Hotel" className="w-full px-2 py-1.5 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={0} value={tPlayers} onChange={(e) => setTPlayers(Number(e.target.value))} placeholder="Players" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
              <input type="number" min={0} value={tStaff} onChange={(e) => setTStaff(Number(e.target.value))} placeholder="Staff" className="px-2 py-1 bg-[#0C0C0C] border border-[var(--panel-border)] font-mono text-[11px] text-white" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreating(null)} className="px-2.5 py-1 font-mono text-[10px] uppercase text-[var(--text-muted)]">CANCEL</button>
              <button type="submit" className="px-3 py-1 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase">SAVE TRIP</button>
            </div>
          </form>
        )}

        {/* Selected match card */}
        {selectedMatch && (
          <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
            <div className="flex items-center justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
              <span>MATCH · SELECTED</span>
              <span>{[selectedMatch.competition, selectedMatch.week ? `MD${selectedMatch.week}` : null].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="flex items-center gap-3">
              <EscudoEquipo teamName={selectedMatch.rivalFullName} badgeUrl={selectedMatch.rivalBadgeUrl || undefined} size="md" />
              <div>
                <div className="font-display text-xl font-extrabold uppercase text-white">{selectedMatch.rivalFullName}</div>
                <div className="font-mono text-[10px] uppercase text-[var(--text-dim)]">
                  {selectedMatch.isHome ? "HOME" : "AWAY"} · {new Date(selectedMatch.date).toLocaleDateString()} · {hhmm(selectedMatch.date)}
                </div>
              </div>
            </div>
            {selectedMatch.venue && (
              <div className="font-mono text-[11px] text-[var(--text-muted)]">{selectedMatch.venue}</div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenOpponent(selectedMatch.rivalId)}
                className="px-2.5 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-white hover:border-[var(--paper)] cursor-pointer"
              >
                OPPONENT REPORT
              </button>
              <button
                type="button"
                onClick={() => downloadIcs(selectedMatch, clubName)}
                className="px-2.5 py-1.5 border border-[var(--panel-border)] font-mono text-[10px] uppercase text-[var(--text-muted)] hover:text-white cursor-pointer"
              >
                ADD TO MY CALENDAR (.ICS)
              </button>
            </div>
          </div>
        )}

        {/* Selected meeting card */}
        {selectedMeeting && (
          <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-3">
            <div className="flex items-center justify-between font-mono text-[9.5px] uppercase text-[var(--text-dim)]">
              <span>MEETING · {selectedMeeting.meeting_type}</span>
              <span>{new Date(selectedMeeting.meeting_at).toLocaleDateString()} · {hhmm(selectedMeeting.meeting_at)}</span>
            </div>
            <div className="text-white font-semibold text-sm">{selectedMeeting.displayName}</div>
            {selectedMeeting.location && (
              <div className="font-mono text-[10.5px] text-[var(--text-dim)]">{selectedMeeting.location}</div>
            )}
            <div className="space-y-1">
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">TOPICS · BEFORE</div>
              <div className="p-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11.5px] text-[var(--text)]">
                {selectedMeeting.topics_before || "—"}
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">SUMMARY · AFTER</div>
              <textarea
                rows={3}
                defaultValue={selectedMeeting.summary_after || ""}
                placeholder="Write what was agreed..."
                onBlur={(e) => {
                  if (e.target.value !== (selectedMeeting.summary_after || "")) {
                    updateMeetingSummary(selectedMeeting.id, e.target.value);
                  }
                }}
                className="w-full p-2 bg-[#0C0C0C] border border-[var(--panel-border)] text-[11.5px] text-white outline-none focus:border-[var(--paper)]"
              />
            </div>
          </div>
        )}

        {/* Selected trip card */}
        {selectedTrip && (
          <div className="border border-[var(--panel-border)] bg-[var(--panel)] p-4 space-y-2.5">
            <div className="font-mono text-[9.5px] uppercase text-[var(--text-dim)]">✈ TRIP · {selectedTrip.title}</div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <div className="font-mono text-[9px] text-[var(--text-dim)]">OUT</div>
                <div className="text-white">{selectedTrip.out_from} → {selectedTrip.out_to}</div>
                <div className="font-mono text-[10px] text-[var(--text-dim)]">{hhmm(selectedTrip.out_at)} · {selectedTrip.out_transport}</div>
              </div>
              <div>
                <div className="font-mono text-[9px] text-[var(--text-dim)]">HOTEL &amp; SQUAD</div>
                <div className="text-white">{selectedTrip.hotel_nights ?? 1} nights · {selectedTrip.hotel_name || "—"}</div>
                <div className="font-mono text-[10px] text-[var(--text-dim)]">{selectedTrip.players_count} players · {selectedTrip.staff_count} staff</div>
              </div>
            </div>
            <div className="pt-2 border-t border-[var(--rule)] flex items-center justify-between">
              <div>
                <div className="font-mono text-[9px] text-[var(--text-dim)]">COST</div>
                <div className="font-num text-xl text-white">€{Number(selectedTrip.cost || 0).toLocaleString()}</div>
              </div>
              {hasFinanceAccess && (
                <button
                  type="button"
                  onClick={onOpenFinance}
                  className="font-mono text-[10px] uppercase underline text-[var(--text-muted)] hover:text-white cursor-pointer"
                >
                  → FINANCIAL LAB · TRAVEL
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
