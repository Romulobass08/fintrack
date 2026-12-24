# Arquitetura do FinTrack

```mermaid
flowchart LR
  UI["React e AuthContext"] --> API["API Express"]
  API --> AUTH["Sessões e permissões"]
  API --> FIN["Consultas financeiras"]
  AUTH --> DB["MySQL via TLS"]
  FIN --> DB
```

O AuthContext armazena o JWT em memória e restaura a sessão por cookie HttpOnly. As rotas de `api/finance-routes.ts` obtêm o usuário pela sessão e validam os dados com `api/finance-input.ts`. As consultas parametrizadas de `api/finance-store.ts` escopam dados por usuário. Chaves estrangeiras compostas vinculam conta, destino e categoria ao mesmo usuário do lançamento.

O MySQL calcula o saldo inicial mais o fluxo de cada conta. Transferências são uma linha com origem e destino. As duas pontas entram com sinais opostos na consulta de saldo, sem impacto no saldo total nem nas receitas ou despesas mensais. Na criação e edição, a API trava as contas de origem e destino na transação, grava o lançamento e confirma ou desfaz a operação.

A interface separa visão geral, movimentações filtráveis e cadastros. `web/src/finance.tsx` concentra a consulta autenticada, a formatação BRL e os controles reutilizados.

As datas financeiras usam DATE e representam dias de calendário. Datas da sessão são definidas pelo relógio do banco. O cliente MySQL interpreta horários em UTC.
