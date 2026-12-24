import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const names = ['Lia Ipê','Caio Manacá','Nina Pitanga','Davi Jacarandá','Malu Araçá',
  'Ivo Ingá','Luna Cambuci','Tom Aroeira','Cora Guapuruvu','Nilo Paineira']

export async function demoUsers() {
  const path = 'ACESSOS-TESTE.txt'
  const users = names.map((nome, index) => ({
    nome, email: `pessoa${index+1}@fintrack.example.test`,
    papel: index === 0 ? 'admin' : 'usuario', senha: randomBytes(18).toString('hex'),
  }))
  try {
    await writeFile(path, users.map(u => [u.email,u.senha,u.papel].join('\t')).join('\n')+'\n',
      { flag:'wx', mode:0o600 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const lines = (await readFile(path,'utf8')).trimEnd().split(/\r?\n/)
    if (lines.length !== users.length) throw new Error('Arquivo de acessos incompatível.')
    for (const [index,u] of users.entries()) {
      const [email,senha,papel] = lines[index].split('\t')
      if (email !== u.email || papel !== u.papel || !/^[a-f0-9]{36}$/.test(senha ?? '')) {
        throw new Error('Arquivo de acessos incompatível.')
      }
      u.senha = senha
    }
  }
  return users
}
export const accounts = [
  { nome:'Conta principal', tipo:'corrente', saldo:'1250.00' },
  { nome:'Reserva', tipo:'poupanca', saldo:'2000.00' },
  { nome:'Carteira', tipo:'carteira', saldo:'130.00' },
]
export const categories = [
  { nome:'Salário', tipo:'receita' }, { nome:'Trabalho extra', tipo:'receita' },
  { nome:'Moradia', tipo:'despesa' }, { nome:'Mercado', tipo:'despesa' },
  { nome:'Transporte', tipo:'despesa' }, { nome:'Lazer', tipo:'despesa' },
  { nome:'Saúde', tipo:'despesa' }, { nome:'Assinaturas', tipo:'despesa' },
]
export function demoEntries(userIndex: number, now = new Date()) {
  return Array.from({ length:50 }, (_,i) => {
    const month = i % 6
    const slot = Math.floor(i/6)
    const category = slot < 2 ? slot : slot - 2 < 6 ? slot : 3
    const account = slot < 3 ? 0 : (slot+userIndex)%3
    const date = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-month,1+slot*3))
    if (date > now) date.setUTCDate(now.getUTCDate())
    const base = [4100,460,970,240,95,150,120,48][category]
    const valor = `${base + (userIndex*19+i*11)%110}.${String((i*17)%100).padStart(2,'0')}`
    const referencia = `f1700000-0000-4000-8000-${String(userIndex*100+i).padStart(12,'0')}`
    const transfer = slot === 8 || (slot === 7 && month % 2 === 0)
    return { account,category,transfer,data:date.toISOString().slice(0,10),valor,referencia }
  })
}
