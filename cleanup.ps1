<#
.SYNOPSIS
    Automated cleanup for AI Calling Agent development machine.
    Removes stale Docker artifacts, old TTS WAV files, oversized logs.
    
    Schedule this daily with Task Scheduler or run manually.

.USAGE
    .\cleanup.ps1                  # Safe cleanup (no running-container interference)
    .\cleanup.ps1 -Full            # Also prune dangling images + build cache
    .\cleanup.ps1 -Full -DryRun    # Preview what would be deleted
#>

param(
    [switch]$Full,
    [switch]$DryRun
)

$ErrorActionPreference = "SilentlyContinue"

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  AI Calling Agent — Daily Cleanup" -ForegroundColor Cyan
if ($DryRun) { Write-Host "  MODE: DRY RUN (nothing will be deleted)" -ForegroundColor DarkYellow }
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

$totalFreed = 0

# ─────────────────────────────────────────────────────────────────────────────
# 1. Remove stopped containers (not running, not restarting)
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[1/6] Removing stopped containers..." -ForegroundColor Yellow
if (-not $DryRun) {
    $removed = docker container prune -f 2>&1
    Write-Host "      $removed" -ForegroundColor DarkGray
} else {
    $stopped = docker ps -a --filter "status=exited" --format "{{.Names}}" 2>&1
    Write-Host "      Would remove: $stopped" -ForegroundColor DarkGray
}

# ─────────────────────────────────────────────────────────────────────────────
# 2. Remove dangling images (<none> tags) — safe to always remove
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[2/6] Removing dangling images..." -ForegroundColor Yellow
$danglingSize = docker images -f "dangling=true" --format "{{.Size}}" | Measure-Object
if (-not $DryRun) {
    $removed = docker image prune -f 2>&1
    Write-Host "      $removed" -ForegroundColor DarkGray
} else {
    Write-Host "      Would remove $($danglingSize.Count) dangling image(s)" -ForegroundColor DarkGray
}

# ─────────────────────────────────────────────────────────────────────────────
# 3. Prune unused networks
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[3/6] Pruning unused networks..." -ForegroundColor Yellow
if (-not $DryRun) {
    docker network prune -f 2>&1 | Out-Null
    Write-Host "      ✅ Done" -ForegroundColor Green
}

# ─────────────────────────────────────────────────────────────────────────────
# 4. Clean old TTS WAV files from the project (if accessible from Windows)
#    Docker volume is in WSL2, but we can clean via docker exec
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[4/6] Cleaning expired TTS response WAV files..." -ForegroundColor Yellow
$ttsContainer = docker ps --filter "name=tts" --format "{{.Names}}" 2>$null
if ($ttsContainer -and -not $DryRun) {
    # Delete WAVs older than 1 hour
    docker exec $ttsContainer find /data/responses -name "*.wav" -mmin +60 -delete 2>&1 | Out-Null
    $remaining = docker exec $ttsContainer find /data/responses -name "*.wav" 2>&1 | Measure-Object -Line
    Write-Host "      ✅ Cleaned. Remaining WAV files: $($remaining.Lines)" -ForegroundColor Green
} elseif ($DryRun) {
    Write-Host "      DRY RUN: Would delete WAV files older than 60 minutes from /data/responses" -ForegroundColor DarkGray
} else {
    Write-Host "      ⚠ TTS container not running — skip WAV cleanup" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 5. Trim Asterisk logs if they exceed 50 MB
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[5/6] Checking Asterisk log sizes..." -ForegroundColor Yellow
$asteriskContainer = docker ps --filter "name=asterisk" --format "{{.Names}}" 2>$null
if ($asteriskContainer -and -not $DryRun) {
    $logSize = docker exec $asteriskContainer du -sm /var/log/asterisk/ 2>$null
    if ($logSize -match "^(\d+)") {
        $sizeMB = [int]$Matches[1]
        if ($sizeMB -gt 50) {
            docker exec $asteriskContainer sh -c "find /var/log/asterisk -name '*.log' -size +10M -exec truncate -s 10M {} \;" 2>&1 | Out-Null
            Write-Host "      ✅ Trimmed Asterisk logs (was: $sizeMB MB)" -ForegroundColor Green
        } else {
            Write-Host "      ✅ Asterisk logs OK ($sizeMB MB)" -ForegroundColor Green
        }
    }
} elseif ($DryRun) {
    Write-Host "      DRY RUN: Would trim Asterisk logs if > 50 MB" -ForegroundColor DarkGray
} else {
    Write-Host "      ⚠ Asterisk container not running — skip log trim" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 6. Full prune (build cache + all unused images) — only with -Full flag
# ─────────────────────────────────────────────────────────────────────────────
if ($Full) {
    Write-Host "[6/6] Full prune: build cache + unused images..." -ForegroundColor Yellow
    if (-not $DryRun) {
        Write-Host "      WARNING: This will remove ALL build cache. Next build will be slow." -ForegroundColor DarkYellow
        $confirm = Read-Host "      Confirm? (y/N)"
        if ($confirm -eq "y") {
            docker builder prune -f 2>&1 | Out-Null
            Write-Host "      ✅ Build cache cleared" -ForegroundColor Green
        } else {
            Write-Host "      Skipped." -ForegroundColor DarkGray
        }
    } else {
        Write-Host "      DRY RUN: Would prune Docker build cache" -ForegroundColor DarkGray
    }
} else {
    Write-Host "[6/6] Build cache: skipped (use -Full to clear)" -ForegroundColor DarkGray
}

# ─────────────────────────────────────────────────────────────────────────────
# SUMMARY
# ─────────────────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  Cleanup complete!" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Docker disk usage after cleanup:" -ForegroundColor DarkGray
docker system df
Write-Host ""
Write-Host "  Tip: Add to Windows Task Scheduler for daily automation:" -ForegroundColor DarkYellow
Write-Host "    powershell -WindowStyle Hidden -File C:\hackverse-sip\cleanup.ps1" -ForegroundColor White
Write-Host ""
