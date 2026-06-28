<#
.SYNOPSIS
    Start ALL services (all profiles). Use for demo/presentation/production.
    
    Estimated RAM: ~3.5+ GB (uses full WSL2 budget)
    
.USAGE
    .\start-all.ps1
#>

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  Starting ALL SERVICES (Production Mode)" -ForegroundColor Cyan
Write-Host "  Profile: production" -ForegroundColor DarkGray
Write-Host "  RAM estimate: ~3.5 GB  (uses full WSL2 budget)" -ForegroundColor DarkYellow
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

Set-Location $PSScriptRoot

# Build custom images first
Write-Host "[1/2] Building custom images..." -ForegroundColor DarkGray
docker compose --profile production build --parallel

Write-Host "[2/2] Starting all services..." -ForegroundColor DarkGray
docker compose --profile production up -d --remove-orphans

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✅ All services started!" -ForegroundColor Green
    Write-Host ""
    Write-Host "  ┌──────────────────────────────────────────────────────┐" -ForegroundColor White
    Write-Host "  │  Asterisk SIP         172.20.0.10:5060               │" -ForegroundColor White
    Write-Host "  │  Asterisk ARI         http://localhost:8088           │" -ForegroundColor White
    Write-Host "  │  Backend API          http://localhost:3000           │" -ForegroundColor White
    Write-Host "  │  Conversation Engine  http://localhost:4000           │" -ForegroundColor White
    Write-Host "  │  Ollama LLM           http://localhost:11434          │" -ForegroundColor White
    Write-Host "  │  Piper TTS            http://localhost:5500           │" -ForegroundColor White
    Write-Host "  │  Qdrant               http://localhost:6333           │" -ForegroundColor White
    Write-Host "  │  Prometheus           http://localhost:9090           │" -ForegroundColor White
    Write-Host "  │  Grafana              http://localhost:3001           │" -ForegroundColor White
    Write-Host "  │  MongoDB              localhost:27017                 │" -ForegroundColor White
    Write-Host "  └──────────────────────────────────────────────────────┘" -ForegroundColor White
    Write-Host ""
    Write-Host "  Watch RAM:   docker stats --no-stream" -ForegroundColor DarkGray
    Write-Host "  Watch logs:  docker compose --profile production logs -f" -ForegroundColor DarkGray
    Write-Host ""
} else {
    Write-Host "❌ Startup failed." -ForegroundColor Red
    docker compose --profile production logs --tail=30
    exit 1
}
