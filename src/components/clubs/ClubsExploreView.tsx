"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { geoCentroid, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries110 from "world-atlas/countries-110m.json";
import { EscudoEquipo } from "@/components/scouting/EscudoEquipo";
import { Bandera, getFlagUrl } from "@/components/scouting/Bandera";
import { scoreColor } from "@/lib/scorePalette";

export interface ExploreLeague {
  id: string;
  name: string;
  country: string | null;
  logoUrl: string | null;
  tier: string | null;
  clubCount: number;
}

export interface ExploreClub {
  id: string;
  name: string;
  country: string | null;
  badgeUrl: string | null;
  leagueId: string | null;
  leagueName: string | null;
  tier: string | null;
  optaRating: number | null;
  squadCount: number;
  avgOvr: number | null;
  squadValue: number;
}

type Continent = "ALL" | "EUROPE" | "AMERICAS" | "ASIA" | "OCEANIA";

const COUNTRY_COORDS: Record<string, { lon: number; lat: number; continent: Continent }> = {
  Spain: { lon: -3.7, lat: 40.4, continent: "EUROPE" },
  England: { lon: -1.5, lat: 52.5, continent: "EUROPE" },
  Scotland: { lon: -4.2, lat: 56.5, continent: "EUROPE" },
  France: { lon: 2.2, lat: 46.2, continent: "EUROPE" },
  Germany: { lon: 10.4, lat: 51.1, continent: "EUROPE" },
  Italy: { lon: 12.5, lat: 42.8, continent: "EUROPE" },
  Netherlands: { lon: 5.3, lat: 52.1, continent: "EUROPE" },
  Portugal: { lon: -8.2, lat: 39.4, continent: "EUROPE" },
  Sweden: { lon: 15.6, lat: 60.1, continent: "EUROPE" },
  Norway: { lon: 8.5, lat: 60.5, continent: "EUROPE" },
  Denmark: { lon: 9.5, lat: 56.2, continent: "EUROPE" },
  Switzerland: { lon: 8.2, lat: 46.8, continent: "EUROPE" },
  Austria: { lon: 14.5, lat: 47.5, continent: "EUROPE" },
  Belgium: { lon: 4.5, lat: 50.5, continent: "EUROPE" },
  Poland: { lon: 19.1, lat: 51.9, continent: "EUROPE" },
  Russia: { lon: 37.6, lat: 55.7, continent: "EUROPE" },
  Ukraine: { lon: 30.5, lat: 50.4, continent: "EUROPE" },
  Turkey: { lon: 32.8, lat: 39.9, continent: "EUROPE" },
  Greece: { lon: 23.7, lat: 38.0, continent: "EUROPE" },
  "Czech Republic": { lon: 14.4, lat: 50.1, continent: "EUROPE" },
  Czechia: { lon: 14.4, lat: 50.1, continent: "EUROPE" },
  Iceland: { lon: -21.9, lat: 64.1, continent: "EUROPE" },
  Finland: { lon: 24.9, lat: 60.2, continent: "EUROPE" },
  Ireland: { lon: -6.3, lat: 53.3, continent: "EUROPE" },
  "Republic of Ireland": { lon: -6.3, lat: 53.3, continent: "EUROPE" },
  Wales: { lon: -3.2, lat: 51.5, continent: "EUROPE" },
  "Northern Ireland": { lon: -5.9, lat: 54.6, continent: "EUROPE" },
  "United States": { lon: -98.5, lat: 39.8, continent: "AMERICAS" },
  USA: { lon: -98.5, lat: 39.8, continent: "AMERICAS" },
  Canada: { lon: -106.3, lat: 56.1, continent: "AMERICAS" },
  Mexico: { lon: -102.5, lat: 23.6, continent: "AMERICAS" },
  Brazil: { lon: -51.9, lat: -14.2, continent: "AMERICAS" },
  Argentina: { lon: -63.6, lat: -38.4, continent: "AMERICAS" },
  Colombia: { lon: -74.3, lat: 4.6, continent: "AMERICAS" },
  Chile: { lon: -70.6, lat: -33.4, continent: "AMERICAS" },
  Uruguay: { lon: -56.2, lat: -34.9, continent: "AMERICAS" },
  Japan: { lon: 138.2, lat: 36.2, continent: "ASIA" },
  "South Korea": { lon: 127.8, lat: 35.9, continent: "ASIA" },
  "Korea Republic": { lon: 127.8, lat: 35.9, continent: "ASIA" },
  "Republic of Korea": { lon: 127.8, lat: 35.9, continent: "ASIA" },
  "Republik Korea (Südkorea)": { lon: 127.8, lat: 35.9, continent: "ASIA" },
  "Saudi Arabia": { lon: 45.1, lat: 23.9, continent: "ASIA" },
  "Saudi Arabien": { lon: 45.1, lat: 23.9, continent: "ASIA" },
  Montenegro: { lon: 19.3, lat: 42.7, continent: "EUROPE" },
  "South Africa": { lon: 22.9, lat: -30.6, continent: "ASIA" },
  Morocco: { lon: -7.1, lat: 31.8, continent: "EUROPE" },
  Nigeria: { lon: 8.7, lat: 9.1, continent: "EUROPE" },
  Thailand: { lon: 100.9, lat: 15.9, continent: "ASIA" },
  Philippines: { lon: 121.8, lat: 12.9, continent: "ASIA" },
  Vietnam: { lon: 108.3, lat: 14.1, continent: "ASIA" },
  China: { lon: 104.2, lat: 35.9, continent: "ASIA" },
  "China PR": { lon: 104.2, lat: 35.9, continent: "ASIA" },
  India: { lon: 78.9, lat: 20.6, continent: "ASIA" },
  Australia: { lon: 133.8, lat: -25.3, continent: "OCEANIA" },
  "New Zealand": { lon: 174.9, lat: -40.9, continent: "OCEANIA" },
};

const WORLD_GEO = feature(
  countries110 as any,
  (countries110 as any).objects.countries
) as any;

const MAP_PROJ = geoNaturalEarth1().scale(155).translate([420, 235]);
const MAP_PATH = geoPath(MAP_PROJ);

function isFeatureInSelectedRegion(f: any, selected: string): boolean {
  const s = selected.trim().toLowerCase();
  const [lon, lat] = geoCentroid(f);
  if (s === "world") return lat > -60;
  if (s === "europe") return lon >= -25 && lon <= 45 && lat >= 34 && lat <= 72;
  if (s === "africa") return lon >= -20 && lon <= 52 && lat >= -36 && lat <= 37;
  if (s === "south america") return lon >= -85 && lon <= -34 && lat >= -56 && lat <= 13;
  if (s === "north america" || s === "americas") return lon >= -170 && lon <= -34 && lat >= -56 && lat <= 75;
  if (s === "asia") return lon >= 45 && lon <= 150 && lat >= 0 && lat <= 75;
  if (s === "oceania") return lon >= 110 && lon <= 180 && lat >= -50 && lat <= -5;
  return false;
}
function findCoords(country: string) {
  if (COUNTRY_COORDS[country]) return COUNTRY_COORDS[country];
  const low = country.trim().toLowerCase();
  const key = Object.keys(COUNTRY_COORDS).find((k) => k.toLowerCase() === low);
  return key ? COUNTRY_COORDS[key] : undefined;
}

const fmtValue = (v: number) =>
  v <= 0 ? "—" : v >= 1_000_000 ? `€${(v / 1_000_000).toFixed(1)}M` : `€${Math.round(v / 1000)}K`;

export function ClubsExploreView({
  leagues,
  clubs,
}: {
  leagues: ExploreLeague[];
  clubs: ExploreClub[];
}) {
  const router = useRouter();
  const [continent, setContinent] = useState<Continent>("ALL");
  const [mapZoom, setMapZoom] = useState<"WORLD" | "EUROPE" | "AMERICAS">("WORLD");
  const [selectedCountry, setSelectedCountry] = useState<string>("Spain");
  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [clubSearch, setClubSearch] = useState("");

  // Group leagues & clubs by country
  const countryStats = useMemo(() => {
    const map = new Map<
      string,
      {
        country: string;
        continent: Continent;
        leagues: ExploreLeague[];
        clubCount: number;
      }
    >();

    for (const l of leagues) {
      const c = l.country || "International";
      const meta = COUNTRY_COORDS[c];
      if (!map.has(c)) {
        map.set(c, {
          country: c,
          continent: meta?.continent || "EUROPE",
          leagues: [],
          clubCount: 0,
        });
      }
      const entry = map.get(c)!;
      entry.leagues.push(l);
      entry.clubCount += l.clubCount;
    }

    return Array.from(map.values()).sort((a, b) => b.clubCount - a.clubCount || a.country.localeCompare(b.country));
  }, [leagues]);

  const visibleCountries = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return countryStats.filter((c) => {
      if (continent !== "ALL" && c.continent !== continent) return false;
      if (q) {
        const matchCountry = c.country.toLowerCase().includes(q);
        const matchLeague = c.leagues.some((l) => l.name.toLowerCase().includes(q));
        if (!matchCountry && !matchLeague) return false;
      }
      return true;
    });
  }, [countryStats, continent, globalSearch]);

  const activeCountryData = useMemo(
    () => countryStats.find((c) => c.country === selectedCountry) || countryStats[0] || null,
    [countryStats, selectedCountry]
  );

  const selectedLeague = useMemo(
    () => (selectedLeagueId ? leagues.find((l) => l.id === selectedLeagueId) || null : null),
    [leagues, selectedLeagueId]
  );

  const leagueClubs = useMemo(() => {
    if (!selectedLeagueId) return [];
    const q = clubSearch.trim().toLowerCase();
    return clubs
      .filter((c) => c.leagueId === selectedLeagueId && (!q || c.name.toLowerCase().includes(q)))
      .sort((a, b) => (b.avgOvr ?? -1) - (a.avgOvr ?? -1) || b.squadValue - a.squadValue);
  }, [clubs, selectedLeagueId, clubSearch]);

  const chip = (active: boolean) =>
    `px-2.5 py-1 border font-mono text-[9.5px] uppercase tracking-[0.1em] transition-colors cursor-pointer ${
      active
        ? "bg-[var(--paper)] text-[var(--ink)] border-[var(--paper)] font-bold"
        : "bg-transparent text-[var(--text-muted)] border-[var(--panel-border)] hover:text-[var(--text)] hover:border-[var(--rule-strong)]"
    }`;

  // Map viewBox based on zoom
  const viewBox =
    mapZoom === "EUROPE"
      ? "360 40 160 150"
      : mapZoom === "AMERICAS"
      ? "110 40 240 360"
      : "0 0 840 440";

  return (
    <div className="space-y-4">
      {/* Breadcrumb + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3">
        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
          <button
            type="button"
            onClick={() => setSelectedLeagueId(null)}
            className="hover:text-[var(--text)] cursor-pointer"
          >
            WORLD
          </button>
          {activeCountryData && (
            <>
              <span>›</span>
              <button
                type="button"
                onClick={() => setSelectedLeagueId(null)}
                className="inline-flex items-center gap-1.5 hover:text-[var(--text)] cursor-pointer"
              >
                <Bandera country={activeCountryData.country} size="xs" />
                <span className={!selectedLeague ? "text-[var(--text)] font-bold" : ""}>
                  {activeCountryData.country}
                </span>
              </button>
            </>
          )}
          {selectedLeague && (
            <>
              <span>›</span>
              <span className="text-[var(--text)] font-bold inline-flex items-center gap-1.5">
                {selectedLeague.name}
                {selectedLeague.tier && (
                  <span className="border border-[var(--panel-border)] px-1.5 py-0.5 text-[9.5px]">
                    {selectedLeague.tier}
                  </span>
                )}
              </span>
              <span>›</span>
              <span className="text-[var(--text-dim)]">CHOOSE A CLUB</span>
            </>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search country, league or club..."
            className="w-full border border-[var(--panel-border)] bg-[#0C0C0C] pl-8 pr-2.5 py-1.5 text-[11px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
          />
        </div>
      </div>

      {!selectedLeague ? (
        /* ============================================================ */
        /* COUNTRY EXPLORE VIEW (Map + Country List + Country Leagues)  */
        /* ============================================================ */
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr_340px] gap-4 items-stretch">
          {/* Left: Countries List */}
          <div className="pn p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
              <span>COUNTRIES · {countryStats.length}</span>
              <span className="text-[var(--text-dim)]">CLB</span>
            </div>

            <div className="flex flex-wrap gap-1">
              {(["ALL", "EUROPE", "AMERICAS", "ASIA", "OCEANIA"] as Continent[]).map((c) => (
                <button key={c} type="button" onClick={() => setContinent(c)} className={chip(continent === c)}>
                  {c}
                </button>
              ))}
            </div>

            <div className="max-h-[440px] overflow-y-auto divide-y divide-[var(--rule)] pr-1">
              {visibleCountries.map((c) => {
                const active = activeCountryData?.country === c.country;
                return (
                  <button
                    key={c.country}
                    type="button"
                    onClick={() => setSelectedCountry(c.country)}
                    className={`w-full py-2 px-2 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      active ? "bg-[var(--hi)] text-[var(--text)] font-bold" : "text-[var(--text-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Bandera country={c.country} size="xs" className="shrink-0" />
                      <span className="text-[12px] truncate">{c.country}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-dim)] shrink-0">
                      {c.leagues.length} · {c.clubCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center: Dotted World Map */}
          <div className="pn p-4 flex flex-col justify-between min-h-[460px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
                WHERE WE HAVE DATA
              </span>
              <div className="flex items-center gap-1">
                {(["WORLD", "EUROPE", "AMERICAS"] as const).map((z) => (
                  <button key={z} type="button" onClick={() => setMapZoom(z)} className={chip(mapZoom === z)}>
                    {z}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative flex-1 my-3 bg-[#0C0C0C] border border-[var(--rule)] overflow-hidden">
              <svg viewBox={viewBox} className="w-full h-full">
                {/* Real vector world map */}
                <g stroke="#2A2A28" strokeWidth={0.5}>
                  {WORLD_GEO.features.map((f: any, idx: number) => {
                    const highlighted = activeCountryData
                      ? isFeatureInSelectedRegion(f, activeCountryData.country)
                      : false;
                    return (
                      <path
                        key={f.id ?? idx}
                        d={MAP_PATH(f) || ""}
                        fill={highlighted ? "#EDEBE6" : "#1B1B19"}
                        className="transition-colors duration-200"
                      />
                    );
                  })}
                </g>

                {/* Country markers */}
                {countryStats.map((c) => {
                  const coords = findCoords(c.country);
                  if (!coords) return null;
                  const pt = MAP_PROJ([coords.lon, coords.lat]);
                  if (!pt) return null;
                  const [cx, cy] = pt;
                  const active = activeCountryData?.country === c.country;
                  const flagUrl = active ? getFlagUrl(c.country, 40) : null;
                  return (
                    <g
                      key={c.country}
                      className="cursor-pointer"
                      onClick={() => setSelectedCountry(c.country)}
                    >
                      {active && flagUrl ? (
                        <>
                          <rect
                            x={cx - 10}
                            y={cy - 7}
                            width={20}
                            height={14}
                            fill="#0C0C0C"
                            stroke="#EDEBE6"
                            strokeWidth={1.5}
                          />
                          <image
                            href={flagUrl}
                            x={cx - 9}
                            y={cy - 6}
                            width={18}
                            height={12}
                            preserveAspectRatio="xMidYMid slice"
                          />
                        </>
                      ) : (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={active ? 6 : 2.6}
                          fill={active ? "#EDEBE6" : "#0C0C0C"}
                          stroke="#EDEBE6"
                          strokeWidth={active ? 1.8 : 1.2}
                        />
                      )}
                      {active && (
                        <text
                          x={cx + 14}
                          y={cy + 3.5}
                          fill="#EDEBE6"
                          fontSize="11"
                          fontFamily="monospace"
                          fontWeight="bold"
                        >
                          {c.country.toUpperCase()}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-dim)]">
              <span>
                CIRCLE SIZE = NUMBER OF CLUBS · {leagues.length} LEAGUES · {clubs.length} CLUBS
              </span>
              <span className="inline-flex items-center gap-3">
                <span>● SELECTED</span>
                <span>○ COVERED</span>
              </span>
            </div>
          </div>

          {/* Right: Selected Country Leagues */}
          <div className="pn p-4 space-y-4">
            {activeCountryData ? (
              <>
                <div className="flex items-center gap-3 pb-3 border-b border-[var(--rule)]">
                  <Bandera country={activeCountryData.country} size="md" />
                  <div>
                    <h2 className="font-display text-3xl font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                      {activeCountryData.country}
                    </h2>
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-muted)] mt-1">
                      {activeCountryData.leagues.length} LEAGUES · {activeCountryData.clubCount} CLUBS
                    </p>
                  </div>
                </div>

                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {activeCountryData.leagues.map((l) => {
                    const lClubs = clubs.filter((c) => c.leagueId === l.id);
                    const avgOvr = lClubs.length
                      ? Math.round(
                          lClubs.reduce((acc, c) => acc + (c.avgOvr ?? 0), 0) /
                            Math.max(1, lClubs.filter((c) => c.avgOvr != null).length)
                        )
                      : null;
                    return (
                      <div key={l.id} className="border border-[var(--panel-border)] bg-[#0C0C0C] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-bold leading-tight text-[var(--text)]">{l.name}</span>
                            {l.tier && (
                              <span className="border border-[var(--panel-border)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)]">
                                {l.tier}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[9.5px] text-[var(--text-dim)] shrink-0">
                            {l.clubCount} CLUBS{avgOvr ? ` · AVG ${avgOvr}` : ""}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {lClubs.slice(0, 14).map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => router.push(`/clubs/${c.id}`)}
                              title={c.name}
                              className="p-1.5 border border-[var(--rule)] hover:border-[var(--text)] bg-[#131312] cursor-pointer"
                            >
                              <EscudoEquipo teamId={c.id} badgeUrl={c.badgeUrl} name={c.name} size={28} />
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedLeagueId(l.id)}
                          className="w-full py-2 bg-[var(--paper)] text-[var(--ink)] font-mono text-[10px] font-bold uppercase tracking-[0.12em] hover:opacity-90 cursor-pointer"
                        >
                          OPEN {l.name.toUpperCase()} →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="py-10 text-center font-mono text-[11px] text-[var(--text-dim)]">
                Select a country on the map.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ============================================================ */
        /* LEAGUE CLUBS GRID VIEW (Image 2)                             */
        /* ============================================================ */
        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4 items-start">
          {/* Left: Mini Map + Country Leagues + Other Countries */}
          <div className="pn p-3.5 space-y-4">
            <button
              type="button"
              onClick={() => setSelectedLeagueId(null)}
              className="w-full text-left border border-[var(--panel-border)] bg-[#0C0C0C] p-2.5 hover:border-[var(--text)] transition-colors cursor-pointer"
            >
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-dim)] mb-1">
                MINI MAP · CLICK TO JUMP
              </div>
              <div className="h-20 bg-[#131312] flex items-center justify-center font-mono text-[10px] text-[var(--text-muted)]">
                ← BACK TO WORLD MAP
              </div>
            </button>

            {activeCountryData && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[9.5px] uppercase tracking-[0.12em] text-[var(--text-dim)]">
                  <span>{activeCountryData.country}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedLeagueId(null)}
                    className="hover:text-[var(--text)] underline cursor-pointer"
                  >
                    SWITCH
                  </button>
                </div>
                <div className="space-y-1">
                  {activeCountryData.leagues.map((l) => {
                    const active = l.id === selectedLeagueId;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setSelectedLeagueId(l.id)}
                        className={`w-full px-2.5 py-1.5 border text-left flex items-center justify-between text-[12px] cursor-pointer ${
                          active
                            ? "border-[var(--text)] bg-[var(--hi)] text-[var(--text)] font-bold"
                            : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        <span className="truncate">{l.name}</span>
                        <span className="font-mono text-[10px] text-[var(--text-dim)]">{l.clubCount}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: League Header + 4-column Club Cards Grid */}
          <div className="pn p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--rule)]">
              <div className="flex items-center gap-3">
                {selectedLeague.country && <Bandera country={selectedLeague.country} size="md" />}
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-3xl font-extrabold uppercase tracking-[0.02em] text-[var(--text)] leading-none">
                      {selectedLeague.name}
                    </h2>
                    {selectedLeague.tier && (
                      <span className="border border-[var(--panel-border)] px-2 py-0.5 font-mono text-[10px] text-[var(--text)]">
                        {selectedLeague.tier}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mt-1">
                    {leagueClubs.length} CLUBS · CLICK A CLUB TO OPEN ITS PAGE
                  </p>
                </div>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={clubSearch}
                  onChange={(e) => setClubSearch(e.target.value)}
                  placeholder="Search club.."
                  className="w-full border border-[var(--panel-border)] bg-[#0C0C0C] pl-8 pr-2.5 py-1.5 text-[11px] text-[var(--text)] placeholder:text-[var(--text-dim)] outline-none focus:border-[var(--text)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {leagueClubs.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => router.push(`/clubs/${c.id}`)}
                  className="border border-[var(--panel-border)] bg-[#0C0C0C] hover:border-[var(--text)] p-3.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <EscudoEquipo teamId={c.id} badgeUrl={c.badgeUrl} name={c.name} size={28} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-[var(--text)] truncate">{c.name}</div>
                      <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--text-muted)] mt-1">
                        {c.tier && (
                          <span className="border border-[var(--panel-border)] px-1 py-0.5 text-[9px] text-[var(--text)]">
                            {c.tier}
                          </span>
                        )}
                        <span>{fmtValue(c.squadValue)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className="font-score text-lg font-bold leading-none"
                      style={{ color: c.avgOvr != null ? scoreColor(c.avgOvr, 100) : "var(--text-dim)" }}
                    >
                      {c.avgOvr ?? "—"}
                    </div>
                    <div className="font-mono text-[8.5px] uppercase text-[var(--text-dim)] mt-1">AVG OVR</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
