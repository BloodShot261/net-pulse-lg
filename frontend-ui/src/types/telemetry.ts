export type ProbeProtocol = "icmp" | "tcp";

export interface MetricSnapshot {
  target: string;
  resolved_ip: string;
  protocol: ProbeProtocol;
  latency_ms: number;
  avg_latency_ms: number;
  jitter_ms: number;
  packet_loss: number;
  status: "optimal" | "degraded" | "down";
  timestamp: string;
}

export interface WatchlistConfigItem {
  name: string;
  host: string;
}

export interface WatchlistItem {
  name: string;
  host: string;
  latency_ms: number;
  packet_loss: number;
  status: "optimal" | "degraded" | "down";
}

export interface WsPayload {
  primary: MetricSnapshot;
  watchlist: WatchlistItem[];
}

export interface HistoryPoint {
  time: string;
  latency: number | null;
  jitter: number;
}

export interface TraceHop {
  hop: number;
  ip: string;
  hostname?: string;
  rtts: string[];
  avg_rtt_ms: number;
  timed_out: boolean;
  is_private: boolean;
  country: string;
  city: string;
  lat: number;
  lon: number;
  asn: string;
  isp: string;
}

export interface TraceResult {
  target: string;
  origin?: TraceHop | null;
  hops: TraceHop[];
  timestamp: string;
}

export interface IncidentEvent {
  id: string;
  timestamp: string;
  target: string;
  severity: "warning" | "critical";
  category: string;
  detail: string;
}