import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import bcrypt from 'bcrypt'
import { createConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'
import { databaseEnv, databaseOptions } from '../api/db-config.js'
import { demoEmail, demoName } from '../api/demo-account.js'
import { accounts, categories, demoEntries } from './seed-data.js'

async function provision() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.log(`Plano local: criar ${demoEmail} com 3 contas, 8 categorias e 50 movimentações fictícias. Sem conexão ao banco.`)
    return
  }
  const [confirmation, target] = args
  if (args.length !== 2 || confirmation !== '--confirmar-producao' || !target?.endsWith('.tidbcloud.com')) {
    throw new Error('Confirme a operação e informe o hostname oficial do TiDB Cloud.')
  }

  const env = parseEnv(readFileSync('.env.demo-production', 'utf8'))
  const db = databaseEnv.safeParse(env)
  if (env.NODE_ENV !== 'production' || !db.success || db.data.DB_PROFILE !== 'tidb'
      || db.data.DB_NAME !== 'fintrack' || db.data.DB_HOST !== target
      || !/^[a-z0-9-]+\.fintrack_(?:api|demo)$/i.test(db.data.DB_USER)) {
    throw new Error('O destino ou o usuário configurado não corresponde ao FinTrack em produção.')
  }
  const password = env.DEMO_PASSWORD
  if (!password || password.length < 16 || Buffer.byteLength(password) > 72
      || password.startsWith('<') || password === env.DB_PASSWORD) {
    throw new Error('Configure uma senha exclusiva da demonstração, com pelo menos 16 caracteres e até 72 bytes.')
  }

  const hash = await bcrypt.hash(password, 12)
  const connection = await createConnection(databaseOptions(db.data))
  try {
    await connection.beginTransaction()
    const [[existing]] = await connection.execute<RowDataPacket[]>(
      'SELECT nome, papel, ativo, senhaHash FROM TblUsuario WHERE email = ?', [demoEmail],
    )
    if (existing) {
      if (existing.nome !== demoName || existing.papel !== 'usuario' || !existing.ativo
          || !(await bcrypt.compare(password, existing.senhaHash))) {
        throw new Error('O e-mail reservado já existe com outra configuração. Nenhum dado foi alterado.')
      }
      await connection.rollback()
      console.log('Conta de demonstração já provisionada. Dados preservados.')
      return
    }

    const [user] = await connection.execute<ResultSetHeader>(
      "INSERT INTO TblUsuario (nome,email,senhaHash,papel) VALUES (?,?,?,'usuario')", [demoName, demoEmail, hash],
    )
    const owner = user.insertId
    const accountIds: number[] = []
    for (const { nome, tipo, saldo } of accounts) {
      const [account] = await connection.execute<ResultSetHeader>(
        'INSERT INTO TblConta (usuarioId,nome,tipo,saldoInicial) VALUES (?,?,?,?)', [owner, nome, tipo, saldo],
      )
      accountIds.push(account.insertId)
    }
    const categoryIds: number[] = []
    for (const { nome, tipo } of categories) {
      const [category] = await connection.execute<ResultSetHeader>(
        'INSERT INTO TblCategoria (usuarioId,nome,tipo) VALUES (?,?,?)', [owner, nome, tipo],
      )
      categoryIds.push(category.insertId)
    }
    for (const entry of demoEntries(0)) {
      if (entry.transfer) {
        await connection.execute(`
          INSERT INTO TblLancamento (usuarioId,contaId,destinoId,tipo,descricao,valor,data,referencia)
          VALUES (?,?,?,'transferencia',?,?,?,?)`,
        [owner, accountIds[0], accountIds[1], 'Aporte na reserva', entry.valor, entry.data, entry.referencia])
      } else {
        const category = categories[entry.category]
        await connection.execute(`
          INSERT INTO TblLancamento (usuarioId,contaId,categoriaId,categoriaTipo,tipo,descricao,valor,data,referencia)
          VALUES (?,?,?,?,?,?,?,?,?)`,
        [owner, accountIds[entry.account], categoryIds[entry.category], category.tipo, category.tipo,
          category.nome, entry.valor, entry.data, entry.referencia])
      }
    }
    await connection.commit()
    console.log('Conta de demonstração provisionada. Confira o checklist de produção.')
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    await connection.end()
  }
}

provision().catch(() => {
  console.error('Falha no provisionamento. Confira os argumentos, o arquivo .env.demo-production, a conexão TLS e a conta reservada.')
  process.exitCode = 1
})
