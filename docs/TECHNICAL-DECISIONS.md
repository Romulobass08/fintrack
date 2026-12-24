# Decisões técnicas

- DECIMAL(14,2) preserva valores e totais com duas casas decimais. A API recebe e retorna valores monetários como texto. A interface converte valores para número apenas para posicionar pontos no gráfico.
- Transferências são um registro único. O saldo é calculado a partir dos lançamentos e não há coluna de saldo a sincronizar. A referência de criação é única por usuário para tratar reenvios.
- A exclusão é lógica para que uma referência de transferência excluída não volte a gerar movimentação em um reenvio. Totais e listagens ignoram lançamentos excluídos.
- A categoria tem tipo e proprietário. Chaves estrangeiras compostas protegem as referências mesmo se uma validação da aplicação falhar.
- A paginação usa data e identificador em ordem descendente. A página tem 15 itens. O índice começa com usuário e estado de exclusão.
- Os gráficos usam Chart.js 4.5.1, sob licença MIT, como dependência npm fixada no lockfile. O Vite carrega o módulo pelo próprio frontend ao montar os gráficos. Apenas a plotagem converte valores para números. Os tooltips e a seção expansível usam o valor decimal original formatado em BRL.

## Paginação com mysql2 e TiDB

O `mysql2` envia números JavaScript como `DOUBLE` em `execute()`, mesmo quando o valor é inteiro. No TiDB, parâmetros preparados de `LIMIT` e `OFFSET` desse tipo podem causar `1210/HY000`. A aceitação no MySQL local depende da versão e não comprova a compatibilidade com TiDB. A suíte oficial do TiDB também registra rejeição de parâmetros textuais para `LIMIT`. [Casos de teste do TiDB](https://github.com/pingcap/tidb/blob/master/tests/integrationtest/r/executor/prepared.result) · [Relato de compatibilidade do mysql2 com MySQL](https://github.com/sidorares/node-mysql2/issues/1239)

Ao reutilizar a listagem em outro projeto, valide a página na entrada, derive o deslocamento no servidor e confira que ele é um inteiro seguro e não negativo. Inclua no SQL apenas o limite fixo e o deslocamento calculado. Passe o identificador do usuário e os valores dos filtros por parâmetros em `execute()`. Reuse a mesma condição na contagem, sem limite nem deslocamento, e ordene por um identificador único após o campo principal para desempatar.

Uma regressão deve conferir a correspondência entre marcadores e parâmetros, filtros individuais e combinados, totais e páginas sem duplicatas. Valide também no banco e na versão usados pelo ambiente de destino, em homologação autorizada.
