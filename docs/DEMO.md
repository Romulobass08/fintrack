# Demonstração para recrutadores

- [Frontend na Vercel](https://fintrack-romulobass08.vercel.app)
- [Health check pelo proxy da Vercel](https://fintrack-romulobass08.vercel.app/api/health)
- [Health check direto no Render](https://fintrack-api-q5jy.onrender.com/api/health)

## Provisionamento

Use Node.js 24 com as dependências instaladas e execute os comandos na raiz do FinTrack. Confira primeiro o plano local, que dispensa arquivo de configuração e conexão ao banco.

```powershell
npm.cmd run seed:demo
```

Antes de provisionar, publique a versão com a proteção de escrita no Render e, para ocultar os controles de edição e cadastro, publique também a versão atualizada na Vercel. Obtenha autorização para cada operação. Mantenha `ALLOW_PUBLIC_REGISTRATION=false` no Render.

Para a execução autorizada, prepare `.env.demo-production`, ignorado pelo Git e pelo Docker. Use o endpoint do TiDB associado ao Render, uma origem de rede já autorizada e a CA oficial aplicável. Restrinja o acesso local ao arquivo. Preencha os valores no editor local, evitando senhas na linha de comando, em logs ou capturas. [TLS no TiDB Cloud](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/)

```dotenv
NODE_ENV=production
DB_PROFILE=tidb
DB_HOST=<hostname-do-tiDB-em-producao>
DB_PORT=<porta-do-tiDB>
DB_NAME=fintrack
DB_USER=<prefixo>.fintrack_demo
DB_PASSWORD=<senha-da-conta-restrita-do-banco>
DB_TLS_CA_FILE=<caminho-da-ca>
DEMO_PASSWORD=<senha-exclusiva-gerada-para-recrutadores>
```

Use uma conta prefixada `fintrack_demo` com `SELECT` em `TblUsuario` e `INSERT` nas quatro tabelas da carga, ou a conta restrita existente `fintrack_api`. A senha da demo deve ter pelo menos 16 caracteres e até 72 bytes. Guarde-a no gerenciador do proprietário e compartilhe privadamente apenas o login `demo@fintrack.example.test` e a senha da demo.

```powershell
npm.cmd run seed:demo -- --confirmar-producao '<hostname-do-tiDB-em-producao>'
```

O script exige que o hostname informado coincida com o arquivo e verifica a identidade TLS. A conta comum e os dados fictícios são inseridos em uma única transação. Uma repetição com a mesma configuração preserva a carga existente. Uma conta conflitante é rejeitada. O script executa somente consultas e inserções, sem atualização, exclusão ou migração. Se houver falha de rede durante a confirmação da transação, repita com a mesma configuração. [Transações no TiDB](https://docs.pingcap.com/tidbcloud/transaction-overview/)

A carga reaproveita três contas, oito categorias e cinquenta movimentações do gerador local. As datas cobrem o mês UTC da primeira execução e os cinco anteriores. Em visitas posteriores, selecione um mês da carga no dashboard se o mês atual estiver vazio. Cada consulta financeira usa o usuário da sessão. Visitantes da demo compartilham a mesma visão fictícia.

## Checklist em produção

- [ ] Abra o frontend no desktop e no celular e confirme HTTP 200 nos dois health checks.
- [ ] Abra `/cadastro` e confirme o redirecionamento para `/login`. Com a origem da Vercel, confira HTTP 403 em `POST /api/auth/register` antes de distribuir o acesso.
- [ ] Entre com a conta demo e confira o aviso de somente leitura. Verifique o cookie de sessão `Secure`, `HttpOnly`, `SameSite=Strict` e respostas de sessão com `Cache-Control: no-store`.
- [ ] Atualize `/dashboard` e `/movimentacoes` e confirme que a sessão é restaurada e a rota é preservada.
- [ ] Selecione um mês da carga no dashboard e confira os totais, gráficos e valores em BRL. Confira três contas e oito categorias na tela correspondente.
- [ ] Confira as 50 movimentações sem filtros. Teste tipo, período, conta, categoria e paginação. Confira a origem e o destino de uma transferência.
- [ ] Confira a ausência de controles de criação, edição e exclusão e HTTP 403 em `/api/admin`. Com autorização para testes ativos, valide também HTTP 403 nas rotas financeiras de escrita com a sessão demo.
- [ ] Com outra conta fictícia já autorizada, abra uma sessão em perfil separado e compare apenas os registros de cada conta. Confirme que uma conta ou categoria da outra sessão, usada como filtro, devolve uma listagem vazia. Se faltar uma segunda conta, registre a verificação de produção como pendente e use a suíte local para validar o isolamento.
- [ ] Saia e recarregue uma rota protegida. Confirme o retorno ao login e HTTP 401 ao consultar movimentações sem sessão.
