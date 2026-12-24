const safeCodes = new Set([
  'DB_CA_FILE_UNREADABLE',
  'EACCES', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT',
  'PROTOCOL_CONNECTION_LOST', 'ERR_DLOPEN_FAILED', 'MODULE_NOT_FOUND',
  'ER_ACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR', 'ER_TABLEACCESS_DENIED_ERROR',
  'ER_COLUMNACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'ER_NO_SUCH_TABLE',
  'ER_BAD_FIELD_ERROR', 'ER_NO_DEFAULT_FOR_FIELD', 'ER_BAD_NULL_ERROR',
  'ER_DATA_TOO_LONG', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'ER_PARSE_ERROR',
  'ER_NOT_SUPPORTED_AUTH_MODE', 'ER_DUP_ENTRY', 'ER_OPTION_PREVENTS_STATEMENT',
  'ER_CON_COUNT_ERROR', 'ER_LOCK_WAIT_TIMEOUT', 'ER_LOCK_DEADLOCK',
  'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE', 'PROTOCOL_ERROR',
  'AUTH_SWITCH_PLUGIN_ERROR', 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED',
  'HANDSHAKE_UNKNOWN_ERROR', 'HANDSHAKE_INSECURE_DATA', 'HANDSHAKE_NO_SSL_SUPPORT',
  'HANDSHAKE_SSL_ERROR', 'MYSQL_CLEAR_PASSWORD_NOT_ENABLED',
  'ER_SECURE_TRANSPORT_REQUIRED', 'ER_HOST_NOT_PRIVILEGED', 'ER_HOST_IS_BLOCKED',
  'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
])

export function diagnosticCode(error: unknown) {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error
    if (typeof code === 'string' && safeCodes.has(code)) return code
  }
  return 'ERRO_NAO_CLASSIFICADO'
}

export function diagnosticDetails(error: unknown) {
  const tipo = error instanceof TypeError ? 'TypeError'
    : error instanceof RangeError ? 'RangeError'
    : error instanceof Error ? 'Error'
    : typeof error
  const details: { tipo: string; codigo: string; errno?: number; sqlState?: string; motivo?: string } = {
    tipo, codigo: diagnosticCode(error),
  }
  if (typeof error !== 'object' || error === null) return details

  if ('errno' in error && typeof error.errno === 'number' && Number.isSafeInteger(error.errno)) {
    details.errno = error.errno
  }
  if ('sqlState' in error && typeof error.sqlState === 'string' && /^[A-Z0-9]{5}$/.test(error.sqlState)) {
    details.sqlState = error.sqlState
  }
  // O mysql2 pode trocar o código original pelo código genérico do plugin.
  if (details.codigo === 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED' ||
      (details.codigo === 'AUTH_SWITCH_PLUGIN_ERROR' && error instanceof Error &&
       error.message.includes('Retrieving that key over a connection without TLS'))) {
    details.motivo = 'CHAVE_PUBLICA_REQUER_CANAL_SEGURO_OU_CHAVE_CONFIAVEL'
  }
  return details
}
