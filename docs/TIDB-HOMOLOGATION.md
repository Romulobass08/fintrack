# Homologação no TiDB Cloud Starter

O proprietário confirmou a homologação remota no cluster Starter 8.5.3 e no schema `fintrack`. A conexão TLS com verificação de identidade funcionou e o CHECK global foi habilitado. As seis tabelas, os índices, as chaves estrangeiras, o DECIMAL, os bloqueios de linha, a cascata e o rollback foram validados. A conta exclusiva `fintrack_api` foi criada e conferida. A versão da senha usada na homologação precisa ser rotacionada antes da publicação da API. [Roteiro do Render](RENDER.md)

## Compatibilidade das migrações

| Migração | Revisão | Verificação no cluster |
| --- | --- | --- |
| 001 | `AUTO_INCREMENT` em chave primária, índices, collation do e-mail, timestamps e FK da sessão para o usuário têm suporte documentado. IDs no TiDB podem ter lacunas. | Verificar unicidade de e-mail, índice de expiração e FK. |
| 002 | A chave composta de hashes anteriores e a FK com `ON DELETE CASCADE` são suportadas. | Excluir uma sessão fictícia e confirmar a exclusão em cascata do histórico, usando rollback. |
| 003 | Os índices compostos, FKs, `DECIMAL(14,2)` e a sintaxe dos dois `CHECK` são compatíveis documentalmente. No TiDB, `CHECK` pode estar desativado na instância. | Verificar metadados e rejeitar valores negativos, transferências para a mesma conta, referências de outro usuário e duplicatas. Conferir a soma de R$ 0,10 e R$ 0,20. |

As etapas de migração e validação exigem `foreign_key_checks=1`, `tidb_enable_check_constraint=1` e modo de transação `pessimistic`. Somente a etapa específica `AtivarCheck` altera a configuração global, com confirmação separada. [Compatibilidade MySQL](https://docs.pingcap.com/tidbcloud/mysql-compatibility/) · [Restrições](https://docs.pingcap.com/tidbcloud/constraints/) · [Modo pessimista](https://docs.pingcap.com/tidbcloud/pessimistic-transaction/)

## Ativação de CHECK no Starter 8.5.3

A PingCAP documenta `SET GLOBAL tidb_enable_check_constraint = ON`. A variável existe desde 7.2.0, começa em `OFF`, tem escopo global e persiste no cluster, inclusive após reinícios. A referência do Starter lista a variável sem indicação de somente leitura. A alteração depende das permissões efetivas da conta administrativa na instância. Se o serviço rejeitar o comando, mantenha a homologação bloqueada e confirme a disponibilidade com a PingCAP. [Variável no Starter](https://docs.pingcap.com/tidbcloud/system-variables/?plan=starter#tidb_enable_check_constraint-new-in-v720) · [Exemplo oficial do comando](https://docs.pingcap.com/tidbcloud/information-schema-check-constraints/)

A configuração vale para todos os schemas da instância, mesmo que a conexão selecione `fintrack`. Revise as restrições e as escritas esperadas nos demais schemas antes de autorizar a ativação. O inventário do script é limitado aos objetos visíveis para a conta usada. Habilitar a variável não cria restrições que estejam ausentes nem altera uma restrição marcada como `NOT ENFORCED`. Não trate a ativação como auditoria retroativa de dados existentes. [Escopo do SET GLOBAL](https://docs.pingcap.com/tidbcloud/sql-statement-set-variable/) · [Aplicação de CHECK](https://docs.pingcap.com/tidbcloud/constraints/#check)

Primeiro execute a conferência específica, que consulta a variável e lista a quantidade de CHECKs por schema visível, sem escrita. Só execute a ativação após aprovar o impacto global. O script usa o prompt local e a mesma CA da homologação. O parâmetro de confirmação é exclusivo desta etapa.

- `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa ConferirCheck -Servidor '<hostname-tidbcloud>'`
- `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa AtivarCheck -Servidor '<hostname-tidbcloud>' -ConfirmarEscopoGlobal`

A ativação confere `ON` numa nova sessão TLS. Em seguida, se as migrações ainda não foram aplicadas, use `Migrar` na etapa autorizada. Execute `Validar` após o DDL para conferir os dois CHECKs de `TblLancamento` e obter o erro 3819 ao tentar lançar um valor negativo, transferir para a própria conta ou registrar uma receita sem categoria. As sondas terminam com rollback.

## Diagnóstico dos CHECKs após Migrar

O código do TiDB 8.5.3 não lista CHECKs em `INFORMATION_SCHEMA.TABLE_CONSTRAINTS`. A contagem anterior dava zero nessa versão mesmo quando as restrições existiam. O script consulta agora `INFORMATION_SCHEMA.TIDB_CHECK_CONSTRAINTS` e o DDL de `SHOW CREATE TABLE`. A sintaxe da migração 003 é compatível e foi preservada. Se `TblLancamento` já existia, `CREATE TABLE IF NOT EXISTS` não modifica sua estrutura. [Código no TiDB 8.5.3](https://github.com/pingcap/tidb/blob/v8.5.3/pkg/executor/infoschema_reader.go#L2094-L2175) · [Metadados de CHECK no TiDB Cloud](https://docs.pingcap.com/tidbcloud/information-schema-tidb-check-constraints/)

```powershell
.\scripts\Invoke-TiDBHomologation.ps1 -Etapa DiagnosticarEstrutura -Servidor '<hostname-tidbcloud>'
```

A etapa somente leitura lista as seis tabelas esperadas, exibe o DDL de `TblLancamento` quando a tabela existe e compara as duas consultas de metadados.

- **Alguma tabela ausente.** Revise o diagnóstico e, quando autorizado, execute `Migrar` para criar as tabelas faltantes. As que já existem são preservadas.
- **Dois CHECKs esperados presentes e ativos.** Execute `Validar` com confirmação explícita. Não é necessário reaplicar as migrações para corrigir a antiga contagem.
- **CHECK ausente.** A correção 004 fica fora da inicialização do Docker. A etapa `CorrigirChecks` confere índices, FKs e DECIMAL antes de avaliar os CHECKs. Ela só adiciona as definições ausentes e consulta os dados antes de executar o primeiro ALTER. Se houver registros incompatíveis ou um CHECK com expressão diferente ou desabilitada, interrompe a operação sem corrigi-los automaticamente. Uma falha de DDL pode deixar a primeira adição aplicada. Uma nova execução reavalia as restrições e evita reaplicar as reconhecidas. [Alteração de CHECKs no TiDB](https://docs.pingcap.com/tidbcloud/constraints/#add-check-constraints)

```powershell
.\scripts\Invoke-TiDBHomologation.ps1 -Etapa CorrigirChecks -Servidor '<hostname-tidbcloud>' -ConfirmarAlteracoes
.\scripts\Invoke-TiDBHomologation.ps1 -Etapa Validar -Servidor '<hostname-tidbcloud>' -ConfirmarAlteracoes
```

## Execução no PowerShell

Na raiz do FinTrack, com as dependências instaladas, execute `.\scripts\Invoke-TiDBHomologation.ps1` sem parâmetros para localizar a CA em `C:\Projetos\Certificados\TiDB\isrgrootx1.pem`. Esse modo funciona offline.

Depois da autorização, substitua `<hostname-tidbcloud>` pelo hostname indicado no painel do cluster. Use `-Porta` se o painel indicar uma porta diferente de 4000. Cada etapa pede a credencial em um prompt local. O processo recebe as senhas em memória pela entrada padrão, sem parâmetros de linha de comando, arquivos de configuração ou eco no console. Use as conexões permitidas na lista de IPs do cluster. [TLS e CA do TiDB](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/)

| Etapa | Comando | Credencial e efeito |
| --- | --- | --- |
| Conferir | `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa Conferir -Servidor '<hostname-tidbcloud>'` | Usuário de migração. Verifica conexão TLS, schema e configurações da sessão sem escrever dados. |
| Migrar | `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa Migrar -Servidor '<hostname-tidbcloud>' -ConfirmarAlteracoes` | Usuário com permissões DDL para `fintrack`. Aplica 001 a 003 em ordem e verifica metadados. O DDL pode persistir parcialmente se uma migração falhar. Os SQL usam `IF NOT EXISTS`, que não corrige tabelas preexistentes incompatíveis. |
| Validar | `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa Validar -Servidor '<hostname-tidbcloud>' -ConfirmarAlteracoes` | Usuário de homologação com DML no schema. Usa contas fictícias inativas, verifica as restrições, executa `SELECT FOR UPDATE`, confirma cascata e termina com rollback. A tentativa pode consumir IDs mesmo após rollback. |
| Criar usuário da API | `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa CriarUsuarioApi -Servidor '<hostname-tidbcloud>' -ConfirmarAlteracoes` | Usuário autorizado a criar a conta e conceder os privilégios da tabela abaixo. Cria `<prefixo>.fintrack_api` com TLS obrigatório. A senha deve ser gerada e guardada no gerenciador de senhas, com 32 a 64 caracteres base64url. |
| Conferir usuário da API | `.\scripts\Invoke-TiDBHomologation.ps1 -Etapa ConferirUsuarioApi -Servidor '<hostname-tidbcloud>'` | Conta `<prefixo>.fintrack_api`. Confere TLS, identidade SQL e concessões esperadas sem modificar o banco ou mostrar a senha. |

A sonda confirma as validações na sessão testada. Para liberar uma demonstração interativa, ainda confira em homologação autorizada a concorrência entre conexões e o fluxo completo da API, incluindo `UPDATE ... JOIN`, `ON DUPLICATE KEY UPDATE` e a limpeza de sessões em lotes. A suíte MySQL local cobre concorrência no MySQL, e não substitui a verificação no TiDB.

## Privilégios de execução

| Tabela | Privilégios | Motivo |
| --- | --- | --- |
| TblUsuario | SELECT | Login, estado e perfil da conta. |
| TblSessao | SELECT, INSERT, UPDATE, DELETE | Criar, renovar e revogar sessões e remover as expiradas. |
| TblSessaoTokenAnterior | SELECT, INSERT | Consultar e registrar tokens anteriores. A remoção é feita pela FK em cascata. |
| TblConta e TblCategoria | SELECT, INSERT | Consultar e cadastrar contas e categorias. |
| TblLancamento | SELECT, INSERT, UPDATE | Consultar e registrar lançamentos, editar e marcar exclusão lógica. |

O perfil pressupõe `ALLOW_PUBLIC_REGISTRATION=false`. O operador pode preparar usuários fictícios da demonstração separadamente, com autorização. A conta de execução não precisa de DDL, privilégios globais, `GRANT OPTION` ou permissões em outros schemas. O script não redefine senha ou concessões de uma conta que já exista. Se um grant falhar após o `CREATE USER`, revise as concessões existentes com o administrador antes de tentar novamente. [Usuários prefixados e planos](https://docs.pingcap.com/tidbcloud/select-cluster-tier/) · [Gerenciamento de privilégios](https://docs.pingcap.com/tidbcloud/privilege-management/)

## Variáveis de produção

Configure as variáveis no ambiente protegido do futuro host da API. Os valores abaixo descrevem a configuração esperada e não precisam ser registrados em arquivos versionados.

| Variável | Valor esperado |
| --- | --- |
| `NODE_ENV`, `HOST`, `PORT` | `production`, `0.0.0.0` e a porta fornecida pelo host. |
| `DB_PROFILE`, `DB_NAME` | `tidb` e `fintrack`. |
| `DB_HOST`, `DB_PORT` | Hostname oficial `.tidbcloud.com` e porta do painel. |
| `DB_USER`, `DB_PASSWORD` | Usuário prefixado `<prefixo>.fintrack_api` e senha do gerenciador de senhas. |
| `DB_TLS_CA_FILE` | Caminho da CA no host. No Windows, use a CA local indicada acima. No futuro host Linux, use um caminho legível para uma CA ou bundle que inclua a raiz indicada pelo TiDB. |
| `WEB_ORIGIN`, `APP_ORIGIN` | Origens HTTPS exatas, sem caminho ou barra final. |
| `JWT_SECRET` | Segredo aleatório exclusivo, de pelo menos 32 bytes. |
| `COOKIE_SECURE`, `TRUST_PROXY`, `ALLOW_PUBLIC_REGISTRATION` | `true`, `false` até validar os proxies e `false`, respectivamente. |

Preserve o `.env` do Docker para desenvolvimento. O seed de desenvolvimento exige o MySQL local e fica fora das etapas acima.
