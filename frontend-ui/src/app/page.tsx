"use client";

import { FormEvent, useState } from "react";
import { Radar, Search, X } from "lucide-react";
import { useNetworkTelemetry } from "@/hooks/useNetworkTelemetry";
import { TargetCards } from "@/components/kpi/TargetCards";
import { WatchlistBar } from "@/components/watchlist/WatchlistBar";
import { LatencyStream } from "@/components/charts/LatencyStream";
import { RouteMap } from "@/components/map/RouteMap";
import { HopTable } from "@/components/trace/HopTable";
import { IncidentLog } from "@/components/logs/IncidentLog";

const PRESETS = [
  { label: "Cloudflare", host: "1.1.1.1" },
  { label: "Google DNS", host: "8.8.8.8" },
  { label: "AWS US-East", host: "dynamodb.us-east-1.amazonaws.com" },
  { label: "Twitch", host: "twitch.tv" },
];

export default function DashboardPage() {
  const {
    target,
    protocol,
    connected,
    latest,
    watchlist,
    history,
    trace,
    isTracing,
    traceError,
    incidents,
    changeTarget,
    changeProtocol,
    updateWatchlist,
    resetWatchlist,
    runTraceroute,
    clearIncidents,
    exportDiagnostic,
  } = useNetworkTelemetry("1.1.1.1");

  const [inputTarget, setInputTarget] = useState("1.1.1.1");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const applied = changeTarget(inputTarget);
    if (applied) {
      setInputTarget(applied);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
      {/* Barra superior NOC */}
      <header className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-4 xl:flex-row xl:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Radar className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-semibold tracking-tight text-zinc-100">
                NetPulse Looking Glass
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
                  connected
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connected ? "animate-pulse bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                {connected ? "AGENT LIVE • 1S" : "DESCONECTADO"}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Objetivo activo:{" "}
              <span className="font-mono text-cyan-400">{target}</span>
            </p>
          </div>
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-0.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => changeProtocol("icmp")}
              className={`rounded-md px-2.5 py-1 transition ${
                protocol === "icmp"
                  ? "bg-zinc-800 font-semibold text-cyan-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              ICMP
            </button>
            <button
              type="button"
              onClick={() => changeProtocol("tcp")}
              className={`rounded-md px-2.5 py-1 transition ${
                protocol === "tcp"
                  ? "bg-zinc-800 font-semibold text-cyan-400"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              TCP :443
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.host}
                type="button"
                onClick={() => {
                  setInputTarget(preset.host);
                  changeTarget(preset.host);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
                  target === preset.host
                    ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                    : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <div className="relative flex items-center">
              <button
                type="submit"
                title="Buscar sitio o IP"
                className="absolute left-2 text-zinc-400 transition hover:text-cyan-400"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
              <input
                type="text"
                value={inputTarget}
                onChange={(e) => setInputTarget(e.target.value)}
                placeholder="Ej. youtube.com o URL..."
                className="w-48 rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-7 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-cyan-500 focus:outline-none sm:w-60"
              />
              {inputTarget && (
                <button
                  type="button"
                  onClick={() => setInputTarget("")}
                  title="Limpiar búsqueda"
                  className="absolute right-2 text-zinc-500 transition hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-cyan-400"
            >
              Sondear
            </button>
          </form>
        </div>
      </header>

      {/* Monitor Multi-Objetivo Editable en Paralelo */}
      <WatchlistBar
        items={watchlist}
        activeTarget={target}
        onSelectTarget={(host) => {
          setInputTarget(host);
          changeTarget(host);
        }}
        onUpdateWatchlist={updateWatchlist}
        onResetWatchlist={resetWatchlist}
      />

      {/* Fila de KPIs del Objetivo Activo */}
      <TargetCards latest={latest} protocol={protocol} />

      {/* Mapa + Gráfica en Vivo */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RouteMap
            origin={trace?.origin}
            hops={trace?.hops || []}
            traceTarget={trace?.target}
            isTracing={isTracing}
          />
        </div>
        <div className="lg:col-span-5">
          <LatencyStream data={history} />
        </div>
      </div>

      {/* Tabla Inspectora de Saltos */}
      <HopTable
        origin={trace?.origin}
        hops={trace?.hops || []}
        traceTarget={trace?.target}
        isTracing={isTracing}
        error={traceError}
        onRefresh={() => runTraceroute(target)}
      />

      {/* Bitácora de Incidentes + Exportación */}
      <IncidentLog
        incidents={incidents}
        onClear={clearIncidents}
        onExport={exportDiagnostic}
      />
    </div>
  );
}