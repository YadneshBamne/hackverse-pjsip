<#
.SYNOPSIS
    Start the DASHBOARD (Prometheus + Grafana) for monitoring.
    
    Estimated additional RAM: ~400 MB
    
.USAGE
    .\start-dashboard.ps1
#>

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  Starting MONITORING DASHBOARD" -ForegroundColor Cyan
Write-Host "  Profile: dashboard" -ForegroundColor DarkGray
Write-Host "  RAM estimate: +400 MB on top of existing stack" -ForegroundColor DarkGray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

Set-Location $PSScriptRoot

docker compose --profile dashboard --profile analytics up -d --remove-orphans

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✅ Dashboard started!" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Prometheus: http://localhost:9090" -ForegroundColor White
    Write-Host "  Grafana:    http://localhost:3001  (admin/admin)" -ForegroundColor White
    Write-Host ""
} else {
    Write-Host "❌ Failed to start dashboard." -ForegroundColor Red
    exit 1
}
