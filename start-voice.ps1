<#
.SYNOPSIS
    Start the VOICE PIPELINE only (Asterisk + Backend + Conversation Engine).
    
    Use this for: SIP testing, endpoint testing, call flow debugging.
    Does NOT start: Whisper, Ollama, TTS, Qdrant, Grafana, MongoDB
    
    Estimated RAM usage: ~1.3 GB (leaving ~2.2 GB free for Windows)
    
.USAGE
    .\start-voice.ps1
#>

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  Starting VOICE PIPELINE (SIP + Backend only)" -ForegroundColor Cyan
Write-Host "  Profile: voice" -ForegroundColor DarkGray
Write-Host "  RAM estimate: ~1.3 GB" -ForegroundColor DarkGray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

Set-Location $PSScriptRoot

# Start voice profile services
docker compose --profile voice up -d --remove-orphans

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✅ Voice pipeline started!" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Services:" -ForegroundColor White
    Write-Host "    asterisk           → SIP: 5060  | ARI: 8088 | AMI: 5038" -ForegroundColor DarkGray
    Write-Host "    backend            → API: http://localhost:3000" -ForegroundColor DarkGray
    Write-Host "    conversation-engine→ API: http://localhost:4000" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  Next steps:" -ForegroundColor Yellow
    Write-Host "    → Test SIP: Register Zoiper to 172.20.0.10:5060" -ForegroundColor White
    Write-Host "    → Test ARI: curl http://localhost:8088/ari/applications" -ForegroundColor White
    Write-Host "    → Full AI:  .\start-ai.ps1" -ForegroundColor White
    Write-Host ""
} else {
    Write-Host "❌ Startup failed. Check: docker compose --profile voice logs" -ForegroundColor Red
    exit 1
}
