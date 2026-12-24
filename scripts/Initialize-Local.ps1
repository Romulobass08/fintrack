#Requires -Version 5.1
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    if (-not (Get-Command docker.exe -ErrorAction SilentlyContinue)) { throw 'Docker indisponivel.' }
    docker.exe info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Motor Docker indisponivel.' }

    if (-not (Test-Path -LiteralPath .env)) {
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            $config = [IO.File]::ReadAllText((Resolve-Path .env.example).Path)
            foreach ($placeholder in @('<senha-local-da-aplicacao>', '<senha-local-do-root>', '<valor-aleatorio-com-ao-menos-32-bytes>')) {
                $bytes = New-Object byte[] 32
                $rng.GetBytes($bytes)
                $config = $config.Replace($placeholder, [Convert]::ToBase64String($bytes))
            }
            [IO.File]::WriteAllText((Join-Path (Get-Location) '.env'), $config, [Text.UTF8Encoding]::new($false))
        } finally { $rng.Dispose() }
        Write-Host 'Configuracao local criada.'
    }
    if (-not (Test-Path -LiteralPath certs/mysql/ca.pem)) { & "$PSScriptRoot/New-LocalMySqlTls.ps1" }
    docker.exe compose -p portfolio-fintrack up -d --build --wait --wait-timeout 120
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao iniciar o FinTrack.' }
    Write-Host 'FinTrack iniciado em http://localhost:5174.'
} finally { Pop-Location }
