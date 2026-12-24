# Fundamentos

O FinTrack responde quanto você tem, quanto entrou e quanto saiu. Uma conta guarda o saldo inicial, e os lançamentos descrevem o fluxo desde então. Em `api/finance-store.ts`, `accounts` soma os eventos da conta e `dashboard` agrupa receitas e despesas por mês.

Exercício. Crie uma conta com R$ 100, registre R$ 32,50 de despesa e R$ 80 de receita. Compare o saldo esperado de R$ 147,50 com o painel.
