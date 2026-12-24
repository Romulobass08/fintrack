# Revisão final do FinTrack

## Validação informada pelo proprietário

- Na rodada final, os 17 testes da suíte padrão passaram, o build foi concluído em 2,17 segundos e o teste de integração com MySQL real passou. O cenário de transferências concorrentes preservou o patrimônio e o isolamento entre usuários.
- O contêiner MySQL e a rede temporária da integração foram removidos corretamente. O proprietário também confirmou os dois gráficos do Chart.js no navegador.
- No navegador com MySQL real, o proprietário confirmou login com usuário fictício, execução do seed, cadastro de receita e despesa, edição e exclusão de movimentações e indicadores com os valores esperados.
- A transferência entre contas foi registrada sem alterar o patrimônio total.
- O proprietário informou 16 testes automatizados aprovados antes da correção de carregamento da biblioteca de gráficos anterior. Informou também build aprovado após aquela correção e funcionamento do gráfico de evolução financeira.

## Verificações anteriores desta sessão de desenvolvimento

- O Chrome exibiu os gráficos de evolução financeira e despesas por categoria na instalação local que já estava em execução. Ambos exibiram a alternativa textual recolhida. A observação ocorreu antes de reconstruir o frontend com o refinamento.
- Na revisão visual anterior à migração para Chart.js, o build TypeScript e Vite passou e gerou um bundle local de gráficos. Nove dos 16 testes passaram. Os 7 testes HTTP foram bloqueados por EACCES no loopback. A leitura da configuração do Compose passou. O acesso ao motor Docker ficou bloqueado.
- A revisão do CSS cobre 360, 390 e 768 px com cartões e navegação superior. Em 1024 px, a tabela usa rolagem própria quando necessário. Em 1920 px, a tabela aproveita o espaço do conteúdo e preserva a leitura dos valores e contas. A medição do layout em navegador nessas cinco larguras segue pendente. O Edge em modo headless encontrou restrições de acesso ao iniciar seus processos, e a sessão não conseguiu ativar a janela do Chrome para redimensionar o viewport.

## Integridade financeira

- A transferência é gravada como um único lançamento com origem e destino. As contas são consultadas com bloqueio na mesma transação. A referência única por usuário evita duplicação no reenvio dos mesmos dados. Se a referência já existir com outros dados ou tiver sido excluída, a operação é rejeitada.
- A sequência de commit e rollback é coberta por testes com conexão simulada. A suíte com MySQL local também passou no cenário concorrente testado. O comportamento no TiDB Cloud precisa de homologação própria.
- DECIMAL e SQL calculam saldos e totais. A API mantém valores em texto e o JavaScript usa números apenas para plotagem. As referências de conta e categoria são escopadas ao usuário autenticado no SQL e protegidas por chaves estrangeiras compostas.
- Duas edições válidas do mesmo lançamento aplicam a última gravação. As consultas separadas do painel podem refletir instantes diferentes enquanto há alterações concorrentes.

## Antes da publicação

Consulte o [roteiro de publicação](DEPLOYMENT.md) para os controles de segredos, política de cadastro público, compatibilidade do TiDB, verificação de TLS e limites por cliente atrás dos proxies.

Na sessão inicial de migração para Chart.js, o ambiente bloqueou o download no npm e parte dos testes em loopback. A validação final no ambiente local do proprietário confirmou o build e a renderização dos gráficos.
