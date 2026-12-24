import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import { createApp } from './app.js'
import { diagnosticDetails } from './diagnostics.js'
import { databaseEnv, databaseOptions } from './db-config.js'
import type { Store, User } from './store.js'

const origin = 'http://localhost:5173'
const secret = 'valor-ficticio-usado-apenas-pelos-testes'
const credentials = { email: 'pessoa@example.test', senha: 'Senha fictícia para testes' }
const registration = { ...credentials, nome: 'Pessoa de teste' }

test('perfis do banco exigem identidade verificável e usam TLS sem recuperar chaves', t => {
  const dir = mkdtempSync(join(tmpdir(), 'starter-ca-'))
  t.after(() => {
    unlinkSync(join(dir, 'ca.pem'))
    rmdirSync(dir)
  })
  const ca = join(dir, 'ca.pem')
  writeFileSync(ca, 'conteúdo fictício para teste das opções do driver')
  const env = {
    DB_HOST: 'mysql', DB_PORT: '3306', DB_NAME: 'starter_teste',
    DB_USER: 'teste', DB_PASSWORD: 'senha fictícia', DB_TLS_CA_FILE: ca,
  }
  const local = databaseEnv.parse(env)
  const options = databaseOptions(local)
  assert.equal(options.port, 3306)
  assert.equal(options.allowPublicKeyRetrieval, false)
  assert.equal(options.ssl.rejectUnauthorized, true)
  assert.equal(options.ssl.verifyIdentity, true)
  assert.equal(options.ssl.ca.toString(), 'conteúdo fictício para teste das opções do driver')
  assert.throws(() => databaseOptions({ ...local, DB_TLS_CA_FILE: join(dir, 'ausente.pem') }), {
    code: 'DB_CA_FILE_UNREADABLE',
  })
  assert.equal(databaseEnv.safeParse({ ...env, DB_HOST: '127.0.0.1' }).success, false)
  const remote = { ...env, DB_PROFILE: 'tidb', DB_HOST: 'tidb.example.test', DB_PORT: '4000' }
  assert.equal(databaseEnv.safeParse({ ...remote, DB_TLS_CA_FILE: undefined }).success, false)
  assert.equal(databaseOptions(databaseEnv.parse(remote)).ssl.verifyIdentity, true)
})

test('diagnóstico retorna apenas códigos conhecidos, sem dados brutos da falha', () => {
  const error = Object.assign(new Error('senha-ficticia'), {
    code: 'ER_ACCESS_DENIED_ERROR', errno: 1045, sqlState: '28000', sql: 'texto fictício',
  })
  assert.deepEqual(diagnosticDetails(error), {
    tipo: 'Error', codigo: 'ER_ACCESS_DENIED_ERROR', errno: 1045, sqlState: '28000',
  })
  assert.deepEqual(diagnosticDetails({ code: 'TOKEN_FICTICIO', sqlState: 'valor sensível' }), {
    tipo: 'object', codigo: 'ERRO_NAO_CLASSIFICADO',
  })
  const handshake = Object.assign(new Error('Retrieving that key over a connection without TLS'), {
    code: 'AUTH_SWITCH_PLUGIN_ERROR',
  })
  assert.deepEqual(diagnosticDetails(handshake), {
    tipo: 'Error', codigo: 'AUTH_SWITCH_PLUGIN_ERROR',
    motivo: 'CHAVE_PUBLICA_REQUER_CANAL_SEGURO_OU_CHAVE_CONFIAVEL',
  })
})

function setup() {
  let account: (User & { senhaHash: string; ativo: boolean }) | undefined
  const sessions = new Map<string, { userId: number; hash: string; previous: Set<string> }>()
  const store: Store = {
    async health() {},
    async createUser(nome, email, senhaHash) {
      if (account?.email === email) throw Object.assign(new Error(), { code: 'ER_DUP_ENTRY' })
      account = { id: 1, nome, email, senhaHash, ativo: true, papel: 'usuario' }
    },
    async findAccount(email) { return account?.email === email ? account : undefined },
    async createSession(id, userId, hash) {
      sessions.set(id, { userId, hash, previous: new Set() })
    },
    async sessionUser(id) {
      if (!account?.ativo || sessions.get(id)?.userId !== account.id) return
      const { id: userId, nome, email, papel } = account
      return { id: userId, nome, email, papel }
    },
    async rotate(id, oldHash, nextHash) {
      const session = sessions.get(id)
      if (!account?.ativo || !session || session.hash !== oldHash) return false
      session.previous.add(oldHash)
      session.hash = nextHash
      return true
    },
    async revoke(id, hash) {
      const session = sessions.get(id)
      if (session && (session.hash === hash || session.previous.has(hash))) sessions.delete(id)
    },
  }
  const client = request(createApp(store, { origins: [origin], secret, secureCookie: false, bcryptCost: 4 }))
  return {
    client,
    register: () => client.post('/api/auth/register').set('Origin', origin).send(registration),
    login: () => client.post('/api/auth/login').set('Origin', origin).send(credentials),
    setActive: (value: boolean) => { if (account) account.ativo = value },
    makeAdmin: () => { if (account) account.papel = 'admin' },
  }
}

function refreshCookie(header: unknown) {
  const cookies: readonly unknown[] = Array.isArray(header) ? header : [header]
  const cookie = cookies.find(
    (value): value is string => typeof value === 'string' && value.startsWith('fintrack_refresh='),
  )
  assert.ok(cookie, 'A resposta deve incluir o cookie de renovação.')
  return cookie.split(';', 1)[0]
}

test('extrai o cookie de renovação de um cabeçalho simples ou múltiplo', () => {
  const cookie = 'fintrack_refresh=valor-ficticio'
  const header = cookie + '; Path=/api/auth; HttpOnly'
  assert.equal(refreshCookie(header), cookie)
  assert.equal(refreshCookie(['outro=valor; Path=/', header]), cookie)
  assert.throws(() => refreshCookie(undefined), /cookie de renovação/)
})

test('cadastro, normalização, bcrypt e perfil protegido', async () => {
  const { client, login, register } = setup()
  await client.get('/api/health').expect(200)
  await client.get('/api/me').expect(401)
  await client.post('/api/auth/register').set('Origin', origin)
    .send({ ...registration, papel: 'admin' }).expect(400)
  await client.post('/api/auth/register').set('Origin', origin)
    .send({ ...registration, email: ' PESSOA@EXAMPLE.TEST ' }).expect(201)
  await register().expect(409)
  await client.post('/api/auth/login').set('Origin', origin)
    .send({ ...credentials, senha: 'Senha incorreta de teste' }).expect(401)

  const session = await login().expect(200)
  assert.match(String(session.headers['set-cookie']), /HttpOnly/i)
  assert.match(String(session.headers['set-cookie']), /SameSite=Strict/i)
  assert.equal(session.body.resultado[0].usuario.senhaHash, undefined)
  const token = session.body.resultado[0].accessToken
  const profile = await client.get('/api/me').auth(token, { type: 'bearer' }).expect(200)
  assert.deepEqual(profile.body.resultado[0], {
    id: 1, nome: registration.nome, email: registration.email, papel: 'usuario',
  })
})

test('validação de papel e estado ativo em cada requisição', async () => {
  const { client, login, register, makeAdmin, setActive } = setup()
  await register().expect(201)
  const session = await login().expect(200)
  const token = session.body.resultado[0].accessToken
  await client.get('/api/admin').auth(token, { type: 'bearer' }).expect(403)
  makeAdmin()
  await client.get('/api/admin').auth(token, { type: 'bearer' }).expect(200)
  setActive(false)
  await client.get('/api/me').auth(token, { type: 'bearer' }).expect(401)
  await login().expect(401)
})

test('rotação de uso único, origem obrigatória e revogação no logout', async () => {
  const { client, login, register } = setup()
  await register().expect(201)
  const original = await login().expect(200)
  const cookie = refreshCookie(original.headers['set-cookie'])
  await client.post('/api/auth/refresh').set('Cookie', cookie)
    .set('Origin', 'https://example.test').expect(403)

  const refresh = () => client.post('/api/auth/refresh').set('Origin', origin).set('Cookie', cookie)
  const attempts = await Promise.all([refresh(), refresh()])
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 401])
  const renewed = attempts.find(result => result.status === 200)!
  const nextCookie = refreshCookie(renewed.headers['set-cookie'])
  assert.notEqual(nextCookie, cookie)
  await client.post('/api/auth/logout').set('Origin', origin).set('Cookie', nextCookie).expect(200)
  const token = renewed.body.resultado[0].accessToken
  await client.get('/api/me').auth(token, { type: 'bearer' }).expect(401)
  await client.post('/api/auth/refresh').set('Origin', origin).set('Cookie', nextCookie).expect(401)
})

test('JWT expirado e JWT de audiência diferente recebem 401', async () => {
  const { client, login, register } = setup()
  await register().expect(201)
  const session = await login().expect(200)
  const claims = jwt.decode(session.body.resultado[0].accessToken) as jwt.JwtPayload
  for (const options of [
    { expiresIn: -1, audience: 'fintrack-api' },
    { expiresIn: 60, audience: 'outro-servico' },
  ]) {
    const token = jwt.sign({ sid: claims.sid }, secret, {
      ...options, issuer: 'portfolio-fintrack', subject: '1',
    })
    await client.get('/api/me').auth(token, { type: 'bearer' }).expect(401)
  }
})

test('logout com cookie anterior revoga a sessão mesmo após duas renovações', async () => {
  const { client, login, register } = setup()
  await register().expect(201)
  const original = await login().expect(200)
  const independent = await login().expect(200)
  const oldCookie = refreshCookie(original.headers['set-cookie'])
  const refresh = (cookie: string) => client.post('/api/auth/refresh')
    .set('Origin', origin).set('Cookie', cookie)
  const logout = (cookie: string) => client.post('/api/auth/logout')
    .set('Origin', origin).set('Cookie', cookie)
  const first = await refresh(oldCookie).expect(200)
  const second = await refresh(refreshCookie(first.headers['set-cookie'])).expect(200)
  const currentCookie = refreshCookie(second.headers['set-cookie'])
  const currentToken = second.body.resultado[0].accessToken
  const forgedCookie = currentCookie.replace(/\.[a-f0-9]{64}$/, '.' + '0'.repeat(64))
  await logout(forgedCookie).expect(200)
  await client.get('/api/me').auth(currentToken, { type: 'bearer' }).expect(200)
  await refresh(oldCookie).expect(401)
  await logout(oldCookie).expect(200)
  await logout(oldCookie).expect(200)
  await refresh(currentCookie).expect(401)
  for (const session of [original, first, second]) {
    await client.get('/api/me').auth(session.body.resultado[0].accessToken, { type: 'bearer' }).expect(401)
  }
  await client.get('/api/me').auth(independent.body.resultado[0].accessToken, { type: 'bearer' }).expect(200)
})

test('renovação simultânea ao logout nunca deixa a sessão utilizável', async () => {
  const { client, login, register } = setup()
  await register().expect(201)
  const original = await login().expect(200)
  const cookie = refreshCookie(original.headers['set-cookie'])
  const post = (path: string) => client.post('/api/auth/' + path).set('Origin', origin).set('Cookie', cookie)
  const [renewed] = await Promise.all([post('refresh'), post('logout').expect(200)])
  assert.ok([200, 401].includes(renewed.status))
  await post('refresh').expect(401)
  await client.get('/api/me').auth(original.body.resultado[0].accessToken, { type: 'bearer' }).expect(401)
  if (renewed.status === 200) {
    await client.get('/api/me').auth(renewed.body.resultado[0].accessToken, { type: 'bearer' }).expect(401)
    await post('refresh').set('Cookie', refreshCookie(renewed.headers['set-cookie'])).expect(401)
  }
})
