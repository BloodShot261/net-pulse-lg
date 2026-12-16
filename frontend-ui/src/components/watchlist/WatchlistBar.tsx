"use client";

import { useState } from "react";
import { Check, Pencil, RotateCcw, X } from "lucide-react";
import { WatchlistConfigItem, WatchlistItem } from "@/types/telemetry";

interface Props {
  items: WatchlistItem[];
  activeTarget: string;
  onSelectTarget: (host: string) => void;
  onUpdateWatchlist: (items: WatchlistConfigItem[]) => void;
  onResetWatchlist: () => void;
}

export function WatchlistBar({
  items,
  activeTarget,
  onSelectTarget,
  onUpdateWatchlist,
  onResetWatchlist,
}: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<WatchlistConfigItem[]>([]);

  if (items.length === 0) return null;

  const startEditing = () => {
    setDraft(items.map((i) => ({ name: i.name, host: i.host })));
    setIsEditing(true);
  };

  const handleSave = () => {
    onUpdateWatchlist(draft);
    setIsEditing(false);
  };

  const handleReset = () => {
    onResetWatchlist();
    setIsEditing(false);
  };

  const updateDraftField = (
    index: number,
    field: "name" | "host",
    value: string
  ) => {
    setDraft((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
          Nodos de Referencia (Sondeo Paralelo)
        </span>

        {!isEditing ? (
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
          >
            <Pencil className="h-3 w-3" />
            Editar nodos
          </button>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReset}
              title="Restaurar nodos por defecto"
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              Por defecto
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-400 transition hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1 rounded-md bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-cyan-400"
            >
              <Check className="h-3 w-3" />
              Guardar
            </button>
          </div>
        )}
      </div>

      {isEditing ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {draft.map((item, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-cyan-500/40 bg-zinc-900/80 p-3"
            >
              <input
                type="text"
                value={item.name}
                onChange={(e) => updateDraftField(idx, "name", e.target.value)}
                placeholder="Etiqueta (ej. Servidor Juego)"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-100 placeholder-zinc-600 focus:border-cyan-500 focus:outline-none"
              />
              <input
                type="text"
                value={item.host}
                onChange={(e) => updateDraftField(idx, "host", e.target.value)}
                placeholder="IP o dominio..."
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-cyan-300 placeholder-zinc-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, idx) => {
            const isSelected = activeTarget === item.host;
            const dotColor =
              item.status === "down"
                ? "bg-rose-400"
                : item.status === "degraded"
                ? "bg-amber-400"
                : "bg-emerald-400";

            return (
              <button
                key={`${item.name}-${idx}`}
                type="button"
                onClick={() => onSelectTarget(item.host)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                  isSelected
                    ? "border-cyan-500/50 bg-cyan-500/10"
                    : "border-zinc-800/80 bg-zinc-900/40 hover:border-zinc-700 hover:bg-zinc-900/70"
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                    />
                    <span className="truncate text-xs font-medium text-zinc-200">
                      {item.name}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">
                    {item.host}
                  </p>
                </div>

                <div className="shrink-0 text-right font-mono">
                  <div className="text-xs font-semibold text-zinc-100">
                    {item.latency_ms >= 0
                      ? `${item.latency_ms.toFixed(1)} ms`
                      : "DOWN"}
                  </div>
                  <div
                    className={`text-[10px] ${
                      item.packet_loss > 0 ? "text-rose-400" : "text-zinc-500"
                    }`}
                  >
                    Loss {item.packet_loss.toFixed(0)}%
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}