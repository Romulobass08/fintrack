CREATE TABLE IF NOT EXISTS TblSessaoTokenAnterior (
  sessaoId CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tokenHash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (sessaoId, tokenHash),
  CONSTRAINT fk_token_anterior_sessao FOREIGN KEY (sessaoId) REFERENCES TblSessao(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
