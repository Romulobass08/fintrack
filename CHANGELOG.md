# Histórico de alterações

## Próxima versão

- Homologação do TiDB Cloud registrada. Preparação da rotação de senha e do deploy da API no Render Free.

- Roteiro e script de homologação do schema no TiDB Cloud Starter, com verificação TLS e preparação de uma conta exclusiva da API.

- Movimentações ganham cartões nas telas até 800 px. Em telas maiores, os valores permanecem em uma linha e a rolagem horizontal fica na região da tabela.
- O gráfico de despesas por categoria usa legenda compacta quando o espaço do gráfico é reduzido.

- Chart.js substitui a biblioteca anterior e mantém os gráficos, as legendas, os valores em BRL e a alternativa textual. A dependência MIT é instalada pelo npm e servida pelo frontend.

## 0.1.0

- Base de autenticação e TLS reaproveitada do Fullstack Starter, com identidade, portas e persistência próprias.
- Cadastro de contas e categorias, gestão de movimentações, transferências transacionais, filtros e paginação.
- Dashboard responsivo com indicadores em BRL e valores dos gráficos em texto.
- Migrações locais, seed repetível de 10 usuários e 500 movimentações, scripts PowerShell e documentação técnica.
