# Publicação autorizada

Este roteiro documenta comandos para uma execução futura autorizada. Antes de aplicá-lo, confira os [bloqueios da auditoria](PRE-DEPLOY.md).

Valide os planos e as cotas antes de configurar os provedores. Render Free é apropriado para demonstração e tem suspensão por inatividade e limites mensais. O Hobby da Vercel é para uso pessoal não comercial. O TiDB Cloud Starter limita a quantidade de instâncias gratuitas por organização e o consumo mensal. Use um banco dedicado em uma instância gratuita existente quando couber nas cotas, após autorização. [Render Free](https://render.com/docs/free), [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Planos TiDB Cloud](https://docs.pingcap.com/tidbcloud/select-cluster-tier/)

## GitHub

1. Prepare um repositório independente para o FinTrack. Confira a visibilidade autorizada antes de criar ou alterar o remoto.
2. Antes de qualquer envio, revise tanto a árvore de arquivos quanto o histórico. Confira a exclusão de `.env`, `certs/`, `ACESSOS-TESTE.txt`, logs e artefatos de build. Versione `.env.example` e `package-lock.json`. Habilite a proteção contra envio de segredos quando disponível para o repositório.
3. Execute `npm ci`, `npm test` e `npm run build` antes de integrar a versão. Autorize separadamente a conexão do GitHub com os serviços de deploy e a publicação automática.

[Importar código local](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github) · [Proteção contra envio de segredos](https://docs.github.com/en/code-security/concepts/secret-security/push-protection)

O destino pretendido é `Romulobass08/fintrack`, público, com a branch principal `main`. Depois da autorização para publicar o código, execute na raiz do FinTrack. Confirme que o primeiro comando retorna `Romulobass08` e confira os arquivos do commit antes de criar o remoto.

```powershell
gh api --hostname github.com user --jq .login
git ls-tree -r --name-only HEAD
gh repo create Romulobass08/fintrack --public --source=. --remote=origin
git push -u origin main
```

Se o remoto já existir, confira sua URL e visibilidade antes de vinculá-lo. A autorização para publicar código no GitHub é separada da autorização para publicar a demonstração.

## Licença dos gráficos

O FinTrack usa Chart.js e sua dependência `@kurkle/color`, ambos sob licença MIT. A licença permite uso profissional e distribuição com os avisos de licença e direitos autorais aplicáveis. O Vite inclui os avisos dos pacotes em `web/dist/licencas-graficos.txt`. Valide os dois gráficos, o resumo em HTML e esse arquivo antes do deploy. [Licença MIT do Chart.js 4.5.1](https://github.com/chartjs/Chart.js/blob/v4.5.1/LICENSE.md)

## TiDB Cloud

1. Selecione Oregon quando disponível nos serviços compatíveis. Prepare um banco dedicado e uma conta de execução com permissões restritas a leitura e gravação no esquema do FinTrack. Use uma conta separada para aplicar as migrações.
2. Em um ambiente autorizado, confira a aplicação das migrações 001 a 003 com verificação de CA e hostname. Valide as chaves estrangeiras, os CHECKs, o comportamento de SELECT FOR UPDATE, a exclusão em lotes e o tratamento de duplicatas e rollback. Confirme o estado de foreign_key_checks e a disponibilidade de CHECK antes de expor a aplicação. [TLS TiDB](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/), [Restrições SQL](https://docs.pingcap.com/tidb/stable/constraints/)
3. Obtenha o hostname e a porta indicados no painel, o usuário com prefixo da instância quando exigido e o caminho da CA indicada. Nunca use o seed de desenvolvimento para carregar o banco remoto.
4. Use o endpoint oficial sob `.tidbcloud.com`. Restrinja a lista de acesso às faixas de saída do serviço Render e, durante a migração, ao IP administrativo autorizado. Retire a permissão administrativa de rede após o uso. Confira as faixas associadas ao serviço no painel do Render. [Firewall TiDB Starter](https://docs.pingcap.com/tidbcloud/configure-serverless-firewall-rules-for-public-endpoints/?plan=starter) · [IPs de saída do Render](https://render.com/docs/outbound-ip-addresses)

Em um ambiente de homologação autorizado e vazio, entre pelo cliente MySQL. Defina as variáveis de host, porta, usuário de migração, banco e CA apenas no terminal autorizado. O cliente solicita a senha de forma interativa.

```powershell
mysql.exe --ssl-mode=VERIFY_IDENTITY --ssl-ca="$env:DB_TLS_CA_FILE" --host="$env:DB_HOST" --port="$env:DB_PORT" --user="$env:DB_MIGRATION_USER" --password --database="$env:DB_NAME"
```

No cliente, confira a sessão e aplique os SQL em ordem, usando caminhos absolutos. Se `CHECK` estiver desativado, confirme a possibilidade de habilitá-lo na instância autorizada antes da migração 003. Essa configuração tem escopo global e exige autorização separada em instância compartilhada. Se a instância não aplicar a restrição, interrompa a publicação.

```sql
SHOW SESSION STATUS LIKE 'Ssl_cipher';
SHOW GLOBAL VARIABLES LIKE 'tidb_enable_check_constraint';
SHOW SESSION VARIABLES LIKE 'foreign_key_checks';
SHOW SESSION VARIABLES LIKE 'tidb_txn_mode';
SOURCE C:/Projetos/Portfolio2027/01-fintrack/database/migrations/001_autenticacao.sql;
SOURCE C:/Projetos/Portfolio2027/01-fintrack/database/migrations/002_tokens_anteriores.sql;
SOURCE C:/Projetos/Portfolio2027/01-fintrack/database/migrations/003_financas.sql;
SHOW CREATE TABLE TblLancamento;
```

Teste em homologação a rejeição real de uma transferência com valor negativo ou conta de outro usuário, o reenvio concorrente com a mesma referência, transações pessimistas e a limpeza de sessões com `DELETE ... ORDER BY ... LIMIT`. Valide também o `UPDATE ... JOIN` de lançamentos e o `ON DUPLICATE KEY UPDATE` das transferências. Uma migração aceita pelo DDL não comprova a aplicação das restrições. [Restrições no TiDB Cloud](https://docs.pingcap.com/tidbcloud/constraints/) · [Transações pessimistas](https://docs.pingcap.com/tidbcloud/pessimistic-transaction/)

## Render

1. Configure um Web Service Node.js e a versão 24. Use `npm ci --include=dev && npm run build` no build e `npm start` na inicialização. Use `/api/health` para o health check.
2. Configure `HOST=0.0.0.0`, `NODE_ENV=production`, `COOKIE_SECURE=true`, um `JWT_SECRET` exclusivo e `DB_PROFILE=tidb`. Use as variáveis `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` e `DB_TLS_CA_FILE` com os dados do serviço autorizado. Mantenha a senha e o JWT nas variáveis protegidas. Em Linux, o caminho da CA pode apontar para o bundle do sistema quando incluir a raiz indicada.
3. Configure `WEB_ORIGIN` como a origem HTTPS final da Vercel e `APP_ORIGIN` como a origem HTTPS do Render. Valide a cadeia de proxies antes de habilitar `TRUST_PROXY=true`, que confia em um salto. Verifique como o rate limit identifica clientes no caminho Vercel → Render. [Configuração de Web Services](https://render.com/docs/your-first-deploy)
4. Mantenha `ALLOW_PUBLIC_REGISTRATION=false` e deploy automático desativado até concluir a homologação. O serviço precisa do endpoint TiDB oficial, HTTPS nas duas origens e cookie Secure para iniciar em produção. O CORS de produção permite a origem do frontend. Use apenas um salto de confiança se confirmar que o proxy mais próximo sobrescreve os cabeçalhos relevantes nas rotas direta e proxificada. [Proxies no Express](https://expressjs.com/en/security/proxies/)

## Vercel

Configure a raiz no repositório FinTrack, framework Vite, build `npm run build`, saída `web/dist` e `VITE_API_URL=/api`. No deploy autorizado, adicione o `vercel.json` abaixo e substitua a origem de exemplo pela URL HTTPS do Render. O proxy preserva a mesma origem do navegador para o cookie Strict. O segundo rewrite atende links diretos do React Router. [Rewrites](https://vercel.com/docs/routing/rewrites), [Vite SPA](https://vercel.com/docs/frameworks/frontend/vite)

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://render-fintrack.example/api/:path*" },
    { "source": "/:path*", "destination": "/index.html" }
  ]
}
```

No deploy autorizado, vincule o projeto pelo painel ou pela CLI já instalada. Mantenha deploys automáticos desativados até fechar os bloqueios. O primeiro comando vincula o diretório e o segundo solicita o valor da variável `/api`.

```powershell
vercel link
vercel env add VITE_API_URL production
vercel --prod
```

Faça o teste de sessão em um ambiente autorizado antes de usar `--prod`. Confira o encaminhamento de Origin e Set-Cookie e a ausência de cache nas rotas autenticadas. As origens de preview requerem configuração separada e não devem receber acesso ao banco da demonstração por padrão.

## Segurança da demonstração

- Valide HTTPS, cookie Secure, HttpOnly e SameSite Strict, ausência de cache nas rotas da API, login, renovação e logout em múltiplas abas. Confira a origem autorizada e os cabeçalhos através do rewrite e também no acesso direto ao Render.
- Valide a política de scripts do frontend na Vercel e os cabeçalhos do Helmet na API. O bundle de gráficos pode ser servido na mesma origem do frontend. Teste a CSP em modo de relatório antes de aplicar uma política que possa bloquear estilos, fontes ou a API.
- Revise a política de cadastro público. A resposta 409 atual informa se o e-mail já existe. Use dados fictícios independentes e contas com acesso limitado. Nenhum acesso administrativo do seed local deve ser publicado.
- Valide limites por cliente através dos proxies. Os limites da API hoje são mantidos em memória por instância e reiniciam quando o processo reinicia. Limite a demonstração a um cenário compatível com o ambiente gratuito.

### Dados fictícios para a primeira publicação

Prefira uma apresentação pública com capturas ou dados estáticos fictícios, sem acesso de gravação. Para uma demonstração interativa futura, use um esquema isolado e uma versão de leitura ou contas individuais sem papel administrativo, distribuídas de forma privada. Prepare uma carga própria e revisada para a demonstração autorizada e defina como restaurar os dados. Mantenha o cadastro desligado enquanto não houver política de admissão, descarte e privacidade. O seed existente continua limitado a `development` e ao destino local `localhost:3308/fintrack_dev`.
