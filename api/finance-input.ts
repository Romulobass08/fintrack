import { z } from 'zod'

const id = z.number().int().positive().max(4_294_967_295)
const name = z.string().trim().min(2).max(80)
const kind = z.enum(['receita', 'despesa'])
export const money = z.string().regex(/^(0|[1-9]\d{0,11})\.\d{2}$/)
const positiveMoney = money.refine(value => value !== '0.00')
const date = z.iso.date().refine(value => /^20\d{2}-/.test(value))
const transaction = z.strictObject({
  contaId: id, descricao: z.string().trim().min(2).max(160), valor: positiveMoney, data: date,
})
export const entryInput = transaction.extend({ categoriaId: id, tipo: kind })
const transfer = transaction.extend({ destinoId: id })
export const transferInput = transfer.extend({ referencia: z.uuid() }).refine(data => data.contaId !== data.destinoId)
export const transferEditInput = transfer.refine(data => data.contaId !== data.destinoId)

export const accountInput = z.strictObject({
  nome: name, tipo: z.enum(['corrente', 'poupanca', 'carteira', 'investimento']), saldoInicial: money,
})
export const categoryInput = z.strictObject({ nome: name, tipo: kind })
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id)
export const filtersInput = z.strictObject({
  inicio: date.optional(), fim: date.optional(), contaId: queryId.optional(), categoriaId: queryId.optional(),
  tipo: z.enum(['receita', 'despesa', 'transferencia']).optional(),
  pagina: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).optional(),
}).refine(data => !data.inicio || !data.fim || data.inicio <= data.fim)

export const monthInput = z.strictObject({ mes: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/) })
export const resourceId = queryId
export type Entry = z.infer<typeof entryInput>
export type Transfer = z.infer<typeof transferInput>
export type TransferEdit = z.infer<typeof transferEditInput>
export type Filters = z.infer<typeof filtersInput>
export type Account = z.infer<typeof accountInput>
export type Category = z.infer<typeof categoryInput>
