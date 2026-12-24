import { useRef, useState, type FormEvent } from 'react'
import { styled } from 'styled-components'
import { errorMessage, useAuth } from './auth.js'
import { Actions, Button, Input, Modal } from './components.js'
import { currency, dateLabel, Form, Heading, labels, moneyInput, Panel, Row, Select, Stack, Status, today,
  useQuery, useRequest, type Account, type Category, type Entry, type Page } from './finance.js'

const Secondary = styled(Button)`
  background:white;
  color:#17533d;
  border-color:#cddbd3;
  &:hover { background:#edf6f0; }
`
const TableRegion = styled.div`
  min-width:0;
  max-width:100%;
  overflow-x:auto;
  overscroll-behavior-x:contain;
  table { border-collapse:collapse; width:100%; text-align:left; }
  th,td { padding:12px 10px; border-bottom:1px solid #e5ede8; vertical-align:top; }
  td { font-size:.93rem; overflow-wrap:anywhere; }
  th { font-size:.78rem; color:#456359; }
  td:first-child { min-width:155px; max-width:310px; }
  td:nth-child(3) { min-width:175px; max-width:285px; }
  th:nth-child(6),td:nth-child(6) { text-align:right; }
  td:last-child { text-align:right; }
  .date,.amount,.type { white-space:nowrap; }
  .amount { font-variant-numeric:tabular-nums; }
  @media(max-width:800px) { display:none; }
`
const EntryCards = styled.ul`
  display:none;
  margin:0;
  padding:0;
  list-style:none;
  li { display:flex; flex-direction:column; gap:8px; padding:12px 0; border-bottom:1px solid #e5ede8; }
  header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:baseline; gap:4px 12px; }
  header strong:first-child { flex:1 1 120px; min-width:0; overflow-wrap:anywhere; }
  .amount { font-variant-numeric:tabular-nums; white-space:nowrap; }
  .details { color:#456359; font-size:.9rem; overflow-wrap:anywhere; }
  @media(max-width:800px) { display:block; }
`
const Sheet = styled(Panel)`
  flex:1 1 360px;
  ul { list-style:none; padding:0; margin:10px 0 0; }
  li { display:flex; justify-content:space-between; gap:12px; padding:10px 0; border-bottom:1px solid #e5ede8; }
`
const SmallButton = styled(Secondary)`font-size:.83rem; padding:5px 9px; white-space:nowrap;`
const FormPanel = styled(Panel)`margin-bottom:2px;`

export function Catalog() {
  const readOnly = useAuth().user?.somenteLeitura
  const [revision,setRevision] = useState(0)
  const [error,setError] = useState('')
  const [success,setSuccess] = useState('')
  const [busy,setBusy] = useState(false)
  const accounts = useQuery<Account>('/contas',revision)
  const categories = useQuery<Category>('/categorias',revision)
  const request = useRequest()

  async function save(event: FormEvent<HTMLFormElement>, account: boolean) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setError(''); setSuccess(''); setBusy(true)
    try {
      const common = {nome:fields.get('nome'),tipo:fields.get('tipo')}
      let payload:object = common
      if (account) {
        try { payload = {...common,saldoInicial:moneyInput(fields.get('saldo'))} }
        catch (failure) { setError((failure as Error).message); return }
      }
      await request('POST',account?'/contas':'/categorias',payload)
      form.reset()
      setRevision(current=>current+1)
      setSuccess(account?'Conta criada.':'Categoria criada.')
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  return <Stack>
    <Heading><div><h1>Contas e categorias</h1><p>Organize onde o dinheiro fica e como ele é movimentado.</p></div></Heading>
    <Status error={error} />{success && <p role="status">{success}</p>}
    <Row style={{alignItems:'stretch'}}>
      <Sheet><h2>Contas e carteiras</h2>
        {!readOnly && <Form onSubmit={e=>void save(e,true)}>
          <Input name="nome" label="Nome da conta" minLength={2} maxLength={80} required />
          <Select name="tipo" label="Tipo" required>
            {['corrente','poupanca','carteira','investimento'].map(type=><option key={type} value={type}>{labels[type]}</option>)}
          </Select>
          <Input name="saldo" label="Saldo inicial (R$)" inputMode="decimal" defaultValue="0,00" required />
          <Button disabled={busy}>Criar conta</Button>
        </Form>}
        <Status error={accounts.error} loading={!accounts.data} />
        {accounts.data?.length===0 && <p>Nenhuma conta cadastrada.</p>}
        {accounts.data && <ul>{accounts.data.map(a=><li key={a.id}><span>{a.nome} · {labels[a.tipo]}</span><strong>{currency(a.saldo)}</strong></li>)}</ul>}
      </Sheet>
      <Sheet><h2>Categorias</h2>
        {!readOnly && <Form onSubmit={e=>void save(e,false)}>
          <Input name="nome" label="Nome da categoria" minLength={2} maxLength={80} required />
          <Select name="tipo" label="Tipo" required><option value="despesa">Despesa</option><option value="receita">Receita</option></Select>
          <Button disabled={busy}>Criar categoria</Button>
        </Form>}
        <Status error={categories.error} loading={!categories.data} />
        {categories.data?.length===0 && <p>Nenhuma categoria cadastrada.</p>}
        {categories.data && <ul>{categories.data.map(c=><li key={c.id}><span>{c.nome}</span><span>{labels[c.tipo]}</span></li>)}</ul>}
      </Sheet>
    </Row>
  </Stack>
}

function EntryEditor({ entry, accounts, categories, onSaved, onClose }: {
  entry:Entry|null; accounts:Account[]; categories:Category[]; onSaved:()=>void; onClose:()=>void;
}) {
  const [type,setType] = useState<Entry['tipo']>(entry?.tipo ?? 'despesa')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [source,setSource] = useState(entry ? String(entry.contaId) : '')
  const [destination,setDestination] = useState(entry?.destinoId ? String(entry.destinoId) : '')
  const [category,setCategory] = useState(entry?.categoriaId ? String(entry.categoriaId) : '')
  const lastTransfer = useRef<{payload:string; referencia:string}|null>(null)
  const request = useRequest()

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    const fields = new FormData(event.currentTarget)
    try {
      let valor:string
      try { valor = moneyInput(fields.get('valor')) }
      catch (failure) { setError((failure as Error).message); return }
      if (valor === '0.00') { setError('Informe um valor maior que zero.'); return }
      const common = {contaId:Number(source),descricao:fields.get('descricao'),data:fields.get('data'),valor}
      if (type === 'transferencia') {
        const transfer = {...common,destinoId:Number(destination)}
        if (entry) {
          await request('PUT','/transferencias/'+entry.id,transfer)
        } else {
          const payload = JSON.stringify(transfer)
          if (lastTransfer.current?.payload !== payload) lastTransfer.current = {payload,referencia:crypto.randomUUID()}
          await request('POST','/transferencias',{...transfer,referencia:lastTransfer.current.referencia})
        }
      } else {
        await request(entry?'PUT':'POST',entry?'/lancamentos/'+entry.id:'/lancamentos',
          {...common,categoriaId:Number(category),tipo:type})
      }
      onSaved()
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  return <FormPanel><h2>{entry?'Editar movimentação':'Nova movimentação'}</h2>
    <Status error={error} />
    <Form onSubmit={save} aria-busy={busy}>
      <Select name="tipo" label="Tipo" value={type} onChange={event=>{
        setType(event.target.value as Entry['tipo']); setCategory('')
      }}>
        {entry?.tipo !== 'transferencia' && <><option value="despesa">Despesa</option><option value="receita">Receita</option></>}
        {(!entry || entry.tipo==='transferencia') && <option value="transferencia">Transferência</option>}
      </Select>
      <Select name="conta" label={type==='transferencia'?'Conta de origem':'Conta'} value={source} required onChange={event=>{
        setSource(event.target.value); if (event.target.value===destination) setDestination('')
      }}>
        <option value="">Selecione</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.nome}</option>)}
      </Select>
      {type === 'transferencia' ? <Select name="destino" label="Conta de destino" required value={destination} onChange={e=>setDestination(e.target.value)}>
        <option value="">Selecione</option>{accounts.filter(a=>String(a.id)!==source).map(a=><option key={a.id} value={a.id}>{a.nome}</option>)}
      </Select> : <Select name="categoria" label="Categoria" required value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">Selecione</option>{categories.filter(c=>c.tipo===type).map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}
      </Select>}
      <Input name="descricao" label="Descrição" defaultValue={entry?.descricao} minLength={2} maxLength={160} required />
      <Input name="valor" label="Valor (R$)" inputMode="decimal" defaultValue={entry?.valor.replace('.',',')} required />
      <Input name="data" label="Data" type="date" min="2000-01-01" max="2099-12-31" defaultValue={entry?.data ?? today()} required />
      <Secondary type="button" disabled={busy} onClick={onClose}>Cancelar</Secondary><Button disabled={busy}>{busy?'Salvando…':'Salvar'}</Button>
    </Form>
  </FormPanel>
}

const emptyFilters = {inicio:'',fim:'',contaId:'',categoriaId:'',tipo:''}
export function Entries() {
  const readOnly = useAuth().user?.somenteLeitura
  const [revision,setRevision] = useState(0)
  const [filters,setFilters] = useState(emptyFilters)
  const [page,setPage] = useState(1)
  const [editor,setEditor] = useState<Entry|null|false>(false)
  const [remove,setRemove] = useState<Entry|null>(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [success,setSuccess] = useState('')
  const accounts = useQuery<Account>('/contas')
  const categories = useQuery<Category>('/categorias')
  const params = new URLSearchParams({pagina:String(page)})
  for (const [key,value] of Object.entries(filters)) if (value) params.set(key,value)
  const entries = useQuery<Page>('/lancamentos?'+params.toString(),revision)
  const data = entries.data?.[0]
  const request = useRequest()
  const pages = Math.max(1,Math.ceil((data?.total ?? 0)/(data?.porPagina ?? 15)))

  function filter(key: keyof typeof emptyFilters, value: string) {
    setFilters(current=>({...current,[key]:value}))
    setPage(1)
  }
  async function confirmDelete() {
    if (!remove || busy) return
    setBusy(true); setError('')
    try {
      await request('DELETE','/lancamentos/'+remove.id)
      if (data?.itens.length===1 && page>1) setPage(page-1)
      setRevision(current=>current+1); setRemove(null); setSuccess('Movimentação excluída.')
    } catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  function entryActions(item: Entry) {
    return <Actions style={{gap:5,flexWrap:'nowrap'}}>
      <SmallButton onClick={()=>{setSuccess('');setEditor(item)}}>Editar</SmallButton>
      <SmallButton onClick={()=>{setSuccess('');setError('');setRemove(item)}}>Excluir</SmallButton>
    </Actions>
  }

  return <Stack>
    <Heading><div><h1>Movimentações</h1><p>{readOnly ? 'Consulte e filtre receitas, despesas e transferências.' : 'Consulte, filtre e registre receitas, despesas e transferências.'}</p></div>
      {!readOnly && <Button disabled={!accounts.data?.length || !categories.data} onClick={()=>{setSuccess('');setEditor(null)}}>Nova movimentação</Button>}
    </Heading>
    <Status error={accounts.error || categories.error} />
    {accounts.data?.length===0 && <p>Cadastre uma conta para registrar movimentações.</p>}
    {success && <p role="status">{success}</p>}
    {editor!==false && accounts.data && categories.data && <EntryEditor key={editor?.id ?? 'novo'} entry={editor}
      accounts={accounts.data} categories={categories.data} onClose={()=>setEditor(false)} onSaved={()=>{
        setEditor(false); setPage(1); setRevision(current=>current+1); setSuccess('Movimentação salva.')
      }} />}
    <Panel><h2>Filtros</h2>
      <Form as="div">
        <Input label="Início" type="date" value={filters.inicio} onChange={e=>filter('inicio',e.target.value)} />
        <Input label="Fim" type="date" value={filters.fim} onChange={e=>filter('fim',e.target.value)} />
        <Select label="Conta" name="conta" value={filters.contaId} onChange={e=>filter('contaId',e.target.value)}>
          <option value="">Todas</option>{accounts.data?.map(a=><option key={a.id} value={a.id}>{a.nome}</option>)}
        </Select>
        <Select label="Categoria" name="categoria" value={filters.categoriaId} onChange={e=>filter('categoriaId',e.target.value)}>
          <option value="">Todas</option>{categories.data?.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
        <Select label="Tipo" name="tipo" value={filters.tipo} onChange={e=>filter('tipo',e.target.value)}>
          <option value="">Todos</option>{['receita','despesa','transferencia'].map(t=><option key={t} value={t}>{labels[t]}</option>)}
        </Select>
        <Secondary onClick={()=>{setFilters(emptyFilters);setPage(1)}}>Limpar</Secondary>
      </Form>
    </Panel>
    <Panel>
      <Status error={entries.error} loading={!data} />
      {data?.itens.length===0 && <p>Nenhuma movimentação para estes filtros.</p>}
      {data && data.itens.length>0 && <>
        <TableRegion tabIndex={0} role="region" aria-label="Tabela de movimentações">
          <table><thead><tr>{['Descrição','Data','Conta','Categoria','Tipo','Valor'].map(label=><th key={label} scope="col">{label}</th>)}{!readOnly && <th scope="col">Ações</th>}</tr></thead>
          <tbody>{data.itens.map(item=><tr key={item.id}>
            <td>{item.descricao}</td><td className="date">{dateLabel(item.data)}</td>
            <td>{item.conta}{item.destino && <><br />→ {item.destino}</>}</td><td>{item.categoria ?? '—'}</td>
            <td className="type">{labels[item.tipo]}</td><td className="amount">{currency(item.valor)}</td>
            {!readOnly && <td>{entryActions(item)}</td>}
          </tr>)}</tbody></table>
        </TableRegion>
        <EntryCards aria-label="Movimentações">
          {data.itens.map(item=><li key={item.id}>
            <header><strong>{item.descricao}</strong><strong className="amount">{currency(item.valor)}</strong></header>
            <p className="details">{labels[item.tipo]} · <time dateTime={item.data}>{dateLabel(item.data)}</time>
              {item.categoria && ' · '+item.categoria}</p>
            <p className="details">Conta: {item.conta}{item.destino && <><br />Destino: {item.destino}</>}</p>
            {!readOnly && entryActions(item)}
          </li>)}
        </EntryCards>
        <Row style={{justifyContent:'space-between',marginTop:12}}>
          <span>Página {data.pagina} de {pages} · {data.total} registros</span>
          <Actions><SmallButton disabled={page<=1} onClick={()=>setPage(page-1)}>Anterior</SmallButton>
            <SmallButton disabled={page>=pages} onClick={()=>setPage(page+1)}>Próxima</SmallButton></Actions>
        </Row>
      </>}
    </Panel>
    {remove && <Modal title="Excluir movimentação?" close={()=>{if (!busy) setRemove(null)}}>
      <p>O lançamento “{remove.descricao}” será removido e o saldo será atualizado.</p>
      <Status error={error} /><Actions>
        <Secondary disabled={busy} onClick={()=>setRemove(null)}>Cancelar</Secondary>
        <Button disabled={busy} onClick={confirmDelete}>{busy?'Excluindo…':'Excluir'}</Button>
      </Actions>
    </Modal>}
  </Stack>
}
