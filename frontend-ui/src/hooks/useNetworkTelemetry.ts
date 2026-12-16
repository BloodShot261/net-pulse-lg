"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  HistoryPoint,
  IncidentEvent,
  MetricSnapshot,
  ProbeProtocol,
  TraceResult,
  WatchlistConfigItem,
  WatchlistItem,
  WsPayload,
} from "@/types/telemetry";

const WS_URL = "ws://localhost:8080/ws";
const API_URL = "http://localhost:8080";
const STORAGE_KEY = "netpulse_watchlist_v1";
const MAX_POINTS = 60;
const MAX_INCIDENTS = 50;

export function sanitizeHostInput(raw: string): string {
  let value = raw.trim();
  if (!value) return "";

  if (value.includes("://")) {
    try {
      const parsed = new URL(value);
      return parsed.hostname;
    } catch {
      value = value.replace(/^[a-zA-Z]+:\/\//, "");
    }
  }

  value = value.split("/")[0].split("?")[0].split("#")[0];
  if (value.includes(":") && !value.includes("]")) {
    value = value.split(":")[0];
  }

  return value.trim();
}

export function useNetworkTelemetry(initialTarget = "1.1.1.1") {
  const [target, setTarget] = useState(initialTarget);
  const [protocol, setProtocol] = useState<ProbeProtocol>("icmp");
  const [connected, setConnected] = useState(false);
  const [latest, setLatest] = useState<MetricSnapshot | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [isTracing, setIsTracing] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [incidents, setIncidents] = useState<IncidentEvent[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<NodeJS.Timeout | null>(null);
  const traceAbortRef = useRef<AbortController | null>(null);
  const lastIncidentTimeRef = useRef<Record<string, number>>({});

  const evaluateIncidents = useCallback((snap: MetricSnapshot) => {
    const nowMs = Date.now();
    const timeLabel = new Date(snap.timestamp).toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    const pushIncident = (
      key: string,
      severity: "warning" | "critical",
      category: string,
      detail: string
    ) => {
      const lastTime = lastIncidentTimeRef.current[key] || 0;
      if (nowMs - lastTime < 10000) return;
      lastIncidentTimeRef.current[key] = nowMs;

      setIncidents((prev) => {
        const entry: IncidentEvent = {
          id: `${nowMs}-${key}`,
          timestamp: timeLabel,
          target: snap.target,
          severity,
          category,
          detail,
        };
        return [entry, ...prev].slice(0, MAX_INCIDENTS);
      });
    };

    if (snap.status === "down" || snap.latency_ms < 0) {
      pushIncident(
        `${snap.target}-down`,
        "critical",
        "TIMEOUT",
        `Sin respuesta desde ${snap.target} (${snap.protocol.toUpperCase()})`
      );
      return;
    }

    if (snap.packet_loss > 0) {
      pushIncident(
        `${snap.target}-loss`,
        snap.packet_loss >= 10 ? "critical" : "warning",
        "PACKET LOSS",
        `Pérdida acumulada de ${snap.packet_loss.toFixed(1)}% en ventana de 30s`
      );
    }

    if (snap.jitter_ms > 30) {
      pushIncident(
        `${snap.target}-jitter`,
        "warning",
        "HIGH JITTER",
        `Inestabilidad detectada: Jitter en ${snap.jitter_ms.toFixed(2)} ms`
      );
    }
  }, []);

  const runTraceroute = useCallback(async (destTarget: string) => {
    const cleaned = sanitizeHostInput(destTarget);
    if (!cleaned) return;

    if (traceAbortRef.current) {
      traceAbortRef.current.abort();
    }
    const controller = new AbortController();
    traceAbortRef.current = controller;

    setIsTracing(true);
    setTraceError(null);

    try {
      const res = await fetch(
        `${API_URL}/api/trace?target=${encodeURIComponent(cleaned)}`,
        { signal: controller.signal }
      );
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "No se pudo completar el traceroute");
      }
      const data: TraceResult = await res.json();
      setTrace(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setTraceError(
        err instanceof Error ? err.message : "Error de conexión con el agente"
      );
    } finally {
      if (traceAbortRef.current === controller) {
        setIsTracing(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;

    const connect = () => {
      if (!active) return;
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setConnected(true);

        let savedWatchlist: WatchlistConfigItem[] | undefined;
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              savedWatchlist = parsed;
            }
          }
        } catch {
          // Ignorar errores de almacenamiento
        }

        ws.send(
          JSON.stringify({
            target,
            protocol,
            ...(savedWatchlist ? { watchlist: savedWatchlist } : {}),
          })
        );
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const payload: WsPayload = JSON.parse(event.data);
          const snap = payload.primary;
          if (!snap || typeof snap.latency_ms !== "number") return;

          setLatest(snap);
          if (Array.isArray(payload.watchlist)) {
            setWatchlist(payload.watchlist);
          }

          evaluateIncidents(snap);

          const label = new Date(snap.timestamp).toLocaleTimeString([], {
            hour12: false,
            minute: "2-digit",
            second: "2-digit",
          });

          setHistory((prev) => {
            const next = [
              ...prev,
              {
                time: label,
                latency: snap.latency_ms >= 0 ? snap.latency_ms : null,
                jitter: snap.jitter_ms,
              },
            ];
            return next.length > MAX_POINTS ? next.slice(-MAX_POINTS) : next;
          });
        } catch {
          // Ignorar paquetes malformados
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        reconnectTimerRef.current = setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      traceAbortRef.current?.abort();
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    runTraceroute(initialTarget);
  }, [initialTarget, runTraceroute]);

  const changeTarget = useCallback(
    (newTarget: string) => {
      const cleaned = sanitizeHostInput(newTarget);
      if (!cleaned) return "";

      setTarget(cleaned);
      setHistory([]);
      setLatest(null);
      setTrace(null);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ target: cleaned }));
      }
      runTraceroute(cleaned);
      return cleaned;
    },
    [runTraceroute]
  );

  const changeProtocol = useCallback((newProtocol: ProbeProtocol) => {
    setProtocol(newProtocol);
    setHistory([]);
    setLatest(null);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ protocol: newProtocol }));
    }
  }, []);

  const updateWatchlist = useCallback((items: WatchlistConfigItem[]) => {
    const cleanedItems = items
      .map((item) => {
        const host = sanitizeHostInput(item.host);
        return {
          name: item.name.trim() || host,
          host,
        };
      })
      .filter((item) => item.host !== "");

    if (cleanedItems.length === 0) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanedItems));
    } catch {
      // Ignorar si localStorage está bloqueado
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ watchlist: cleanedItems }));
    }
  }, []);

  const resetWatchlist = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignorar
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ reset_watchlist: true }));
    }
  }, []);

  const clearIncidents = useCallback(() => {
    setIncidents([]);
    lastIncidentTimeRef.current = {};
  }, []);

  const exportDiagnostic = useCallback(
    (format: "txt" | "json") => {
      const generatedAt = new Date().toISOString();
      const filename = `netpulse-diagnostico-${target}-${Date.now()}.${format}`;

      let content = "";
      let mimeType = "text/plain;charset=utf-8";

      if (format === "json") {
        mimeType = "application/json;charset=utf-8";
        content = JSON.stringify(
          {
            generated_at: generatedAt,
            target,
            protocol,
            current_metrics: latest,
            watchlist,
            traceroute: trace,
            incidents,
          },
          null,
          2
        );
      } else {
        const lines: string[] = [
          "======================================================================",
          " NETPULSE LOOKING GLASS — REPORTE DE DIAGNÓSTICO DE RED",
          "======================================================================",
          `Fecha UTC       : ${generatedAt}`,
          `Objetivo        : ${target} (${latest?.resolved_ip || "N/A"})`,
          `Protocolo       : ${protocol.toUpperCase()}`,
          `Latencia Actual : ${latest && latest.latency_ms >= 0 ? latest.latency_ms + " ms" : "Sin respuesta"}`,
          `Promedio (30s)  : ${latest ? latest.avg_latency_ms + " ms" : "N/A"}`,
          `Jitter RFC3550  : ${latest ? latest.jitter_ms + " ms" : "N/A"}`,
          `Pérdida Paquetes: ${latest ? latest.packet_loss + "%" : "N/A"}`,
          "",
          "--- ESTADO DE NODOS DE REFERENCIA (WATCHLIST) ---",
          ...watchlist.map(
            (w) =>
              `• ${w.name.padEnd(20)} (${w.host}): ${
                w.latency_ms >= 0 ? w.latency_ms + " ms" : "DOWN"
              } | Loss: ${w.packet_loss}%`
          ),
          "",
          "--- TRAZADO DE RUTA (TRACEROUTE) ---",
          ...(trace?.origin
            ? [
                `#00 [ORIGEN] ${trace.origin.ip} | ${trace.origin.city}, ${trace.origin.country} | ${trace.origin.asn}`,
              ]
            : []),
          ...(trace?.hops.map((h) =>
            h.timed_out
              ? `#${String(h.hop).padStart(2, "0")} * * * (Timeout)`
              : `#${String(h.hop).padStart(2, "0")} ${h.ip.padEnd(16)} ${
                  h.hostname ? `(${h.hostname}) ` : ""
                }| ${h.avg_rtt_ms} ms | ${h.city || h.country} | ${h.asn || h.isp}`
          ) || ["Sin datos de traceroute"]),
          "",
          "--- BITÁCORA DE INCIDENTES REGISTRADOS ---",
          ...(incidents.length > 0
            ? incidents.map(
                (i) => `[${i.timestamp}] [${i.category}] ${i.target}: ${i.detail}`
              )
            : ["Sin incidentes registrados durante la sesión."]),
        ];
        content = lines.join("\n");
      }

      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    },
    [incidents, latest, protocol, target, trace, watchlist]
  );

  return {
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
  };
}