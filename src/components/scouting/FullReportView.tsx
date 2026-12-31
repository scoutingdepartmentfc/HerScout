"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ScoutingReport } from "@/lib/reports";
import {
  computeScoutScore,
  normalizePositionCode,
  PILLAR_BLOCKS_TO_SCORE,
  PILLAR_WEIGHTS_BY_POSITION,
  SPONDA_CLUB_TIERS,
  SPONDA_PILLARS,
  SPONDA_POSITIONS,
  SPONDA_SPECIALITY_DESCRIPTIONS,
  SPONDA_TEC_TAC_TAGS,
  type PillarEntry,
  type VideoEntry,
} from "@/lib/spondaReportOptions";
import { isRated, pickScoreSeason, shortSeason } from "@/lib/currentSeason";
import { getPositionBadge } from "@/lib/positions";
import { scoreColor } from "@/lib/scorePalette";
import { Bandera } from "./Bandera";
import { EscudoEquipo } from "./EscudoEquipo";
import { PlayerSilhouette } from "./PlayerSilhouette";
import { SpecialityIcon } from "./SpecialityIcon";
import { ScoutReportSlidesModal } from "./ScoutReportSlidesModal";

/* Full scouting report, one page (SPEC_REPORTS §1.1, mockup 20a): the blocks are also the PDF pages, same order. */

interface Props {
  report: ScoutingReport;
  playerData: any;
  playerReports: ScoutingReport[];
  isDeleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

const PITCH: Record<string, [number, number][]> = {
  GK: [[0.5, 0.92]],
  CB: [[0.5, 0.82]],
  "RB/LB": [[0.17, 0.78], [0.83, 0.78]],
  DMF: [[0.5, 0.64]],
  MF: [[0.5, 0.5]],
  OMF: [[0.5, 0.34]],
  WIN: [[0.17, 0.24], [0.83, 0.24]],
  CF: [[0.5, 0.14]],
};

const date = (v?: string | null) => {
  const d = v ? new Date(v) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString("en-GB") : "—";
};
const money = (v?: number | null) =>
  !v || !Number.isFinite(Number(v)) ? "—" : v >= 1e6 ? `€${(v / 1e6).toFixed(2).replace(/\.?0+$/, "")}m` : `€${Math.round(v / 1000)}k`;
const posName = (c: string) => c.replace("/", " / ");

export const Label = ({ children, on, className = "" }: { children: React.ReactNode; on?: boolean; className?: string }) => (
  <span className={`font-mono text-[11px] uppercase tracking-[0.06em] ${on ? "text-[var(--text)]" : "text-[var(--text-muted)]"} ${className}`}>
    {children}
  </span>
);

const Separator = ({ n, name }: { n: string; name: string }) => (
  <div className="mb-3.5 mt-7 flex items-center gap-3.5">
    <Label on>{n}</Label>
    <span className="h-px flex-1 bg-[#5A5A57]" />
    <Label>{name}</Label>
  </div>
);

const Panel = ({ title, note, children }: { title: string; note?: React.ReactNode; children: React.ReactNode }) => (
  <section className="rounded-[3px] border border-[var(--panel-border)] bg-[var(--panel)] px-5 py-6 md:px-7">
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
      <h2 className="font-display text-[30px] font-extrabold uppercase leading-none tracking-[0.01em]">{title}</h2>
      {note && <Label>{note}</Label>}
    </div>
    {children}
  </section>
);

const Fact = ({ label, value, sub }: { label: string; value?: string | null; sub?: string | null }) => (
  <div>
    <Label className="mb-2 block">{label}</Label>
    <b className="text-[22px] font-semibold leading-[1.15]">{value || "—"}</b>
    {sub && <div className="mt-1 text-[14px] text-[var(--text-muted)]">{sub}</div>}
  </div>
);

export const Stars = ({ value, size = 24 }: { value?: number | null; size?: number }) =>
  value == null ? (
    <span className="text-[var(--text-dim)]">—</span>
  ) : (
    <span className="inline-flex gap-[3px]" role="img" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i + 1)) >= 1 ? 100 : value - i + 1 >= 0.5 ? 50 : 0;
        return (
          <span
            key={i}
            style={{
              width: size,
              height: size,
              background: `linear-gradient(90deg, #D9D8D4 ${fill}%, #3A3A38 ${fill}%)`,
              clipPath: "polygon(50% 4%, 62% 38%, 98% 38%, 69% 59%, 80% 94%, 50% 73%, 20% 94%, 31% 59%, 2% 38%, 38% 38%)",
            }}
          />
        );
      })}
    </span>
  );

export const Ring = ({ value, size = 132, stroke = 8, font = 48 }: { value: number | null; size?: number; stroke?: number; font?: number }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = value != null ? scoreColor(value, 100) : "#5A5A57";
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#2A2A28" strokeWidth={stroke} />
        {value != null && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={`${(c * value) / 100} ${c}`} />
        )}
      </svg>
      <b className="absolute font-num font-medium leading-none" style={{ color, fontSize: font }}>{value ?? "—"}</b>
    </span>
  );
};

const Level = ({ level }: { level: number }) => (
  <span className="inline-flex shrink-0 gap-[3px]" title={`Level ${level}`}>
    {[1, 2, 3].map((i) => <i key={i} className="h-1 w-3.5" style={{ background: i <= level ? "var(--text)" : "#3A3A38" }} />)}
  </span>
);

const youtubeId = (url: string) => url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)?.[1];
const vimeoId = (url: string) => url.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
const isFile = (v: VideoEntry) => v.kind === "file" || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(v.url);

export function reportPillars(report: ScoutingReport) {
  const sp = report.spondaData || {};
  const pos = normalizePositionCode(sp.bestPosition?.[0] || report.primaryPosition || "MF");
  const weights = PILLAR_WEIGHTS_BY_POSITION[pos] || PILLAR_WEIGHTS_BY_POSITION.MF;
  const list: PillarEntry[] = Array.isArray(sp.pillars) ? sp.pillars : [];
  const hasDynamicPillars = list.length > 0 && (sp.templateVersion != null || list.some((x: any) => !SPONDA_PILLARS.includes(x.pillar)));
  return {
    pos,
    templateVersion: sp.templateVersion || 1,
    mentalityComment: sp.mentalityComment || "",
    // null = the scout did not score them: never invented
    scoutScore: sp.scoutScore ?? (list.length ? computeScoutScore(list, pos) : null),
    pillars: hasDynamicPillars
      ? list.map((e: any) => {
          const isNA = Boolean(e?.isNA);
          const value = !isNA && e?.value != null ? Math.max(1, Math.min(10, Math.round(e.value))) : null;
          return {
            name: String(e?.pillar || "Pillar"),
            value,
            isNA,
            score: value != null ? e?.score ?? PILLAR_BLOCKS_TO_SCORE[value] : null,
            weight: e?.weight ?? 15,
            comment: e?.comment?.trim() || e?.consistencyNote?.trim() || "",
          };
        })
      : SPONDA_PILLARS.map((name) => {
          const e = list.find((x) => x.pillar === name);
          const value = e?.value != null ? Math.max(1, Math.min(10, Math.round(e.value))) : null;
          return {
            name: name.charAt(0) + name.slice(1).toLowerCase(),
            value,
            isNA: false,
            score: value != null ? e?.score ?? PILLAR_BLOCKS_TO_SCORE[value] : null,
            weight: weights[name],
            // Older reports kept the scout's words in the data-comparison note
            comment: e?.comment?.trim() || e?.consistencyNote?.trim() || "",
          };
        }),
  };
}

export function FullReportView({ report, playerData, playerReports, isDeleting, onEdit, onDelete }: Props) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [slides, setSlides] = useState(false);
  const [playing, setPlaying] = useState<number | null>(null);
  const [scouting, setScouting] = useState<any>(null);
  const [library, setLibrary] = useState<{ label: string; category: string; kind: string }[]>([]);
  const [catalog, setCatalog] = useState<{ leagues: any[]; clubs?: any[] }>({ leagues: [], clubs: [] });
  const [similar, setSimilar] = useState<Record<string, any>>({});
  const [repData, setRepData] = useState<{ agency?: { id: string; name: string } | null; agent?: { name: string } | null } | null>(null);
  const [textLang, setTextLang] = useState<"original" | "en" | "es">("original");
  const [trMap, setTrMap] = useState<Record<string, { translated: string; sourceLang: string }>>({});

  useEffect(() => {
    if (!report.playerId) return;
    fetch(`/api/players/${encodeURIComponent(report.playerId)}/representation`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.representation) setRepData(j.representation);
        else if (j?.agency) setRepData(j);
      })
      .catch(() => {});
  }, [report.playerId]);

  const sp = (report.spondaData || {}) as any;
  const p = playerData?.player || {};
  const scoutName = report.scoutName || report.authorName || "Scout";
  const name = p.matchName || report.playerName;
  const country = p.country || report.playerCountry;
  const birth = p.birthDate || report.playerBirthDate;
  const age = birth ? Math.floor((Date.now() - new Date(birth).getTime()) / 31557600000) : null;
  const photo = p.photoUrl || report.playerPhotoUrl;
  const club = p.teamName || report.playerClub || "Unattached";

  const { pos, templateVersion, mentalityComment, pillars, scoutScore } = useMemo(() => reportPillars(report), [report]);
  const posLabel = SPONDA_POSITIONS.find((x) => x.code === pos)?.label || getPositionBadge(pos).fullEn;
  const secondary: string[] = (sp.secondaryPositions || []).map((s: string) => normalizePositionCode(s)).filter((s: string) => s !== pos);

  const seasonStats: any[] = playerData?.seasonStats || [];
  const data = pickScoreSeason(seasonStats.filter((r) => !r.esTotal && !r.sinNotas && isRated(r, "nota_global")));
  const dataScore = (data.row as any)?.nota_global != null ? Math.round(Number((data.row as any).nota_global)) : null;

  const similarList: any[] = Array.isArray(sp.similarPlayers) ? sp.similarPlayers : [];
  const similarKey = similarList.map((s) => s.playerId).join(",");
  const leaguesPicked: string[] = sp.fitsLeagues || sp.fitLeagues || [];
  const rawClubsPicked: any[] = sp.fitClubs?.length ? sp.fitClubs : sp.clubPicks || [];
  const fitWhy: string = sp.clubFitReason || sp.fitWhy || "";
  const rolePotential: string = sp.rolePotential || sp.roleIn2Yrs || "";

  useEffect(() => {
    fetch("/api/tag-library").then((r) => (r.ok ? r.json() : null)).then((j) => j?.items && setLibrary(j.items)).catch(() => {});
    if (leaguesPicked.length || rawClubsPicked.length) {
      fetch("/api/clubs/catalog").then((r) => (r.ok ? r.json() : null)).then((j) => j && setCatalog({ leagues: j.leagues || [], clubs: j.clubs || [] })).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.id]);

  const clubsPicked = useMemo(() => {
    const list = catalog.clubs || [];
    return rawClubsPicked.map((item: any) => {
      const nameStr = typeof item === "string" ? item : item?.name || "";
      const idStr = typeof item === "object" ? item?.id : undefined;
      const match =
        (idStr && list.find((c: any) => c.id === idStr)) ||
        (nameStr && list.find((c: any) => c.name?.toLowerCase() === nameStr.toLowerCase()));
      if (typeof item === "string") {
        return {
          id: match?.id || null,
          name: match?.name || item,
          badgeUrl: match?.badgeUrl || null,
          league: match?.leagueName || null,
          level: match?.tier || match?.leagueTier || null,
        };
      }
      return {
        id: item.id || match?.id || null,
        name: item.name || match?.name || "Club",
        badgeUrl: item.badgeUrl || match?.badgeUrl || null,
        league: item.league || item.leagueName || match?.leagueName || null,
        level: item.level || match?.tier || match?.leagueTier || null,
      };
    });
  }, [rawClubsPicked, catalog.clubs]);

  const playerTypesList: string[] = Array.isArray((sp as any).playerTypes) && (sp as any).playerTypes.length
    ? (sp as any).playerTypes
    : sp.typeOfPlayer
    ? [sp.typeOfPlayer]
    : [];
  const playerTypesDisplay = playerTypesList
    .map((t, i) => (i === 0 && playerTypesList.length > 1 ? `${t} (main)` : t))
    .join(" · ");
  useEffect(() => {
    if (!report.playerId) return;
    let off = false;
    fetch(`/api/players/${report.playerId}/scouting`).then((r) => (r.ok ? r.json() : null)).then((j) => !off && setScouting(j)).catch(() => {});
    return () => { off = true; };
  }, [report.playerId]);
  useEffect(() => {
    let off = false;
    for (const id of similarKey.split(",").filter(Boolean)) {
      fetch(`/api/players/${id}/summary`).then((r) => (r.ok ? r.json() : null)).then((j) => !off && j && setSimilar((s) => ({ ...s, [id]: j.player || j }))).catch(() => {});
    }
    return () => { off = true; };
  }, [similarKey]);

  // Tags by category: the fixed ones, plus those created by scouts in the shared library
  const tags: string[] = sp.tecTacTags || [];
  const levelOf = (t: string): number => sp.tagLevels?.[t] || 1;
  const categories = useMemo(() => {
    const shown = SPONDA_TEC_TAC_TAGS.filter((g) => !g.gkOnly || pos === "GK");
    const catOf = (t: string) =>
      SPONDA_TEC_TAC_TAGS.find((g) => g.tags.includes(t))?.category || library.find((l) => l.kind === "tag" && l.label === t)?.category || null;
    const cols = shown.map((g) => ({ name: g.category, tags: tags.filter((t) => catOf(t) === g.category) }));
    const rest = tags.filter((t) => !cols.some((c) => c.tags.includes(t)));
    if (rest.length) cols.push({ name: "Other", tags: rest });
    cols.forEach((c) => c.tags.sort((a, b) => levelOf(b) - levelOf(a)));
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tags, library, pos, sp.tagLevels]);
  const signature = tags.filter((t) => levelOf(t) === 3);
  const weaknesses: string[] = sp.debilities || [];

  const lines = (list: any, text: any): string[] =>
    list?.length ? list : typeof text === "string" ? text.split("\n").map((s: string) => s.trim()).filter(Boolean) : [];
  const pros = lines(sp.prosList, sp.pros).concat(!sp.prosList && !sp.pros ? report.strengths || [] : []);
  const cons = lines(sp.consList, sp.cons).concat(!sp.consList && !sp.cons ? report.weaknesses || [] : []);
  const verdict = sp.scoutOpinion || report.freeTextNotes || "";

  const videos: VideoEntry[] = sp.videos?.length ? sp.videos : sp.videoUrl ? [{ url: sp.videoUrl, title: "Video", isMain: true, kind: "link" }] : [];
  const watched: any[] = scouting?.matchReports || [];
  const history = useMemo(
    () => (playerReports.length ? playerReports : [report]).filter((r) => (r.reportType || "full_scouting") === "full_scouting")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [playerReports, report]
  );

  useEffect(() => {
    if (playing == null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPlaying(null);
      if (e.key === "ArrowRight") setPlaying((i) => ((i ?? 0) + 1) % videos.length);
      if (e.key === "ArrowLeft") setPlaying((i) => ((i ?? 0) - 1 + videos.length) % videos.length);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [playing, videos.length]);

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked by the browser
    }
  };

  const tText = (raw: string) => (textLang === "original" ? raw : trMap[raw]?.translated || raw);
  const tMeta = (raw: string) => (textLang !== "original" && trMap[raw] && trMap[raw].translated !== raw ? trMap[raw] : null);

  useEffect(() => {
    fetch("/api/user/prefs?key=free_text_lang")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.value?.lang === "en" || d?.value?.lang === "es") setTextLang(d.value.lang);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (textLang === "original") return;
    const allTexts = Array.from(
      new Set(
        [
          verdict,
          fitWhy,
          mentalityComment,
          ...pros,
          ...cons,
          ...pillars.map((p) => p.comment),
        ].filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      )
    );
    if (!allTexts.length) return;
    fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: allTexts, targetLang: textLang }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.results) return;
        const map: Record<string, { translated: string; sourceLang: string }> = {};
        for (const r of d.results) map[r.original] = { translated: r.translated, sourceLang: r.sourceLang };
        setTrMap(map);
      })
      .catch(() => {});
  }, [textLang, verdict, fitWhy, mentalityComment, pros, cons, pillars]);

  const tier = (id?: string) => SPONDA_CLUB_TIERS.find((t) => t.id === id);
  const level = (id?: string) => (id ? <><b>{id}</b> <span className="text-[var(--text-muted)]">{tier(id)?.name}</span></> : "—");
  const role = (r?: string, t?: string) => (r ? <><b>{r}</b>{t && <span className="text-[var(--text-muted)]"> at {t}</span>}</> : "—");
  const rows: [string, React.ReactNode, React.ReactNode][] = [
    ["Rating", <Stars key="n" value={sp.ratingStars} />, <Stars key="p" value={sp.ratingPotentialStars} />],
    ["Club level", level(sp.tierNow), level(sp.tierPotential)],
    ["Role in squad", role(sp.role, sp.tierNow), role(rolePotential, sp.tierPotential)],
    ["Reputation", <b key="n">{sp.reputation || "—"}</b>, <b key="p">{sp.reputationPotential || "—"}</b>],
  ];
  const btn = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[2px] border px-3.5 font-mono text-[11.5px] uppercase tracking-[0.05em]";
  const plain = `${btn} border-[var(--rule-strong)] text-[var(--text)] hover:border-[var(--text-muted)]`;
  const cur = playing != null ? videos[playing] : null;

  return (
    <div className="w-full pb-8 text-[var(--text)] print:hidden">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link href={report.playerId ? `/players/${report.playerId}` : "/reports"} className="font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)] underline underline-offset-4 hover:text-[var(--text)]">← Profile</Link>
          <h1 className="font-display text-[40px] font-extrabold uppercase leading-none">Scout report</h1>
          <Label>Full scouting · {scoutName} · {date(report.createdAt)}{report.status === "draft" ? " · Draft" : ""}</Label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {history.length > 1 && (
            <select aria-label="Report" value={report.id} onChange={(e) => router.push(`/reports/${e.target.value}`)} className={`${plain} bg-[var(--bg)]`}>
              {history.map((r, i) => <option key={r.id} value={r.id}>Report {i + 1} of {history.length} · {date(r.createdAt)}</option>)}
            </select>
          )}
          <div className="inline-flex border border-[var(--rule-strong)]">
            {(
              [
                ["original", "Original"],
                ["en", "English"],
                ["es", "Español"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTextLang(id)}
                className={`px-2.5 h-9 font-mono text-[10.5px] uppercase cursor-pointer ${
                  textLang === id ? "bg-[var(--paper)] text-[var(--ink)] font-bold" : "text-[var(--text-muted)] hover:text-white"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <button type="button" onClick={onEdit} className={plain}>✎ Edit</button>
          <button type="button" onClick={() => setSlides(true)} className={plain}>⤓ PDF · slides</button>
          <button type="button" onClick={share} className={`${btn} border-[var(--paper)] bg-[var(--paper)] text-[var(--ink)]`}>{copied ? "Link copied" : "Share"}</button>
          <button type="button" onClick={onDelete} disabled={isDeleting} className={`${btn} border-transparent text-[var(--text-muted)] hover:text-[#D21F12] disabled:opacity-50`}>Delete</button>
        </div>
      </div>

      {/* 01 Cover */}
      <section className="rounded-[3px] border border-[var(--panel-border)] bg-[var(--panel)] px-5 py-7 md:px-8">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-6">
          <div className="h-[184px] w-[150px] shrink-0 overflow-hidden bg-[#1A1A19]">
            {photo ? <img src={photo} alt={name} className="mono-photo h-full w-full object-cover object-top" /> : <PlayerSilhouette className="h-full w-full" />}
          </div>
          <div className="min-w-[280px] flex-1">
            <Label>{p.name || report.playerName}{p.shirtNumber != null ? ` · #${p.shirtNumber}` : ""}</Label>
            <div className="my-2 font-display font-extrabold uppercase leading-[0.95]" style={{ fontSize: "clamp(48px, 4.75vw, 84px)" }}>{name}</div>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[17px]">
              {country && <><Bandera country={country} size="sm" /> {country} <span className="text-[var(--text-muted)]">·</span></>}
              {age != null && <>{age} yrs <span className="text-[var(--text-muted)]">·</span></>}
              <b>{posName(pos)}</b> <span className="text-[var(--text-muted)]">·</span>
              <EscudoEquipo teamId={p.teamId || report.playerClubId} badgeUrl={p.badgeUrl || report.playerClubBadgeUrl} name={club} size={30} /> {club}
              {p.leagueName && <span className="text-[var(--text-muted)]">{p.leagueName}</span>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
              <span><span className="text-[var(--text-muted)]">Contract</span> {p.contractUntil ? date(p.contractUntil) : "—"}</span>
              <span><span className="text-[var(--text-muted)]">Value</span> {money(p.marketValue)}</span>
              <span>
                <span className="text-[var(--text-muted)]">Data score</span>{" "}
                <b style={{ color: dataScore != null ? scoreColor(dataScore, 100) : undefined }}>{dataScore ?? "—"}</b>
                {dataScore != null && <span className="text-[var(--text-muted)]"> League{data.lastSeason ? ` · ${shortSeason((data.row as any)?.seasons?.name)}` : ""}</span>}
              </span>
              {repData?.agency ? (
                <Link
                  href={`/players/agencies/${encodeURIComponent(repData.agency.id)}`}
                  className="inline-flex items-center gap-2 border border-[var(--rule-strong)] px-2.5 py-0.5 text-[13.5px] hover:border-white transition-colors"
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-dim)]">AGENCY</span>
                  <b className="text-white">{repData.agency.name}</b>
                  {repData.agent?.name && (
                    <span className="text-[var(--text-muted)]">· agent: {repData.agent.name}</span>
                  )}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 border border-[var(--panel-border)] px-2.5 py-0.5 text-[13px] text-[var(--text-dim)]">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em]">AGENCY</span> —
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-8">
            <div>
              <Label className="mb-2 block">Scout decision</Label>
              <div className="font-display text-[46px] font-extrabold uppercase leading-[0.95]">{sp.scoutDecision || "—"}</div>
              {sp.scoutingStatus && <Label on className="mt-2.5 block">Status · {sp.scoutingStatus}</Label>}
            </div>
            <div className="text-center">
              <Ring value={scoutScore} />
              <Label className="mt-2 block">Scout score</Label>
              <Label className="mt-0.5 block opacity-70">Template v{templateVersion}</Label>
            </div>
          </div>
        </div>

        <div className="mt-7 grid gap-10 border-t border-[var(--rule)] pt-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="overflow-x-auto">
            <div className="grid min-w-[520px] grid-cols-[150px_1fr_1fr] items-center gap-x-6">
              <span />
              <Label on className="pb-2.5">Now</Label>
              <Label on className="pb-2.5">Potential</Label>
              {rows.map(([l, now, then]) => (
                <React.Fragment key={l}>
                  <span className="flex h-full items-center border-t border-[var(--rule)] py-3"><Label>{l}</Label></span>
                  <span className="h-full border-t border-[var(--rule)] py-3 text-[19px]">{now}</span>
                  <span className="h-full border-t border-[var(--rule)] py-3 text-[19px]">{then}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 content-start gap-x-5 gap-y-6 lg:pt-6">
            {playerTypesDisplay && <Fact label="Type of player" value={playerTypesDisplay} />}
            {sp.developmentPotential && <Fact label="Development" value={sp.developmentPotential} />}
            {sp.transferRisk && <Fact label="Transfer risk" value={sp.transferRisk} />}
            {sp.specialities?.[0] && <Fact label="Speciality" value={sp.specialities[0]} />}
          </div>
        </div>
      </section>

      <Separator n="02" name="Scoring" />
      <Panel title="Scoring by pillar" note={`Weights for ${pos} · x/10 → 0–100`}>
        {pillars.map((x) => (
          <div key={x.name} className="grid grid-cols-[70px_1fr] items-center gap-x-6 gap-y-3 border-t border-[var(--rule)] py-[18px] md:grid-cols-[70px_190px_minmax(220px,340px)_minmax(0,1fr)]">
            <span className="font-num text-[40px] font-medium leading-none" style={{ color: x.score != null ? scoreColor(x.score, 100) : "#5A5A57" }}>{x.score ?? "—"}</span>
            <div>
              <div className="text-[20px] font-semibold">{x.name}</div>
              <Label className="mt-1.5 block">{x.value != null ? `${x.value}/10 · ` : ""}weight {x.weight}%</Label>
            </div>
            <div className="col-span-2 grid grid-cols-10 gap-1 md:col-span-1">
              {Array.from({ length: 10 }, (_, i) => <i key={i} className="h-3" style={{ background: x.value != null && i < x.value ? scoreColor(x.score ?? 0, 100) : "#2A2A28" }} />)}
            </div>
            <div className="col-span-2 text-[17px] leading-[1.45] md:col-span-1">{x.comment || <span className="text-[var(--text-dim)]">No comment</span>}</div>
          </div>
        ))}
      </Panel>

      <Separator n="03" name="Profile & tags" />
      <Panel title="Profile & tags" note="Tag levels 1 · 2 · 3 = signature">
        <div className="grid items-start gap-x-10 gap-y-7 md:grid-cols-[auto_minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.15fr)]">
          <svg width="170" height="246" viewBox="0 0 200 290" role="img" aria-label={`Best position ${pos}`}>
            <g fill="none" stroke="#3A3A38" strokeWidth="1.5">
              <rect x="2" y="2" width="196" height="286" /><line x1="2" y1="145" x2="198" y2="145" /><circle cx="100" cy="145" r="26" />
              <rect x="50" y="2" width="100" height="44" /><rect x="50" y="244" width="100" height="44" /><rect x="78" y="2" width="44" height="16" /><rect x="78" y="272" width="44" height="16" />
            </g>
            {[...secondary.flatMap((s) => (PITCH[s] || []).map((xy) => [xy, 2] as const)), ...(PITCH[pos] || []).map((xy) => [xy, 1] as const)].map(([[x, y], k], i) => (
              <g key={i}>
                <circle cx={x * 200} cy={y * 290} r={k === 1 ? 17 : 14} fill={k === 1 ? "#EDEBE6" : "#0C0C0C"} stroke="#EDEBE6" strokeWidth="2" />
                <text x={x * 200} y={y * 290 + 5} textAnchor="middle" fontSize="14" fontWeight="700" className="font-mono" fill={k === 1 ? "#111" : "#EDEBE6"}>{k}</text>
              </g>
            ))}
          </svg>
          <div className="grid grid-cols-2 gap-6">
            <Fact label="Best position" value={posName(pos)} sub={posLabel} />
            <Fact label="Secondary" value={secondary.map(posName).join(", ")} />
            {(sp.positionalProfiles?.length || sp.positionalProfile) && (
              <Fact label="Positional profile" value={(sp.positionalProfiles?.length ? sp.positionalProfiles : [sp.positionalProfile]).filter(Boolean).join(", ")} />
            )}
            {playerTypesDisplay && <Fact label="Type of player" value={playerTypesDisplay} />}
          </div>
          <div className="md:col-span-2 xl:col-span-1">
            <Label className="mb-3 block">Speciality</Label>
            {sp.specialities?.length ? (
              <div className="space-y-3">
                {sp.specialities.slice(0, 3).map((s: string) => (
                  <div key={s} className="flex items-center gap-5 rounded-[2px] border border-[var(--rule-strong)] px-6 py-5">
                    <SpecialityIcon name={s} />
                    <div>
                      <div className="font-display text-[34px] font-extrabold uppercase leading-none">{s}</div>
                      {SPONDA_SPECIALITY_DESCRIPTIONS[s] && <div className="mt-2 text-[15.5px] leading-[1.4] text-[var(--text-muted)]">{SPONDA_SPECIALITY_DESCRIPTIONS[s]}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : <span className="text-[16px] text-[var(--text-muted)]">None noted</span>}
          </div>
        </div>

        {signature.length > 0 && (
          <div className="mt-8 border-t border-[var(--rule)] pt-6">
            <Label className="mb-3.5 block">Signature traits</Label>
            <div className="flex flex-wrap gap-2.5">
              {signature.map((t) => <span key={t} className="inline-flex h-[52px] items-center rounded-[2px] bg-[var(--paper)] px-[22px] text-[20px] font-semibold text-[var(--ink)]">★ {t}</span>)}
            </div>
          </div>
        )}

        <div className={`mt-7 grid gap-6 sm:grid-cols-2 ${categories.length > 4 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`}>
            {categories.map((c) => (
              <div key={c.name} className="min-w-0">
                <div className="mb-1.5 border-b border-[var(--rule)] pb-2.5"><Label>{c.name}</Label></div>
                {c.tags.map((t) => {
                  const l = levelOf(t);
                  return (
                    <div key={t} className={`flex items-center justify-between gap-3 py-2.5 text-[17px] ${l === 1 ? "text-[var(--text-muted)]" : ""}`}>
                      <span className={l === 3 ? "font-semibold" : ""}>{l === 3 && "★ "}{t}</span>
                      {l === 3 ? <span className="bg-[var(--paper)] px-[7px] py-[3px] font-mono text-[11px] uppercase text-[var(--ink)]">Signature</span> : <Level level={l} />}
                    </div>
                  );
                })}
                {!c.tags.length && <div className="py-2.5 text-[16px] text-[var(--text-dim)]">—</div>}
              </div>
            ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border border-[var(--rule)] px-4 py-3.5 text-[16px]">
          <Label>Weaknesses</Label>
          {weaknesses.length ? weaknesses.map((w) => (
            <span key={w} className="inline-flex items-center gap-2.5">{w} <Level level={sp.weaknessLevels?.[w] || 1} /></span>
          )) : <span className="text-[var(--text-muted)]">None noted</span>}
        </div>
      </Panel>

      <Separator n="04" name="Similar players" />
      <Panel title="Similar players" note="Tagged by scouts · shown in “Similar players” on her profile">
        {similarList.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {similarList.map((s) => {
              const x = similar[s.playerId] || {};
              const score = x.ovrLeague ?? x.score ?? s.leagueScore ?? null;
              return (
                <Link key={s.playerId} href={`/players/${s.playerId}`} className="grid grid-cols-[84px_minmax(0,1fr)_auto] items-start gap-5 rounded-[2px] border border-[var(--rule-strong)] p-[22px] hover:border-[var(--text-muted)]">
                  <span className="block h-[84px] w-[84px] overflow-hidden bg-[#1A1A19]">
                    {x.photoUrl || s.photoUrl ? <img src={x.photoUrl || s.photoUrl} alt="" className="mono-photo h-full w-full object-cover object-top" /> : <PlayerSilhouette className="h-full w-full" />}
                  </span>
                  <span>
                    <span className="block text-[22px] font-semibold leading-tight">{x.name || s.name || s.playerName}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[14.5px] text-[var(--text-muted)]">
                      {(x.country || s.country) && <Bandera country={x.country || s.country} size="xs" />}
                      {[x.position ? getPositionBadge(x.position).code : s.position, x.teamName || s.club, x.leagueName].filter(Boolean).join(" · ")}
                    </span>
                    {s.reason && <span className="mt-3.5 block text-[16.5px] leading-[1.45]">“{s.reason}”</span>}
                    <span className="mt-3.5 flex items-center gap-2">
                      <Label on className="border border-[var(--text)] px-[7px] py-[3px]">By scout</Label>
                      <Label>{scoutName} · {date(report.createdAt)}</Label>
                    </span>
                  </span>
                  {score != null && <b className="font-num text-[34px] font-medium leading-none" style={{ color: scoreColor(Math.round(score), 100) }}>{Math.round(score)}</b>}
                </Link>
              );
            })}
          </div>
        ) : <p className="text-[16px] text-[var(--text-muted)]">No similar players tagged in this report. Add them in Edit, step 4.</p>}
      </Panel>

      <Separator n="05" name="Club fit" />
      <Panel title="Club fit" note="Set by the scout">
        <div className="grid gap-x-11 gap-y-8 xl:grid-cols-2">
          <div className="overflow-x-auto">
            <div className="min-w-[520px]">
              <div className="grid grid-cols-[44px_170px_minmax(0,1fr)_60px_80px] gap-3 px-4 pb-2 text-center"><span /><span /><span /><Label on>Now</Label><Label on>Potential</Label></div>
              {SPONDA_CLUB_TIERS.map((t, i) => {
                const on = [sp.tierNow === t.id, sp.tierPotential === t.id];
                const lit = on[0] || on[1];
                return (
                  <div key={t.id} className={`mb-1.5 grid h-[52px] grid-cols-[44px_170px_minmax(0,1fr)_60px_80px] items-center gap-3 border px-4 ${lit ? "border-[var(--text)]" : `border-[var(--rule)] ${i > 2 ? "opacity-50" : ""}`}`}>
                    <b className="font-mono text-[18px]">{t.id}</b>
                    <span className={`text-[17px] ${lit ? "font-semibold" : ""}`}>{t.name}</span>
                    <span className="truncate text-[14px] text-[var(--text-muted)]" title={t.examples}>{t.examples}</span>
                    {on.map((x, k) => <i key={k} className={`mx-auto h-[18px] w-[18px] rounded-full border-2 ${x ? "border-[var(--text)] bg-[var(--text)]" : "border-[#3A3A38]"}`} />)}
                  </div>
                );
              })}
              <Label className="mt-2.5 block">Club names = examples of each tier, shown automatically</Label>
            </div>
          </div>
          <div>
            <Label className="mb-3.5 block">Fits in these leagues</Label>
            {leaguesPicked.length ? (
              <div className="flex flex-wrap gap-2.5">
                {leaguesPicked.map((l) => {
                  const c = catalog.leagues.find((x) => x.name === l);
                  return (
                    <span key={l} className="inline-flex h-12 items-center gap-2.5 rounded-[2px] border border-[var(--text)] px-4 text-[17px]">
                      {c?.country && <Bandera country={c.country} size="sm" />} {l} {c?.tier && <Label>{c.tier}</Label>}
                    </span>
                  );
                })}
              </div>
            ) : <span className="text-[16px] text-[var(--text-muted)]">None selected</span>}
            {clubsPicked.length > 0 && (
              <>
                <Label className="mb-3.5 mt-7 block">Scout’s club picks</Label>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  {clubsPicked.map((c) => {
                    const card = (
                      <div className="flex flex-col items-center rounded-[2px] border border-[var(--rule-strong)] p-[18px] text-center hover:border-[var(--text)] transition-colors">
                        <EscudoEquipo teamId={c.id || undefined} badgeUrl={c.badgeUrl || undefined} name={c.name} size={52} />
                        <div className="mt-2.5 text-[16px] font-semibold">{c.name}</div>
                        {(c.league || c.level) && (
                          <Label className="mt-1">{[c.league, c.level].filter(Boolean).join(" · ")}</Label>
                        )}
                      </div>
                    );
                    return c.id ? (
                      <Link key={c.id} href={`/clubs/${c.id}`}>{card}</Link>
                    ) : (
                      <div key={c.name}>{card}</div>
                    );
                  })}
                </div>
              </>
            )}
            {fitWhy && <p className="mt-5 text-[16px] leading-[1.5] text-[var(--text-muted)]">“{fitWhy}”</p>}
          </div>
        </div>
      </Panel>

      <Separator n="06" name="Verdict" />
      <Panel title="Scout’s verdict" note={`${scoutName} · ${date(report.createdAt)}`}>
        {verdict ? (
          <div>
            <blockquote className="max-w-[1300px] border-l-[3px] border-[var(--text)] pl-7 text-[26px] leading-[1.32] tracking-[-0.01em] md:text-[34px]">“{tText(verdict)}”</blockquote>
            {tMeta(verdict) && (
              <div className="mt-2 pl-7 font-mono text-[10px] uppercase text-[var(--text-dim)]">
                Translated from {tMeta(verdict)!.sourceLang === "es" ? "Spanish" : "English"} ·{" "}
                <button type="button" onClick={() => setTextLang("original")} className="underline hover:text-white cursor-pointer">
                  Show original
                </button>
              </div>
            )}
          </div>
        ) : <p className="text-[16px] text-[var(--text-muted)]">No verdict written.</p>}
        <div className="mt-8 grid gap-x-11 gap-y-6 md:grid-cols-2">
          {([["Pros", "+", pros, true], ["Cons", "−", cons, false]] as const).map(([title, sign, list, isPro]) => (
            <div key={title}>
              <div className="mb-3 flex items-center gap-2">
                <span
                  className="inline-flex h-4 w-4 items-center justify-center font-mono text-[11px] font-bold leading-none text-[#111111]"
                  style={{ backgroundColor: isPro ? "#6EE891" : "#D21F12" }}
                >
                  {sign}
                </span>
                <Label>{title} · {list.length}</Label>
              </div>
              {list.map((t, i) => (
                <div key={i} className="flex items-center gap-4 border-t border-[var(--rule)] py-3.5 text-[19px]">
                  <span
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center border font-num text-[22px] font-bold leading-none"
                    style={{
                      borderColor: isPro ? "#6EE891" : "#D21F12",
                      color: isPro ? "#6EE891" : "#D21F12",
                    }}
                  >
                    {sign}
                  </span>
                  <span>{t}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Panel>

      <Separator n="07" name="Video & matches" />
      <Panel title="Video & matches observed" note={videos.length ? "Click a clip to play full screen" : undefined}>
        <div className="grid gap-x-10 gap-y-7 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          {videos.length ? (
            <div className="grid content-start gap-4 sm:grid-cols-2">
              {videos.map((v, i) => {
                const yt = youtubeId(v.url);
                const thumb = v.thumbnailUrl || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null);
                return (
                  <button key={i} type="button" onClick={() => setPlaying(i)} className="group text-left">
                    <span className="relative block aspect-video overflow-hidden rounded-[2px] bg-[#1A1A19]">
                      {thumb ? <img src={thumb} alt="" className="h-full w-full object-cover" /> : isFile(v) ? <video src={`${v.url}#t=2`} muted playsInline preload="metadata" className="h-full w-full object-cover" /> : null}
                      <span className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-white bg-black/35 pl-1 text-[22px] text-white transition-transform group-hover:scale-105">▶</span>
                      {v.duration && <span className="absolute bottom-2.5 right-2.5 bg-black/75 px-1.5 py-[3px] font-mono text-[11px] text-white">{v.duration}</span>}
                    </span>
                    <span className="mt-3 block text-[16px] font-semibold">{v.title || "Video clip"}</span>
                    <Label className="mt-1 block">{v.provider || (yt ? "YouTube" : vimeoId(v.url) ? "Vimeo" : isFile(v) ? "File" : "Link")}</Label>
                  </button>
                );
              })}
            </div>
          ) : <p className="text-[16px] text-[var(--text-muted)]">No video attached.</p>}
          <div>
            {watched.length ? watched.map((m) => (
              <Link key={m.id} href={m.score != null || m.minutes != null ? `/matches/${encodeURIComponent(m.matchId)}/report?view=summary` : `/reports/${m.id}`} className="grid grid-cols-[52px_minmax(0,1fr)_52px_40px_40px] items-center gap-3 border-b border-[var(--rule)] py-3 text-[16px] hover:bg-white/[0.02]">
                <Label>{date(m.date).slice(0, 5)}</Label>
                <span className="truncate">{m.opponent ? `vs ${m.opponent}` : `${m.home} – ${m.away}`}</span>
                <Label>{m.mode}</Label>
                <Label>{m.minutes != null ? `${m.minutes}′` : ""}</Label>
                <b className="text-right font-num text-[17px] font-medium" style={{ color: m.matchRating != null ? scoreColor(m.matchRating, 10) : undefined }}>{m.matchRating ?? "—"}</b>
              </Link>
            )) : <p className="text-[16px] text-[var(--text-muted)]">{scouting ? "No matches observed yet." : "Loading matches…"}</p>}
          </div>
        </div>
      </Panel>

      {cur && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4" role="dialog" aria-label={cur.title} onClick={() => setPlaying(null)}>
          <div className="w-full max-w-[min(1280px,calc((100vh-160px)*1.78))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <div className="truncate text-[20px] font-semibold">{cur.title || "Video clip"}</div>
                <Label className="mt-1 block">{[cur.provider || (isFile(cur) ? "File" : "Link"), cur.duration, `Added by ${scoutName}`].filter(Boolean).join(" · ")}</Label>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-[15px]">
                {videos.length > 1 && (
                  <>
                    <button type="button" aria-label="Previous clip" className="h-9 w-9" onClick={() => setPlaying((playing! - 1 + videos.length) % videos.length)}>‹</button>
                    {playing! + 1} / {videos.length}
                    <button type="button" aria-label="Next clip" className="h-9 w-9" onClick={() => setPlaying((playing! + 1) % videos.length)}>›</button>
                  </>
                )}
                <button type="button" aria-label="Close" className="h-9 w-9" onClick={() => setPlaying(null)}>×</button>
              </div>
            </div>
            <div className="aspect-video bg-black">
              {isFile(cur) ? (
                <video key={cur.url} src={cur.url} controls autoPlay className="h-full w-full" />
              ) : youtubeId(cur.url) || vimeoId(cur.url) ? (
                <iframe
                  key={cur.url}
                  title={cur.title}
                  src={youtubeId(cur.url) ? `https://www.youtube.com/embed/${youtubeId(cur.url)}?autoplay=1` : `https://player.vimeo.com/video/${vimeoId(cur.url)}?autoplay=1`}
                  className="h-full w-full"
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="flex h-full items-center justify-center"><a href={cur.url} target="_blank" rel="noopener noreferrer" className={plain}>Open the video in a new tab ↗</a></div>
              )}
            </div>
          </div>
        </div>
      )}

      <ScoutReportSlidesModal isOpen={slides} onClose={() => setSlides(false)} report={report} playerData={playerData} scoutScore={scoutScore ?? 0} />
    </div>
  );
}
