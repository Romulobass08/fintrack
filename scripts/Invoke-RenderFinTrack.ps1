#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Plano', 'GerarSegredos', 'RotacionarSenha', 'Publicar', 'Verificar')]
    [string]$Etapa = 'Plano',
    [string]$Servidor,
    [ValidateRange(1, 65535)]
    [int]$Porta = 4000,
    [string]$UsuarioApi,
    [string]$WorkspaceId,
    [string]$OrigemWeb,
    [string]$OrigemApi = 'https://fintrack-api-q5jy.onrender.com',
    [switch]$ConfirmarRotacao,
    [switch]$ConfirmarDeploy
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$secretDir = Join-Path $root 'secrets'
$vault = Join-Path $secretDir 'fintrack-render.clixml'
$receipt = Join-Path $secretDir 'fintrack-render-rotation.txt'
$serviceName = 'fintrack-api'
$renderOriginPattern = '^https://[a-z0-9][a-z0-9-]*\.onrender\.com$'
$servicesUrl = 'https://api.render.com/v1/services'
$build = 'npm ci --include=dev && npm run build:api'

function New-ProductionSecret {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
        $encoded = [Convert]::ToBase64String($bytes).Replace('+', '-').Replace('/', '_')
        ConvertTo-SecureString $encoded -AsPlainText -Force
    } finally {
        [Array]::Clear($bytes, 0, $bytes.Length)
        $rng.Dispose()
    }
}

function Get-PlainSecret([Security.SecureString]$Value) {
    [Net.NetworkCredential]::new('', $Value).Password
}

function Invoke-RenderRequest($Method, $Uri, $Headers, $Body) {
    try {
        $parameters = @{ Method = $Method; Uri = $Uri; Headers = $Headers; MaximumRedirection = 0; TimeoutSec = 40 }
        if ($null -ne $Body) {
            $parameters.ContentType = 'application/json'
            $parameters.Body = ConvertTo-Json -InputObject $Body -Depth 8 -Compress
        }
        Invoke-RestMethod @parameters
    } catch {
        $response = $_.Exception.Response
        if ($response) { throw ('Render retornou HTTP ' + [int]$response.StatusCode + '. Confira o painel antes de repetir.') }
        throw 'Render nao confirmou a operacao. Confira o painel antes de repetir.'
    }
}

function Get-AssignedOrigin($Service) {
    $assigned = $Service.serviceDetails.url
    if ($Service.name -cne $serviceName -or $Service.type -ne 'web_service' -or
        $Service.serviceDetails.plan -ne 'free' -or $Service.serviceDetails.region -ne 'oregon' -or
        $assigned -cnotmatch $renderOriginPattern) {
        throw 'Servico, plano, regiao ou URL nao confirmados. Confira o painel antes de repetir.'
    }
    $assigned
}

if ($Etapa -eq 'Plano') {
    Write-Host "Plano: free | Regiao: oregon | Servico: $serviceName"
    Write-Host "Build: $build"
    Write-Host 'Inicio: npm start | Health: /api/health | Deploy automatico: desligado'
    if (Get-Command render -ErrorAction SilentlyContinue) { render --version }
    else { Write-Host 'Render CLI fora do PATH. O script usa a API oficial quando autorizado.' }
    return
}
if ($Etapa -eq 'RotacionarSenha' -and -not $ConfirmarRotacao) {
    throw 'A rotacao no TiDB exige -ConfirmarRotacao.'
}
if ($Etapa -eq 'Publicar' -and -not $ConfirmarDeploy) {
    throw 'A criacao inicia o primeiro deploy e exige -ConfirmarDeploy.'
}
if ($Etapa -in @('Verificar', 'Publicar') -and $OrigemApi -cnotmatch $renderOriginPattern) {
    throw 'Informe a origem HTTPS exata do servico Render, sem barra final.'
}
if ($Etapa -eq 'Verificar') {
    try {
        $health = Invoke-RestMethod -Uri ($OrigemApi + '/api/health') -MaximumRedirection 0 -TimeoutSec 90
        if ($health.status -ne $true) { throw 'Health check indisponivel.' }
    } catch { throw 'A API nao confirmou o health check. Confira o estado no painel do Render.' }
    Write-Host 'Health check da API e do banco aprovado.'
    return
}
if ($Etapa -eq 'GerarSegredos') {
    if ($Servidor -notmatch '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+tidbcloud\.com$' -or $UsuarioApi -cnotmatch '^[A-Za-z0-9]+\.fintrack_api$') {
        throw 'Informe o hostname TiDB Cloud e o usuario prefixado <prefixo>.fintrack_api.'
    }
    if (Test-Path -LiteralPath $vault) { throw 'Ja existe um arquivo de segredos. Preserve-o para recuperar a primeira rotacao.' }
    $trackedSecrets = @(git -C $root ls-files -- secrets/)
    if ($LASTEXITCODE -ne 0 -or $trackedSecrets.Count) { throw 'O Git precisa estar disponivel e sem arquivos rastreados em secrets/.' }
    foreach ($path in @('secrets/fintrack-render.clixml','secrets/fintrack-render-rotation.txt')) {
        git -C $root check-ignore --quiet --no-index -- $path
        if ($LASTEXITCODE -ne 0) { throw 'A pasta de segredos precisa estar protegida pelo Git.' }
    }
    New-Item -ItemType Directory -Path $secretDir -Force | Out-Null
    [pscustomobject]@{
        Id = [guid]::NewGuid().ToString('N'); HostName = $Servidor; Port = $Porta; User = $UsuarioApi
        DbPassword = (New-ProductionSecret); JwtSecret = (New-ProductionSecret)
    } | Export-Clixml -LiteralPath $vault -NoClobber
    Write-Host 'Segredos independentes gerados e protegidos pelo Windows para este usuario e computador.'
    return
}

if (-not (Test-Path -LiteralPath $vault -PathType Leaf)) { throw 'Execute primeiro a etapa GerarSegredos.' }
$settings = Import-Clixml -LiteralPath $vault
if ($Etapa -eq 'RotacionarSenha') {
    $admin = Get-Credential -Message 'Conta autorizada a alterar a senha no TiDB Cloud. Nao use a conta da API.'
    if (-not $admin) { throw 'Operacao cancelada.' }
    $request = @{
        authorized = $true; host = $settings.HostName; port = $settings.Port; apiUser = $settings.User
        admin = $admin.UserName; adminPassword = $admin.GetNetworkCredential().Password
        newPassword = (Get-PlainSecret $settings.DbPassword)
    }
    $savedEncoding = $OutputEncoding
    try {
        $OutputEncoding = [Text.UTF8Encoding]::new($false)
        Push-Location -LiteralPath $root
        try {
            $request | ConvertTo-Json -Compress | & node --import tsx scripts/rotate-tidb-password.ts
            if ($LASTEXITCODE -ne 0) { throw 'Rotacao nao confirmada. Preserve o arquivo protegido.' }
        } finally { Pop-Location }
        [IO.File]::WriteAllText($receipt, $settings.Id)
    } finally {
        $request.Clear()
        $admin = $null
        $OutputEncoding = $savedEncoding
    }
    return
}

$webUri = $null
if (-not [uri]::TryCreate($OrigemWeb, [UriKind]::Absolute, [ref]$webUri) -or $webUri.Scheme -ne 'https' -or
    $OrigemWeb -cne $webUri.GetLeftPart([UriPartial]::Authority) -or $webUri.UserInfo -or $webUri.IsLoopback -or
    $WorkspaceId -cnotmatch '^(tea|usr)-[0-9a-z]{20}$') {
    throw 'Informe -WorkspaceId do Render e -OrigemWeb HTTPS exata, sem barra final.'
}
if (-not (Test-Path -LiteralPath $receipt -PathType Leaf) -or [IO.File]::ReadAllText($receipt) -ne $settings.Id) {
    throw 'A rotacao da senha precisa ser confirmada antes da publicacao.'
}

$apiKey = Read-Host 'Chave da API do Render para o workspace autorizado' -AsSecureString
if ($apiKey.Length -eq 0) { throw 'Chave da API nao informada.' }
$headers = @{ Authorization = 'Bearer ' + (Get-PlainSecret $apiKey) }
$variables = $null
$body = $null
try {
    $existing = Invoke-RenderRequest Get "${servicesUrl}?ownerId=$WorkspaceId&name=$serviceName&includePreviews=false" $headers $null
    $matchesByName = @(foreach ($entry in $existing) {
        if ($entry.service.name -ceq $serviceName) { $entry.service }
    })
    if ($matchesByName.Count -gt 1) {
        throw 'Mais de um servico encontrado. Confira o painel antes de continuar.'
    }
    if ($matchesByName.Count -eq 1) {
        $assigned = Get-AssignedOrigin $matchesByName[0]
        Write-Host "Servico existente em $assigned. Nenhuma criacao ou alteracao solicitada."
        return
    }
    $variables = [ordered]@{
        NODE_ENV = 'production'; NODE_VERSION = '24.x'; HOST = '0.0.0.0'
        WEB_ORIGIN = $OrigemWeb; APP_ORIGIN = $OrigemApi
        COOKIE_SECURE = 'true'; TRUST_PROXY = 'false'; ALLOW_PUBLIC_REGISTRATION = 'false'
        DB_PROFILE = 'tidb'; DB_NAME = 'fintrack'; DB_HOST = $settings.HostName; DB_PORT = [string]$settings.Port
        DB_USER = $settings.User; DB_PASSWORD = (Get-PlainSecret $settings.DbPassword)
        DB_TLS_CA_FILE = '/etc/ssl/certs/ca-certificates.crt'; JWT_SECRET = (Get-PlainSecret $settings.JwtSecret)
    }
    $body = @{
        type = 'web_service'; name = $serviceName; ownerId = $WorkspaceId
        repo = 'https://github.com/Romulobass08/fintrack'; branch = 'main'; autoDeployTrigger = 'off'
        envVars = @($variables.GetEnumerator() | ForEach-Object { @{ key = $_.Key; value = $_.Value } })
        serviceDetails = @{
            runtime = 'node'; plan = 'free'; region = 'oregon'; healthCheckPath = '/api/health'
            envSpecificDetails = @{ buildCommand = $build; startCommand = 'npm start' }
        }
    }
    $result = Invoke-RenderRequest Post $servicesUrl $headers $body
    $assigned = Get-AssignedOrigin $result.service
    Write-Host "Servico Free criado em $assigned. Primeiro deploy solicitado."
    if ($assigned -cne $OrigemApi) {
        Write-Warning "O Render atribuiu $assigned. Alinhe APP_ORIGIN e o proxy da Vercel com essa URL antes de publicar o frontend."
    }
} finally {
    $headers.Clear()
    if ($variables) { $variables.Clear() }
    if ($body) { $body.Clear() }
}
