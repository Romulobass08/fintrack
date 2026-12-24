import bcrypt from 'bcrypt'
import { createConnection, type RowDataPacket } from 'mysql2/promise'
import { diagnosticDetails } from '../api/diagnostics.js'
import { localDatabase } from './local-db.js'
import { accounts, categories, demoEntries, demoUsers } from './seed-data.js'

async function seed() {
  const connection = await createConnection(localDatabase())
  try {
    await connection.query('SELECT id FROM TblLancamento LIMIT 0')
    const users = await demoUsers()
    const hashes = await Promise.all(users.map(u => bcrypt.hash(u.senha,12)))
    await connection.beginTransaction()
    for (const [index,user] of users.entries()) {
      await connection.execute(`
        INSERT INTO TblUsuario (nome,email,senhaHash,papel) VALUES (?,?,?,?)
        ON DUPLICATE KEY UPDATE id=id`, [user.nome,user.email,hashes[index],user.papel])
      const [[owner]] = await connection.execute<RowDataPacket[]>(
        'SELECT id,senhaHash,papel,ativo FROM TblUsuario WHERE email=? FOR UPDATE', [user.email],
      )
      if (owner.papel !== user.papel || !owner.ativo || !(await bcrypt.compare(user.senha,owner.senhaHash))) {
        throw new Error('Os acessos locais não correspondem aos usuários semeados.')
      }
      const accountIds = []
      for (const a of accounts) {
        await connection.execute(`
          INSERT INTO TblConta (usuarioId,nome,tipo,saldoInicial) VALUES (?,?,?,?)
          ON DUPLICATE KEY UPDATE id=id`, [owner.id,a.nome,a.tipo,a.saldo])
        const [[row]] = await connection.execute<RowDataPacket[]>(
          'SELECT id FROM TblConta WHERE usuarioId=? AND nome=?', [owner.id,a.nome])
        accountIds.push(row.id)
      }
      const categoryIds = []
      for (const c of categories) {
        await connection.execute(`
          INSERT INTO TblCategoria (usuarioId,nome,tipo) VALUES (?,?,?)
          ON DUPLICATE KEY UPDATE id=id`, [owner.id,c.nome,c.tipo])
        const [[row]] = await connection.execute<RowDataPacket[]>(
          'SELECT id FROM TblCategoria WHERE usuarioId=? AND nome=? AND tipo=?', [owner.id,c.nome,c.tipo])
        categoryIds.push(row.id)
      }
      for (const e of demoEntries(index)) {
        if (e.transfer) {
          await connection.execute(`
            INSERT INTO TblLancamento (usuarioId,contaId,destinoId,tipo,descricao,valor,data,referencia)
            VALUES (?,?,?,'transferencia',?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,
            [owner.id,accountIds[0],accountIds[1],'Aporte na reserva',e.valor,e.data,e.referencia])
          continue
        }
        const c = categories[e.category]
        await connection.execute(`
          INSERT INTO TblLancamento (usuarioId,contaId,categoriaId,categoriaTipo,tipo,descricao,valor,data,referencia)
          VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=id`,
          [owner.id,accountIds[e.account],categoryIds[e.category],c.tipo,c.tipo,c.nome,e.valor,e.data,e.referencia])
      }
    }
    await connection.commit()
    console.log('Seed local concluído. Consulte ACESSOS-TESTE.txt.')
  } catch (error) {
    await connection.rollback()
    throw error
  } finally { await connection.end() }
}

seed().catch(error => {
  console.error('Falha no seed de desenvolvimento. Confira o destino local, as migrações e o arquivo de acessos.', diagnosticDetails(error))
  process.exitCode = 1
})
