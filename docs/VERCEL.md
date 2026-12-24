# Frontend FinTrack na Vercel

O proprietário confirmou o build local, o vínculo do projeto `fintrack-romulobass08` na equipe `romulo-13a4` (plano Hobby), o domínio `https://fintrack-romulobass08.vercel.app` e a saúde da API publicada em `https://fintrack-api-q5jy.onrender.com`. A publicação do frontend depende de autorização.

## Configuração

| Ajuste | Valor |
| --- | --- |
| Root Directory | Raiz do repositório |
| Framework | Vite |
| Node.js | `24.x`, declarado no manifesto |
| Instalação | `npm ci --include=dev` |
| Build | `npm run build:web` |
| Saída | `web/dist` |
| Variáveis da aplicação na Vercel | Nenhuma |
| Deploy por push | Desabilitado em `vercel.json` |

O build usa o modo `vercel` do Vite, que desativa a leitura de arquivos de ambiente e a exposição de variáveis ao bundle. Ele fixa a base da API em `/api`. O desenvolvimento local mantém a configuração atual. O arquivo `.vercelignore` usa uma lista de inclusão para enviar somente os manifestos, a configuração de deploy e os arquivos necessários de `web/`. `.env`, certificados, arquivos de segredos, código e scripts da API ficam fora do upload pela CLI. Credenciais do TiDB, JWT e chaves do Render ficam apenas nas configurações protegidas do back-end. Revise também no painel se o projeto não herdou variáveis compartilhadas da equipe ou de integrações. [Node.js na Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Exclusões de upload](https://vercel.com/docs/deployments/vercel-ignore)

## Proxy e cookies

- O primeiro rewrite encaminha `/api/:path*` para `https://fintrack-api-q5jy.onrender.com/api/:path*`, preservando o caminho do cookie `/api/auth`. O navegador envia as chamadas a partir do domínio da Vercel, e o cookie emitido pelo Express é host-only, Secure, HttpOnly e SameSite Strict. A API envia `no-store`, e a configuração da Vercel desabilita cache no rewrite da API.
- O segundo rewrite atende links diretos do React Router. Confira uma rota como `/movimentacoes` e a entrega dos arquivos estáticos.
- No Render, `WEB_ORIGIN=https://fintrack-romulobass08.vercel.app`, `APP_ORIGIN=https://fintrack-api-q5jy.onrender.com`, `COOKIE_SECURE=true` e `ALLOW_PUBLIC_REGISTRATION=false`. Use o domínio de produção para testar a sessão. URLs de preview não estão autorizadas pelo CORS. A confiança no proxy do Express continua desligada até validar os cabeçalhos e os limites nas rotas proxificada e direta.

[Rewrites externos e cache](https://vercel.com/docs/routing/rewrites) · [SPA com Vite](https://vercel.com/docs/frameworks/frontend/vite)

## Sequência PowerShell

Execute a partir da raiz do FinTrack, com Node.js 24 e dependências instaladas. Use uma Vercel CLI com o subcomando `api`. O vínculo grava somente os IDs de conta e projeto em `.vercel/project.json` e não baixa variáveis. A conferência consulta o projeto, a equipe, a associação do domínio de produção e os metadados de variáveis por API autenticada, sem imprimir seus valores.

```powershell
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa ValidarLocal
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa Vincular
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa Conferir
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa VerificarApi
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa InspecionarUpload
```

`InspecionarUpload` executa `vercel deploy --dry --json`. Confira na lista `web/index.html`, `web/vite.config.ts` e os arquivos de `web/src`, além dos manifestos e da configuração da Vercel. A inspeção roda o coletor de arquivos da CLI localmente, sem enviar arquivos. As exceções de diretório no `.vercelignore` usam `!/web` e `!/web/src` sem barra final porque a CLI testa o caminho antes de entrar em cada diretório. [Inspeção sem deploy na CLI](https://vercel.com/docs/cli/deploy#dry-run)

Se o domínio ainda não constar como verificado para produção, confira **Settings → Domains** no projeto existente. O script interrompe a publicação até a associação ser confirmada. As etapas acima não iniciam deploy. [CLI autenticada para consultas](https://vercel.com/docs/cli/api) · [Consulta de domínio](https://vercel.com/docs/rest-api/projects/get-a-project-domain)

Somente após autorização para publicar e com a API Render em execução:

```powershell
.\scripts\Invoke-VercelFinTrack.ps1 -Etapa Publicar -ConfirmarDeploy
```

A etapa final repete as conferências, testa o health check e o preflight CORS no Render e envia o frontend ao projeto conferido. Depois, abra o domínio final e confira `/api/health`, acesso direto às rotas SPA, login com uma conta fictícia autorizada, renovação em recarga e logout. Nas ferramentas do navegador, confirme que as chamadas usam `/api` no domínio da Vercel e que as respostas de sessão não foram armazenadas em cache. O plano Hobby destina-se a uso pessoal ou não comercial. [Deploy pela CLI](https://vercel.com/docs/cli/deploy) · [Plano Hobby](https://vercel.com/docs/plans/hobby)
