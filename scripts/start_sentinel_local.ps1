<#
.SYNOPSIS
  Safe local Windows launcher for SENTINEL (Mosquitto, FastAPI, React, optional Simulator).

.DESCRIPTION
  Checks required executables, local config files, and TCP ports (1883, 8000, 5173)
  so duplicate processes and port conflicts are prevented. Never prints credentials,
  never modifies SQLite accounts, and never auto-assigns MQTT device mappings.

.PARAMETER StartSimulator
  Also launch the 5-device virtual IoT simulator in streaming MQTT mode.

.PARAMETER DryRun
  Inspect prerequisites and print what would start without launching windows.
#>

param(
  [switch]$StartSimulator,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$MosquittoExe = "C:\Program Files\mosquitto\mosquitto.exe"
$PythonExe = Join-Path $Root "backend\.venv\Scripts\python.exe"
$MappingFile = Join-Path $Root "backend\device_mappings.local.json"
$MqttEnvFile = Join-Path $Root "mqtt\.env"
$MqttPasswdFile = Join-Path $Root "mqtt\passwd"
$MqttAclFile = Join-Path $Root "mqtt\acl.local"

function Test-PortInUse {
  param([int]$Port)
  try {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    return [bool]($conns)
  } catch {
    return $false
  }
}

function Test-SimulatorRunning {
  try {
    $procs = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
      $_.Name -match "python" -and $_.CommandLine -match "iot_simulator\.main"
    }
    return [bool]($procs)
  } catch {
    return $false
  }
}

function Wait-ForPort {
  param([int]$Port, [int]$TimeoutSeconds = 15)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-PortInUse -Port $Port) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

function Wait-ForBackendHealth {
  param([int]$TimeoutSeconds = 20)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $resp = Invoke-RestMethod -Uri "http://127.0.0.1:8000/health" -TimeoutSec 2 -ErrorAction Stop
      if ($resp.status -eq "healthy") { return $resp }
    } catch {
      # Keep waiting until backend starts
    }
    Start-Sleep -Milliseconds 500
  }
  return $null
}

Write-Host "`n=== SENTINEL Local Demo Launcher (B12) ===" -ForegroundColor Cyan

# Check binaries
if (-not (Test-Path $PythonExe)) {
  Write-Error "Missing backend virtualenv Python: $PythonExe"
}
$hasMosquitto = Test-Path $MosquittoExe
if (-not $hasMosquitto) {
  Write-Warning "Mosquitto not found at '$MosquittoExe'. Broker window will be skipped."
}

# Check local MQTT config files (never print contents!)
$mqttAuthReady = (Test-Path $MqttEnvFile) -and (Test-Path $MqttPasswdFile) -and (Test-Path $MqttAclFile)
if (-not $mqttAuthReady) {
  Write-Warning "MQTT auth files missing (mqtt\.env, mqtt\passwd, mqtt\acl.local)."
  Write-Host "  Run: .\backend\.venv\Scripts\python.exe -m mqtt.setup_device_auth" -ForegroundColor Yellow
}

$hasMapping = Test-Path $MappingFile
if (-not $hasMapping) {
  Write-Warning "Missing backend\device_mappings.local.json — backend ingestion will reject unmapped devices."
  Write-Host "  Configure safely with: .\backend\.venv\Scripts\python.exe -m mqtt.setup_device_mappings" -ForegroundColor Yellow
}

# Check ports before launching to avoid duplicate processes
$port1883 = Test-PortInUse -Port 1883
$port8000 = Test-PortInUse -Port 8000
$port5173 = Test-PortInUse -Port 5173

$mqttEnabledValue = if ($mqttAuthReady -and $hasMapping) { "true" } else { "false" }

if ($port1883) {
  Write-Host "[SKIP] Mosquitto port 1883 is already listening." -ForegroundColor DarkGray
} elseif ($hasMosquitto -and $mqttAuthReady) {
  $cmd = "& '$MosquittoExe' -c '$Root\mqtt\mosquitto.conf' -v"
  Write-Host "[PLAN] Mosquitto broker -> 127.0.0.1:1883" -ForegroundColor Green
  if (-not $DryRun) {
    Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='SENTINEL Mosquitto'; $cmd"
  }
} else {
  Write-Host "[SKIP] Mosquitto skipped (missing binary or local auth files)." -ForegroundColor Yellow
}

if ($port8000) {
  Write-Host "[SKIP] FastAPI port 8000 is already listening." -ForegroundColor DarkGray
} else {
  $cmd = "`$env:SENTINEL_MQTT_ENABLED='$mqttEnabledValue'; `$env:SENTINEL_MQTT_DEVICE_MAPPINGS='$MappingFile'; & '$PythonExe' -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000"
  Write-Host "[PLAN] FastAPI backend -> http://127.0.0.1:8000 (MQTT enabled: $mqttEnabledValue)" -ForegroundColor Green
  if (-not $DryRun) {
    Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='SENTINEL FastAPI'; $cmd"
  }
}

if ($port5173) {
  Write-Host "[SKIP] Vite frontend port 5173 is already listening." -ForegroundColor DarkGray
} else {
  $cmd = "npm.cmd run dev --prefix frontend"
  Write-Host "[PLAN] React frontend -> http://127.0.0.1:5173" -ForegroundColor Green
  if (-not $DryRun) {
    Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='SENTINEL Frontend'; $cmd"
  }
}

if ($StartSimulator) {
  if (Test-SimulatorRunning) {
    Write-Host "[SKIP] Virtual IoT Simulator is already running (preventing duplicate process)." -ForegroundColor DarkGray
  } elseif (-not ($mqttAuthReady -and $hasMapping)) {
    Write-Warning "Simulator skipped until mqtt auth files and device_mappings.local.json are configured."
  } elseif ($DryRun) {
    Write-Host "[PLAN] Wait for Mosquitto (:1883) & FastAPI /health, then launch Simulator (5s interval, MQTT streaming)" -ForegroundColor Green
  } else {
    Write-Host "[WAIT] Checking Mosquitto (:1883) readiness..." -ForegroundColor Cyan
    if (-not (Wait-ForPort -Port 1883 -TimeoutSeconds 15)) {
      Write-Warning "Mosquitto port 1883 did not become ready within 15s. Simulator not started."
    } else {
      Write-Host "[WAIT] Checking FastAPI /health readiness..." -ForegroundColor Cyan
      $health = Wait-ForBackendHealth -TimeoutSeconds 20
      if ($null -eq $health) {
        Write-Warning "FastAPI /health did not respond healthy within 20s. Simulator not started."
      } else {
        Write-Host "[OK] Backend healthy (database=$($health.database), mqtt=$($health.mqtt))." -ForegroundColor Green
        $cmd = "& '$PythonExe' -m iot_simulator.main --mqtt --stream"
        Write-Host "[START] Virtual IoT Simulator (5 devices, 5s reporting interval, MQTT streaming)" -ForegroundColor Green
        Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; `$Host.UI.RawUI.WindowTitle='SENTINEL IoT Simulator'; $cmd"
      }
    }
  }
}

Write-Host "`nDone. Open http://127.0.0.1:5173/ once services are ready." -ForegroundColor Cyan
Write-Host "To stop services cleanly: press Ctrl+C in each opened SENTINEL terminal window.`n" -ForegroundColor DarkGray
