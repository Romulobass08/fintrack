import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import bcrypt from 'bcrypt'
import { createConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'
import { databaseEnv, databaseOptions } from '../api/db-config.js'
import { demoEmail, demoName } from '../api/demo-account.js'
import { accounts, categories, demoEntries } from './seed-data.js'

const requiredGrants = {
  TblUsuario: ['SELECT', 'INSERT'], TblConta: ['INSERT'], TblCategoria: ['INSERT'], TblLancamento: ['INSERT'],
}

async function provision() {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.log(`Plano local: criar ${demoEmail} com 3 contas, 8 categorias e 50 movimentações fictícias. Sem conexão ao banco.`)
    return
  }
  const [confirmation, target, input] = args
  const createOperator = confirmation === '--confirmar-criacao-operador' && input === '--stdin'
  const diagnose = confirmation === '--diagnosticar-permissoes' && input === '--stdin'
  const inspectAccount = confirmation === '--diagnosticar-conta' && input === '--stdin'
  const repair = confirmation === '--confirmar-reparo-demo' && input === '--stdin'
  if ((args.length !== 2 && !(args.length === 3 && input === '--stdin'))
      || (!createOperator && !diagnose && !inspectAccount && !repair && confirmation !== '--confirmar-producao')
      || !target?.endsWith('.tidbcloud.com')) {
    throw new Error('Confirme a operação e informe o hostname oficial do TiDB Cloud.')
  }

  const env = input === '--stdin' ? JSON.parse(readFileSync(0, 'utf8')) : parseEnv(readFileSync('.env.demo-production', 'utf8'))
  const db = databaseEnv.safeParse(env)
  if (env.NODE_ENV !== 'production' || !db.success || db.data.DB_PROFILE !== 'tidb'
      || db.data.DB_NAME !== 'fintrack' || db.data.DB_HOST !== target
      || !((createOperator || repair) ? /^[a-z0-9-]+\.root$/i : /^[a-z0-9-]+\.fintrack_(?:api|demo)$/i).test(db.data.DB_USER)) {
    throw new Error('O destino ou o usuário configurado não corresponde ao FinTrack em produção.')
  }
  const password = env.DEMO_PASSWORD
  if (!createOperator && !diagnose && (!inspectAccount || password !== undefined) &&
      (typeof password !== 'string' || password.length < 16 || Buffer.byteLength(password) > 72
      || password.startsWith('<') || password === env.DB_PASSWORD)) {
    throw new Error('Configure uma senha exclusiva da demonstração, com pelo menos 16 caracteres e até 72 bytes.')
  }

  const connection = await createConnection(databaseOptions(db.data))
  try {
    if (inspectAccount || repair) {
      if (repair) await connection.beginTransaction()
      const lock = repair ? ' FOR UPDATE' : ''
      const [[existing]] = await connection.execute<RowDataPacket[]>(
        'SELECT id, nome, papel, ativo, senhaHash FROM TblUsuario WHERE email = ?' + lock, [demoEmail],
      )
      if (!existing) {
        console.log('Conta demonstrativa ausente. Execute o provisionamento existente antes de validar o login.')
        if (repair) throw new Error()
        return
      }
      const knownDemo = existing.nome === demoName && existing.papel === 'usuario'
      const hashValid = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(existing.senhaHash)
      const matches = typeof password === 'string' && hashValid ? await bcrypt.compare(password, existing.senhaHash) : null
      const [[data]] = await connection.execute<RowDataPacket[]>(`
        SELECT (SELECT COUNT(*) FROM TblConta WHERE usuarioId=?) contas,
          (SELECT COUNT(*) FROM TblCategoria WHERE usuarioId=?) categorias,
          (SELECT COUNT(*) FROM TblLancamento WHERE usuarioId=?) movimentos`,
      [existing.id, existing.id, existing.id])
      console.log(JSON.stringify({
        existe: true, identidadeDemo: knownDemo, ativo: Boolean(existing.ativo), hashValido: hashValid,
        senhaDoCofreConfere: matches, contas: Number(data.contas), categorias: Number(data.categorias),
        movimentos: Number(data.movimentos),
      }))
      if (repair) {
        if (!knownDemo || !Number(data.contas) || !Number(data.categorias) || !Number(data.movimentos)) throw new Error()
        if (!matches || !existing.ativo) {
          const hash = matches ? existing.senhaHash : await bcrypt.hash(password, 12)
          await connection.execute('UPDATE TblUsuario SET senhaHash=?, ativo=TRUE WHERE id=? AND email=?', [hash, existing.id, demoEmail])
          await connection.execute(
            'UPDATE TblSessao SET revogadaEm=CURRENT_TIMESTAMP WHERE usuarioId=? AND revogadaEm IS NULL', [existing.id],
          )
        }
        await connection.commit()
        console.log('Conta demonstrativa conferida no banco. Valide o login pela aplicação publicada.')
      }
      return
    }
    if (createOperator) {
      const operator = `${db.data.DB_USER.split('.')[0]}.fintrack_demo`
      if (typeof env.OPERATOR_PASSWORD !== 'string' || !/^[a-f0-9]{64}$/.test(env.OPERATOR_PASSWORD)) {
        throw new Error('Senha do operador inválida.')
      }
      // A conta existente causa erro antes de qualquer GRANT ou troca de senha.
      await connection.query("CREATE USER ?@'%' IDENTIFIED BY ? REQUIRE SSL", [operator, env.OPERATOR_PASSWORD])
      try {
        for (const [table, privileges] of Object.entries(requiredGrants)) {
          await connection.query(`GRANT ${privileges.join(', ')} ON fintrack.${table} TO ?@'%'`, [operator])
        }
      } catch {
        console.error('Operador criado com concessões incompletas. Revise os GRANTs antes de tentar novamente.')
        process.exitCode = 1
        return
      }
      console.log('Operador restrito criado. Execute o provisionamento em uma etapa separada.')
      return
    }
    {
      const [rows] = await connection.query<RowDataPacket[]>('SHOW GRANTS')
      const grants = new Map<string, string[]>()
      for (const row of rows) {
        const match = /^GRANT (.+?) ON (.+?) TO /i.exec(String(Object.values(row)[0]))
        if (match) grants.set(match[2].replaceAll('`', '').toLowerCase(), match[1].toUpperCase().split(/,\s*/))
      }
      const missing = Object.entries(requiredGrants).flatMap(([table, privileges]) => privileges
        .filter(privilege => !grants.get('fintrack.' + table.toLowerCase())?.includes(privilege))
        .map(privilege => `${privilege} em fintrack.${table}`))
      if (missing.length) {
        console.error('Concessões diretas ausentes: ' + missing.join(', '))
        process.exitCode = 1
        return
      }
    }
    if (diagnose) {
      console.log('Concessões diretas para o seed verificadas.')
      return
    }
    const hash = await bcrypt.hash(password, 12)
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
