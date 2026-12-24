#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('ValidarLocal', 'Vincular', 'Conferir', 'VerificarApi', 'InspecionarUpload', 'Publicar')]
    [string]$Etapa = 'ValidarLocal',
    [switch]$ConfirmarDeploy
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$projectName = 'fintrack-romulobass08'
$scope = 'romulo-13a4'
$domain = "$projectName.vercel.app"
$origin = "https://$domain"
$apiOrigin = 'https://fintrack-api-q5jy.onrender.com'
$linkPath = Join-Path $root '.vercel/project.json'

function Get-VercelJson([string]$Endpoint) {
    $result = & $cli api $Endpoint --method GET --raw --scope $scope --non-interactive 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Consulta Vercel falhou. Confira a CLI, a sessao e o acesso ao projeto.' }
    try {
        $body = ConvertFrom-Json -InputObject ('{"data":' + ($result -join "`n") + '}')
        return ,$body.data
    }
    catch { throw 'A CLI nao retornou JSON valido.' }
}

function Test-ProxyPrerequisites {
    try {
        $health = Invoke-RestMethod -Uri "$apiOrigin/api/health" -TimeoutSec 90 -MaximumRedirection 0
        if ($health.status -ne $true) { throw 'Health check sem confirmacao.' }
        $cors = Invoke-WebRequest -UseBasicParsing -Method Options -Uri "$apiOrigin/api/auth/login" -TimeoutSec 30 -MaximumRedirection 0 -Headers @{
            Origin = $origin
            'Access-Control-Request-Method' = 'POST'
            'Access-Control-Request-Headers' = 'content-type'
        }
        if ($cors.Headers['Access-Control-Allow-Origin'] -cne $origin -or $cors.Headers['Access-Control-Allow-Credentials'] -ne 'true') {
            throw 'Origem ou credenciais CORS incompatíveis.'
        }
    } catch {
        throw 'A API Render nao confirmou o health check e o CORS para a origem final. Deploy nao iniciado.'
    }
}

Push-Location -LiteralPath $root
try {
    if ($Etapa -eq 'Publicar' -and -not $ConfirmarDeploy) {
        throw 'Publicar exige autorizacao explicita e o parametro -ConfirmarDeploy.'
    }
    if ($Etapa -eq 'ValidarLocal') {
        npm.cmd run build:web
        if ($LASTEXITCODE -ne 0) { throw 'Falha no build do frontend.' }
        foreach ($file in @('web/dist/index.html', 'web/dist/licencas-graficos.txt')) {
            if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Artefato esperado ausente: $file" }
        }
        Write-Host 'Build do frontend e avisos de licenca verificados. Nenhum deploy iniciado.'
        return
    }
    if ($Etapa -eq 'VerificarApi') {
        Test-ProxyPrerequisites
        Write-Host 'Health check e CORS do Render aprovados para o frontend.'
        return
    }

    $command = Get-Command vercel.cmd, vercel.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $command) { throw 'Vercel CLI fora do PATH. Use o terminal em que ela esta instalada e autenticada.' }
    $cli = $command.Source
    if ($Etapa -eq 'InspecionarUpload') {
        & $cli deploy --dry --json --scope $scope
        if ($LASTEXITCODE -ne 0) { throw 'Falha na inspecao. Use uma Vercel CLI que ofereca deploy --dry.' }
        return
    }
    $project = Get-VercelJson "/v9/projects/${projectName}?slug=$scope"
    if ($project.name -cne $projectName -or $project.id -notmatch '^prj_[A-Za-z0-9]+$' -or $project.accountId -notmatch '^team_[A-Za-z0-9]+$') {
        throw 'O projeto existente nao corresponde ao destino esperado.'
    }
    $team = Get-VercelJson "/v2/teams/$($project.accountId)"
    if ($team.slug -cne $scope -or $team.billing.plan -cne 'hobby') {
        throw 'Equipe diferente da esperada ou plano diferente de Hobby.'
    }
    if ($project.rootDirectory -and $project.rootDirectory -ne '.') {
        throw 'Ajuste o Root Directory do projeto para a raiz do repositorio antes de continuar.'
    }
    $link = $null
    if (Test-Path -LiteralPath $linkPath -PathType Leaf) {
        $link = Get-Content -LiteralPath $linkPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($link.projectId -cne $project.id -or $link.orgId -cne $project.accountId) {
            throw 'O diretorio ja esta vinculado a outro destino. Nenhum vinculo foi sobrescrito.'
        }
    }
    if ($Etapa -eq 'Vincular') {
        if (-not $link) {
            New-Item -ItemType Directory -Path (Split-Path -Parent $linkPath) -Force | Out-Null
            $json = @{projectId=$project.id; orgId=$project.accountId; projectName=$projectName} | ConvertTo-Json
            [IO.File]::WriteAllText($linkPath, $json, [Text.UTF8Encoding]::new($false))
        }
        Write-Host 'Vinculo local confirmado com o projeto existente no plano Hobby.'
        return
    }
    if (-not $link) { throw 'Execute primeiro a etapa Vincular.' }

    $linkedDomain = Get-VercelJson "/v9/projects/$($project.id)/domains/${domain}?teamId=$($team.id)"
    if ($linkedDomain.name -cne $domain -or $linkedDomain.projectId -cne $project.id -or
        $linkedDomain.verified -ne $true -or $linkedDomain.redirect -or $linkedDomain.gitBranch -or $linkedDomain.customEnvironmentId) {
        throw 'O dominio esperado precisa estar verificado e associado a producao, sem redirecionamento.'
    }
    $envList = Get-VercelJson "/v10/projects/$($project.id)/env?teamId=$($team.id)"
    if ($envList -is [array]) {
        $projectVariables = $envList
    } elseif ($null -ne $envList -and $envList.PSObject.Properties.Name -contains 'envs') {
        $projectVariables = $envList.envs
    } else {
        throw 'Nao foi possivel verificar as variaveis do projeto.'
    }
    if (@($projectVariables | Where-Object { $_.type -ne 'system' }).Count) {
        throw 'O frontend deve ficar sem variaveis configuradas ou compartilhadas. Revise-as no painel sem imprimir valores.'
    }
    Write-Host "Projeto, plano, dominio $origin e ausencia de variaveis personalizadas confirmados."
    if ($Etapa -eq 'Conferir') { return }

    Test-ProxyPrerequisites
    $savedOrg = $env:VERCEL_ORG_ID
    $savedProject = $env:VERCEL_PROJECT_ID
    try {
        $env:VERCEL_ORG_ID = $project.accountId
        $env:VERCEL_PROJECT_ID = $project.id
        & $cli deploy --prod --yes --scope $scope
        if ($LASTEXITCODE -ne 0) { throw 'Deploy nao confirmado. Confira o painel da Vercel antes de repetir.' }
    } finally {
        $env:VERCEL_ORG_ID = $savedOrg
        $env:VERCEL_PROJECT_ID = $savedProject
    }
} finally { Pop-Location }
