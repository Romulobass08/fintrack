# Preparação do back-end no Render

O serviço planejado é `fintrack-api`, na região Oregon, usando Node.js 24 e somente o plano **Free**. A criação do serviço inicia um deploy, inclusive com deploy automático desligado. A automação preparada usa a API oficial. O Render CLI também oferece `services create` com `--plan free`, mas valores secretos passados em `--env-var` podem aparecer no histórico ou nos argumentos do processo. [Render CLI](https://render.com/docs/cli-reference) · [API de serviços](https://api-docs.render.com/reference/create-service)

## Antes de publicar

1. Autorize separadamente a rotação no TiDB, o envio do commit ao GitHub e o deploy no Render. A API criada pelo script acompanha a branch `main` de `Romulobass08/fintrack`. A versão enviada ao GitHub precisa conter `npm run build:api`.
2. No Render, identifique o workspace autorizado e confirme o plano Free. Confira as faixas de saída aplicáveis a Oregon e autorize as faixas necessárias no TiDB. Mantenha a restrição de IP. Se as faixas do serviço só puderem ser confirmadas depois da criação, o primeiro health check pode falhar até a autorização de rede. [IPs de saída do Render](https://render.com/docs/outbound-ip-addresses)
3. Defina a origem HTTPS prevista do frontend e a origem `onrender.com` prevista da API. A configuração inicial não publica o frontend. Se a URL atribuída pelo Render for diferente, confira a implantação existente no painel e ajuste `APP_ORIGIN` quando autorizado.
4. Confirme que o workspace usa build dentro da franquia gratuita, sem recursos premium. Esteja ciente da suspensão por inatividade, das 750 horas mensais por workspace e das cotas de build e tráfego. Se o Render exigir pagamento, interrompa a execução. [Render Free](https://render.com/docs/free)

## Rotacionar a senha da API

A senha exposta deve ser tratada como comprometida. Faça a rotação antes de criar o serviço. Revise acessos ativos da conta com o administrador. A troca de senha protege novos logins e não deve ser usada como prova de que conexões antigas foram encerradas.

Na raiz do FinTrack, é possível conferir o plano offline sem gerar segredos:

```powershell
.\scripts\Invoke-RenderFinTrack.ps1
```

Gere uma senha e um JWT independentes, com 48 bytes aleatórios cada. A etapa só grava os segredos em um CLIXML protegido pelo DPAPI do Windows, legível pelo mesmo usuário no mesmo computador. A pasta `secrets/` fica fora do Git e do contexto Docker. Preserve o arquivo protegido durante a rotação para poder verificar a senha nova se a resposta se perder.

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa GerarSegredos -Servidor '<hostname-tidbcloud>' -UsuarioApi '<prefixo>.fintrack_api'
```

Execute a rotação somente após autorização para alterar o TiDB. O prompt local solicita uma conta autorizada a alterar a senha, do mesmo prefixo da instância. O script altera apenas a senha da conta exclusiva, mantém TLS obrigatório e confirma a nova senha em outra sessão com verificação de CA e hostname. A senha anterior não é solicitada, e as concessões são preservadas. [ALTER USER no TiDB Cloud](https://docs.pingcap.com/tidbcloud/sql-statement-alter-user/)

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa RotacionarSenha -ConfirmarRotacao
```

## Criar o serviço após autorização

O script solicita a chave da API do Render em um prompt oculto e envia os valores por HTTPS no corpo da requisição. A chave não é persistida. A automação verifica se o workspace já tem um serviço chamado `fintrack-api`. Se houver erro ou tempo limite após a solicitação de criação, confira o painel antes de repetir. [Chaves da API do Render](https://render.com/docs/api-keys)

```powershell
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa Publicar -WorkspaceId '<id-do-workspace>' -OrigemWeb 'https://<frontend>.vercel.app' -ConfirmarDeploy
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
.\scripts\Invoke-RenderFinTrack.ps1 -Etapa Verificar -OrigemApi 'https://fintrack-api.onrender.com'
```

Antes de expor o frontend, verifique CORS e o cookie HttpOnly, Secure e SameSite Strict pelo caminho final. Teste a identificação de clientes para o rate limit com duas conexões distintas, incluindo o acesso direto ao Render. Com o proxy desativado, o limite pode agrupar clientes pela origem de rede visível à API. Só habilite a confiança em um salto depois de confirmar que o proxy esperado sobrescreve os cabeçalhos relevantes. [Health checks](https://render.com/docs/health-checks) · [Proxies no Express](https://expressjs.com/en/security/proxies/)
