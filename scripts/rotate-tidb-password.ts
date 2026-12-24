import { createConnection, type Connection, type RowDataPacket } from 'mysql2/promise'
import { z } from 'zod'
import { databaseOptions } from '../api/db-config.js'
import { diagnosticDetails } from '../api/diagnostics.js'

const inputSchema = z.strictObject({
  authorized: z.literal(true),
  host: z.string().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+tidbcloud\.com$/i),
  port: z.number().int().min(1).max(65535),
  admin: z.string().regex(/^[A-Za-z0-9]+\.[A-Za-z0-9_]+$/),
  adminPassword: z.string().min(1),
  apiUser: z.string().regex(/^[A-Za-z0-9]+\.fintrack_api$/),
  newPassword: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/),
})

async function verifyTls(connection: Connection) {
  const [[status]] = await connection.query<RowDataPacket[]>("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
  if (!status?.Value) throw new Error('Sessão TLS não confirmada.')
}

async function main() {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk))
  const input = inputSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  if (!input.success) throw new Error('Parâmetros de rotação inválidos.')
  const data = input.data
  if (data.admin === data.apiUser || data.admin.split('.')[0] !== data.apiUser.split('.')[0]) {
    throw new Error('A conta administrativa precisa ser distinta e da mesma instância.')
  }

  function connect(user: string, password: string) {
    return createConnection({
      ...databaseOptions({
        DB_PROFILE:'tidb', DB_HOST:data.host, DB_PORT:data.port, DB_NAME:'fintrack',
        DB_USER:user, DB_PASSWORD:password,
        DB_TLS_CA_FILE:'C:\\Projetos\\Certificados\\TiDB\\isrgrootx1.pem',
      }),
      connectTimeout:10_000,
    })
  }

  async function verifyNewPassword() {
    let connection: Connection
    try { connection = await connect(data.apiUser,data.newPassword) }
    catch (error) {
      if ((error as {errno?:number}).errno === 1045) return false
      throw error
    }
    try {
      await verifyTls(connection)
      const [[session]] = await connection.query<RowDataPacket[]>('SELECT CURRENT_USER() AS account, DATABASE() AS db')
      if (session.account !== data.apiUser+'@%' || session.db !== 'fintrack') {
        throw new Error('Identidade da conta da API inesperada.')
      }
      return true
    } finally { await connection.end() }
  }

  if (await verifyNewPassword()) {
    console.log('A nova senha já estava ativa e foi confirmada em sessão TLS.')
    return
  }
  const admin = await connect(data.admin,data.adminPassword)
  try {
    await verifyTls(admin)
    const [[server]] = await admin.query<RowDataPacket[]>('SELECT VERSION() AS version, DATABASE() AS db')
    if (!/TiDB/i.test(server.version) || server.db !== 'fintrack') throw new Error('Destino da rotação inesperado.')
    await admin.query("ALTER USER ?@'%' IDENTIFIED BY ? REQUIRE SSL",[data.apiUser,data.newPassword])
  } finally { await admin.end() }

  if (!(await verifyNewPassword())) throw new Error('ALTER USER retornou sucesso, mas a nova senha não foi confirmada.')
  console.log('Senha da conta da API rotacionada e confirmada em nova sessão TLS.')
}

main().catch(error => {
  console.error('Rotação não confirmada. Preserve os novos segredos locais e confira o estado antes de repetir.',
    diagnosticDetails(error))
  process.exitCode = 1
})
