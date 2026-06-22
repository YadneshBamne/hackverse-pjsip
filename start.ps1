# PowerShell Quick-Start Script for AI Calling Agent Layer 1
# Run this from: c:\hackverse-sip
# Usage: .\start.ps1

Write-Host ""
Write-Host "╔══════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║   AI Voice Calling Agent - Layer 1 Startup       ║" -ForegroundColor Cyan
Write-Host "╚══════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Verify Docker is running
Write-Host "[1/5] Checking Docker Desktop..." -ForegroundColor Yellow
try {
    docker info | Out-Null
    Write-Host "      ✅ Docker is running" -ForegroundColor Green
} catch {
    Write-Host "      ❌ Docker is not running. Please start Docker Desktop." -ForegroundColor Red
    exit 1
}

# Check for .env file
Write-Host "[2/5] Checking .env file..." -ForegroundColor Yellow
if (Test-Path ".env") {
    Write-Host "      ✅ .env file found" -ForegroundColor Green
} else {
    Write-Host "      ❌ .env file missing! Cannot proceed." -ForegroundColor Red
    exit 1
}

# Build and start containers
Write-Host "[3/5] Building and starting containers..." -ForegroundColor Yellow
docker-compose up -d --build
if ($LASTEXITCODE -ne 0) {
    Write-Host "      ❌ docker-compose failed. Check errors above." -ForegroundColor Red
    exit 1
}
Write-Host "      ✅ Containers started" -ForegroundColor Green

# Wait for health checks
Write-Host "[4/5] Waiting for services to become healthy (45s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 45

# Show status
Write-Host "[5/5] Container status:" -ForegroundColor Yellow
docker-compose ps

Write-Host ""
Write-Host "══════════════════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "  System is ready!" -ForegroundColor Green
Write-Host ""
Write-Host "  📋 Next steps:" -ForegroundColor White
Write-Host "     1. Install MicroSIP: https://www.microsip.org/downloads" -ForegroundColor White
Write-Host "     2. Add account 1001: server=127.0.0.1, pass=1001pass" -ForegroundColor White
Write-Host "     3. Add account 1002: server=127.0.0.1, pass=1002pass" -ForegroundColor White
Write-Host "     4. Dial 1002 from 1001 and answer" -ForegroundColor White
Write-Host ""
Write-Host "  🔍 Useful commands:" -ForegroundColor White
Write-Host "     Logs:         docker-compose logs -f" -ForegroundColor Gray
Write-Host "     Asterisk CLI: docker exec -it asterisk asterisk -rx 'pjsip show contacts'" -ForegroundColor Gray
Write-Host "     API health:   curl http://localhost:3000/health" -ForegroundColor Gray
Write-Host "     Call history: curl http://localhost:3000/api/calls" -ForegroundColor Gray
Write-Host "══════════════════════════════════════════════════════" -ForegroundColor Cyan
