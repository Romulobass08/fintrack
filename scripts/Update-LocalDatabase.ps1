#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    docker.exe compose -p portfolio-fintrack stop api
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao parar a API.' }
    docker.exe compose -p portfolio-fintrack up -d --no-recreate --wait --wait-timeout 120 mysql
    if ($LASTEXITCODE -ne 0) { throw 'MySQL local indisponivel.' }
    npm.cmd run migrate
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao aplicar as migracoes. A API permanece parada.' }
    docker.exe compose -p portfolio-fintrack up -d --build --no-deps api web
    if ($LASTEXITCODE -ne 0) { throw 'Migracoes aplicadas. Falha ao subir a API e o frontend.' }
} finally { Pop-Location }
