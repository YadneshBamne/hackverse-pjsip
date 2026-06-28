<#
.SYNOPSIS
    Stop ALL running containers cleanly and optionally prune resources.
    
.USAGE
    .\stop-all.ps1           # Stop containers only
    .\stop-all.ps1 -Prune    # Stop + remove unused images/volumes
#>

param(
    [switch]$Prune
)

Set-Location $PSScriptRoot

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkYellow
Write-Host "  Stopping all AI Calling Agent containers..." -ForegroundColor DarkYellow
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor DarkYellow
Write-Host ""

# Stop all profiles
docker compose --profile production down --timeout 15

if ($Prune) {
    Write-Host ""
    Write-Host "  Pruning unused resources..." -ForegroundColor DarkGray
    docker image prune -f
    docker container prune -f
    docker network prune -f
    Write-Host "  ✅ Prune complete" -ForegroundColor Green
}

Write-Host ""
Write-Host "  ✅ All containers stopped." -ForegroundColor Green

# Show remaining RAM after shutdown
Write-Host ""
Write-Host "  Tip: Run 'wsl --shutdown' to fully release WSL2 RAM back to Windows." -ForegroundColor DarkGray
Write-Host ""
