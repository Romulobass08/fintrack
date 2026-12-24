param(
    [string]$OpenSsl,
    [string]$CertificateRoot = (Join-Path $PSScriptRoot '../certs')
)

$ErrorActionPreference = 'Stop'
if (-not $OpenSsl) {
    $command = Get-Command openssl.exe -ErrorAction SilentlyContinue
    if ($command) {
        $OpenSsl = $command.Source
    } else {
        $OpenSsl = Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe'
    }
}
if (-not (Test-Path -LiteralPath $OpenSsl -PathType Leaf)) {
    throw 'OpenSSL indisponivel. Informe o caminho do executavel em -OpenSsl.'
}

$server = Join-Path $CertificateRoot 'mysql'
$private = Join-Path $CertificateRoot 'mysql-ca-private'
$config = Join-Path $PSScriptRoot 'mysql-tls.cnf'
if ((Test-Path -LiteralPath $server) -or (Test-Path -LiteralPath $private)) {
    throw 'Os diretorios TLS ja existem. Preserve os arquivos atuais e siga a secao de renovacao.'
}
New-Item -ItemType Directory -Path $server, $private | Out-Null

function Invoke-OpenSsl {
    & $OpenSsl @args
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar ou verificar os certificados MySQL.' }
}

$ca = Join-Path $server 'ca.pem'
$caKey = Join-Path $private 'ca-key.pem'
$csr = Join-Path $private 'server.csr'
$serverKey = Join-Path $server 'server-key.pem'
$serverCert = Join-Path $server 'server-cert.pem'

Invoke-OpenSsl req -x509 -newkey rsa:3072 -sha256 -nodes -days 365 -subj '/CN=FinTrack MySQL Local CA' -config $config -extensions local_ca -keyout $caKey -out $ca
Invoke-OpenSsl req -new -newkey rsa:3072 -sha256 -nodes -config $config -keyout $serverKey -out $csr
Invoke-OpenSsl x509 -req -in $csr -CA $ca -CAkey $caKey -CAcreateserial -CAserial (Join-Path $private 'ca.srl') -out $serverCert -days 365 -sha256 -extfile $config -extensions mysql_server
Invoke-OpenSsl verify -CAfile $ca -purpose sslserver -verify_hostname mysql $serverCert
Invoke-OpenSsl verify -CAfile $ca -purpose sslserver -verify_hostname localhost $serverCert
Write-Output 'Certificados locais verificados para mysql e localhost.'
