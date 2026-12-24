#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
$project = 'fintrack-integration-' + [Guid]::NewGuid().ToString('N')
$previousDbPassword = $env:FINTRACK_TEST_DB_PASSWORD
$previousRootPassword = $env:FINTRACK_TEST_ROOT_PASSWORD
$started = $false

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    if (-not (Test-Path -LiteralPath 'certs/mysql/ca.pem' -PathType Leaf)) {
        throw 'Gere os certificados locais antes de iniciar a suite de integracao.'
    }
    $context = docker.exe context show
    if ($LASTEXITCODE -ne 0) { throw 'Contexto Docker indisponivel.' }
    $endpoint = docker.exe context inspect $context --format '{{.Endpoints.docker.Host}}'
    if ($LASTEXITCODE -ne 0 -or $endpoint -notmatch '^npipe:////\./pipe/(docker_engine|dockerDesktopLinuxEngine)$') {
        throw 'A suite exige um contexto local do Docker Desktop.'
    }
    $dockerContext = @('--context', $context)
    $compose = $dockerContext + @('compose', '--env-file', '.env.example', '-f', 'compose.integration.yaml', '-p', $project)
    docker.exe @dockerContext info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Motor Docker indisponivel.' }

    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 32
        $rng.GetBytes($bytes)
        $env:FINTRACK_TEST_DB_PASSWORD = [Convert]::ToBase64String($bytes)
        $rng.GetBytes($bytes)
        $env:FINTRACK_TEST_ROOT_PASSWORD = [Convert]::ToBase64String($bytes)
    } finally { $rng.Dispose() }

    Write-Host 'Iniciando MySQL temporario de integracao na porta 3309...'
    $started = $true
    docker.exe @compose up -d --wait --wait-timeout 120
    if ($LASTEXITCODE -ne 0) { throw 'O MySQL de integracao nao ficou saudavel.' }
    node --import tsx --test scripts/mysql.integration.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha na suite de integracao.' }
} finally {
    try {
        if ($started) {
            docker.exe @compose down
            if ($LASTEXITCODE -ne 0) { Write-Warning "Falha ao encerrar o projeto de integracao $project." }
        }
    } finally {
        $env:FINTRACK_TEST_DB_PASSWORD = $previousDbPassword
        $env:FINTRACK_TEST_ROOT_PASSWORD = $previousRootPassword
        Pop-Location
    }
}
