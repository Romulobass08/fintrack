# Decisões técnicas

- DECIMAL(14,2) preserva valores e totais com duas casas decimais. A API recebe e retorna valores monetários como texto. A interface converte valores para número apenas para posicionar pontos no gráfico.
- Transferências são um registro único. O saldo é calculado a partir dos lançamentos e não há coluna de saldo a sincronizar. A referência de criação é única por usuário para tratar reenvios.
- A exclusão é lógica para que uma referência de transferência excluída não volte a gerar movimentação em um reenvio. Totais e listagens ignoram lançamentos excluídos.
- A categoria tem tipo e proprietário. Chaves estrangeiras compostas protegem as referências mesmo se uma validação da aplicação falhar.
- A paginação usa data e identificador em ordem descendente. A página tem 15 itens. O índice começa com usuário e estado de exclusão.
- Os gráficos usam Chart.js 4.5.1, sob licença MIT, como dependência npm fixada no lockfile. O Vite carrega o módulo pelo próprio frontend ao montar os gráficos. Apenas a plotagem converte valores para números. Os tooltips e a seção expansível usam o valor decimal original formatado em BRL.
