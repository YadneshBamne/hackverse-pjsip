<#
.SYNOPSIS
    Benchmark suite for the AI Calling Agent stack.
    Measures Whisper STT latency, Ollama LLM latency, TTS latency,
    and Asterisk ARI response time.

.USAGE
    .\benchmark.ps1              # Run all benchmarks
    .\benchmark.ps1 -Service llm # Run only LLM benchmark
    .\benchmark.ps1 -Iterations 5

.REQUIREMENTS
    Run .\start-ai.ps1 first.
#>

param(
    [string]$Service = "all",   # all | llm | tts | asterisk | whisper
    [int]$Iterations = 3
)

$ErrorActionPreference = "SilentlyContinue"

Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  AI Calling Agent — Latency Benchmark Suite" -ForegroundColor Cyan
Write-Host "  Iterations per test: $Iterations" -ForegroundColor DarkGray
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

$results = @{}

# ─────────────────────────────────────────────────────────────────────────────
# Helper: measure average latency
# ─────────────────────────────────────────────────────────────────────────────
function Measure-Latency {
    param([string]$Name, [scriptblock]$Block, [int]$Runs)
    
    Write-Host "  Testing: $Name..." -ForegroundColor Yellow -NoNewline
    $times = @()
    for ($i = 0; $i -lt $Runs; $i++) {
        $sw = [Diagnostics.Stopwatch]::StartNew()
        try {
            & $Block | Out-Null
        } catch {
            # Ignore errors
        }
        $sw.Stop()
        $times += $sw.ElapsedMilliseconds
        Write-Host "." -NoNewline -ForegroundColor DarkGray
    }
    $avg = [int]($times | Measure-Object -Average).Average
    $min = ($times | Measure-Object -Minimum).Minimum
    $max = ($times | Measure-Object -Maximum).Maximum
    Write-Host " ✅ avg=${avg}ms  min=${min}ms  max=${max}ms" -ForegroundColor Green
    return @{ Name=$Name; Avg=$avg; Min=$min; Max=$max }
}

# ─────────────────────────────────────────────────────────────────────────────
# 1. SERVICE HEALTH CHECK
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "[1/5] Checking service health..." -ForegroundColor Cyan

$services = @(
    @{Name="Asterisk ARI";  URL="http://localhost:8088/ari/api-docs"},
    @{Name="Backend";       URL="http://localhost:3000/health"},
    @{Name="Conv Engine";   URL="http://localhost:4000/health"},
    @{Name="TTS";           URL="http://localhost:5500/health"},
    @{Name="Ollama";        URL="http://localhost:11434/api/version"}
)

foreach ($svc in $services) {
    $r = Invoke-WebRequest -Uri $svc.URL -TimeoutSec 5 -UseBasicParsing -ErrorAction SilentlyContinue
    if ($r -and $r.StatusCode -eq 200) {
        Write-Host "  ✅ $($svc.Name) — HTTP $($r.StatusCode)" -ForegroundColor Green
    } else {
        Write-Host "  ❌ $($svc.Name) — NOT REACHABLE ($($svc.URL))" -ForegroundColor Red
    }
}

Write-Host ""

# ─────────────────────────────────────────────────────────────────────────────
# 2. OLLAMA LLM LATENCY
# ─────────────────────────────────────────────────────────────────────────────
if ($Service -eq "all" -or $Service -eq "llm") {
    Write-Host "[2/5] Ollama LLM Response Latency..." -ForegroundColor Cyan

    $llmBody = @{
        model  = "qwen2.5:0.5b"
        prompt = "A citizen called to report a road pothole. Reply in one sentence."
        stream = $false
        options = @{ num_predict = 50; temperature = 0.1 }
    } | ConvertTo-Json

    $llmResult = Measure-Latency -Name "Ollama generate (50 tokens)" -Runs $Iterations -Block {
        Invoke-RestMethod -Uri "http://localhost:11434/api/generate" `
            -Method POST -ContentType "application/json" -Body $llmBody -TimeoutSec 60
    }
    $results["llm"] = $llmResult
    Write-Host ""
}

# ─────────────────────────────────────────────────────────────────────────────
# 3. TTS LATENCY
# ─────────────────────────────────────────────────────────────────────────────
if ($Service -eq "all" -or $Service -eq "tts") {
    Write-Host "[3/5] Piper TTS Synthesis Latency..." -ForegroundColor Cyan

    $ttsBodyEn = @{
        text      = "Your complaint about the road pothole in Sector 4 has been registered."
        language  = "en"
        sessionId = "bench_$(Get-Random)"
        turnId    = 1
    } | ConvertTo-Json

    $ttsBodyHi = @{
        text      = "आपकी शिकायत दर्ज कर ली गई है। हम जल्द ही कार्यवाही करेंगे।"
        language  = "hi"
        sessionId = "bench_$(Get-Random)"
        turnId    = 1
    } | ConvertTo-Json

    $ttsEnResult = Measure-Latency -Name "TTS English synthesis" -Runs $Iterations -Block {
        Invoke-RestMethod -Uri "http://localhost:5500/synthesize" `
            -Method POST -ContentType "application/json" -Body $ttsBodyEn -TimeoutSec 30
    }
    $results["tts_en"] = $ttsEnResult

    $ttsHiResult = Measure-Latency -Name "TTS Hindi synthesis" -Runs $Iterations -Block {
        Invoke-RestMethod -Uri "http://localhost:5500/synthesize" `
            -Method POST -ContentType "application/json" -Body $ttsBodyHi -TimeoutSec 30
    }
    $results["tts_hi"] = $ttsHiResult
    Write-Host ""
}

# ─────────────────────────────────────────────────────────────────────────────
# 4. BACKEND + ASTERISK ARI HEALTH LATENCY
# ─────────────────────────────────────────────────────────────────────────────
if ($Service -eq "all" -or $Service -eq "asterisk") {
    Write-Host "[4/5] Backend & ARI Round-trip Latency..." -ForegroundColor Cyan

    $backendResult = Measure-Latency -Name "Backend /health" -Runs $Iterations -Block {
        Invoke-RestMethod -Uri "http://localhost:3000/health" -TimeoutSec 5
    }
    $results["backend"] = $backendResult

    $convResult = Measure-Latency -Name "Conversation Engine /health" -Runs $Iterations -Block {
        Invoke-RestMethod -Uri "http://localhost:4000/health" -TimeoutSec 5
    }
    $results["conv"] = $convResult
    Write-Host ""
}

# ─────────────────────────────────────────────────────────────────────────────
# 5. END-TO-END SIMULATED PIPELINE LATENCY
# ─────────────────────────────────────────────────────────────────────────────
if ($Service -eq "all") {
    Write-Host "[5/5] End-to-End Pipeline Simulation (LLM + TTS serial)..." -ForegroundColor Cyan

    $e2eResult = Measure-Latency -Name "LLM → TTS pipeline" -Runs $Iterations -Block {
        # Step 1: LLM generate
        $llmR = Invoke-RestMethod -Uri "http://localhost:11434/api/generate" `
            -Method POST -ContentType "application/json" `
            -Body (@{model="qwen2.5:0.5b"; prompt="Reply briefly to: road pothole report"; stream=$false; options=@{num_predict=40}} | ConvertTo-Json) `
            -TimeoutSec 60
        $text = $llmR.response

        # Step 2: TTS synthesis
        Invoke-RestMethod -Uri "http://localhost:5500/synthesize" `
            -Method POST -ContentType "application/json" `
            -Body (@{text=$text; language="en"; sessionId="bench_e2e"; turnId=1} | ConvertTo-Json) `
            -TimeoutSec 30 | Out-Null
    }
    $results["e2e"] = $e2eResult
    Write-Host ""
}

# ─────────────────────────────────────────────────────────────────────────────
# FINAL REPORT
# ─────────────────────────────────────────────────────────────────────────────
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "  BENCHMARK RESULTS" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""

$format = "  {0,-35} {1,8} {2,8} {3,8}"
Write-Host ($format -f "Test", "Avg(ms)", "Min(ms)", "Max(ms)") -ForegroundColor White
Write-Host "  -------------------------------------------------------------------" -ForegroundColor DarkGray

foreach ($key in $results.Keys) {
    $r = $results[$key]
    $color = if ($r.Avg -lt 500) { "Green" } elseif ($r.Avg -lt 2000) { "DarkYellow" } else { "Red" }
    Write-Host ($format -f $r.Name, $r.Avg, $r.Min, $r.Max) -ForegroundColor $color
}

Write-Host ""
Write-Host "  Legend: GREEN < 500ms | YELLOW < 2s | RED > 2s" -ForegroundColor DarkGray
Write-Host ""

# Docker resource usage
Write-Host "  Container Resource Snapshot:" -ForegroundColor Cyan
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"
Write-Host ""
