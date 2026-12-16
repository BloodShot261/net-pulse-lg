$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend-agent"
$FrontendDir = Join-Path $RootDir "frontend-ui"

Write-Host "Iniciando NetPulse Looking Glass..." -ForegroundColor Cyan

# 1. Arranca el agente en Go dentro de Docker Desktop
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Write-Host '=== AGENTE DE TELEMETRIA GO (DOCKER) ===' -ForegroundColor Green; docker run --rm -it -p 8080:8080 -e GOTOOLCHAIN=auto -v '${BackendDir}:/app' -v go-mod-cache:/go/pkg/mod -w /app golang:alpine sh -c 'apk add --no-cache traceroute && go run ./cmd/server/main.go'"

# 2. Arranca la interfaz web en Next.js
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$FrontendDir'; Write-Host '=== INTERFAZ WEB NEXT.JS ===' -ForegroundColor Cyan; npm run dev"

# 3. Abre el dashboard en el navegador
Start-Sleep -Seconds 4
Start-Process "http://localhost:3000"