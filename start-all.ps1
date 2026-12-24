$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting Docker services (PostgreSQL, Keycloak, Redis, RabbitMQ)..." -ForegroundColor Cyan
Set-Location $root
docker compose up -d --wait

Write-Host "Starting NestJS Backend (http://localhost:3000)..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory (Join-Path $root 'backend') -ArgumentList '-NoExit', '-Command', 'npm run start:dev'

Write-Host "Starting Angular Frontend (http://localhost:4200)..." -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory (Join-Path $root 'frontend') -ArgumentList '-NoExit', '-Command', 'npm start'

Write-Host "All services launched!" -ForegroundColor Green
Write-Host "  Frontend : http://localhost:4200"
Write-Host "  Backend  : http://localhost:3000/api"
Write-Host "  RabbitMQ : http://localhost:15672 (guest/guest)"
Write-Host "  Keycloak : http://localhost:8080 (admin/admin)"
