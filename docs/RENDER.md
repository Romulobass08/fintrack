# Preparação do back-end no Render

O proprietário confirmou que o serviço `fintrack-api` está **Live** em Oregon, no plano **Free**, com health check aprovado em `https://fintrack-api-q5jy.onrender.com`. A criação de um serviço inicia um deploy, inclusive com deploy automático desligado. A automação usa a API oficial e recebe a chave por prompt oculto. [API de serviços](https://api-docs.render.com/reference/create-service)

## Antes de publicar

1. O proprietário confirmou a homologação do TiDB, a rotação da senha de `fintrack_api`, a proteção dos segredos pelo Windows, a criação da chave do Render e a validação local, o vínculo e o domínio do frontend na Vercel. A branch pública `main` de `Romulobass08/fintrack` foi conferida no commit `1aa009b561f697a6bea1db591b8dd13d5571839b`, que contém o build e o script da API. O primeiro deploy deve aguardar autorização.
2. O serviço existente está no workspace `tea-dcl95pfavr4c73f02idg`. Revise as regras de rede conforme a seção abaixo.
3. Use `https://fintrack-romulobass08.vercel.app` para o frontend e `https://fintrack-api-q5jy.onrender.com` para a API. Se a URL atribuída pelo Render for diferente, confira o serviço e alinhe `APP_ORIGIN` e o rewrite da Vercel antes de publicar o frontend. [Roteiro da Vercel](VERCEL.md)
4. Confirme que o workspace usa build dentro da franquia gratuita, sem recursos premium. Esteja ciente da suspensão por inatividade, das 750 horas mensais por workspace e das cotas de build e tráfego. Se o Render exigir pagamento, interrompa a execução. [Render Free](https://render.com/docs/free)

## Restringir a rede do TiDB Cloud Starter

O health check aprovado confirma que a API alcançou o TiDB no momento da verificação. Confira em **Connect → Outbound** do `fintrack-api` se todas as faixas de saída atribuídas constam no firewall do TiDB. As faixas padrão são regionais e compartilhadas. Se as regras específicas já cobrirem as faixas atribuídas, mantenha-as. [IPs de saída do Render](https://render.com/docs/outbound-ip-addresses)

Com autorização para alterar o firewall, abra o TiDB Cloud Starter em **Networking → Public Endpoint**. Para cada CIDR listado pelo Render, cadastre o primeiro e o último endereço IPv4 como **Start IP Address** e **End IP Address**. Preserve as regras específicas de outros acessos autorizados e revise qualquer regra ampla, inclusive `0.0.0.0–255.255.255.255`, antes de salvar. As regras abrangem toda a instância. Mantenha TLS com verificação de CA e hostname e use a conta de privilégios mínimos da API. [Firewall do TiDB Cloud Starter](https://docs.pingcap.com/tidbcloud/configure-serverless-firewall-rules-for-public-endpoints/)

## Rotação futura da senha da API

A senha exposta deve ser tratada como comprometida. Faça a rotação antes de criar o serviço. Revise acessos ativos da conta com o administrador. A troca de senha protege novos logins e não deve ser usada como prova de que conexões antigas foram encerradas.

Para este deploy, reutilize o arquivo protegido e o comprovante da rotação já realizada. Na raiz do FinTrack, confira o plano offline:

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa Plano
```

Gere uma senha e um JWT independentes, com 48 bytes aleatórios cada. A etapa só grava os segredos em um CLIXML protegido pelo DPAPI do Windows, legível pelo mesmo usuário no mesmo computador. A pasta `secrets/` fica fora do Git e do contexto Docker. Preserve o arquivo protegido durante a rotação para poder verificar a senha nova se a resposta se perder.

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa GerarSegredos -Servidor '<hostname-tidbcloud>' -UsuarioApi '<prefixo>.fintrack_api'
```

Execute a rotação somente após autorização para alterar o TiDB. O prompt local solicita uma conta autorizada a alterar a senha, do mesmo prefixo da instância. O script altera apenas a senha da conta exclusiva, mantém TLS obrigatório e confirma a nova senha em outra sessão com verificação de CA e hostname. A senha anterior não é solicitada, e as concessões são preservadas. [ALTER USER no TiDB Cloud](https://docs.pingcap.com/tidbcloud/sql-statement-alter-user/)

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa RotacionarSenha -ConfirmarRotacao
```

## Criação futura do serviço, mediante autorização

Para o ambiente atual, use `Verificar`, pois o serviço já existe. Em uma criação futura, o script solicita a chave em um prompt oculto e envia os valores por HTTPS. Se encontrar o serviço no workspace, informa a URL atribuída e encerra. Uma criação bem-sucedida também informa a URL atribuída, inclusive quando ela tem sufixo. Se essa URL divergir da configuração, alinhe `APP_ORIGIN` no Render e o proxy da Vercel antes de publicar o frontend. Se houver erro ou tempo limite após a criação, confira o painel antes de repetir. [Chaves da API do Render](https://render.com/docs/api-keys)

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa Publicar -WorkspaceId 'tea-dcl95pfavr4c73f02idg' -OrigemWeb 'https://fintrack-romulobass08.vercel.app' -OrigemApi 'https://fintrack-api-q5jy.onrender.com' -ConfirmarDeploy
```

As credenciais de produção ficam nas configurações do serviço e podem estar disponíveis durante o build nativo. Use somente a branch e o lockfile auditados. Evite imprimir o ambiente, incluir os segredos em variáveis `VITE_` ou usar a conta administrativa na API. [Variáveis e segredos no Render](https://render.com/docs/configure-environment-variables)

| Ajuste | Valor |
| --- | --- |
| Build | `npm ci --include=dev && npm run build:api` |
| Inicialização | `npm start`; `HOST=0.0.0.0` e `PORT` fornecido pelo Render |
| Saúde | `/api/health`, com consulta ao banco |
| TiDB | `DB_PROFILE=tidb`, `DB_NAME=fintrack`, usuário prefixado `fintrack_api` e bundle `/etc/ssl/certs/ca-certificates.crt` |
| Sessão | `NODE_ENV=production`, `COOKIE_SECURE=true` e JWT exclusivo de produção |
| Rede | CORS permite somente `WEB_ORIGIN`. `TRUST_PROXY=false` até validar a cadeia real. |
| Cadastro | `ALLOW_PUBLIC_REGISTRATION=false` |

O bundle Linux precisa conter a raiz confiável do certificado do TiDB. Se o health check revelar falha de certificado, corrija o caminho ou a cadeia de CA e conserve a verificação de identidade. Após o deploy autorizado, confirme o health check:

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa Verificar -OrigemApi 'https://fintrack-api-q5jy.onrender.com'
```

Antes de expor o frontend, verifique CORS e o cookie HttpOnly, Secure e SameSite Strict pelo caminho final. Teste a identificação de clientes para o rate limit com duas conexões distintas, incluindo o acesso direto ao Render. Com o proxy desativado, o limite pode agrupar clientes pela origem de rede visível à API. Só habilite a confiança em um salto depois de confirmar que o proxy esperado sobrescreve os cabeçalhos relevantes. [Health checks](https://render.com/docs/health-checks) · [Proxies no Express](https://expressjs.com/en/security/proxies/)
