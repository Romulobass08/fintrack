#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    npm.cmd test
    if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes automatizados.' }
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Falha no build.' }
    $health = Invoke-RestMethod 'http://127.0.0.1:3001/api/health' -TimeoutSec 10
    if (-not $health.status) { throw 'Health check sem confirmacao do banco.' }
    Write-Host 'Testes, build e health check aprovados.'
} finally { Pop-Location }
