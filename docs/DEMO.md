# Demonstração para recrutadores

O acesso direto desta versão usa o botão **Experimentar demonstração** na tela de login. O botão aparece quando `DEMO_ENABLED=true` no backend e a conta fictícia reservada está ativa no papel `usuario`. O servidor cria uma sessão para essa conta, com acesso aos dados fictícios em modo somente leitura. O formulário tradicional continua disponível para a senha resguardada pelo operador.

Com o SHA protegido confirmado no Render, a etapa `DiagnosticarContaDemo` identifica a presença da conta, o estado ativo, o papel esperado, a compatibilidade da senha do cofre e as quantidades de contas, categorias e movimentos. Se a conta reservada já contém as três coleções fictícias, `RepararContaDemo -ConfirmarProducao` pode reaplicar em transação o hash da senha do cofre, reativar a conta e revogar as sessões anteriores quando houver alteração. A etapa exige a conta administrativa do mesmo TiDB e não altera concessões. Para uma conta ausente, use o provisionador existente.

Depois do diagnóstico ou reparo, rode o auxiliar `00-fullstack-starter/scripts/Test-PortfolioDemo.ps1` com `-OrigemWeb https://fintrack-romulobass08.vercel.app -OrigemApi https://fintrack-api-q5jy.onrender.com -Email demo@fintrack.example.test -Papel usuario -SomenteLeitura`. Acrescente `-AcessoDireto` somente depois de publicar e habilitar o botão. Abra o dashboard publicado para verificar os dados, os filtros e as restrições de escrita.

- [Frontend na Vercel](https://fintrack-romulobass08.vercel.app)
- [Health check pelo proxy da Vercel](https://fintrack-romulobass08.vercel.app/api/health)
- [Health check direto no Render](https://fintrack-api-q5jy.onrender.com/api/health)

## Provisionamento

Execute as etapas abaixo no PowerShell, na raiz do FinTrack. Cada chamada funciona em uma nova sessão com os mesmos argumentos. `ConferirGit` informa o SHA local e verifica a branch, o remoto e a presença da proteção da demo. Alterações locais nos dois scripts operacionais e neste roteiro são permitidas. As demais alterações locais interrompem a execução.

```powershell
.\scripts\Update-FinTrack.ps1 -Etapa ConferirGit
$fintrackCommit = git rev-parse HEAD
$fintrackService = Read-Host 'ID do servico existente fintrack-api'
$fintrackRelease = @{ Commit = $fintrackCommit; ServicoRender = $fintrackService }

.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa AtualizarBackend -ConfirmarProducao
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa ValidarBackend
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa AtualizarFrontend -ConfirmarProducao
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa ValidarFrontend
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa ProvisionarDemo -ConfirmarProducao
```

Execute uma etapa por vez e só avance após sucesso. `AtualizarBackend` requer que o mesmo SHA já esteja na `main` remota e que o deploy automático do Render esteja desligado. Faça o push separadamente, mediante autorização. A espera pelo estado `live` tem limite de 20 minutos. Em caso de timeout, consulte o painel e use `ValidarBackend` antes de disparar outro deploy. A publicação do frontend usa o vínculo existente e a sessão autenticada da Vercel CLI.

`ProvisionarDemo` repete as verificações do SHA `live`, do health check direto, do HTTP 403 no cadastro e do health check pelo proxy. Use o mesmo usuário e computador Windows que criaram `secrets/fintrack-render.clixml`. A chave do Render é solicitada em prompt oculto. O roteiro lê do cofre a conta restrita, o hostname e a porta, usa o schema `fintrack` e reaproveita a CA da homologação. O seed confirma as concessões por tabela antes de gravar, usando `SHOW GRANTS`. [Referência do TiDB](https://docs.pingcap.com/tidb/stable/sql-statement-show-grants/)

A senha exclusiva da demo é gerada uma vez e guardada em `secrets/fintrack-demo.clixml`, protegido por DPAPI. Preserve esse arquivo para repetir o comando com a mesma senha, inclusive após uma interrupção. As senhas chegam ao seed pela entrada padrão, sem arquivo de texto adicional. Para salvar a senha da demo no gerenciador, copie apenas essa senha para a área de transferência e limpe-a depois de colar.

### Conta restrita para provisionar

O perfil padrão de `fintrack_api` tem somente `SELECT` em `TblUsuario`. Execute `DiagnosticarPermissoesDemo` para conferir a conta ativa com `SHOW GRANTS`. A etapa informa somente os privilégios diretos ausentes e encerra antes de qualquer escrita no TiDB.

```powershell
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa DiagnosticarPermissoesDemo
```

Se o diagnóstico apontar a falta de `INSERT`, execute a criação somente após autorização. O prompt solicita a conta `<prefixo>.root` do mesmo TiDB. A etapa cria `<prefixo>.fintrack_demo` com TLS obrigatório e armazena a senha do operador em `secrets/fintrack-demo-operator.clixml`, protegido por DPAPI. O operador recebe `SELECT` e `INSERT` em `TblUsuario` e `INSERT` em `TblConta`, `TblCategoria` e `TblLancamento`. O perfil de `fintrack_api` permanece intacto. Como a criação do usuário e os grants são operações separadas no TiDB, revise os grants de uma conta parcialmente criada antes de repetir.

```powershell
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa CriarOperadorDemo -ConfirmarProducao
.\scripts\Update-FinTrack.ps1 @fintrackRelease -Etapa ProvisionarDemo -ConfirmarProducao
```

O provisionamento usa o operador do cofre quando disponível e mantém a verificação de concessões. A conta root é usada exclusivamente na etapa de criação do operador.

### Recuperar a senha da demo

```powershell
$fintrackDemo = Import-Clixml -LiteralPath .\secrets\fintrack-demo.clixml
[Net.NetworkCredential]::new('', $fintrackDemo.Password).Password | Set-Clipboard
$fintrackDemo.Password.Dispose()
```

Para reaproveitar o processo em outro projeto, ajuste os domínios, o repositório, o serviço e plano nos provedores, o SHA mínimo com os controles de segurança e os comandos de validação e carga. Preserve a conferência do SHA em produção antes da carga e mantenha cada operação de publicação ou gravação condicionada a confirmação explícita.

### Carga e configuração local

Use Node.js 24 com as dependências instaladas e execute os comandos na raiz do FinTrack. Confira primeiro o plano local, que dispensa arquivo de configuração e conexão ao banco.

```powershell
npm.cmd run seed:demo
```

Antes de provisionar, publique a versão com a proteção de escrita no Render e, para ocultar os controles de edição e cadastro, publique também a versão atualizada na Vercel. Obtenha autorização para cada operação. Mantenha `ALLOW_PUBLIC_REGISTRATION=false` no Render.

Para a execução manual legada do seed, prepare `.env.demo-production`, ignorado pelo Git e pelo Docker. Use o endpoint do TiDB associado ao Render, uma origem de rede já autorizada e a CA oficial aplicável. Restrinja o acesso local ao arquivo. Preencha os valores no editor local, evitando senhas na linha de comando, em logs ou capturas. [TLS no TiDB Cloud](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/)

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

Use a conta prefixada `fintrack_demo` com `SELECT` em `TblUsuario` e `INSERT` nas quatro tabelas da carga. A senha da demo deve ter pelo menos 16 caracteres e até 72 bytes. Guarde-a no gerenciador do proprietário e compartilhe privadamente apenas o login `demo@fintrack.example.test` e a senha da demo.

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
