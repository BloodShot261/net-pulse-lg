import { Activity, AlertTriangle, ArrowUpDown, Gauge } from "lucide-react";
import { MetricSnapshot, ProbeProtocol } from "@/types/telemetry";

interface Props {
  latest: MetricSnapshot | null;
  protocol: ProbeProtocol;
}

export function TargetCards({ latest, protocol }: Props) {
  const latency =
    latest && typeof latest.latency_ms === "number" && latest.latency_ms >= 0
      ? `${latest.latency_ms.toFixed(1)} ms`
      : "---";
  const avg =
    latest && typeof latest.avg_latency_ms === "number" && latest.avg_latency_ms > 0
      ? `${latest.avg_latency_ms.toFixed(1)} ms`
      : "---";
  const jitter =
    latest && typeof latest.jitter_ms === "number"
      ? `${latest.jitter_ms.toFixed(2)} ms`
      : "---";
  const loss =
    latest && typeof latest.packet_loss === "number"
      ? `${latest.packet_loss.toFixed(1)}%`
      : "---";

  const statusConfig = {
    optimal: {
      label: "ÓPTIMO",
      badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    },
    degraded: {
      label: "DEGRADADO",
      badge: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    },
    down: {
      label: "SIN RESPUESTA",
      badge: "bg-rose-500/10 text-rose-400 border-rose-500/20",
    },
  };

  const currentStatus =
    latest && latest.status ? statusConfig[latest.status] : null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>LATENCIA ({protocol === "tcp" ? "TCP :443" : "ICMP"})</span>
          <Activity className="h-4 w-4 text-cyan-400" />
        </div>
        <div className="mt-3 flex items-baseline justify-between">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            {latency}
          </span>
          {currentStatus && (
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium ${currentStatus.badge}`}
            >
              {currentStatus.label}
            </span>
          )}
        </div>
        <p className="mt-1 truncate font-mono text-xs text-zinc-500">
          IP: {latest?.resolved_ip || "Resolviendo..."}
        </p>
      </div>

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>PROMEDIO (VENTANA 30S)</span>
          <Gauge className="h-4 w-4 text-indigo-400" />
        </div>
        <div className="mt-3">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            {avg}
          </span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Media móvil de pulsos {protocol.toUpperCase()}
        </p>
      </div>

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>JITTER (RFC 3550)</span>
          <ArrowUpDown className="h-4 w-4 text-amber-400" />
        </div>
        <div className="mt-3">
          <span className="font-mono text-2xl font-semibold text-zinc-100">
            {jitter}
          </span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          Variación de retardo entre paquetes
        </p>
      </div>

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>PÉRDIDA DE PAQUETES</span>
          <AlertTriangle
            className={`h-4 w-4 ${
              (latest?.packet_loss ?? 0) > 0 ? "text-rose-400" : "text-emerald-400"
            }`}
          />
        </div>
        <div className="mt-3">
          <span
            className={`font-mono text-2xl font-semibold ${
              (latest?.packet_loss ?? 0) > 0 ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {loss}
          </span>
        </div>
        <p className="mt-1 text-xs text-zinc-500">Últimos 30 sondeos enviados</p>
      </div>
    </div>
  );
}