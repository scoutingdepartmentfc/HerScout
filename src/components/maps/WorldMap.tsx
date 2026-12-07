"use client";

import React, { useMemo, useState } from "react";
import { geoCentroid, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries110 from "world-atlas/countries-110m.json";

/** World map in greys with data points (DESIGN v3.8: Maps). Shared by Lab Insights / Replace and Clubs Explore. */

export interface MapPoint {
  id: string;
  /** country name as stored (competitions.country / players.country) — placed at its centroid */
  country?: string | null;
  lon?: number;
  lat?: number;
  label?: string;
  color?: string;
  selected?: boolean;
  /** dot radius in px of the 1000-wide view box */
  r?: number;
}

const W = 1000;
const H = 500;

// DB country name → world-atlas name
const ALIAS: Record<string, string> = {
  USA: "United States of America",
  "United States": "United States of America",
  "Czech Republic": "Czechia",
  "Korea Republic": "South Korea",
  Türkiye: "Turkey",
  "Bosnia and Herzegovina": "Bosnia and Herz.",
};
// UK nations are not separate shapes in world-atlas
const FIXED: Record<string, [number, number]> = {
  England: [-1.5, 52.6],
  Scotland: [-4.2, 56.8],
  Wales: [-3.7, 52.3],
  "Northern Ireland": [-6.7, 54.6],
};

const world: any = feature(countries110 as any, (countries110 as any).objects.countries);
const projection = geoNaturalEarth1().fitExtent(
  [
    [6, 6],
    [W - 6, H - 6],
  ],
  { type: "Sphere" } as any
);
const path = geoPath(projection);
const shapes: { name: string; d: string; c: [number, number] }[] = world.features
  .filter((f: any) => f.properties.name !== "Antarctica")
  .map((f: any) => ({ name: f.properties.name as string, d: path(f) || "", c: geoCentroid(f) as [number, number] }));
const byName = new Map(shapes.map((s) => [s.name, s]));

export function countryLonLat(country?: string | null): [number, number] | null {
  if (!country) return null;
  if (FIXED[country]) return FIXED[country];
  const s = byName.get(ALIAS[country] || country);
  return s ? s.c : null;
}

export function project(lon: number, lat: number): [number, number] | null {
  return projection([lon, lat]) as [number, number] | null;
}

export function WorldMap({
  points = [],
  highlight = [],
  onPoint,
  onCountry,
  className = "",
  showLabels = true,
}: {
  points?: MapPoint[];
  /** country names (as stored) drawn a bit lighter */
  highlight?: string[];
  onPoint?: (id: string) => void;
  onCountry?: (name: string) => void;
  className?: string;
  showLabels?: boolean;
}) {
  const [hover, setHover] = useState<MapPoint | null>(null);
  const lit = useMemo(() => new Set(highlight.map((c) => ALIAS[c] || (FIXED[c] ? "United Kingdom" : c))), [highlight]);

  // spread points sharing a country in a small spiral so they stay clickable
  const placed = useMemo(() => {
    const seen = new Map<string, number>();
    const out: { p: MapPoint; x: number; y: number }[] = [];
    for (const p of points) {
      const ll = p.lon != null && p.lat != null ? ([p.lon, p.lat] as [number, number]) : countryLonLat(p.country);
      if (!ll) continue;
      const xy = projection(ll);
      if (!xy) continue;
      const key = ll.join(",");
      const n = seen.get(key) || 0;
      seen.set(key, n + 1);
      const a = n * 2.4;
      const rad = n ? 4 + Math.sqrt(n) * 4.2 : 0;
      out.push({ p, x: xy[0] + Math.cos(a) * rad, y: xy[1] + Math.sin(a) * rad });
    }
    return out;
  }, [points]);

  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        {shapes.map((s) => (
          <path
            key={s.name}
            d={s.d}
            fill={lit.has(s.name) ? "#3A3A38" : "#222220"}
            stroke="#141413"
            strokeWidth={0.6}
            onClick={onCountry ? () => onCountry(s.name) : undefined}
            className={onCountry ? "cursor-pointer hover:fill-[#4A4A47]" : undefined}
          >
            <title>{s.name}</title>
          </path>
        ))}
        {placed.map(({ p, x, y }) => (
          <circle
            key={p.id}
            cx={x}
            cy={y}
            r={p.r ?? (p.selected ? 5 : 4)}
            fill={p.selected ? "var(--paper)" : p.color || "var(--s-80)"}
            stroke="#0C0C0C"
            strokeWidth={1.5}
            onMouseEnter={() => setHover(p)}
            onMouseLeave={() => setHover(null)}
            onClick={onPoint ? () => onPoint(p.id) : undefined}
            className={onPoint ? "cursor-pointer" : undefined}
          />
        ))}
        {showLabels &&
          hover?.label &&
          (() => {
            const pl = placed.find((x) => x.p.id === hover.id);
            if (!pl) return null;
            return (
              <text x={pl.x + 9} y={pl.y + 4} className="pointer-events-none fill-[var(--text)] text-[13px] font-semibold" style={{ paintOrder: "stroke", stroke: "#0C0C0C", strokeWidth: 3 }}>
                {hover.label}
              </text>
            );
          })()}
      </svg>
    </div>
  );
}
