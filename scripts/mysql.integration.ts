import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import bcrypt from 'bcrypt'
import { createPool, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'
import { databaseOptions } from '../api/db-config.js'
import { financeStore } from '../api/finance-store.js'

test('MySQL local preserva patrimônio e isolamento em transferências concorrentes', {timeout:30_000}, async () => {
  const password = process.env.FINTRACK_TEST_DB_PASSWORD
  assert.ok(password, 'Use scripts/Test-MySqlIntegration.ps1 para iniciar o banco temporário.')
  const pool = createPool({
    ...databaseOptions({
      DB_HOST:'localhost', DB_PORT:3309, DB_PROFILE:'local', DB_NAME:'fintrack_test',
      DB_USER:'fintrack_test', DB_PASSWORD:password,
    }),
    connectionLimit:4,
  })
  try {
    const [[tls]] = await pool.query<RowDataPacket[]>("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
    assert.ok(tls?.Value, 'A conexão de integração deve usar TLS.')
    const hash = await bcrypt.hash(randomBytes(24).toString('hex'),4)
    async function createUser() {
      const [row] = await pool.execute<ResultSetHeader>(
        'INSERT INTO TblUsuario (nome,email,senhaHash) VALUES (?,?,?)',
        ['Pessoa de teste', randomUUID()+'@integration.example.test', hash],
      )
      return row.insertId
    }
    async function createAccount(owner:number, name:string, balance:string) {
      const [row] = await pool.execute<ResultSetHeader>(
        "INSERT INTO TblConta (usuarioId,nome,tipo,saldoInicial) VALUES (?,?,'corrente',?)",
        [owner,name,balance],
      )
      return row.insertId
    }
    const store = financeStore(pool)
    const owner = await createUser()
    const other = await createUser()
    const source = await createAccount(owner,'Origem','100.00')
    const destination = await createAccount(owner,'Destino','25.00')
    const foreign = await createAccount(other,'Terceiro','50.00')
    const transfer = {
      contaId:source, destinoId:destination, descricao:'Transferência fictícia',
      valor:'10.01', data:'2026-12-01', referencia:randomUUID(),
    }
    await Promise.all([store.transfer(owner,transfer),store.transfer(owner,transfer)])
    await assert.rejects(store.transfer(owner,{...transfer,valor:'11.01'}),{status:409})

    const afterRollback = {...transfer,valor:'2.05',referencia:randomUUID()}
    await assert.rejects(store.transfer(owner,{...afterRollback,valor:'-2.05'}),
      {code:'ER_CHECK_CONSTRAINT_VIOLATED'})
    await assert.rejects(store.transfer(owner,{...transfer,destinoId:foreign,referencia:randomUUID()}),{status:404})
    await Promise.all([
      store.transfer(owner,afterRollback),
      store.transfer(owner,{...transfer,contaId:destination,destinoId:source,valor:'1.04',referencia:randomUUID()}),
    ])
    const balances = new Map((await store.accounts(owner)).map(row=>[row.id,row.saldo]))
    assert.equal(balances.get(source),'88.98')
    assert.equal(balances.get(destination),'36.02')
    assert.equal((await store.dashboard(owner,'2026-12')).saldo,'125.00')
    const page = await store.entries(owner,{})
    assert.equal(page.total,3)
    await assert.rejects(store.deleteEntry(other,page.itens[0].id),{status:404})
    assert.equal((await store.entries(other,{})).total,0)
    assert.equal((await store.accounts(other))[0].saldo,'50.00')

    await store.createCategory(owner,{nome:'Mercado',tipo:'despesa'})
    const [category] = await store.categories(owner)
    for (let index = 0; index < 16; index++) {
      await store.saveEntry(owner,{contaId:source,categoriaId:category.id,tipo:'despesa',
        descricao:`Compra fictícia ${index}`,valor:'1.00',data:'2026-12-02'})
    }
    const first = await store.entries(owner,{})
    const second = await store.entries(owner,{pagina:2})
    assert.equal(first.total,19)
    assert.equal(second.total,19)
    assert.equal(first.itens.length,15)
    assert.equal(second.itens.length,4)
    assert.equal(new Set([...first.itens,...second.itens].map(row=>row.id)).size,19)
    assert.equal((await store.entries(owner,{inicio:'2026-12-02'})).total,16)
    assert.equal((await store.entries(owner,{fim:'2026-12-01'})).total,3)
    assert.equal((await store.entries(owner,{contaId:destination})).total,3)
    assert.equal((await store.entries(owner,{categoriaId:category.id})).total,16)
    assert.equal((await store.entries(owner,{tipo:'transferencia'})).total,3)
    const filtered = await store.entries(owner,{inicio:'2026-12-02',fim:'2026-12-02',contaId:source,
      categoriaId:category.id,tipo:'despesa',pagina:2})
    assert.equal(filtered.total,16)
    assert.equal(filtered.itens.length,1)
    assert.equal(filtered.itens[0].descricao,'Compra fictícia 0')
    assert.equal((await store.entries(other,{contaId:source})).total,0)
  } finally { await pool.end() }
})
