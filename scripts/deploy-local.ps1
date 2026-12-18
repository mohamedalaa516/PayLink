$ErrorActionPreference = "Stop"

$HealthUrl = "http://localhost:3000/health"
$MaxRetries = 15

Write-Host "==> Checking for existing paylink-app:latest image to save as rollback snapshot..."
$existingImage = docker images -q paylink-app:latest
if ($existingImage) {
  docker tag paylink-app:latest paylink-app:previous
  Write-Host "    Saved rollback image tag: paylink-app:previous ($existingImage)"
}

Write-Host "==> Building and deploying production PayLink stack..."
$env:APP_IMAGE_TAG = "latest"
docker compose -f docker-compose.prod.yml up -d --build

Write-Host "==> Verifying $HealthUrl..."
$healthy = $false
for ($i = 1; $i -le $MaxRetries; $i++) {
  try {
    $resp = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 3
    if ($resp.status -eq "ok") {
      Write-Host "    Health check PASSED on attempt $i`: $($resp | ConvertTo-Json -Compress)"
      $healthy = $true
      break
    }
  } catch {
    Write-Host "    Waiting for app ($i/$MaxRetries)..."
    Start-Sleep -Seconds 2
  }
}

if (-not $healthy) {
  Write-Error "Health check FAILED after $MaxRetries attempts. Triggering rollback..."
  & "$PSScriptRoot\rollback.ps1"
  exit 1
}

Write-Host "==> Local production deployment complete."