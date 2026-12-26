# FinTrack

## Demonstração pública

Abra o [site publicado](https://fintrack-romulobass08.vercel.app/login) e escolha **Experimentar demonstração**. O botão cria uma sessão individual sem exigir cadastro ou senha. A demonstração oferece dados financeiros fictícios da conta reservada, com bloqueio de escrita e administração.


FinTrack é uma aplicação de gestão financeira pessoal do Portfolio 2027. Permite organizar contas e categorias, acompanhar receitas e despesas e transferir valores entre contas sem alterar o patrimônio total.

[Código-fonte no GitHub](https://github.com/Romulobass08/fintrack)

## Funcionalidades e tecnologias

- Cadastro local, login e sessões com rotação de token.
- Contas, categorias, lançamentos, filtros e paginação.
- Transferências transacionais com proteção contra reenvio e visão consolidada do patrimônio.
- Dashboard responsivo com Chart.js, indicadores em BRL e gráficos acompanhados por valores em texto.

O frontend usa React, TypeScript, Vite e Styled Components. A API usa Node.js 24, Express, Zod e mysql2. O MySQL local roda em Docker Compose com TLS. A interface fala com a API HTTP, e a API concentra a autenticação, a validação financeira e o acesso SQL por usuário. [Arquitetura](docs/ARCHITECTURE.md)

## Demonstração e capturas de tela

O frontend está publicado na Vercel e o proprietário confirmou o acesso pelo celular usando dados móveis. A API está publicada no Render e usa TiDB Cloud. A conta para recrutadores fica disponível após o provisionamento autorizado.

Na versão com o acesso direto habilitado, use **Experimentar demonstração** na tela de login. O dashboard abre no mês mais recente com movimentações da conta fictícia. A demonstração permite consultar dados e aplicar filtros em modo somente leitura.

- [FinTrack na Vercel](https://fintrack-romulobass08.vercel.app)
- [Health check da API no Render](https://fintrack-api-q5jy.onrender.com/api/health)
- [Provisionamento e checklist da demonstração](docs/DEMO.md)

## Desenvolvimento local

Use Node.js 24, Docker Desktop com Compose e PowerShell 5.1 ou posterior. O gerador de certificados usa OpenSSL do PATH ou do Git para Windows. Execute a partir da raiz do FinTrack.

```powershell
npm.cmd ci
.\scripts\Initialize-Local.ps1
npm.cmd run seed
.\scripts\Test-Local.ps1
```

Abra [FinTrack](http://localhost:5174). A API publica a porta 3001 e o MySQL publica 3308 apenas no loopback. O Compose usa o projeto `portfolio-fintrack`, o volume `portfolio-fintrack_mysql_data` e o banco `fintrack_dev`. A inicialização gera `.env` e certificados próprios quando ausentes. Na primeira inicialização do volume, o MySQL aplica as migrações da pasta `database/migrations`.

Para aplicar as migrações em um volume existente, execute `.\scripts\Update-LocalDatabase.ps1`. A rotina para a API, espera o MySQL e aplica os SQL versionados via TLS. Volumes e dados são preservados. Para verificar apenas o health check, execute `Invoke-RestMethod http://localhost:3001/api/health`.

## Dados fictícios

O comando `npm.cmd run seed` também pode ser executado por `.\scripts\Seed-Local.ps1`. Ele exige `NODE_ENV=development`, perfil local e o destino `localhost:3308/fintrack_dev` com usuário `fintrack` e verificação TLS. Carrega 10 usuários fictícios, 30 contas, 80 categorias e 500 movimentações ao longo de seis meses. Os lançamentos incluem despesas, receitas e aportes entre contas.

Consulte **ACESSOS-TESTE.txt** para abrir uma conta fictícia. Ele contém os logins, senhas de teste e papéis, fica fora do Git e do build Docker e deve ser preservado junto do ambiente local para reutilizar os acessos. O seed reaproveita registros e referências existentes. O administrador fictício serve para testar a rota de papel e tem o mesmo isolamento financeiro que os demais usuários. Os dados locais ficam separados de uma demonstração pública.

## Regras financeiras

- O saldo inclui os saldos iniciais e todos os lançamentos existentes, com origem e destino contabilizados nas transferências.
- Receitas, despesas e resultado são calculados para o mês escolhido. Transferências não entram nesses indicadores.
- É possível registrar saldo negativo por movimentações, inclusive transferências. As contas representam controles pessoais em BRL.
- O sistema exclui lançamentos da visão e dos saldos por marcação lógica. Uma transferência é editada ou excluída nas duas contas de uma vez.
- Os gráficos usam Chart.js, sob licença MIT, instalado por npm e empacotado pelo Vite. A evolução combina barras e linha, e as despesas por categoria aparecem em rosca. Os valores ficam disponíveis em uma seção recolhida por padrão, que se abre se a renderização falhar.

Para atualizar somente o frontend de um ambiente Docker já inicializado, execute `docker compose up -d --build --no-deps web`. O rebuild instala as dependências do lockfile. Abra o dashboard, confira os gráficos e expanda **Valores do gráfico** para consultar os números.

## Testar

Na validação local final relatada pelo proprietário, os **17 testes passaram**, o build foi concluído em **2,17 segundos** e a suíte com MySQL real confirmou a preservação do patrimônio e o isolamento no cenário de transferências concorrentes. O contêiner e a rede temporários foram removidos ao final. [Relatório da validação](docs/FINAL-REVIEW.md)

```powershell
npm.cmd test
npm.cmd run build
.\scripts\Test-MySqlIntegration.ps1
```

Os testes HTTP usam loopback e armazenamento simulado. Os testes do armazenamento verificam parâmetros SQL e controle de transação com um pool simulado. Para validar a integração local, execute o seed duas vezes, entre com dois usuários em perfis separados do navegador, confira que cada um vê seus próprios registros e compare os saldos de duas contas antes e depois de transferir, editar e excluir. Confira o saldo total e o resultado do mês e teste os filtros e a próxima página.

A suíte de integração usa um contêiner MySQL 8.4 temporário com TLS na porta 3309. Ela aplica as migrações em `fintrack_test`, usa dados fictícios próprios e encerra apenas o projeto Compose que criou. Verifica reenvio simultâneo, transferências opostas, rollback, isolamento e saldos exatos. Use certificados locais já gerados e o Docker Desktop com a porta 3309 livre.

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md)
- [Contrato OpenAPI](docs/openapi.json)
- [Publicação no Vercel, Render e TiDB Cloud](docs/DEPLOYMENT.md)
- [Revisão final e resultados de validação](docs/FINAL-REVIEW.md)
- [Auditoria de prontidão](docs/PRE-DEPLOY.md)
- [Homologação do TiDB Cloud](docs/TIDB-HOMOLOGATION.md)
- [Diagnóstico](docs/TROUBLESHOOTING.md)
- [Decisões técnicas](docs/TECHNICAL-DECISIONS.md)
- [Guia de estudo](docs/STUDY-GUIDE.md)

## Primeiro acesso à demonstração

O botão fica visível enquanto a disponibilidade é consultada e é habilitado quando a API confirma a conta fictícia. A leitura de disponibilidade tenta novamente após falhas transitórias, sem exigir atualização da página. Se as tentativas terminarem, use **Tentar novamente**. O login e as operações financeiras mantêm as validações no servidor.
