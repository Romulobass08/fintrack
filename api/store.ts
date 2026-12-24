import { type Pool, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'

export const insertUserSql = 'INSERT INTO TblUsuario (nome, email, senhaHash) VALUES (?, ?, ?)'

export type User = { id: number; nome: string; email: string; papel: 'usuario' | 'admin' }
type Account = User & { senhaHash: string; ativo: boolean }

export interface Store {
  health(): Promise<void>
  createUser(nome: string, email: string, senhaHash: string): Promise<void>
  findAccount(email: string): Promise<Account | undefined>
  createSession(id: string, userId: number, tokenHash: string): Promise<void>
  sessionUser(id: string): Promise<User | undefined>
  rotate(id: string, previousHash: string, nextHash: string): Promise<boolean>
  revoke(id: string, tokenHash: string): Promise<void>
}

export function mysqlStore(pool: Pool): Store {
  return {
    async health() {
      await pool.query('SELECT 1')
    },
    async createUser(nome, email, senhaHash) {
      await pool.execute(insertUserSql, [nome, email, senhaHash])
    },
    async findAccount(email) {
      const [rows] = await pool.execute<(RowDataPacket & Account)[]>(
        'SELECT id, nome, email, papel, senhaHash, ativo FROM TblUsuario WHERE email = ?', [email],
      )
      return rows[0]
    },
    async createSession(id, userId, tokenHash) {
      await pool.execute(
        'INSERT INTO TblSessao (id, usuarioId, tokenHash, expiraEm) VALUES (?, ?, ?, CURRENT_TIMESTAMP + INTERVAL 7 DAY)',
        [id, userId, tokenHash],
      )
    },
    async sessionUser(id) {
      const [rows] = await pool.execute<(RowDataPacket & User)[]>(
        `SELECT u.id, u.nome, u.email, u.papel FROM TblSessao s
         JOIN TblUsuario u ON u.id = s.usuarioId
         WHERE s.id = ? AND s.revogadaEm IS NULL AND s.expiraEm > CURRENT_TIMESTAMP AND u.ativo = TRUE`,
        [id],
      )
      return rows[0]
    },
    async rotate(id, previousHash, nextHash) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        const [result] = await connection.execute<ResultSetHeader>(
          `UPDATE TblSessao s JOIN TblUsuario u ON u.id = s.usuarioId
           SET s.tokenHash = ?
           WHERE s.id = ? AND s.tokenHash = ? AND s.revogadaEm IS NULL
             AND s.expiraEm > CURRENT_TIMESTAMP AND u.ativo = TRUE`,
          [nextHash, id, previousHash],
        )
        if (result.affectedRows === 1) {
          await connection.execute(
            'INSERT INTO TblSessaoTokenAnterior (sessaoId, tokenHash) VALUES (?, ?)',
            [id, previousHash],
          )
        }
        await connection.commit()
        return result.affectedRows === 1
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
    async revoke(id, tokenHash) {
      const connection = await pool.getConnection()
      try {
        await connection.beginTransaction()
        // O bloqueio da sessão ordena o logout e a rotação do token.
        const [sessions] = await connection.execute<(RowDataPacket & { tokenHash: string })[]>(
          `SELECT tokenHash FROM TblSessao
           WHERE id = ? AND revogadaEm IS NULL AND expiraEm > CURRENT_TIMESTAMP FOR UPDATE`,
          [id],
        )
        let validToken = sessions[0]?.tokenHash === tokenHash
        if (sessions.length > 0 && !validToken) {
          const [previous] = await connection.execute<RowDataPacket[]>(
            'SELECT 1 FROM TblSessaoTokenAnterior WHERE sessaoId = ? AND tokenHash = ? FOR UPDATE',
            [id, tokenHash],
          )
          validToken = previous.length > 0
        }
        if (validToken) {
          await connection.execute(
            'UPDATE TblSessao SET revogadaEm = CURRENT_TIMESTAMP WHERE id = ?', [id],
          )
        }
        await connection.commit()
      } catch (error) {
        await connection.rollback()
        throw error
      } finally {
        connection.release()
      }
    },
  }
}

export async function deleteExpiredSessions(pool: Pool) {
  await pool.execute(
    'DELETE FROM TblSessao WHERE expiraEm <= CURRENT_TIMESTAMP ORDER BY expiraEm LIMIT 1000',
  )
}
