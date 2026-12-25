#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('ConferirGit', 'AtualizarBackend', 'ValidarBackend', 'AtualizarFrontend', 'ValidarFrontend', 'ProvisionarDemo', 'DiagnosticarPermissoesDemo', 'CriarOperadorDemo', 'DiagnosticarContaDemo', 'RepararContaDemo')]
    [string]$Etapa = 'ConferirGit',
    [ValidatePattern('^[a-f0-9]{40}$')][string]$Commit,
    [ValidatePattern('^srv-[a-z0-9]+$')][string]$ServicoRender,
    [Security.SecureString]$ChaveRender,
    [switch]$ConfirmarProducao
)

$ErrorActionPreference = 'Stop'
$api = 'https://fintrack-api-q5jy.onrender.com'
$web = 'https://fintrack-romulobass08.vercel.app'
$repo = 'https://github.com/Romulobass08/fintrack'
$headers = $null

function Invoke-Render($Method, $Uri, $Body) {
    $request = @{ Method = $Method; Uri = $Uri; Headers = $headers; TimeoutSec = 30; MaximumRedirection = 0 }
    if ($Body) {
        $request.ContentType = 'application/json'
        $request.Body = $Body | ConvertTo-Json -Compress
    }
    try { Invoke-RestMethod @request }
    catch { throw 'Falha na API do Render. Confira o painel e as permissoes antes de repetir.' }
}

function Assert-Backend {
    $deploys = @(Invoke-Render Get "$deployUrl`?limit=20" | ForEach-Object { $_ })
    $live = @($deploys | Where-Object { $_.deploy.status -ceq 'live' })
    if ($live.Count -ne 1 -or $live[0].deploy.commit.id -cne $Commit) {
        throw 'O commit informado precisa estar Live no Render.'
    }
    & "$PSScriptRoot/Invoke-RenderFinTrack.ps1" -Etapa Verificar -OrigemApi $api
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "$api/api/auth/register" -Method Post `
            -Headers @{ Origin = $web } -ContentType 'application/json' -Body '{}' `
            -TimeoutSec 30 -MaximumRedirection 0 | Out-Null
        throw 'O cadastro deveria retornar HTTP 403.'
    } catch {
        $response = $_.Exception.Response
        if (-not $response -or [int]$response.StatusCode -ne 403) { throw 'Cadastro publico sem bloqueio confirmado.' }
    }
    Write-Host 'Commit Live, health check e bloqueio do cadastro confirmados.'
}

function Assert-Frontend {
    $health = Invoke-RestMethod -Uri "$web/api/health" -TimeoutSec 90 -MaximumRedirection 0
    if ($health.status -ne $true) { throw 'Health check pela Vercel indisponivel.' }
    Write-Host 'Health check pelo proxy da Vercel aprovado.'
}

Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
    $headCommit = git rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar o Git.' }
    $branch = git branch --show-current
    $remote = git remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $branch -cne 'main' -or ($remote -cne $repo -and $remote -cne "$repo.git")) {
        throw 'Confira a branch main e o remoto oficial do FinTrack.'
    }
    # Alteracoes neste roteiro e no runbook podem ser revisadas separadamente do codigo publicado.
    $changes = @(git status --porcelain --untracked-files=all -- . ':!scripts/Update-FinTrack.ps1' ':!scripts/seed-demo.ts' ':!docs/DEMO.md')
    if ($LASTEXITCODE -ne 0 -or ($changes.Count -and $Etapa -notin @('DiagnosticarContaDemo','RepararContaDemo'))) {
        throw 'Existem alteracoes locais fora do roteiro operacional. Revise git status.'
    }
    if ($Commit -and $headCommit -cne $Commit) { throw 'O HEAD nao corresponde ao commit informado.' }
    git merge-base --is-ancestor 8bc1c57fb6d74ff207925211a37551fb25366c3c HEAD
    if ($LASTEXITCODE -ne 0) { throw 'O commit local precisa incluir a protecao da conta demo.' }
    Write-Host "Git conferido: $branch $headCommit"
    if ($Etapa -eq 'ConferirGit') { return }
    $demoStages = @('ProvisionarDemo','DiagnosticarPermissoesDemo','CriarOperadorDemo','DiagnosticarContaDemo','RepararContaDemo')
    if ($Etapa -in $demoStages -and -not $Commit) { $Commit = $headCommit }
    if (-not $Commit) { throw 'Informe o SHA completo com -Commit.' }
    if ($Etapa -in @('AtualizarBackend', 'AtualizarFrontend', 'ProvisionarDemo', 'CriarOperadorDemo', 'RepararContaDemo') -and -not $ConfirmarProducao) {
        throw 'A etapa exige -ConfirmarProducao.'
    }
    if ($Etapa -eq 'ValidarFrontend') { Assert-Frontend; return }

    if (-not $ServicoRender) { throw 'Informe o ID do servico existente com -ServicoRender.' }
    $token = if ($ChaveRender) { $ChaveRender.Copy() } else { Read-Host 'Chave da API do Render' -AsSecureString }
    $headers = @{ Authorization = 'Bearer ' + [Net.NetworkCredential]::new('', $token).Password }
    $serviceUrl = "https://api.render.com/v1/services/$ServicoRender"
    $deployUrl = "$serviceUrl/deploys"
    $service = Invoke-Render Get $serviceUrl
    if ($service.name -cne 'fintrack-api' -or $service.type -cne 'web_service' -or $service.repo -notin @($repo, "$repo.git") `
        -or $service.branch -cne 'main' -or $service.serviceDetails.url -cne $api -or $service.serviceDetails.plan -cne 'free' `
        -or ($service.autoDeployTrigger -cne 'off' -and ($service.autoDeployTrigger -or $service.autoDeploy -cne 'no'))) {
        throw 'Servico Render divergente ou deploy automatico habilitado.'
    }

    if ($Etapa -eq 'AtualizarBackend') {
        $remoteHead = git ls-remote --exit-code origin refs/heads/main
        if ($LASTEXITCODE -ne 0 -or ($remoteHead -split '\s+')[0] -cne $Commit) {
            throw 'O SHA precisa estar na main remota. O script nao executa push.'
        }
        $deploy = Invoke-Render Post $deployUrl @{ commitId = $Commit }
        if ($deploy.id -notmatch '^dep-[a-z0-9]+$') { throw 'ID de deploy ausente. Confira o painel antes de repetir.' }
        Write-Host "Deploy Render iniciado: $($deploy.id)"
        $deadline = [DateTime]::UtcNow.AddMinutes(20)
        do {
            $current = Invoke-Render Get "$deployUrl/$($deploy.id)"
            if ($current.status -ceq 'live') {
                if ($current.commit.id -cne $Commit) { throw 'SHA publicado diferente do solicitado.' }
                Write-Host "Deploy Live: $Commit"
                return
            }
            if ($current.status -notin @('created', 'queued', 'build_in_progress', 'pre_deploy_in_progress', 'update_in_progress')) {
                throw "Deploy interrompido no estado $($current.status)."
            }
            Start-Sleep -Seconds 10
        } while ([DateTime]::UtcNow -lt $deadline)
        throw 'Tempo limite de deploy. Confira o painel antes de repetir.'
    }

    Assert-Backend
    if ($Etapa -eq 'AtualizarFrontend') {
        & "$PSScriptRoot/Invoke-VercelFinTrack.ps1" -Etapa Publicar -ConfirmarDeploy
    }
    if ($Etapa -in $demoStages) {
        Assert-Frontend
        $ca = 'C:\Projetos\Certificados\TiDB\isrgrootx1.pem'
        $vault = 'secrets/fintrack-render.clixml'
        $demoVault = 'secrets/fintrack-demo.clixml'
        $operatorVault = 'secrets/fintrack-demo-operator.clixml'
        if ($env:OS -ne 'Windows_NT' -or -not (Test-Path -LiteralPath $ca -PathType Leaf) `
            -or -not (Test-Path -LiteralPath $vault -PathType Leaf)) {
            throw 'Execute no Windows com o cofre DPAPI existente e a CA da homologacao.'
        }
        foreach ($path in @($vault, $demoVault, $operatorVault)) {
            git check-ignore --quiet -- $path
            if ($LASTEXITCODE -ne 0) { throw 'O Git precisa ignorar os arquivos de credenciais.' }
        }
        $settings = Import-Clixml -LiteralPath $vault
        if ($settings.HostName -cnotmatch '^(?:[a-z0-9-]+\.)+tidbcloud\.com$' -or $settings.Port -lt 1 -or $settings.Port -gt 65535 `
            -or $settings.User -cnotmatch '^[A-Za-z0-9]+\.fintrack_api$' -or $settings.DbPassword -isnot [Security.SecureString]) {
            throw 'O cofre nao possui a configuracao esperada da conta restrita do TiDB.'
        }
        $prefix = ($settings.User -split '\.')[0]
        $createOperator = $Etapa -eq 'CriarOperadorDemo'
        $diagnose = $Etapa -eq 'DiagnosticarPermissoesDemo'
        $inspectAccount = $Etapa -eq 'DiagnosticarContaDemo'
        $repair = $Etapa -eq 'RepararContaDemo'
        $secretPath = if ($createOperator) { $operatorVault } else { $demoVault }
        if ($repair -and -not (Test-Path -LiteralPath $demoVault)) { throw 'Cofre existente da senha demo necessario para reparo.' }
        if (-not ($diagnose -or $inspectAccount -or $repair) -and -not (Test-Path -LiteralPath $secretPath)) {
            $bytes = New-Object byte[] 32
            $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
            try {
                $rng.GetBytes($bytes)
                $generated = ConvertTo-SecureString ([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()) -AsPlainText -Force
                [pscustomobject]@{ HostName = $settings.HostName; Port = $settings.Port; Password = $generated } |
                    Export-Clixml -LiteralPath $secretPath -NoClobber
            } finally {
                [Array]::Clear($bytes, 0, $bytes.Length)
                $rng.Dispose()
                if ($generated) { $generated.Dispose() }
            }
        }
        $inputData = @{
            NODE_ENV = 'production'; DB_PROFILE = 'tidb'; DB_NAME = 'fintrack'; DB_TLS_CA_FILE = $ca
            DB_HOST = $settings.HostName; DB_PORT = $settings.Port; DB_USER = $settings.User
            DB_PASSWORD = [Net.NetworkCredential]::new('', $settings.DbPassword).Password
        }
        $savedEncoding = $OutputEncoding
        try {
            $mode = '--diagnosticar-permissoes'
            if ($inspectAccount) { $mode = '--diagnosticar-conta' }
            if (-not $diagnose -and (Test-Path -LiteralPath $secretPath)) {
                $demo = Import-Clixml -LiteralPath $secretPath
                if ($demo.HostName -cne $settings.HostName -or $demo.Port -ne $settings.Port `
                    -or $demo.Password -isnot [Security.SecureString]) { throw 'Cofre da demo divergente do destino.' }
                if ($createOperator) {
                    $root = Get-Credential -UserName "$prefix.root" -Message 'Autorize a criacao exclusiva do operador demo no TiDB.'
                    if (-not $root -or $root.UserName -cne "$prefix.root") { throw 'Conta root do mesmo TiDB obrigatoria nesta etapa.' }
                    $inputData.DB_USER = $root.UserName
                    $inputData.DB_PASSWORD = $root.GetNetworkCredential().Password
                    $inputData.OPERATOR_PASSWORD = [Net.NetworkCredential]::new('', $demo.Password).Password
                    $mode = '--confirmar-criacao-operador'
                } elseif ($repair) {
                    $root = Get-Credential -UserName "$prefix.root" -Message 'Reparo exclusivo da conta ficticia FinTrack.'
                    if (-not $root -or $root.UserName -cne "$prefix.root") { throw 'Conta root do mesmo TiDB obrigatoria nesta etapa.' }
                    $inputData.DB_USER = $root.UserName
                    $inputData.DB_PASSWORD = $root.GetNetworkCredential().Password
                    $inputData.DEMO_PASSWORD = [Net.NetworkCredential]::new('', $demo.Password).Password
                    $mode = '--confirmar-reparo-demo'
                } elseif ($inspectAccount) {
                    $inputData.DEMO_PASSWORD = [Net.NetworkCredential]::new('', $demo.Password).Password
                } else {
                    $inputData.DEMO_PASSWORD = [Net.NetworkCredential]::new('', $demo.Password).Password
                    if (Test-Path -LiteralPath $operatorVault) {
                        $operator = Import-Clixml -LiteralPath $operatorVault
                        if ($operator.HostName -cne $settings.HostName -or $operator.Port -ne $settings.Port `
                            -or $operator.Password -isnot [Security.SecureString]) { throw 'Cofre do operador divergente do destino.' }
                        $inputData.DB_USER = "$prefix.fintrack_demo"
                        $inputData.DB_PASSWORD = [Net.NetworkCredential]::new('', $operator.Password).Password
                    }
                    $mode = '--confirmar-producao'
                }
            }
            $OutputEncoding = [Text.UTF8Encoding]::new($false)
            $inputData | ConvertTo-Json -Compress | node --import tsx scripts/seed-demo.ts $mode $settings.HostName --stdin
            if ($LASTEXITCODE -ne 0) { throw 'Etapa TiDB interrompida.' }
        } finally {
            $OutputEncoding = $savedEncoding
            $inputData.Clear()
            $settings.DbPassword.Dispose()
            if ($demo -and $demo.Password -is [Security.SecureString]) { $demo.Password.Dispose() }
            if ($operator -and $operator.Password -is [Security.SecureString]) { $operator.Password.Dispose() }
            if ($root) { $root.Password.Dispose() }
        }
    }
} finally {
    if ($headers) { $headers.Clear() }
    if ($token) { $token.Dispose() }
    Pop-Location
}
