ALTER TABLE TblLancamento ADD CONSTRAINT ck_lancamento_valor CHECK (valor > 0);

ALTER TABLE TblLancamento ADD CONSTRAINT ck_lancamento_estrutura
  CHECK ((tipo = 'transferencia' AND destinoId IS NOT NULL AND destinoId <> contaId AND categoriaId IS NULL AND categoriaTipo IS NULL)
     OR (tipo IN ('receita','despesa') AND destinoId IS NULL AND categoriaId IS NOT NULL AND categoriaTipo IS NOT NULL AND categoriaTipo = tipo));
