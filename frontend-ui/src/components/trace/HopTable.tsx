import { RefreshCw, Route } from "lucide-react";
import { TraceHop } from "@/types/telemetry";

interface Props {
  origin?: TraceHop | null;
  hops: TraceHop[];
  traceTarget?: string;
  isTracing: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function HopTable({
  origin,
  hops,
  traceTarget,
  isTracing,
  error,
  onRefresh,
}: Props) {
  const maxRtt = Math.max(
    ...hops.map((h) => (h.avg_rtt_ms > 0 ? h.avg_rtt_ms : 0)),
    1
  );

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Route className="h-4 w-4 text-cyan-400" />
          <div>
            <h2 className="text-sm font-medium text-zinc-100">
              Looking Glass — Desglose de Saltos{" "}
              {traceTarget && (
                <span className="font-mono text-xs text-cyan-400">
                  [{traceTarget}]
                </span>
              )}
            </h2>
            <p className="text-xs text-zinc-500">
              Inspección salto por salto, rDNS, proveedor (ASN) y latencia acumulada
            </p>
          </div>
        </div>

        <button
          onClick={onRefresh}
          disabled={isTracing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isTracing ? "animate-spin" : ""}`} />
          {isTracing ? "Escaneando..." : "Re-ejecutar Trace"}
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-zinc-800 font-mono text-[11px] text-zinc-400">
              <th className="py-2.5 pr-3">HOP</th>
              <th className="px-3 py-2.5">DIRECCIÓN IP / rDNS</th>
              <th className="px-3 py-2.5">UBICACIÓN</th>
              <th className="px-3 py-2.5">ASN / OPERADOR</th>
              <th className="px-3 py-2.5">SONDEOS (RTT)</th>
              <th className="py-2.5 pl-3 text-right">PROMEDIO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60 font-mono">
            {origin && (
              <tr className="bg-purple-500/5">
                <td className="py-2.5 pr-3 font-semibold text-purple-400">
                  #00
                </td>
                <td className="px-3 py-2.5 font-medium text-zinc-100">
                  {origin.ip}
                </td>
                <td className="px-3 py-2.5 font-sans text-zinc-300">
                  {origin.city
                    ? `${origin.city}, ${origin.country}`
                    : origin.country}
                </td>
                <td className="max-w-[260px] truncate px-3 py-2.5 font-sans text-zinc-400">
                  {origin.asn || origin.isp || "Nodo Origen"}
                </td>
                <td className="px-3 py-2.5 text-purple-300/80">
                  Salida Pública (ISP)
                </td>
                <td className="py-2.5 pl-3 text-right text-zinc-400">0.0 ms</td>
              </tr>
            )}

            {hops.length === 0 && !isTracing ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-zinc-500">
                  Sin datos de trazado todavía.
                </td>
              </tr>
            ) : (
              hops.map((hop) => {
                const barWidth =
                  hop.avg_rtt_ms > 0
                    ? Math.min((hop.avg_rtt_ms / maxRtt) * 100, 100)
                    : 0;

                return (
                  <tr
                    key={hop.hop}
                    className="transition-colors hover:bg-zinc-800/30"
                  >
                    <td className="py-2.5 pr-3 text-zinc-400">
                      #{String(hop.hop).padStart(2, "0")}
                    </td>
                    <td className="px-3 py-2.5">
                      {hop.timed_out ? (
                        <span className="text-zinc-500">* * * (Timeout)</span>
                      ) : (
                        <div>
                          <div className="font-medium text-zinc-100">
                            {hop.ip}
                          </div>
                          {hop.hostname && (
                            <div className="max-w-[240px] truncate text-[11px] text-zinc-500">
                              {hop.hostname}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-sans text-zinc-300">
                      {hop.timed_out
                        ? "—"
                        : hop.city
                        ? `${hop.city}, ${hop.country}`
                        : hop.country || "Desconocido"}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2.5 font-sans text-zinc-400">
                      {hop.timed_out ? "—" : hop.asn || hop.isp || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-zinc-400">
                      {hop.rtts?.join(" / ") || "*"}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {hop.timed_out ? (
                        <span className="text-zinc-500">—</span>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${
                                hop.avg_rtt_ms > 120
                                  ? "bg-amber-400"
                                  : "bg-cyan-400"
                              }`}
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                          <span className="w-16 text-zinc-100">
                            {hop.avg_rtt_ms.toFixed(1)} ms
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}