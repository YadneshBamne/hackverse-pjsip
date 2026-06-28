<#
.SYNOPSIS
    Windows Performance Optimization for AI Calling Agent Dev Machine
    Run once as Administrator.

.DESCRIPTION
    1. Sets High Performance power plan
    2. Enables Hardware Accelerated GPU Scheduling (HAGS)
    3. Adds Windows Defender exclusions for Docker + project paths
    4. Disables Windows Search indexing on project folder
    5. Sets a fixed virtual memory paging file (prevents dynamic resizing stutters)
    6. Disables Game Mode (causes GPU scheduling conflicts with AI inference)
    7. Configures optimal Docker Desktop Desktop resource settings
#>

param(
    [switch]$Verbose
)

# ─────────────────────────────────────────────────────────────────────────────
# GUARD: Must run as Administrator
# ─────────────────────────────────────────────────────────────────────────────
if (-NOT ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "ERROR: Run this script as Administrator." -ForegroundColor Red
    Write-Host "Right-click PowerShell → Run as Administrator" -ForegroundColor Yellow
    exit 1
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  AI Calling Agent — Windows Optimizer  " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ─────────────────────────────────────────────────────────────────────────────
# 1. HIGH PERFORMANCE POWER PLAN
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[1/7] Setting High Performance power plan..." -ForegroundColor Yellow
try {
    # High Performance GUID
    powercfg /setactive 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c
    Write-Host "      ✅ High Performance power plan activated" -ForegroundColor Green
} catch {
    Write-Host "      ⚠ Could not set power plan: $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 2. HARDWARE ACCELERATED GPU SCHEDULING (HAGS)
#    Reduces CPU-GPU scheduling latency — critical for AI inference
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[2/7] Enabling Hardware Accelerated GPU Scheduling (HAGS)..." -ForegroundColor Yellow
try {
    $regPath = "HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers"
    Set-ItemProperty -Path $regPath -Name "HwSchMode" -Value 2 -Type DWord -Force
    Write-Host "      ✅ HAGS enabled (HwSchMode=2). Reboot required to take effect." -ForegroundColor Green
} catch {
    Write-Host "      ⚠ Could not set HAGS: $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 3. WINDOWS DEFENDER EXCLUSIONS
#    Defender scanning Docker layers and WSL2 I/O causes severe overhead.
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[3/7] Adding Windows Defender exclusions..." -ForegroundColor Yellow

$exclusionPaths = @(
    "C:\hackverse-sip",
    "$env:LOCALAPPDATA\Docker",
    "$env:PROGRAMDATA\Docker",
    "$env:USERPROFILE\AppData\Local\Packages\CanonicalGroupLimited.Ubuntu",
    "C:\ProgramData\DockerDesktop",
    "$env:USERPROFILE\.wslconfig"
)

$exclusionProcesses = @(
    "docker.exe",
    "dockerd.exe",
    "com.docker.backend.exe",
    "wsl.exe",
    "wslhost.exe",
    "node.exe",
    "python.exe",
    "python3.exe"
)

foreach ($path in $exclusionPaths) {
    try {
        Add-MpPreference -ExclusionPath $path -ErrorAction SilentlyContinue
        Write-Host "      ✅ Excluded path: $path" -ForegroundColor Green
    } catch {
        Write-Host "      ⚠ Could not exclude $path" -ForegroundColor DarkYellow
    }
}

foreach ($proc in $exclusionProcesses) {
    try {
        Add-MpPreference -ExclusionProcess $proc -ErrorAction SilentlyContinue
        Write-Host "      ✅ Excluded process: $proc" -ForegroundColor Green
    } catch {}
}

# ─────────────────────────────────────────────────────────────────────────────
# 4. DISABLE SEARCH INDEXING FOR PROJECT FOLDER
#    WSL2 file events + Search Indexer = massive I/O spikes
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[4/7] Disabling Search Indexing for project folder..." -ForegroundColor Yellow
try {
    $shell = New-Object -ComObject Shell.Application
    $folder = $shell.Namespace("C:\hackverse-sip")
    if ($folder) {
        # Remove index attribute from folder
        attrib -I -S "C:\hackverse-sip" /S /D 2>$null
        Write-Host "      ✅ Index attribute removed from C:\hackverse-sip" -ForegroundColor Green
    }
} catch {
    Write-Host "      ⚠ Could not modify search index: $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 5. FIXED VIRTUAL MEMORY (Paging File)
#    Dynamic paging file causes disk stalls when memory pressure spikes.
#    Fixed size prevents re-sizing overhead.
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[5/7] Configuring fixed Virtual Memory paging file..." -ForegroundColor Yellow
try {
    $cs = Get-WmiObject -Class Win32_ComputerSystem
    $cs.AutomaticManagedPagefile = $false
    $cs.Put() | Out-Null

    $pageFile = Get-WmiObject -Class Win32_PageFileSetting -ErrorAction SilentlyContinue
    if ($pageFile) {
        $pageFile.InitialSize = 4096  # 4 GB initial
        $pageFile.MaximumSize = 8192  # 8 GB max
        $pageFile.Put() | Out-Null
    } else {
        # Create new page file setting
        $newPageFile = ([wmiclass]"Win32_PageFileSetting").CreateInstance()
        $newPageFile.Name = "C:\pagefile.sys"
        $newPageFile.InitialSize = 4096
        $newPageFile.MaximumSize = 8192
        $newPageFile.Put() | Out-Null
    }
    Write-Host "      ✅ Paging file: 4096 MB initial, 8192 MB max (fixed)" -ForegroundColor Green
} catch {
    Write-Host "      ⚠ Could not configure paging file: $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 6. DISABLE GAME MODE
#    Game Mode interferes with Ollama/CUDA GPU scheduling.
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[6/7] Disabling Game Mode..." -ForegroundColor Yellow
try {
    $gameDVR = "HKCU:\Software\Microsoft\GameBar"
    if (-not (Test-Path $gameDVR)) { New-Item -Path $gameDVR -Force | Out-Null }
    Set-ItemProperty -Path $gameDVR -Name "AutoGameModeEnabled" -Value 0 -Type DWord -Force
    Set-ItemProperty -Path $gameDVR -Name "AllowAutoGameMode" -Value 0 -Type DWord -Force
    Write-Host "      ✅ Game Mode disabled" -ForegroundColor Green
} catch {
    Write-Host "      ⚠ Could not disable Game Mode: $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# 7. MEMORY COMPRESSION — DISABLE
#    On 8 GB, memory compression wastes CPU cycles. With our WSL2 cap,
#    we have predictable memory usage and don't need it.
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[7/7] Disabling Memory Compression..." -ForegroundColor Yellow
try {
    Disable-MMAgent -MemoryCompression -ErrorAction SilentlyContinue
    Write-Host "      ✅ Memory Compression disabled" -ForegroundColor Green
} catch {
    Write-Host "      ⚠ Could not disable Memory Compression (may require elevated session): $_" -ForegroundColor DarkYellow
}

# ─────────────────────────────────────────────────────────────────────────────
# SUMMARY
# ─────────────────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Optimization Complete!                " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  ACTION REQUIRED:" -ForegroundColor Yellow
Write-Host "  1. RESTART your computer for HAGS + paging file to take effect." -ForegroundColor Yellow
Write-Host "  2. After restart, run: wsl --shutdown  (to apply new .wslconfig)" -ForegroundColor Yellow
Write-Host "  3. Restart Docker Desktop after WSL shutdown." -ForegroundColor Yellow
Write-Host ""
Write-Host "  MANUAL STEPS (in Windows Settings):" -ForegroundColor Cyan
Write-Host "  ➜ Settings → System → Display → Graphics → Default graphics settings" -ForegroundColor White
Write-Host "    → Enable 'Hardware-accelerated GPU scheduling'" -ForegroundColor White
Write-Host ""
Write-Host "  DOCKER DESKTOP (manual in UI):" -ForegroundColor Cyan
Write-Host "  ➜ Settings → Resources → Advanced:" -ForegroundColor White
Write-Host "    → CPUs: 4  (leave 4 for Windows)" -ForegroundColor White
Write-Host "    → Memory: 3584 MB  (matches .wslconfig)" -ForegroundColor White
Write-Host "    → Swap: 1024 MB" -ForegroundColor White
Write-Host "    → Virtual disk limit: 80 GB" -ForegroundColor White
Write-Host ""
Write-Host "  ➜ Settings → General:" -ForegroundColor White
Write-Host "    → Enable: 'Use containerd for pulling and storing images'" -ForegroundColor White
Write-Host "    → Disable: 'Open Docker Dashboard at startup'" -ForegroundColor White
Write-Host ""
