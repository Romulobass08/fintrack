#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateSet('Preparar', 'Conferir', 'ConferirCheck', 'AtivarCheck', 'Migrar', 'DiagnosticarEstrutura', 'CorrigirChecks', 'Validar', 'CriarUsuarioApi', 'ConferirUsuarioApi')]
    [string]$Etapa = 'Preparar',
    [string]$Servidor,
    [ValidateRange(1, 65535)]
    [int]$Porta = 4000,
    [switch]$ConfirmarAlteracoes,
    [switch]$ConfirmarEscopoGlobal
)

$ErrorActionPreference = 'Stop'
$ca = 'C:\Projetos\Certificados\TiDB\isrgrootx1.pem'
if (-not (Test-Path -LiteralPath $ca -PathType Leaf)) { throw 'Arquivo da CA do TiDB indisponivel.' }
if ($Etapa -eq 'Preparar') {
    Write-Host 'Arquivo da CA localizado. Nenhuma conexao foi iniciada.'
    return
}

if ($Servidor -notmatch '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+tidbcloud\.com$') {
    throw 'Informe em -Servidor o hostname oficial do endpoint TiDB Cloud.'
}
if ($Etapa -in @('Migrar', 'CorrigirChecks', 'Validar', 'CriarUsuarioApi') -and -not $ConfirmarAlteracoes) {
    throw 'Esta etapa requer autorizacao explicita e o parametro -ConfirmarAlteracoes.'
}
if ($Etapa -eq 'AtivarCheck' -and -not $ConfirmarEscopoGlobal) {
    throw 'A ativacao afeta toda a instancia. Obtenha autorizacao e use -ConfirmarEscopoGlobal.'
}

$credential = Get-Credential -Message 'Usuario do TiDB com prefixo da instancia. Use o usuario da API apenas em ConferirUsuarioApi.'
if (-not $credential) { throw 'Operacao cancelada.' }
$inputData = @{
    etapa = $Etapa
    host = $Servidor
    port = $Porta
    ca = $ca
    user = $credential.UserName
    password = $credential.GetNetworkCredential().Password
    authorized = $ConfirmarAlteracoes.IsPresent
    globalAuthorized = $ConfirmarEscopoGlobal.IsPresent
}

try {
    if ($Etapa -eq 'CriarUsuarioApi') {
        if ($credential.UserName -notmatch '^([A-Za-z0-9]+)\.[A-Za-z0-9_]+$') {
            throw 'Use uma conta administrativa com o prefixo oficial da instancia.'
        }
        $apiUser = $Matches[1] + '.fintrack_api'
        $apiCredential = Get-Credential -UserName $apiUser -Message 'Informe a nova senha gerada no gerenciador de senhas. Use de 32 a 64 caracteres base64url.'
        if (-not $apiCredential -or $apiCredential.UserName -cne $apiUser) { throw 'Usuario da API invalido ou operacao cancelada.' }
        $inputData.apiPassword = $apiCredential.GetNetworkCredential().Password
    }
    Push-Location (Split-Path -Parent $PSScriptRoot)
    try {
        $savedEncoding = $OutputEncoding
        $OutputEncoding = [Text.UTF8Encoding]::new($false)
        try {
            $inputData | ConvertTo-Json -Compress | node --import tsx scripts/tidb-homologation.ts
            if ($LASTEXITCODE -ne 0) { throw 'A etapa falhou. Consulte o diagnostico acima sem registrar credenciais.' }
        } finally { $OutputEncoding = $savedEncoding }
    } finally { Pop-Location }
} finally {
    $inputData.Clear()
    $credential = $null
    $apiCredential = $null
}
