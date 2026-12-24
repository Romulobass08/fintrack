# Desempenho e Chart.js

O painel agrupa valores por usuário e período no SQL. A listagem usa 15 itens por página em ordem de data e id. O índice da migração 003 começa por usuário e estado de exclusão.

Chart.js transforma séries de dados em gráficos sobre um canvas. Foi escolhido pela licença MIT e pelo suporte a gráficos mistos e de rosca. O npm instala a dependência e o Vite empacota o módulo.

Em `web/src/dashboard.tsx`, a evolução define o tipo de cada série como barra ou linha. A rosca usa os nomes das categorias como rótulos. O canvas fica num contêiner com altura definida, e a largura acompanha o cartão. O efeito React cria o gráfico depois da montagem e chama `destroy()` quando a série muda ou o componente sai da tela. Esquecer essa limpeza pode deixar o canvas em uso ao tentar desenhar novamente.

Os valores permanecem em texto na API e só se tornam números para plotagem. Os tooltips e o resumo usam o valor decimal original. Se a renderização falhar, o painel abre a alternativa em texto. [Gráficos responsivos em Chart.js](https://www.chartjs.org/docs/latest/configuration/responsive.html)

Exercício. Compare as séries de dois meses com a listagem filtrada e confira EXPLAIN no MySQL local.
