import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createConnection, type Connection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'
import { z } from 'zod'
import { databaseOptions } from '../api/db-config.js'
import { diagnosticDetails } from '../api/diagnostics.js'

const schema = 'fintrack'
const tableGrants = {
  TblUsuario: ['SELECT'],
  TblSessao: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  TblSessaoTokenAnterior: ['SELECT', 'INSERT'],
  TblConta: ['SELECT', 'INSERT'],
  TblCategoria: ['SELECT', 'INSERT'],
  TblLancamento: ['SELECT', 'INSERT', 'UPDATE'],
} as const
const inputSchema = z.strictObject({
  etapa: z.enum(['Conferir','ConferirCheck','AtivarCheck','Migrar','DiagnosticarEstrutura','CorrigirChecks','Validar','CriarUsuarioApi','ConferirUsuarioApi']),
  host: z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+tidbcloud\.com$/i),
  port: z.number().int().min(1).max(65535),
  ca: z.literal('C:\\Projetos\\Certificados\\TiDB\\isrgrootx1.pem'),
  user: z.string().regex(/^[A-Za-z0-9]+\.[A-Za-z0-9_]+$/),
  password: z.string().min(1),
  apiPassword: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/).optional(),
  authorized: z.boolean(),
  globalAuthorized: z.boolean().default(false),
})
type Input = z.infer<typeof inputSchema>
class HomologationError extends Error {}
function requireCondition(value: unknown, message: string): asserts value {
  if (!value) throw new HomologationError(message)
}

async function checkSession(connection: Connection, allowDisabledCheck = false) {
  const [[target]] = await connection.query<RowDataPacket[]>(`
    SELECT DATABASE() AS schemaName, VERSION() AS version, @@SESSION.foreign_key_checks AS fk,
      @@SESSION.tidb_txn_mode AS txn, @@GLOBAL.tidb_enable_check_constraint AS checks`)
  const [[cipher]] = await connection.query<RowDataPacket[]>("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
  requireCondition(target?.schemaName === schema && /TiDB/i.test(target.version), 'Destino diferente do schema fintrack no TiDB.')
  requireCondition(cipher?.Value, 'A sessão não confirmou TLS pelo indicador Ssl_cipher.')
  requireCondition(Number(target.fk) === 1, 'O TiDB está com foreign_key_checks desativado.')
  requireCondition(target.txn === 'pessimistic', 'A sessão do TiDB precisa iniciar em modo pessimista.')
  const checks = Number(target.checks)
  requireCondition(checks === 0 || checks === 1, 'O TiDB retornou um valor inesperado para a variável de CHECK.')
  requireCondition(allowDisabledCheck || checks === 1, 'CHECK está desabilitado no TiDB. Obtenha autorização para revisar a configuração global da instância.')
  console.log('Sessão validada: TLS, schema fintrack, FKs e modo pessimista. CHECK global: ' + (checks ? 'ON' : 'OFF') + '.')
  return checks === 1
}

async function showCheckInventory(connection: Connection) {
  const [rows] = await connection.query<RowDataPacket[]>(`
    SELECT CONSTRAINT_SCHEMA AS schemaName, COUNT(*) AS total
    FROM information_schema.TIDB_CHECK_CONSTRAINTS
    GROUP BY CONSTRAINT_SCHEMA ORDER BY CONSTRAINT_SCHEMA`)
  console.log('CHECKs visíveis à conta, por schema:')
  for (const row of rows) console.log(String(row.schemaName) + ': ' + Number(row.total))
  if (!rows.length) console.log('Nenhum CHECK visível nos metadados para esta conta.')
}

function connect(input: Input) {
  return createConnection({
    ...databaseOptions({
      DB_PROFILE:'tidb', DB_HOST:input.host, DB_PORT:input.port, DB_NAME:schema,
      DB_USER:input.user, DB_PASSWORD:input.password, DB_TLS_CA_FILE:input.ca,
    }),
    connectTimeout: 10_000,
  })
}

async function migrate(connection: Connection) {
  for (const file of ['001_autenticacao.sql', '002_tokens_anteriores.sql', '003_financas.sql']) {
    const sql = await readFile(new URL('../database/migrations/' + file, import.meta.url), 'utf8')
    const statements = sql.split(';').map(part => part.trim()).filter(Boolean)
    requireCondition(statements.length && statements.every(statement => /^CREATE TABLE IF NOT EXISTS Tbl\w+\s*\(/.test(statement)),
      'A migração contém uma operação fora do conjunto de DDL autorizado pelo script.')
    console.log('Aplicando ' + file)
    for (const statement of statements) await connection.query(statement)
  }
}

async function readFinancialChecks(connection: Connection) {
  const [[table]] = await connection.query<RowDataPacket[]>('SHOW CREATE TABLE TblLancamento')
  const [checks] = await connection.execute<(RowDataPacket & {name:string; clause:string})[]>(`
    SELECT CONSTRAINT_NAME AS name, CHECK_CLAUSE AS clause
    FROM information_schema.TIDB_CHECK_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA=? AND TABLE_NAME='TblLancamento' ORDER BY CONSTRAINT_NAME`, [schema])
  return {ddl:String(table['Create Table']),checks}
}

async function diagnoseStructure(connection: Connection) {
  const [tables] = await connection.execute<RowDataPacket[]>(`
    SELECT TABLE_NAME AS tabela FROM information_schema.TABLES
    WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME`, [schema])
  console.table(Object.keys(tableGrants).map(tabela => ({ tabela, existente:tables.some(row=>row.tabela===tabela) })))
  if (!tables.some(row=>row.tabela==='TblLancamento')) return

  const {ddl,checks} = await readFinancialChecks(connection)
  console.log('SHOW CREATE TABLE TblLancamento:\n' + ddl)
  console.log('INFORMATION_SCHEMA.TIDB_CHECK_CONSTRAINTS:')
  console.table(checks.map(({name,clause})=>({nome:name,expressao:clause})))
  const [generic] = await connection.execute<RowDataPacket[]>(`
    SELECT CONSTRAINT_NAME AS nome, CONSTRAINT_TYPE AS tipo FROM information_schema.TABLE_CONSTRAINTS
    WHERE TABLE_SCHEMA=? AND TABLE_NAME='TblLancamento' ORDER BY CONSTRAINT_NAME`, [schema])
  console.log('INFORMATION_SCHEMA.TABLE_CONSTRAINTS, para comparação:')
  console.table(generic)
}

function requireFinancialChecks(ddl: string, checks: readonly unknown[]) {
  requireCondition(checks.length === 2 && (ddl.match(/\bCHECK\s*\(/gi) ?? []).length === 2 && !/\bNOT\s+ENFORCED\b/i.test(ddl),
    'Os dois CHECKs financeiros ativos não foram confirmados. Execute DiagnosticarEstrutura antes de corrigir.')
}

// Compara somente as expressões conhecidas, preservando agrupamentos internos e literais.
function checkSignature(clause: string) {
  const tokens = clause.match(/'(?:[^']|'')*'|`[^`]*`|<>|\w+|[^\s]/g) ?? []
  while (tokens[0] === '(' && tokens.at(-1) === ')') {
    let depth = 0
    const end = tokens.findIndex(token => {
      if (token === '(') depth++
      if (token === ')') depth--
      return depth === 0
    })
    if (end !== tokens.length-1) break
    tokens.pop()
    tokens.shift()
  }
  return tokens.map(token => token.startsWith("'") ? token : token.replaceAll('`','').toLowerCase()).join(' ')
}

async function repairChecks(connection: Connection) {
  await checkStructure(connection, false)
  const {ddl,checks} = await readFinancialChecks(connection)
  requireCondition((ddl.match(/\bCHECK\s*\(/gi) ?? []).length === checks.length,
    'SHOW CREATE TABLE e TIDB_CHECK_CONSTRAINTS divergem. Nenhuma correção aplicada.')
  requireCondition(!/\bNOT\s+ENFORCED\b/i.test(ddl),
    'Há restrição desabilitada. Revise o DDL antes de qualquer correção.')
  const sql = await readFile(new URL('../database/corrections/004_checks_financas.sql', import.meta.url), 'utf8')
  const definitions = sql.split(';').map(part=>part.trim()).filter(Boolean).map(statement => {
    const parts = /^ALTER TABLE TblLancamento ADD CONSTRAINT (ck_lancamento_(?:valor|estrutura))\s+CHECK\s+\(([\s\S]+)\)$/.exec(statement)
    requireCondition(parts,'Operação fora do conjunto de DDL permitido para a correção 004.')
    return {statement, name:parts[1], expression:parts[2]}
  })
  requireCondition(definitions.length === 2 && new Set(definitions.map(definition=>definition.name)).size === 2,
    'A correção 004 deve conter exatamente as duas definições previstas.')
  const covered = new Set<string>()
  for (const check of checks) {
    const match = definitions.find(definition=>checkSignature(check.clause) === checkSignature(definition.expression))
    requireCondition(match && !covered.has(match.name),
      'Existe um CHECK diferente ou duplicado. Revise o diagnóstico antes de alterar a tabela.')
    covered.add(match.name)
  }
  const pending = definitions.filter(definition=>!covered.has(definition.name))
  for (const {name,expression} of pending) {
    const [invalid] = await connection.query<RowDataPacket[]>(`
      SELECT 1 FROM TblLancamento WHERE NOT (${expression}) LIMIT 1`)
    requireCondition(!invalid.length,'Existem registros incompatíveis com ' + name + '. Nenhum CHECK foi adicionado.')
  }
  for (const {statement,name} of pending) {
    await connection.query(statement)
    console.log('CHECK adicionado: ' + name)
  }
  const verified = await readFinancialChecks(connection)
  requireFinancialChecks(verified.ddl,verified.checks)
  if (!pending.length) console.log('Os dois CHECKs já existem. Nenhum DDL executado.')
}

async function checkStructure(connection: Connection, verifyChecks = true) {
  const [indexes] = await connection.execute<RowDataPacket[]>(`
    SELECT TABLE_NAME AS tbl, INDEX_NAME AS idx, COLUMN_NAME AS col, NON_UNIQUE AS nonUnique
    FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`, [schema])
  const expected = [
    ['TblUsuario', 'uq_usuario_email', 'email', 0],
    ['TblSessao', 'idx_sessao_expiracao', 'expiraEm', 1],
    ['TblSessaoTokenAnterior', 'PRIMARY', 'sessaoId,tokenHash', 0],
    ['TblConta', 'uq_conta_usuario_id', 'usuarioId,id', 0],
    ['TblConta', 'uq_conta_nome', 'usuarioId,nome', 0],
    ['TblCategoria', 'uq_categoria_usuario_tipo_id', 'usuarioId,tipo,id', 0],
    ['TblCategoria', 'uq_categoria_nome', 'usuarioId,tipo,nome', 0],
    ['TblLancamento', 'uq_lancamento_referencia', 'usuarioId,referencia', 0],
    ['TblLancamento', 'idx_lancamento_periodo', 'usuarioId,excluido,data,id', 1],
  ] as const
  for (const [tbl, idx, columns, nonUnique] of expected) {
    const parts = indexes.filter(row => row.tbl === tbl && row.idx === idx)
    requireCondition(parts.map(row => row.col).join(',') === columns && parts.every(row => Number(row.nonUnique) === nonUnique),
      'Índice incompatível: ' + tbl + '.' + idx)
  }
  const [money] = await connection.execute<RowDataPacket[]>(`
    SELECT DATA_TYPE AS type, NUMERIC_PRECISION AS digits, NUMERIC_SCALE AS scale
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND
      ((TABLE_NAME='TblConta' AND COLUMN_NAME='saldoInicial') OR (TABLE_NAME='TblLancamento' AND COLUMN_NAME='valor'))`, [schema])
  requireCondition(money.length === 2 && money.every(row => row.type === 'decimal' && Number(row.digits) === 14 && Number(row.scale) === 2),
    'As duas colunas monetárias devem ser DECIMAL(14,2).')
  const [keyParts] = await connection.execute<RowDataPacket[]>(`
    SELECT TABLE_NAME AS tbl, CONSTRAINT_NAME AS name, COLUMN_NAME AS col, REFERENCED_TABLE_NAME AS target,
      REFERENCED_COLUMN_NAME AS targetCol
    FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_SCHEMA=?
    ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`, [schema,schema])
  const keys = new Map<string,string[]>()
  for (const part of keyParts) {
    const name = part.tbl + '.' + part.name
    const columns = keys.get(name) ?? []
    columns.push(part.tbl + '.' + part.col + '->' + part.target + '.' + part.targetCol)
    keys.set(name,columns)
  }
  const relations = new Set([...keys.values()].map(parts=>parts.join(',')))
  for (const expectedKey of [
    'TblSessao.usuarioId->TblUsuario.id', 'TblSessaoTokenAnterior.sessaoId->TblSessao.id',
    'TblConta.usuarioId->TblUsuario.id','TblCategoria.usuarioId->TblUsuario.id',
    'TblLancamento.usuarioId->TblConta.usuarioId,TblLancamento.contaId->TblConta.id',
    'TblLancamento.usuarioId->TblConta.usuarioId,TblLancamento.destinoId->TblConta.id',
    'TblLancamento.usuarioId->TblCategoria.usuarioId,TblLancamento.categoriaTipo->TblCategoria.tipo,TblLancamento.categoriaId->TblCategoria.id',
  ]) requireCondition(relations.has(expectedKey), 'Chave estrangeira ausente ou divergente: ' + expectedKey)
  if (verifyChecks) {
    const {ddl,checks} = await readFinancialChecks(connection)
    requireFinancialChecks(ddl,checks)
    console.log('Os dois CHECKs financeiros constam nos metadados do TiDB.')
  }
  console.log('Estrutura validada: índices, chaves estrangeiras e colunas DECIMAL.')
}

async function rejectsWith(action: () => Promise<unknown>, errno: number, message: string) {
  try { await action() } catch (error) {
    if ((error as {errno?: number}).errno === errno) return
    throw error
  }
  throw new HomologationError(message)
}

async function probeConstraints(connection: Connection) {
  const emails = [randomUUID(),randomUUID()].map(id => 'tidb-check-' + id + '@example.test')
  await connection.beginTransaction()
  try {
    const users = []
    for (const email of emails) {
      const [row] = await connection.execute<ResultSetHeader>(
        "INSERT INTO TblUsuario (nome,email,senhaHash,ativo) VALUES ('Sonda de homologação',?,?,FALSE)",
        [email, randomBytes(30).toString('hex')],
      )
      users.push(row.insertId)
    }
    const [owner, other] = users
    await rejectsWith(() => connection.execute(
      "INSERT INTO TblUsuario (nome,email,senhaHash,ativo) VALUES ('Sonda de unicidade',?,?,FALSE)",
      [emails[0],randomBytes(30).toString('hex')],
    ),1062,'O índice de e-mail aceitou uma duplicata.')
    async function account(user: number, name: string) {
      const [row] = await connection.execute<ResultSetHeader>(
        "INSERT INTO TblConta (usuarioId,nome,tipo,saldoInicial) VALUES (?,?,'corrente',?)",
        [user, name, '10.01'],
      )
      return row.insertId
    }
    const source = await account(owner,'Origem')
    const target = await account(owner,'Destino')
    const foreign = await account(other,'Conta alheia')
    const [locked] = await connection.execute<RowDataPacket[]>(
      'SELECT id FROM TblConta WHERE usuarioId=? AND id IN (?,?) ORDER BY id FOR UPDATE',[owner,source,target])
    requireCondition(locked.length === 2, 'SELECT FOR UPDATE não retornou as duas contas do proprietário.')

    const transfer = (destination: number, amount: string, key: string) => connection.execute(
      "INSERT INTO TblLancamento (usuarioId,contaId,destinoId,tipo,descricao,valor,data,referencia) VALUES (?,?,?,'transferencia','Homologação',?,CURRENT_DATE,?)",
      [owner,source,destination,amount,key],
    )
    await rejectsWith(() => transfer(target,'-0.10',randomUUID()),3819,'O CHECK aceitou valor negativo.')
    await rejectsWith(() => transfer(source,'0.10',randomUUID()),3819,'O CHECK aceitou origem e destino iguais.')
    await rejectsWith(() => connection.execute(
      "INSERT INTO TblLancamento (usuarioId,contaId,tipo,descricao,valor,data) VALUES (?,?,'receita','Homologação',0.10,CURRENT_DATE)",
      [owner,source],
    ),3819,'O CHECK aceitou uma receita sem categoria.')
    await rejectsWith(() => transfer(foreign,'0.10',randomUUID()),1452,'A FK aceitou conta de outro proprietário.')
    const reference = randomUUID()
    await transfer(target,'0.10',reference)
    await rejectsWith(() => transfer(target,'0.10',reference),1062,'A referência duplicada foi aceita.')
    await transfer(target,'0.20',randomUUID())
    const [[total]] = await connection.execute<RowDataPacket[]>(
      'SELECT SUM(valor) AS total FROM TblLancamento WHERE usuarioId=?', [owner],
    )
    requireCondition(total.total === '0.30', 'A soma decimal não retornou 0.30 como texto.')

    const session = randomUUID()
    const hash = randomBytes(32).toString('hex')
    await connection.execute('INSERT INTO TblSessao (id,usuarioId,tokenHash,expiraEm) VALUES (?,?,?,CURRENT_TIMESTAMP)',[session,owner,hash])
    await connection.execute('INSERT INTO TblSessaoTokenAnterior (sessaoId,tokenHash) VALUES (?,?)',[session,hash])
    await connection.execute('DELETE FROM TblSessao WHERE id=? ORDER BY expiraEm LIMIT 1',[session])
    const [history] = await connection.execute<RowDataPacket[]>('SELECT 1 FROM TblSessaoTokenAnterior WHERE sessaoId=?',[session])
    requireCondition(history.length === 0, 'A exclusão da sessão não removeu o histórico por cascata.')
  } finally {
    await connection.rollback()
  }
  const [remaining] = await connection.execute<RowDataPacket[]>('SELECT id FROM TblUsuario WHERE email IN (?,?)',emails)
  requireCondition(remaining.length === 0, 'Ainda existem registros da sonda após o rollback.')
  console.log('Sondas aprovadas: rejeições, DECIMAL exato, bloqueio de linha, cascata e rollback.')
}

async function createApiUser(connection: Connection, input: Input) {
  requireCondition(input.apiPassword, 'Forneça a senha da conta de execução pelo prompt local.')
  const apiUser = input.user.split('.')[0] + '.fintrack_api'
  const [[mode]] = await connection.query<RowDataPacket[]>('SELECT @@SESSION.sql_mode AS mode')
  const sqlModes = String(mode.mode).split(',')
  requireCondition(!sqlModes.includes('NO_BACKSLASH_ESCAPES') && sqlModes.includes('NO_AUTO_CREATE_USER'),
    'Modo SQL incompatível com o provisionamento seguro da conta.')
  await connection.query("CREATE USER ?@'%' IDENTIFIED BY ? REQUIRE SSL", [apiUser,input.apiPassword])
  try {
    for (const [table, privileges] of Object.entries(tableGrants)) {
      await connection.query(`GRANT ${privileges.join(', ')} ON fintrack.${table} TO ?@'%'`, [apiUser])
    }
  } catch (error) {
    console.error('Conta criada, mas concessões incompletas. Revise a conta antes de qualquer nova tentativa.')
    throw error
  }
  console.log('Conta exclusiva criada com privilégios por tabela. Execute ConferirUsuarioApi.')
}

async function checkApiGrants(connection: Connection, apiUser: string) {
  const [[account]] = await connection.query<RowDataPacket[]>('SELECT CURRENT_USER() AS account')
  requireCondition(account?.account === apiUser+'@%', 'A identidade SQL não corresponde à conta exclusiva.')
  const [rows] = await connection.query<RowDataPacket[]>('SHOW GRANTS')
  const grants = new Map<string,string[]>()
  for (const row of rows) {
    const grant = String(Object.values(row)[0])
    const parsed = /^GRANT (.+?) ON (.+?) TO /i.exec(grant)
    requireCondition(parsed && !/WITH GRANT OPTION/i.test(grant), 'Foi encontrado grant ou papel fora do perfil permitido.')
    const [,privileges,scope] = parsed
    const target = scope.replaceAll('`','').toLowerCase()
    if (target === '*.*' && privileges.toUpperCase() === 'USAGE') continue
    requireCondition(!grants.has(target), 'Grant duplicado para a mesma tabela.')
    grants.set(target,privileges.split(',').map(value=>value.trim().toUpperCase()).sort())
  }
  requireCondition(grants.size === Object.keys(tableGrants).length, 'Quantidade incorreta de concessões por tabela.')
  for (const [table, privileges] of Object.entries(tableGrants)) {
    requireCondition(grants.get('fintrack.'+table.toLowerCase())?.join(',') === [...privileges].sort().join(','),
      'Privilégios diferentes do perfil esperado para ' + table + '.')
  }
  console.log('Identidade e privilégios mínimos da conta da API verificados.')
}

async function main() {
  const parts: Buffer[] = []
  for await (const chunk of process.stdin) parts.push(Buffer.from(chunk))
  const input = inputSchema.safeParse(JSON.parse(Buffer.concat(parts).toString('utf8')))
  requireCondition(input.success, 'Parâmetros inválidos. Execute o script PowerShell com um usuário prefixado.')
  const data = input.data
  requireCondition(!['Migrar','CorrigirChecks','Validar','CriarUsuarioApi'].includes(data.etapa) || data.authorized,
    'Etapa de escrita sem confirmação explícita.')
  requireCondition(data.etapa !== 'AtivarCheck' || data.globalAuthorized,
    'Ativação global sem confirmação explícita.')
  requireCondition(data.user.endsWith('.fintrack_api') === (data.etapa === 'ConferirUsuarioApi'),
    'Use a conta exclusiva da API apenas para ConferirUsuarioApi.')
  const connection = await connect(data)
  try {
    const checks = await checkSession(connection, data.etapa === 'ConferirCheck' || data.etapa === 'AtivarCheck')
    if (data.etapa === 'ConferirCheck') await showCheckInventory(connection)
    if (data.etapa === 'AtivarCheck') {
      if (checks) {
        console.log('CHECK já está habilitado. Nenhuma alteração foi aplicada.')
        return
      }
      try {
        await connection.query('SET GLOBAL tidb_enable_check_constraint = ON')
      } catch (error) {
        console.error('O TiDB recusou ou não confirmou a alteração global. Confira a permissão com a PingCAP antes de repetir.')
        throw error
      }
      console.log('SET GLOBAL aceito. Verificando o valor em uma nova sessão TLS.')
      const verification = await connect(data)
      try {
        await checkSession(verification)
      } finally { await verification.end() }
      console.log('CHECK global confirmado. Execute Validar após instalar as migrações para testar as rejeições.')
    }
    if (data.etapa === 'Migrar') await migrate(connection)
    if (data.etapa === 'DiagnosticarEstrutura') await diagnoseStructure(connection)
    if (data.etapa === 'CorrigirChecks') await repairChecks(connection)
    if (['Migrar','Validar','CriarUsuarioApi'].includes(data.etapa)) await checkStructure(connection)
    if (data.etapa === 'Validar') await probeConstraints(connection)
    if (data.etapa === 'CriarUsuarioApi') await createApiUser(connection,data)
    if (data.etapa === 'ConferirUsuarioApi') await checkApiGrants(connection,data.user)
  } finally { await connection.end() }
}

main().catch(error => {
  if (error instanceof HomologationError) console.error(error.message)
  else console.error('Homologação interrompida.',diagnosticDetails(error))
  process.exitCode = 1
})
