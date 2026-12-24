# Banco de dados e precisão monetária

DECIMAL(14,2) representa valores com centavos. A API aceita `"0.10"` como texto. O MySQL calcula os totais e `currency` formata o resultado separando as casas decimais.

Em `financeStore.transfer`, uma conexão inicia a transação e SELECT FOR UPDATE bloqueia as contas. O lançamento tem origem e destino na mesma linha. COMMIT confirma e ROLLBACK desfaz alterações em caso de falha. O finally devolve a conexão ao pool.

Exercício. A origem tem R$ 100 e o destino R$ 20. Transfira R$ 0,10 e confira R$ 99,90 e R$ 20,10. A soma permanece R$ 120,00.
