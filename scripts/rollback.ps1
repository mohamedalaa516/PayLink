$ErrorActionPreference = "Stop"

$previousImage = docker images -q paylink-app:previous
if (-not $previousImage) {
  Write-Error "No paylink-app:previous image found. Run .\scripts\deploy-local.ps1 at least once before rolling back."
  exit 1
}

Write-Host "==> Rolling back PayLink app container to paylink-app:previous ($previousImage)..."
$env:APP_IMAGE_TAG = "previous"
docker compose -f docker-compose.prod.yml up -d --no-build app

Start-Sleep -Seconds 4
$resp = Invoke-RestMethod -Uri "http://localhost:3000/health" -TimeoutSec 5
if ($resp.status -ne "ok") {
  Write-Error "Rollback health check failed!"
  exit 1
}

Write-Host "==> Rollback SUCCEEDED. Active health response: $($resp | ConvertTo-Json -Compress)"