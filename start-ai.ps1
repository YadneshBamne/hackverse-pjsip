<#
.SYNOPSIS
    Start the FULL AI CALLING AGENT stack.
    Includes: Asterisk, Backend, Conversation Engine, Whisper, Ollama, TTS, Qdrant.
    Excludes: Prometheus, Grafana, MongoDB (use start-all.ps1 for those).
    
    Estimated RAM usage: ~3.2 GB (within WSL2 3.5 GB cap)
    
.USAGE
    .\start-ai.ps1
#>

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  Starting FULL AI CALLING AGENT STACK" -ForegroundColor Cyan
Write-Host "  Profile: voice + ai" -ForegroundColor DarkGray
Write-Host "  RAM estimate: ~3.2 GB" -ForegroundColor DarkGray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

Set-Location $PSScriptRoot

Write-Host "[1/3] Pulling latest images (if needed)..." -ForegroundColor DarkGray
docker compose --profile voice --profile ai pull --ignore-pull-failures --quiet 2>$null

Write-Host "[2/3] Starting containers..." -ForegroundColor DarkGray
docker compose --profile voice --profile ai up -d --remove-orphans --build

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Startup failed." -ForegroundColor Red
    Write-Host "  Check logs: docker compose --profile voice --profile ai logs --tail=50" -ForegroundColor Yellow
    exit 1
}

Write-Host "[3/3] Waiting for Ollama to be ready..." -ForegroundColor DarkGray
$retries = 0
do {
    Start-Sleep 5
    $retries++
    try {
        $response = Invoke-WebRequest -Uri "http://localhost:11434/api/version" -TimeoutSec 3 -UseBasicParsing -ErrorAction SilentlyContinue
        if ($response.StatusCode -eq 200) { break }
    } catch {}
    Write-Host "  Waiting for Ollama... ($($retries * 5)s)" -ForegroundColor DarkGray
} while ($retries -lt 24)  # Max 120 seconds

Write-Host ""
Write-Host "✅ AI Calling Agent Stack is UP!" -ForegroundColor Green
Write-Host ""
Write-Host "  ┌─────────────────────────────────────────────────────┐" -ForegroundColor White
Write-Host "  │  Service              Endpoint                       │" -ForegroundColor White
Write-Host "  ├─────────────────────────────────────────────────────┤" -ForegroundColor White
Write-Host "  │  Asterisk SIP         172.20.0.10:5060               │" -ForegroundColor White
Write-Host "  │  Asterisk ARI         http://localhost:8088           │" -ForegroundColor White
Write-Host "  │  Backend API          http://localhost:3000           │" -ForegroundColor White
Write-Host "  │  Conversation Engine  http://localhost:4000           │" -ForegroundColor White
Write-Host "  │  Whisper STT          http://172.20.0.40:5555         │" -ForegroundColor White
Write-Host "  │  Ollama LLM           http://localhost:11434          │" -ForegroundColor White
Write-Host "  │  Piper TTS            http://localhost:5500           │" -ForegroundColor White
Write-Host "  │  Qdrant               http://localhost:6333           │" -ForegroundColor White
Write-Host "  └─────────────────────────────────────────────────────┘" -ForegroundColor White
Write-Host ""
Write-Host "  TIP: If Ollama model not loaded yet, run:" -ForegroundColor Yellow
Write-Host "    docker exec llm ollama pull qwen2.5:0.5b" -ForegroundColor White
Write-Host ""
Write-Host "  Monitor: docker stats" -ForegroundColor DarkGray
Write-Host "  Logs:    docker compose --profile voice --profile ai logs -f" -ForegroundColor DarkGray
Write-Host ""
