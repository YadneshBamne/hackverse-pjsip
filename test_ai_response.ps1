#!/usr/bin/env pwsh
# test_ai_response.ps1
# End-to-end test for the AI conversation pipeline
# Tests: session start → transcript → AI response

$ErrorActionPreference = "Stop"
$BASE = "http://127.0.0.1:4000"

Write-Host "`n===== AI CONVERSATION ENGINE - RESPONSE TEST =====" -ForegroundColor Cyan

# 1. Health check
Write-Host "`n[1] Health Check..." -ForegroundColor Yellow
try {
    $health = Invoke-RestMethod -Uri "$BASE/health" -Method GET -TimeoutSec 10
    Write-Host "  ✅ Status: $($health.status) | MongoDB: $($health.mongo.state) | Uptime: $($health.uptime)s" -ForegroundColor Green
} catch {
    Write-Host "  ❌ Health check failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# 2. Create session
Write-Host "`n[2] Creating session..." -ForegroundColor Yellow
$sessionId = [System.Guid]::NewGuid().ToString()
$body = @{
    sessionId = $sessionId
    callerId  = "test-9999"
    channelId = "test-channel-$(Get-Date -Format 'HHmmss')"
} | ConvertTo-Json

try {
    $session = Invoke-RestMethod -Uri "$BASE/session/start" -Method POST -Body $body -ContentType "application/json" -TimeoutSec 30
    Write-Host "  ✅ Session created: $sessionId" -ForegroundColor Green
    Write-Host "     Language: $($session.language)" -ForegroundColor DarkGray
    Write-Host "     Greeting: $($session.greetingText)" -ForegroundColor DarkGray
    Write-Host "     WAV Path: $($session.greetingWav)" -ForegroundColor DarkGray
} catch {
    Write-Host "  ❌ Session start failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# 3. Test 1: English query
Write-Host "`n[3] Test 1 - English query about water supply..." -ForegroundColor Yellow
$q1 = @{
    sessionId  = $sessionId
    transcript = "I have a problem with my water supply. There is no water for 3 days."
    language   = "en"
    isFinal    = $true
} | ConvertTo-Json

try {
    $r1 = Invoke-RestMethod -Uri "$BASE/conversation/transcript" -Method POST -Body $q1 -ContentType "application/json" -TimeoutSec 180
    Write-Host "  ✅ Got response!" -ForegroundColor Green
    Write-Host "     Action:     $($r1.action)" -ForegroundColor DarkGray
    Write-Host "     Intent:     $($r1.intent) (confidence: $($r1.confidence))" -ForegroundColor DarkGray
    Write-Host "     Language:   $($r1.language)" -ForegroundColor DarkGray
    Write-Host "     Response:   $($r1.responseText)" -ForegroundColor White
    Write-Host "     WAV Path:   $($r1.responseWav)" -ForegroundColor DarkGray
    if (-not $r1.responseText) {
        Write-Host "  ⚠️  WARNING: responseText is empty!" -ForegroundColor Yellow
    }
} catch {
    Write-Host "  ❌ Transcript failed: $($_.Exception.Message)" -ForegroundColor Red
}

Start-Sleep -Seconds 2

# 4. Test 2: Hindi query
Write-Host "`n[4] Test 2 - Hindi query..." -ForegroundColor Yellow
$q2 = @{
    sessionId  = $sessionId
    transcript = "नमस्ते, मुझे लाडो लक्ष्मी योजना के बारे में जानकारी चाहिए।"
    language   = "hi"
    isFinal    = $true
} | ConvertTo-Json

try {
    $r2 = Invoke-RestMethod -Uri "$BASE/conversation/transcript" -Method POST -Body $q2 -ContentType "application/json" -TimeoutSec 180
    Write-Host "  ✅ Got response!" -ForegroundColor Green
    Write-Host "     Action:     $($r2.action)" -ForegroundColor DarkGray
    Write-Host "     Intent:     $($r2.intent) (confidence: $($r2.confidence))" -ForegroundColor DarkGray
    Write-Host "     Language:   $($r2.language)" -ForegroundColor DarkGray
    Write-Host "     Response:   $($r2.responseText)" -ForegroundColor White
    if (-not $r2.responseText) {
        Write-Host "  ⚠️  WARNING: responseText is empty!" -ForegroundColor Yellow
    }
} catch {
    Write-Host "  ❌ Transcript failed: $($_.Exception.Message)" -ForegroundColor Red
}

Start-Sleep -Seconds 2

# 5. Test 3: Generic English (no RAG context expected)
Write-Host "`n[5] Test 3 - Generic query (no RAG context)..." -ForegroundColor Yellow
$q3 = @{
    sessionId  = $sessionId
    transcript = "What are your working hours?"
    language   = "en"
    isFinal    = $true
} | ConvertTo-Json

try {
    $r3 = Invoke-RestMethod -Uri "$BASE/conversation/transcript" -Method POST -Body $q3 -ContentType "application/json" -TimeoutSec 180
    Write-Host "  ✅ Got response!" -ForegroundColor Green
    Write-Host "     Action:     $($r3.action)" -ForegroundColor DarkGray
    Write-Host "     Response:   $($r3.responseText)" -ForegroundColor White
    if (-not $r3.responseText) {
        Write-Host "  ⚠️  WARNING: responseText is empty!" -ForegroundColor Yellow
    }
} catch {
    Write-Host "  ❌ Transcript failed: $($_.Exception.Message)" -ForegroundColor Red
}

# 6. End session
Write-Host "`n[6] Ending session..." -ForegroundColor Yellow
try {
    $end = Invoke-RestMethod -Uri "$BASE/session/end" -Method POST -Body (@{ sessionId = $sessionId } | ConvertTo-Json) -ContentType "application/json" -TimeoutSec 15
    Write-Host "  ✅ Session ended: $($end.status)" -ForegroundColor Green
} catch {
    Write-Host "  ⚠️  Session end: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host "`n===== TEST COMPLETE =====" -ForegroundColor Cyan
Write-Host "If all 3 queries returned non-empty responseText, the AI pipeline is working correctly." -ForegroundColor Gray
