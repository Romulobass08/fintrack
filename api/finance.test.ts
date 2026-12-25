import assert from 'node:assert/strict'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import type { Pool } from 'mysql2/promise'
import { createApp } from './app.js'
import { demoEmail } from './demo-account.js'
import { entryInput, filtersInput, money, transferInput } from './finance-input.js'
import { FinanceError, financeStore, type FinanceStore } from './finance-store.js'
import type { Store } from './store.js'
import { demoEntries } from '../scripts/seed-data.js'

const entry = { contaId:10, categoriaId:1, tipo:'despesa', descricao:'Feira', valor:'10.01', data:'2026-12-10' }
const transfer = { contaId:10, destinoId:20, descricao:'Reserva', valor:'10.01', data:'2026-12-10',
  referencia:'67a208ef-4322-4ca1-858a-dedc7d198064' }

test('valores monetários exigem texto decimal exato e lançamentos positivos', () => {
  for (const value of ['0.01','1.00','999999999999.99']) assert.equal(money.parse(value),value)
  for (const value of [0.1,'1.2','01.23','-1.00','1e2','1.000','1000000000000.00','1,00','12.00\n']) {
    assert.equal(money.safeParse(value).success,false)
  }
  assert.equal(entryInput.safeParse({...entry,valor:'0.00'}).success,false)
  assert.equal(entryInput.safeParse({...entry,data:'2026-02-29'}).success,false)
  assert.equal(entryInput.safeParse({...entry,usuarioId:2}).success,false)
  assert.equal(filtersInput.safeParse({inicio:'2026-12-10',fim:'2026-12-01'}).success,false)
  assert.equal(transferInput.safeParse({...transfer,destinoId:10}).success,false)
})

function simulateDatabase(responses: unknown[]) {
  const events: string[] = []
  const params: unknown[][] = []
  const connection = {
    async beginTransaction() { events.push('begin') },
    async execute(sql:string, values:unknown[]) {
      events.push(sql.trim().split(/\s+/,1)[0])
      params.push(values)
      const result = responses.shift()
      if (result instanceof Error) throw result
      return [result]
    },
    async commit() { events.push('commit') },
    async rollback() { events.push('rollback') },
    release() { events.push('release') },
  }
  const pool = { async getConnection() { return connection }, execute:connection.execute } as unknown as Pool
  return { store:financeStore(pool), events, params }
}

test('transferência grava as duas pontas na mesma operação com referência e proprietário', async () => {
  const {store,events,params} = simulateDatabase([[{id:10},{id:20}],{affectedRows:1},[{igual:1}]])
  await store.transfer(7,transfer)
  assert.deepEqual(events,['begin','SELECT','INSERT','SELECT','commit','release'])
  assert.deepEqual(params[0],[7,10,20])
  assert.deepEqual(params[1],[7,10,20,transfer.descricao,'10.01',transfer.data,transfer.referencia])
})

test('transferência faz rollback para conta alheia, erro SQL ou referência incompatível', async () => {
  for (const [index,responses] of [[[{id:10}]],[[{id:10},{id:20}],new Error('Banco indisponível')],
    [[{id:10},{id:20}],{affectedRows:0},[{igual:0}]]].entries()) {
    const {store,events} = simulateDatabase(responses)
    await assert.rejects(store.transfer(7,transfer))
    assert.deepEqual(events.slice(-2),['rollback','release'])
    assert.ok(!events.includes('commit'))
    if (index === 0) assert.ok(!events.includes('INSERT'))
  }
})

test('edição e exclusão sem registro do proprietário retornam 404', async () => {
  const {store,params} = simulateDatabase([{affectedRows:0},{affectedRows:0}])
  await assert.rejects(store.saveEntry(7,entryInput.parse(entry),8),{status:404})
  await assert.rejects(store.deleteEntry(7,8),{status:404})
  assert.deepEqual(params[0].slice(-2),[7,8])
  assert.deepEqual(params[1],[7,8])
})

test('cadastro recusa conta e categoria de outro usuário ou de tipo incompatível', async () => {
  const {store,params} = simulateDatabase([{affectedRows:0}])
  await assert.rejects(store.saveEntry(7,entryInput.parse(entry)),{status:404})
  assert.deepEqual(params[0],[entry.descricao,entry.valor,entry.data,7,entry.contaId,entry.categoriaId,entry.tipo])
})

test('listagem usa paginação inteira no SQL e compartilha somente os filtros com a contagem', async () => {
  const start = '2026-12-01'
  const end = '2026-12-31'
  const cases = [
    [{}, '', [], 1],
    [{inicio:start}, 'l.data>=?', [start], 1],
    [{fim:end}, 'l.data<=?', [end], 1],
    [{contaId:'10'}, '(l.contaId=? OR l.destinoId=?)', [10,10], 1],
    [{categoriaId:'5'}, 'l.categoriaId=?', [5], 1],
    [{tipo:'transferencia'}, 'l.tipo=?', ['transferencia'], 1],
    [{pagina:'2'}, '', [], 2],
    [{inicio:start,fim:end,contaId:'10',categoriaId:'5',tipo:'despesa',pagina:'3'},
      'l.data>=? AND l.data<=? AND (l.contaId=? OR l.destinoId=?) AND l.categoriaId=? AND l.tipo=?',
      [start,end,10,10,5,'despesa'], 3],
  ] as const
  for (const [query, clauses, params, page] of cases) {
    const condition = 'l.usuarioId=? AND l.excluido=FALSE' + (clauses ? ' AND ' + clauses : '')
    const calls: { sql: string; values: unknown[] }[] = []
    const items = [{ id: 42 }]
    const pool = { async execute(sql: string, values: unknown[]) {
      // O TiDB rejeita parâmetros DOUBLE de execute() nas cláusulas de paginação.
      if (/LIMIT \? OFFSET \?/i.test(sql) && values.slice(-2).every(value => typeof value === 'number')) {
        throw Object.assign(new Error('Incorrect arguments to LIMIT'), { errno: 1210, sqlState: 'HY000' })
      }
      calls.push({ sql, values })
      return [calls.length === 1 ? items : [{ total: '40' }]]
    } } as unknown as Pool
    const result = await financeStore(pool).entries(7, filtersInput.parse(query))
    assert.deepEqual(result, { itens: items, total: 40, pagina: page, porPagina: 15 })
    assert.equal(calls.length, 2)
    assert.ok(calls[0].sql.trim().endsWith(`WHERE ${condition} ORDER BY l.data DESC,l.id DESC LIMIT 15 OFFSET ${(page-1)*15}`))
    assert.equal(calls[1].sql, `SELECT COUNT(*) AS total FROM TblLancamento l WHERE ${condition}`)
    for (const { sql, values } of calls) {
      assert.deepEqual(values, [7, ...params])
      assert.equal(sql.match(/\?/g)?.length, values.length)
    }
  }
})

test('seed prevê 500 lançamentos em seis meses com referências estáveis', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  const records = Array.from({length:10},(_,i)=>demoEntries(i,now)).flat()
  assert.equal(records.length,500)
  assert.equal(new Set(records.map(e=>e.referencia)).size,500)
  assert.equal(new Set(records.map(e=>e.data.slice(0,7))).size,6)
  assert.ok(records.every(e=>money.safeParse(e.valor).success && e.data<='2026-12-10'))
})

test('rotas financeiras autenticam, isolam usuários e rejeitam origem e corpo inválidos', async () => {
  const secret = 'segredo-ficticio-exclusivo-para-testes'
  const origin = 'http://localhost:5174'
  const sessions = ['fb6c1da9-8ab0-4ca8-9a25-b27fbb14eed2','433b6010-35c6-49c2-bb9e-09196404cb40']
  const auth = (id:number) => jwt.sign({sid:sessions[id-1]},secret,{
    issuer:'portfolio-fintrack',audience:'fintrack-api',subject:String(id),expiresIn:'10m',
  })
  const store = { async sessionUser(sid:string) {
    const index = sessions.indexOf(sid)
    if (index>=0) return {id:index+1,nome:'Pessoa fictícia',email:'demo@example.test',papel:'usuario'}
  } } as Store
  const rows = new Map<number,typeof entry>()
  const finance = {
    async entries(user:number) { return {itens:[...rows.entries()].filter(([id])=>id===user).map(([,value])=>value)} },
    async saveEntry(user:number,value:typeof entry,id?:number) {
      if (id !== undefined && user!==id) throw new FinanceError(404,'Movimentação não encontrada.')
      rows.set(user,value)
    },
    async deleteEntry(user:number,id:number) {
      if (user!==id || !rows.delete(user)) throw new FinanceError(404,'Movimentação não encontrada.')
    },
    async transfer(user:number) {
      if (user!==1) throw new FinanceError(404,'Conta não encontrada.')
    },
  } as unknown as FinanceStore

  const client = request(createApp(store,{secret,origins:[origin],secureCookie:false,bcryptCost:4,finance}))
  await client.get('/api/lancamentos').expect(401)
  await client.post('/api/lancamentos').auth(auth(1),{type:'bearer'}).send(entry).expect(403)
  await client.post('/api/lancamentos').set('Origin',origin).auth(auth(1),{type:'bearer'}).send({...entry,valor:10.01}).expect(400)
  await client.post('/api/lancamentos').set('Origin',origin).auth(auth(1),{type:'bearer'}).send(entry).expect(201)
  const page = await client.get('/api/lancamentos').auth(auth(2),{type:'bearer'}).expect(200)
  assert.deepEqual(page.body.resultado[0].itens,[])
  await client.put('/api/lancamentos/1').set('Origin',origin).auth(auth(2),{type:'bearer'}).send(entry).expect(404)
  await client.delete('/api/lancamentos/1').set('Origin',origin).auth(auth(2),{type:'bearer'}).expect(404)
  await client.post('/api/transferencias').set('Origin',origin).auth(auth(2),{type:'bearer'}).send(transfer).expect(404)
  await client.post('/api/transferencias').set('Origin',origin).auth(auth(1),{type:'bearer'}).send(transfer).expect(201)
  await client.put('/api/lancamentos/1').set('Origin',origin).auth(auth(1),{type:'bearer'}).send({...entry,valor:'12.01'}).expect(200)
  await client.delete('/api/lancamentos/1').set('Origin',origin).auth(auth(1),{type:'bearer'}).expect(200)
})

test('demo consulta dados próprios e recebe 403 em todas as rotas de escrita financeira', async () => {
  const secret = 'segredo-ficticio-exclusivo-para-testes'
  const origin = 'http://localhost:5174'
  const sid = 'fb6c1da9-8ab0-4ca8-9a25-b27fbb14eed2'
  const store = { async sessionUser() {
    return { id: 7, nome: 'Demo', email: demoEmail, papel: 'usuario' }
  } } as unknown as Store
  const finance = { async entries(user: number) {
    assert.equal(user, 7)
    return { itens: [] }
  } } as unknown as FinanceStore
  const token = jwt.sign({ sid }, secret, { issuer: 'portfolio-fintrack', audience: 'fintrack-api', subject: '7' })
  const client = request(createApp(store, { secret, origins: [origin], secureCookie: false, bcryptCost: 4, finance }))
  const profile = await client.get('/api/me').auth(token, { type: 'bearer' }).expect(200)
  assert.equal(profile.body.resultado[0].somenteLeitura, true)
  await client.get('/api/lancamentos').auth(token, { type: 'bearer' }).expect(200)
  await client.get('/api/admin').auth(token, { type: 'bearer' }).expect(403)
  for (const [method, path] of [
    ['post', '/contas'], ['post', '/categorias'], ['post', '/lancamentos'], ['put', '/lancamentos/1'],
    ['delete', '/lancamentos/1'], ['post', '/transferencias'], ['put', '/transferencias/1'],
  ] as const) {
    await client[method]('/api' + path).set('Origin', origin).auth(token, { type: 'bearer' }).expect(403)
  }
})

test('acesso direto exige origem autorizada e conta fictícia ativa sem papel administrativo', async () => {
  const origin = 'http://localhost:5174'
  const account = { id: 7, nome: 'Demo', email: demoEmail, papel: 'usuario' as 'usuario' | 'admin', ativo: true }
  let sessions = 0
  const store = {
    async findAccount(email: string) { assert.equal(email, demoEmail); return account },
    async createSession(_sid: string, userId: number) { assert.equal(userId, account.id); sessions++ },
    async sessionUser() { return account },
  } as unknown as Store
  const config = { secret: 'segredo-ficticio-exclusivo-para-testes', origins: [origin], secureCookie: true, bcryptCost: 4 }
  const client = request(createApp(store, { ...config, demoEnabled: true }))
  const disabled = request(createApp(store, config))
  await disabled.post('/api/auth/demo').set('Origin', origin).expect(503)
  await client.post('/api/auth/demo').expect(403)
  account.papel = 'admin'
  await client.post('/api/auth/demo').set('Origin', origin).expect(503)
  account.papel = 'usuario'
  account.ativo = false
  await client.post('/api/auth/demo').set('Origin', origin).expect(503)
  assert.equal(sessions, 0)
  account.ativo = true
  const login = await client.post('/api/auth/demo').set('Origin', origin).send({ email: 'outro@example.test' }).expect(200)
  assert.equal(login.body.resultado[0].usuario.email, demoEmail)
  assert.equal(login.body.resultado[0].usuario.somenteLeitura, true)
  assert.match(login.headers['set-cookie'][0], /HttpOnly; Secure; SameSite=Strict/)
  assert.equal(sessions, 1)
})
