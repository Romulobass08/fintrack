#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    npm.cmd run seed
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao carregar os dados ficticios.' }
} finally { Pop-Location }
