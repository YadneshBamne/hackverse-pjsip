# PowerShell Quick-Start Script for AI Calling Agent Layer 1
# Run this from: c:\hackverse-sip
# Usage: .\start.ps1

Write-Host ""
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "    AI Voice Calling Agent - Layer 1 Startup       " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan
Write-Host ""

# Verify Docker is running
Write-Host "[1/5] Checking Docker Desktop..." -ForegroundColor Yellow
try {
    docker info | Out-Null
    Write-Host "      [OK] Docker is running" -ForegroundColor Green
} catch {
    Write-Host "      [ERROR] Docker is not running. Please start Docker Desktop." -ForegroundColor Red
    exit 1
}

# Check for .env file
Write-Host "[2/5] Checking .env file..." -ForegroundColor Yellow
if (Test-Path ".env") {
    Write-Host "      [OK] .env file found" -ForegroundColor Green
} else {
    Write-Host "      [ERROR] .env file missing! Cannot proceed." -ForegroundColor Red
    exit 1
}

# Detect Host LAN IP
Write-Host "[2.5/5] Detecting Host LAN IP and configuring Asterisk..." -ForegroundColor Yellow
$HostIP = $null

# Try Wi-Fi first
$wifiIP = (Get-NetIPAddress -InterfaceAlias "Wi-Fi" -AddressFamily IPv4 -ErrorAction SilentlyContinue) | Select-Object -ExpandProperty IPAddress -First 1
if ($wifiIP) {
    $HostIP = $wifiIP
    Write-Host "      Detected Wi-Fi IP: $HostIP" -ForegroundColor Green
} else {
    # Try Ethernet
    $ethIP = (Get-NetIPAddress -InterfaceAlias "Ethernet" -AddressFamily IPv4 -ErrorAction SilentlyContinue) | Select-Object -ExpandProperty IPAddress -First 1
    if ($ethIP) {
        $HostIP = $ethIP
        Write-Host "      Detected Ethernet IP: $HostIP" -ForegroundColor Green
    } else {
        # Fallback to first non-loopback, non-virtual IP
        $fallbackIP = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { 
            $_.IPAddress -notlike "127.*" -and 
            $_.IPAddress -notlike "169.254.*" -and 
            $_.IPAddress -notlike "172.*" -and
            $_.InterfaceAlias -notlike "*vEthernet*" -and
            $_.InterfaceAlias -notlike "*WSL*"
        } | Select-Object -ExpandProperty IPAddress -First 1)
        
        if ($fallbackIP) {
            $HostIP = $fallbackIP
            Write-Host "      Detected Fallback LAN IP: $HostIP" -ForegroundColor Green
        } else {
            $HostIP = "127.0.0.1"
            Write-Host "      [WARNING] No active LAN IP found, falling back to 127.0.0.1" -ForegroundColor Cyan
        }
    }
}

# Update asterisk/pjsip.conf if necessary
$PjsipPath = "asterisk/pjsip.conf"
$IPChanged = $false
if (Test-Path $PjsipPath) {
    $CurrentIPMatch = Select-String -Path $PjsipPath -Pattern 'external_media_address=(\S+)'
    $CurrentIP = $null
    if ($CurrentIPMatch -and $CurrentIPMatch.Matches.Count -gt 0) {
        $CurrentIP = $CurrentIPMatch.Matches[0].Groups[1].Value
    }
    
    if ($CurrentIP -ne $HostIP) {
        Write-Host "      Updating asterisk/pjsip.conf external addresses: $CurrentIP -> $HostIP" -ForegroundColor Yellow
        $content = Get-Content $PjsipPath
        $content = $content -replace 'external_media_address=\S+', "external_media_address=$HostIP"
        $content = $content -replace 'external_signaling_address=\S+', "external_signaling_address=$HostIP"
        $content | Set-Content $PjsipPath -Encoding UTF8
        $IPChanged = $true
    } else {
        Write-Host "      asterisk/pjsip.conf already has the correct IP: $HostIP" -ForegroundColor Green
    }
} else {
    Write-Host "      [ERROR] asterisk/pjsip.conf not found!" -ForegroundColor Red
}

# Build and start containers
Write-Host "[3/5] Building and starting containers..." -ForegroundColor Yellow
docker-compose up -d --build
if ($LASTEXITCODE -ne 0) {
    Write-Host "      [ERROR] docker-compose failed. Check errors above." -ForegroundColor Red
    exit 1
}
Write-Host "      [OK] Containers started" -ForegroundColor Green

# If the IP was changed and Asterisk is already running, restart it to apply changes
if ($IPChanged -and (docker ps -q -f name=asterisk)) {
    Write-Host "🔄 Restarting Asterisk to apply new network configuration..." -ForegroundColor Yellow
    docker-compose restart asterisk
    Write-Host "   [OK] Asterisk restarted" -ForegroundColor Green
}

# Wait for health checks
Write-Host "[4/5] Waiting for services to become healthy (45s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 45

# Show status
Write-Host "[5/5] Container status:" -ForegroundColor Yellow
docker-compose ps

Write-Host ""
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host "  System is ready!" -ForegroundColor Green
Write-Host ""
Write-Host "  Next steps:" -ForegroundColor White
Write-Host "     1. Install MicroSIP/Zoiper: https://www.microsip.org/downloads" -ForegroundColor White
Write-Host "     2. Add account 1001: server=$HostIP, pass=1001pass" -ForegroundColor White
Write-Host "     3. Add account 1002: server=$HostIP, pass=1002pass" -ForegroundColor White
Write-Host "     4. Dial 900 to speak to the AI Voice Agent" -ForegroundColor White
Write-Host ""
Write-Host "  Useful commands:" -ForegroundColor White
Write-Host "     Logs:         docker-compose logs -f" -ForegroundColor Gray
Write-Host "     Asterisk CLI: docker exec -it asterisk asterisk -rx 'pjsip show contacts'" -ForegroundColor Gray
Write-Host "     API health:   curl http://localhost:3000/health" -ForegroundColor Gray
Write-Host "     Call history: curl http://localhost:3000/api/calls" -ForegroundColor Gray
Write-Host "======================================================" -ForegroundColor Cyan
