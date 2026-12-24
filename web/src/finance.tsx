import axios from 'axios'
import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import { styled } from 'styled-components'
import { api, errorMessage, useAuth, type Envelope } from './auth.js'
import { ErrorMessage } from './components.js'

export type Account = { id:number; nome:string; tipo:string; saldo:string; saldoInicial:string }
export type Category = { id:number; nome:string; tipo:'receita'|'despesa' }
export type Entry = {
  id:number; contaId:number; destinoId:number|null; categoriaId:number|null;
  tipo:'receita'|'despesa'|'transferencia'; descricao:string; data:string; valor:string;
  conta:string; destino:string|null; categoria:string|null
}
export type Page = { itens:Entry[]; pagina:number; porPagina:number; total:number }

const brl = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' })
export function currency(value: string) {
  const [whole, fraction = '00'] = value.split('.')
  const amount = whole === '-0' ? -0 : BigInt(whole)
  return brl.formatToParts(amount).map(part => part.type === 'fraction' ? fraction : part.value).join('')
}
export function today() {
  const date = new Date()
  const month = String(date.getMonth()+1).padStart(2,'0')
  const day = String(date.getDate()).padStart(2,'0')
  return `${date.getFullYear()}-${month}-${day}`
}
export const dateLabel = (date: string) => date.split('-').reverse().join('/')
export const labels: Record<string,string> = {
  receita:'Receita', despesa:'Despesa', transferencia:'Transferência', corrente:'Conta corrente',
  poupanca:'Poupança', carteira:'Carteira', investimento:'Investimento',
}

export function useRequest() {
  const { accessToken, invalidate } = useAuth()
  return async <T,>(method:string, url:string, data?:unknown, signal?:AbortSignal) => {
    try {
      const response = await api.request<Envelope<T>>({
        method, url, data, signal, headers:{ Authorization:'Bearer '+accessToken },
      })
      return response.data.resultado
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401 && !signal?.aborted) invalidate()
      throw error
    }
  }
}

export function useQuery<T>(url: string, revision = 0) {
  const { accessToken } = useAuth()
  const request = useRequest()
  const [state,setState] = useState<{ data:T[]|null; error:string }>({data:null,error:''})
  useEffect(() => {
    const controller = new AbortController()
    setState({ data:null,error:'' })
    request<T>('GET',url,undefined,controller.signal)
      .then(data => { if (!controller.signal.aborted) setState({data,error:''}) })
      .catch(error => { if (!controller.signal.aborted) setState({data:null,error:errorMessage(error)}) })
    return () => controller.abort()
  }, [url,revision,accessToken])
  return state
}

export const Panel = styled.section`
  background: #fff;
  border: 1px solid #e1e9e5;
  border-radius: 16px;
  padding: clamp(16px,2.8vw,25px);
  min-width: 0;
  box-shadow: 0 3px 10px #192f2607;
  h2 { font-size:1.04rem; line-height:1.3; }
`
export const Row = styled.div`
  display:flex;
  flex-wrap:wrap;
  gap:14px;
  align-items:center;
`
export const Stack = styled.div`
  display:flex;
  flex-direction:column;
  gap:18px;
`
export const Heading = styled.header`
  display:flex;
  flex-wrap:wrap;
  gap:12px;
  align-items:center;
  justify-content:space-between;
  h1 { font-size:clamp(1.75rem,3vw,2.4rem); }
  p { color:#4e625a; margin-top:4px; }
`
export const Form = styled.form`
  display:flex;
  flex-wrap:wrap;
  gap:12px;
  align-items:flex-end;
  margin-top:12px;
  > label { flex:1 1 145px; min-width:0; }
  > label > input, > label > select { width:100%; }
`
const SelectField = styled.label`
  display:flex;
  flex-direction:column;
  gap:7px;
  font-weight:600;
  select { padding:10px 12px; border-radius:9px; min-height:46px; background:white; color:#152923; border:1px solid #d7e0d9; font:inherit; }
`
export function Select({ label,name,value,children,required,onChange }: {
  label:string; name:string; value?:string; children:ReactNode; required?:boolean;
  onChange?: (event: ChangeEvent<HTMLSelectElement>)=>void;
}) {
  return <SelectField>{label}<select name={name} value={value} required={required} onChange={onChange}>{children}</select></SelectField>
}
export function Status({ error, loading }: {error:string; loading?:boolean}) {
  if (error) return <ErrorMessage>{error}</ErrorMessage>
  return loading ? <p role="status">Carregando dados…</p> : null
}
export function moneyInput(value: FormDataEntryValue|null) {
  const entered = String(value ?? '').trim().replace(',','.')
  const match = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/.exec(entered)
  if (!match) throw new Error('Informe um valor com até duas casas decimais.')
  return match[1]+'.'+(match[2] ?? '').padEnd(2,'0')
}
