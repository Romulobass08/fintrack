CREATE TABLE IF NOT EXISTS TblConta (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuarioId INT UNSIGNED NOT NULL,
  nome VARCHAR(80) NOT NULL,
  tipo ENUM('corrente','poupanca','carteira','investimento') NOT NULL,
  saldoInicial DECIMAL(14,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_conta_usuario_id (usuarioId,id),
  UNIQUE KEY uq_conta_nome (usuarioId,nome),
  FOREIGN KEY (usuarioId) REFERENCES TblUsuario(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS TblCategoria (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuarioId INT UNSIGNED NOT NULL,
  nome VARCHAR(80) NOT NULL,
  tipo ENUM('receita','despesa') NOT NULL,
  UNIQUE KEY uq_categoria_usuario_tipo_id (usuarioId,tipo,id),
  UNIQUE KEY uq_categoria_nome (usuarioId,tipo,nome),
  FOREIGN KEY (usuarioId) REFERENCES TblUsuario(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS TblLancamento (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuarioId INT UNSIGNED NOT NULL,
  contaId INT UNSIGNED NOT NULL,
  destinoId INT UNSIGNED NULL,
  categoriaId INT UNSIGNED NULL,
  categoriaTipo ENUM('receita','despesa') NULL,
  tipo ENUM('receita','despesa','transferencia') NOT NULL,
  descricao VARCHAR(160) NOT NULL,
  valor DECIMAL(14,2) NOT NULL,
  data DATE NOT NULL,
  referencia CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  excluido BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE KEY uq_lancamento_referencia (usuarioId,referencia),
  KEY idx_lancamento_periodo (usuarioId,excluido,data,id),
  FOREIGN KEY (usuarioId,contaId) REFERENCES TblConta(usuarioId,id),
  FOREIGN KEY (usuarioId,destinoId) REFERENCES TblConta(usuarioId,id),
  FOREIGN KEY (usuarioId,categoriaTipo,categoriaId) REFERENCES TblCategoria(usuarioId,tipo,id),
  CHECK (valor > 0),
  CHECK ((tipo = 'transferencia' AND destinoId IS NOT NULL AND destinoId <> contaId AND categoriaId IS NULL AND categoriaTipo IS NULL)
     OR (tipo IN ('receita','despesa') AND destinoId IS NULL AND categoriaId IS NOT NULL AND categoriaTipo IS NOT NULL AND categoriaTipo = tipo))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
