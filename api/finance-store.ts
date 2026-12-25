import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import type { Account, Category, Entry, Filters, Transfer, TransferEdit } from './finance-input.js'

export class FinanceError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export function financeStore(pool: Pool) {
  return {
    async latestEntryMonth(user: number) {
      const [[latest]] = await pool.execute<RowDataPacket[]>(`
        SELECT DATE_FORMAT(data, '%Y-%m') AS mes FROM TblLancamento
        WHERE usuarioId=? AND excluido=FALSE ORDER BY data DESC, id DESC LIMIT 1`, [user])
      return latest?.mes as string | undefined
    },
    async accounts(user: number) {
      const [rows] = await pool.execute<RowDataPacket[]>(`
        SELECT c.id,c.nome,c.tipo,c.saldoInicial,
          c.saldoInicial + COALESCE(SUM(CASE
            WHEN l.destinoId=c.id OR l.tipo='receita' THEN l.valor ELSE -l.valor END),0) AS saldo
        FROM TblConta c LEFT JOIN TblLancamento l ON l.usuarioId=c.usuarioId AND l.excluido=FALSE
          AND (l.contaId=c.id OR l.destinoId=c.id)
        WHERE c.usuarioId=? GROUP BY c.id,c.nome,c.tipo,c.saldoInicial ORDER BY c.nome,c.id`, [user])
      return rows
    },
    async categories(user: number) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        'SELECT id,nome,tipo FROM TblCategoria WHERE usuarioId=? ORDER BY tipo,nome,id', [user],
      )
      return rows
    },
    async createAccount(user: number, a: Account) {
      await pool.execute('INSERT INTO TblConta (usuarioId,nome,tipo,saldoInicial) VALUES (?,?,?,?)',
        [user,a.nome,a.tipo,a.saldoInicial])
    },
    async createCategory(user: number, c: Category) {
      await pool.execute('INSERT INTO TblCategoria (usuarioId,nome,tipo) VALUES (?,?,?)', [user,c.nome,c.tipo])
    },
    async entries(user: number, filter: Filters) {
      const where = ['l.usuarioId=?', 'l.excluido=FALSE']
      const params: (number | string)[] = [user]
      if (filter.inicio) { where.push('l.data>=?'); params.push(filter.inicio) }
      if (filter.fim) { where.push('l.data<=?'); params.push(filter.fim) }
      if (filter.contaId) { where.push('(l.contaId=? OR l.destinoId=?)'); params.push(filter.contaId,filter.contaId) }
      if (filter.categoriaId) { where.push('l.categoriaId=?'); params.push(filter.categoriaId) }
      if (filter.tipo) { where.push('l.tipo=?'); params.push(filter.tipo) }
      const condition = where.join(' AND ')
      const page = filter.pagina ?? 1
      const limit = 15
      // O mysql2 envia números como DOUBLE em execute(), tipo rejeitado na paginação pelo TiDB.
      const offset = (page - 1) * limit
      if (!Number.isSafeInteger(offset) || offset < 0) throw new FinanceError(400, 'Página inválida.')
      const [rows] = await pool.execute<RowDataPacket[]>(`
        SELECT l.id,l.tipo,l.descricao,l.valor,DATE_FORMAT(l.data,'%Y-%m-%d') AS data,
          l.contaId,l.destinoId,l.categoriaId,c.nome AS conta,d.nome AS destino,g.nome AS categoria
        FROM TblLancamento l JOIN TblConta c ON c.usuarioId=l.usuarioId AND c.id=l.contaId
        LEFT JOIN TblConta d ON d.usuarioId=l.usuarioId AND d.id=l.destinoId
        LEFT JOIN TblCategoria g ON g.usuarioId=l.usuarioId AND g.id=l.categoriaId
        WHERE ${condition} ORDER BY l.data DESC,l.id DESC LIMIT ${limit} OFFSET ${offset}`, params)
      const [[count]] = await pool.execute<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM TblLancamento l WHERE ${condition}`, params)
      return { itens: rows, total: Number(count.total), pagina: page, porPagina: limit }
    },
    async saveEntry(user: number, e: Entry, id?: number) {
      if (id === undefined) {
        const [result] = await pool.execute<ResultSetHeader>(`
          INSERT INTO TblLancamento (contaId,categoriaId,categoriaTipo,tipo,descricao,valor,data,usuarioId)
          SELECT c.id,g.id,g.tipo,g.tipo,?,?,?,c.usuarioId
          FROM TblConta c JOIN TblCategoria g ON g.usuarioId=c.usuarioId
          WHERE c.usuarioId=? AND c.id=? AND g.id=? AND g.tipo=?`,
          [e.descricao,e.valor,e.data,user,e.contaId,e.categoriaId,e.tipo])
        if (!result.affectedRows) throw new FinanceError(404,'Conta ou categoria não encontrada para esta operação.')
        return
      }
      const [result] = await pool.execute<ResultSetHeader>(`
        UPDATE TblLancamento l
        JOIN TblConta c ON c.usuarioId=l.usuarioId AND c.id=?
        JOIN TblCategoria g ON g.usuarioId=l.usuarioId AND g.id=? AND g.tipo=?
        SET l.contaId=c.id,l.categoriaId=g.id,l.categoriaTipo=g.tipo,l.tipo=g.tipo,l.descricao=?,l.valor=?,l.data=?
        WHERE l.usuarioId=? AND l.id=? AND l.excluido=FALSE AND l.tipo<>'transferencia'`,
        [e.contaId,e.categoriaId,e.tipo,e.descricao,e.valor,e.data,user,id])
      if (!result.affectedRows) throw new FinanceError(404,'Movimentação não encontrada para edição.')
    },
    async deleteEntry(user: number, id: number) {
      const [result] = await pool.execute<ResultSetHeader>(
        'UPDATE TblLancamento SET excluido=TRUE WHERE usuarioId=? AND id=? AND excluido=FALSE', [user,id],
      )
      if (!result.affectedRows) throw new FinanceError(404,'Movimentação não encontrada.')
    },
    async transfer(user: number, t: Transfer | TransferEdit, id?: number) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const [accounts] = await connection.execute<RowDataPacket[]>(
          'SELECT id FROM TblConta WHERE usuarioId=? AND id IN (?,?) ORDER BY id FOR UPDATE',
          [user,t.contaId,t.destinoId],
        )
        if (accounts.length !== 2) throw new FinanceError(404,'Conta de origem ou destino não encontrada.')
        if ('referencia' in t) {
          await connection.execute(`
            INSERT INTO TblLancamento (usuarioId,contaId,destinoId,tipo,descricao,valor,data,referencia)
            VALUES (?,?,?,'transferencia',?,?,?,?)
            ON DUPLICATE KEY UPDATE id=id`, [user,t.contaId,t.destinoId,t.descricao,t.valor,t.data,t.referencia])
          const [[saved]] = await connection.execute<RowDataPacket[]>(`
            SELECT (excluido=FALSE AND contaId=? AND destinoId=? AND BINARY descricao=BINARY ?
              AND valor=CAST(? AS DECIMAL(14,2)) AND data=?) AS igual
            FROM TblLancamento WHERE usuarioId=? AND referencia=? FOR UPDATE`,
            [t.contaId,t.destinoId,t.descricao,t.valor,t.data,user,t.referencia])
          if (!saved?.igual) throw new FinanceError(409,'A referência já foi usada em outra movimentação.')
        } else {
          if (id === undefined) throw new FinanceError(400,'Identificador da transferência obrigatório.')
          const [result] = await connection.execute<ResultSetHeader>(`
            UPDATE TblLancamento SET contaId=?,destinoId=?,descricao=?,valor=?,data=?
            WHERE usuarioId=? AND id=? AND excluido=FALSE AND tipo='transferencia'`,
            [t.contaId,t.destinoId,t.descricao,t.valor,t.data,user,id])
          if (!result.affectedRows) throw new FinanceError(404,'Transferência não encontrada.')
        }
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally { connection.release() }
    },
    async dashboard(user: number, month: string) {
      const start = month + '-01'
      const [months] = await pool.execute<RowDataPacket[]>(`
        SELECT DATE_FORMAT(data,'%Y-%m') AS mes,
          SUM(CASE WHEN tipo='receita' THEN valor ELSE 0 END) AS receitas,
          SUM(CASE WHEN tipo='despesa' THEN valor ELSE 0 END) AS despesas,
          SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END) AS resultado
        FROM TblLancamento WHERE usuarioId=? AND excluido=FALSE AND tipo IN ('receita','despesa')
          AND data>=DATE_SUB(?,INTERVAL 5 MONTH) AND data<DATE_ADD(?,INTERVAL 1 MONTH)
        GROUP BY DATE_FORMAT(data,'%Y-%m') ORDER BY mes`, [user,start,start])
      const [[balance]] = await pool.execute<RowDataPacket[]>(`
        SELECT (SELECT COALESCE(SUM(saldoInicial),0) FROM TblConta WHERE usuarioId=?) +
          COALESCE(SUM(CASE WHEN tipo='receita' THEN valor ELSE -valor END),0) AS saldo
        FROM TblLancamento WHERE usuarioId=? AND excluido=FALSE AND tipo IN ('receita','despesa')`, [user,user])
      const [expenses] = await pool.execute<RowDataPacket[]>(`
        SELECT c.nome AS categoria,SUM(l.valor) AS valor FROM TblLancamento l
        JOIN TblCategoria c ON c.usuarioId=l.usuarioId AND c.id=l.categoriaId AND c.tipo='despesa'
        WHERE l.usuarioId=? AND l.excluido=FALSE AND l.tipo='despesa' AND l.data>=? AND l.data<DATE_ADD(?,INTERVAL 1 MONTH)
        GROUP BY c.id,c.nome ORDER BY valor DESC,c.nome`, [user,start,start])
      const [year, monthNumber] = month.split('-').map(Number)
      const empty = { receitas:'0.00',despesas:'0.00',resultado:'0.00' }
      const current = months.find(row => row.mes === month) ?? empty
      const evolution = months.length === 0 ? [] : Array.from({length:6}, (_, index) => {
        const mes = new Date(Date.UTC(year,monthNumber-6+index,1)).toISOString().slice(0,7)
        return months.find(row => row.mes === mes) ?? { mes, ...empty }
      })
      return { saldo: balance.saldo, receitas: current.receitas, despesas: current.despesas,
        resultado: current.resultado, meses: evolution, categorias: expenses }
    },
  }
}

export type FinanceStore = ReturnType<typeof financeStore>
