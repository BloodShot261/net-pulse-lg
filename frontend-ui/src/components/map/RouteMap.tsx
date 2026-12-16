"use client";

import { useMemo } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import * as topojson from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Globe, Loader2 } from "lucide-react";
import { TraceHop } from "@/types/telemetry";

interface Props {
  origin?: TraceHop | null;
  hops: TraceHop[];
  traceTarget?: string;
  isTracing: boolean;
}

export function RouteMap({ origin, hops, traceTarget, isTracing }: Props) {
  const { landPaths, projection, pathGenerator } = useMemo(() => {
    const proj = geoNaturalEarth1().scale(148).translate([400, 200]);
    const pathGen = geoPath().projection(proj);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const topology = worldAtlas as any;
    const countries = topojson.feature(
      topology,
      topology.objects.countries
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ) as any;

    return {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      landPaths: countries.features as any[],
      projection: proj,
      pathGenerator: pathGen,
    };
  }, []);

  const geoNodes = useMemo(() => {
    const valid = hops.filter(
      (h) => !h.timed_out && !h.is_private && (h.lat !== 0 || h.lon !== 0)
    );

    const combined: (TraceHop & { isOrigin?: boolean })[] = [];
    if (origin && (origin.lat !== 0 || origin.lon !== 0)) {
      combined.push({ ...origin, isOrigin: true });
    }
    combined.push(...valid);

    const deduped: (TraceHop & { isOrigin?: boolean })[] = [];
    for (const hop of combined) {
      const prev = deduped[deduped.length - 1];
      if (!prev || prev.lat !== hop.lat || prev.lon !== hop.lon) {
        deduped.push(hop);
      }
    }
    return deduped;
  }, [origin, hops]);

  const arcs = useMemo(() => {
    const segments: { d: string; key: string; highLatency: boolean }[] = [];
    for (let i = 0; i < geoNodes.length - 1; i++) {
      const start = projection([geoNodes[i].lon, geoNodes[i].lat]);
      const end = projection([geoNodes[i + 1].lon, geoNodes[i + 1].lat]);
      if (!start || !end) continue;

      const midX = (start[0] + end[0]) / 2;
      const midY = (start[1] + end[1]) / 2;
      const dx = end[0] - start[0];
      const dy = end[1] - start[1];
      const dist = Math.hypot(dx, dy);
      const curveOffset = Math.min(dist * 0.25, 45);

      segments.push({
        d: `M ${start[0]} ${start[1]} Q ${midX} ${midY - curveOffset} ${end[0]} ${end[1]}`,
        key: `${geoNodes[i].hop}-${geoNodes[i + 1].hop}-${i}`,
        highLatency: geoNodes[i + 1].avg_rtt_ms > 120,
      });
    }
    return segments;
  }, [geoNodes, projection]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-cyan-400" />
          <div>
            <h2 className="text-sm font-medium text-zinc-100">
              Mapa Geográfico de Enrutamiento{" "}
              {traceTarget && (
                <span className="font-mono text-xs text-cyan-400">
                  ({traceTarget})
                </span>
              )}
            </h2>
            <p className="text-xs text-zinc-500">
              Origen local hacia saltos internacionales (Anycast/GeoIP)
            </p>
          </div>
        </div>

        {isTracing ? (
          <span className="flex items-center gap-1.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs text-cyan-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Trazando...
          </span>
        ) : (
          <span className="font-mono text-xs text-zinc-400">
            {geoNodes.length} nodos
          </span>
        )}
      </div>

      <div className="relative flex-1 overflow-hidden rounded-lg border border-zinc-800/60 bg-zinc-950">
        <svg viewBox="0 0 800 390" className="h-full w-full">
          <g>
            {landPaths.map((feature, idx) => (
              <path
                key={idx}
                d={pathGenerator(feature) || ""}
                fill="#18181b"
                stroke="#27272a"
                strokeWidth={0.6}
              />
            ))}
          </g>

          <g>
            {arcs.map((arc) => (
              <path
                key={arc.key}
                d={arc.d}
                fill="none"
                stroke={arc.highLatency ? "#f59e0b" : "#22d3ee"}
                strokeWidth={1.8}
                strokeLinecap="round"
                opacity={0.85}
              />
            ))}
          </g>

          <g>
            {geoNodes.map((node, index) => {
              const coords = projection([node.lon, node.lat]);
              if (!coords) return null;
              const isOrigin = Boolean(node.isOrigin);
              const isLast = !isOrigin && index === geoNodes.length - 1;

              const color = isOrigin
                ? "#a855f7"
                : isLast
                ? "#10b981"
                : "#22d3ee";

              return (
                <g
                  key={`${node.hop}-${index}`}
                  transform={`translate(${coords[0]}, ${coords[1]})`}
                >
                  {(isLast || isOrigin) && (
                    <circle
                      r={9}
                      fill={color}
                      opacity={0.25}
                      className="animate-ping"
                    />
                  )}
                  <circle
                    r={isLast || isOrigin ? 4.5 : 3.5}
                    fill={color}
                    stroke="#09090b"
                    strokeWidth={1.2}
                  />
                  <text
                    y={isOrigin ? 14 : -8}
                    textAnchor="middle"
                    fill="#e4e4e7"
                    fontSize={9}
                    fontFamily="var(--font-mono)"
                  >
                    {isOrigin
                      ? `Origen (${node.city || node.country})`
                      : node.city || node.country}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}