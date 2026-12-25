import type { Express, RequestHandler, Response } from 'express'
import { accountInput, categoryInput, entryInput, filtersInput, monthInput, resourceId, transferEditInput, transferInput } from './finance-input.js'
import type { FinanceStore } from './finance-store.js'
import type { User } from './store.js'
import { demoEmail } from './demo-account.js'

export function financeRoutes(app: Express, authenticate: RequestHandler, origin: RequestHandler, financeWrite: RequestHandler, store: FinanceStore) {
  const owner = (res: Response) => (res.locals.user as User).id
  const send = (res: Response, resultado: unknown[], code = 200) => {
    res.set('Cache-Control', 'no-store').status(code).json({ status: true, mensagem: 'Operação realizada com sucesso', resultado })
  }

  app.get('/api/contas', authenticate, async (_req, res) => send(res, await store.accounts(owner(res))))
  app.post('/api/contas', origin, authenticate, financeWrite, async (req, res) => {
    await store.createAccount(owner(res), accountInput.parse(req.body))
    send(res, [], 201)
  })
  app.get('/api/categorias', authenticate, async (_req, res) => send(res, await store.categories(owner(res))))
  app.post('/api/categorias', origin, authenticate, financeWrite, async (req, res) => {
    await store.createCategory(owner(res), categoryInput.parse(req.body))
    send(res, [], 201)
  })
  app.get('/api/lancamentos', authenticate, async (req, res) => {
    send(res, [await store.entries(owner(res), filtersInput.parse(req.query))])
  })
  app.post('/api/lancamentos', origin, authenticate, financeWrite, async (req, res) => {
    await store.saveEntry(owner(res), entryInput.parse(req.body))
    send(res, [], 201)
  })
  app.put('/api/lancamentos/:id', origin, authenticate, financeWrite, async (req, res) => {
    await store.saveEntry(owner(res), entryInput.parse(req.body), resourceId.parse(req.params.id))
    send(res, [])
  })
  app.delete('/api/lancamentos/:id', origin, authenticate, financeWrite, async (req, res) => {
    await store.deleteEntry(owner(res), resourceId.parse(req.params.id))
    send(res, [])
  })
  app.post('/api/transferencias', origin, authenticate, financeWrite, async (req, res) => {
    await store.transfer(owner(res), transferInput.parse(req.body))
    send(res, [], 201)
  })
  app.put('/api/transferencias/:id', origin, authenticate, financeWrite, async (req, res) => {
    await store.transfer(owner(res), transferEditInput.parse(req.body), resourceId.parse(req.params.id))
    send(res, [])
  })
  app.get('/api/dashboard', authenticate, async (req, res) => {
    if ((res.locals.user as User).email === demoEmail && Object.keys(req.query).length === 0) {
      const mes = await store.latestEntryMonth(owner(res)) ?? new Date().toISOString().slice(0, 7)
      send(res, [{ ...await store.dashboard(owner(res), mes), mesReferencia: mes }])
      return
    }
    const { mes } = monthInput.parse(req.query)
    send(res, [{ ...await store.dashboard(owner(res), mes), mesReferencia: mes }])
  })
}
