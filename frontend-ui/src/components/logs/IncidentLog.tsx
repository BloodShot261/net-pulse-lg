import { Download, ShieldAlert, Trash2 } from "lucide-react";
import { IncidentEvent } from "@/types/telemetry";

interface Props {
  incidents: IncidentEvent[];
  onClear: () => void;
  onExport: (format: "txt" | "json") => void;
}

export function IncidentLog({ incidents, onClear, onExport }: Props) {
  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" />
          <div>
            <h2 className="text-sm font-medium text-zinc-100">
              Bitácora de Incidentes y Diagnóstico
            </h2>
            <p className="text-xs text-zinc-500">
              Detección automática de pérdida de paquetes, timeouts y picos de jitter
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onExport("txt")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Exportar .TXT
          </button>
          <button
            type="button"
            onClick={() => onExport("json")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            <Download className="h-3.5 w-3.5 text-indigo-400" />
            Exportar .JSON
          </button>
          {incidents.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Limpiar bitácora"
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {incidents.length === 0 ? (
        <div className="rounded-lg border border-zinc-800/60 bg-zinc-950/60 px-4 py-5 text-center text-xs text-zinc-500">
          Sin anomalías registradas en la sesión actual. El enlace se mantiene estable.
        </div>
      ) : (
        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs">
          {incidents.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800/70 bg-zinc-950/80 px-3 py-2"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-zinc-500">[{item.timestamp}]</span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    item.severity === "critical"
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-400"
                  }`}
                >
                  {item.category}
                </span>
                <span className="text-cyan-400">{item.target}</span>
                <span className="font-sans text-zinc-300">{item.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}