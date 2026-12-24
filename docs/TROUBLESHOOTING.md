# Diagnóstico

- **Docker indisponível.** Abra o Docker Desktop e execute `docker version` no PowerShell local. Se a API do Docker retornar acesso negado, seu terminal precisa de acesso ao motor.
- **Banco indisponível.** Rode `docker compose ps` e confira os serviços, o arquivo CA do FinTrack e o hostname esperado. No Windows use `localhost:3308`. Na rede do Compose use `mysql:3306`.
- **Tabela financeira ausente.** Rode `.\scripts\Update-LocalDatabase.ps1` para aplicar as migrações no volume existente.
- **Seed rejeitado.** Confira o ambiente, o destino local, as migrações e o arquivo ACESSOS-TESTE.txt. A rotina valida que os acessos correspondem caso as contas já existam.
- **Testes HTTP com EACCES.** Execute `npm.cmd test` em um terminal com acesso ao loopback.
- **Falha de sessão.** Use `localhost` para abrir o frontend local. Confira WEB_ORIGIN, cookie seguro e o health check.
- **Gráfico indisponível.** Confira se a imagem do frontend foi reconstruída com o lockfile atualizado. No navegador, verifique se o módulo Chart.js foi servido pela própria origem do frontend e confira o Console em caso de falha. Os valores em texto se abrem automaticamente quando a renderização falha.
## Erro 1210 na listagem de movimentações

O `mysql2` envia números JavaScript como `DOUBLE` no protocolo de instruções preparadas. O TiDB pode retornar `1210/HY000` quando esse tipo é usado em `LIMIT` ou `OFFSET`. A listagem usa um limite fixo e um deslocamento calculado e validado como inteiro. O ID do usuário e os filtros continuam parametrizados tanto na listagem quanto na contagem. [Casos de teste do TiDB](https://github.com/pingcap/tidb/blob/master/tests/integrationtest/r/executor/prepared.result)
