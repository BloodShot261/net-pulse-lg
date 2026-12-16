# NetPulse Looking Glass

Dashboard de telemetría de red en tiempo real y herramienta *Looking Glass* con trazado geográfico de rutas, resolución DNS inversa (`rDNS`), detección de ASN y bitácora automática de incidentes.

## Características Principales

* **Telemetría en Tiempo Real (WebSockets):** Muestreo cada 1 segundo con cálculo de latencia actual, media móvil en ventana de 30s, pérdida de paquetes y **Jitter suavizado (RFC 3550)**.
* **Sondeo Híbrido (`ICMP` / `TCP :443`):** Alterna entre paquetes ICMP Echo y handshakes TCP al puerto 443 para medir latencia real en servidores o CDNs que filtran ICMP.
* **Watchlist Multi-Objetivo Editable:** Sondea 4 nodos en paralelo mediante *goroutines* con edición en línea y persistencia en `localStorage`.
* **Looking Glass Traceroute & Mapa BGP:** Trazado de rutas enriquecido en paralelo con geolocalización por lote (GeoIP), operador/ASN y `rDNS` por salto.
* **Bitácora de Incidentes y Exportación:** Registro automático de timeouts, pérdida de paquetes y picos de jitter con exportación de diagnóstico en `.TXT` y `.JSON`.

## Estructura del Proyecto

* `backend-agent/`: Motor concurrente en Go (`cmd/server/main.go`, `internal/probe/pinger.go`, `internal/probe/traceroute.go`).
* `frontend-ui/`: Interfaz estilo NOC en Next.js, TypeScript, Tailwind CSS, Recharts y D3-Geo.
* `start.ps1` / `start.bat`: Scripts de arranque automático en Windows.

## Instalación y Ejecución

### Opción A: Con Docker Desktop (Recomendada en Windows)
1. Asegúrate de tener **Docker Desktop** abierto y **Node.js 18+** instalado.
2. Instala las dependencias del frontend una única vez:
   ```bash
   cd frontend-ui && npm install