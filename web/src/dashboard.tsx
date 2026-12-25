import { useEffect, useRef, useState } from 'react'
import type { Chart as ChartInstance, ChartConfiguration, ChartConfigurationCustomTypesPerDataset, ChartType } from 'chart.js'
import { styled } from 'styled-components'
import { Input } from './components.js'
import { currency, Heading, Panel, Row, Stack, Status, today, useQuery } from './finance.js'
import { useAuth } from './auth.js'

type DashboardData = {
  mesReferencia:string;
  saldo:string; receitas:string; despesas:string; resultado:string;
  meses:{ mes:string; receitas:string; despesas:string; resultado:string }[];
  categorias:{ categoria:string; valor:string }[];
}
const Charts = styled(Row)`
  align-items:stretch;
  > section { flex:1 1 420px; }
`
const Metric = styled(Panel)<{ $primary?:boolean }>`
  flex:1 1 180px;
  color:${p=>p.$primary?'white':'#152923'};
  background:${p=>p.$primary?'#084e3a':'white'};
  span { display:block; font-size:.86rem; margin-bottom:10px; }
  strong { font-size:clamp(1.15rem,2.3vw,1.65rem); font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
`
const ChartArea = styled.div<{ $unavailable:boolean }>`
  position:relative;
  width:100%;
  height:285px;
  margin-top:10px;
  display:${p=>p.$unavailable?'none':'block'};
`
const DataDetails = styled.details`
  margin-top:10px;
  summary { cursor:pointer; color:#36554a; }
  ul { padding-left:20px; }
`

function Chart<T extends ChartType>({ title, config, summary }: {
  title:string
  config:ChartConfiguration<T, number[], string> | ChartConfigurationCustomTypesPerDataset<T, number[], string>
  summary:string[]
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [unavailable,setUnavailable] = useState(false)
  useEffect(() => {
    const canvas = ref.current
    if (!summary.length || !canvas) return
    let mounted = true
    let chart: ChartInstance<T, number[], string> | undefined
    setUnavailable(false)
    void import('chart.js/auto').then(({default:ChartJs}) => {
      if (!mounted) return
      try {
        chart = new ChartJs<T, number[], string>(canvas,config)
        if (!chart.ctx) throw new Error('O canvas do gráfico está indisponível.')
      } catch (error) {
        const partial = chart ?? ChartJs.getChart(canvas)
        chart = undefined
        partial?.destroy()
        throw error
      }
    }).catch(() => {
      if (mounted) setUnavailable(true)
    })
    return () => { mounted = false; chart?.destroy() }
  }, [config,summary.length])
  return <Panel>
    <h2>{title}</h2>
    {!summary.length && <p>Sem movimentações no período.</p>}
    {summary.length > 0 && <>
      <ChartArea $unavailable={unavailable} aria-hidden="true"><canvas ref={ref} /></ChartArea>
      {unavailable && <p role="status">Gráfico indisponível. Os valores seguem abaixo.</p>}
      <DataDetails open={unavailable || undefined}><summary>Valores do gráfico</summary>
        <ul>{summary.map(line=><li key={line}>{line}</li>)}</ul>
      </DataDetails>
    </>}
  </Panel>
}

const colors = ['#059669','#245b48','#72bd93','#e4a84b','#4475a2','#a2609d']
const plotOptions = { responsive:true, maintainAspectRatio:false, locale:'pt-BR' }
const axisCurrency = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL', notation:'compact' })

export function Dashboard() {
  const { user } = useAuth()
  const [month,setMonth] = useState(user?.somenteLeitura ? '' : today().slice(0,7))
  const {data,error} = useQuery<DashboardData>(month ? '/dashboard?mes='+month : '/dashboard')
  const current = data?.[0]
  const monthly = current?.meses ?? []
  const categories = current?.categorias ?? []
  const flow:ChartConfigurationCustomTypesPerDataset<'bar'|'line', number[], string> & {type:'bar'} = {
    type:'bar',
    data:{
      labels:monthly.map(m=>m.mes.split('-').reverse().join('/')),
      datasets:[
        {type:'bar',label:'Receitas',data:monthly.map(m=>Number(m.receitas)),backgroundColor:colors[0],order:1},
        {type:'bar',label:'Despesas',data:monthly.map(m=>Number(m.despesas)),backgroundColor:colors[1],order:1},
        {type:'line',label:'Resultado',data:monthly.map(m=>Number(m.resultado)),borderColor:colors[2],backgroundColor:colors[2],order:0},
      ],
    },
    options:{
      ...plotOptions, interaction:{mode:'index',intersect:false},
      scales:{y:{title:{display:true,text:'Valor em reais'},ticks:{callback:value=>axisCurrency.format(Number(value))}}},
      plugins:{
        legend:{position:'bottom',labels:{sort:(a,b)=>(a.datasetIndex ?? 0)-(b.datasetIndex ?? 0)}},
        tooltip:{callbacks:{label:({dataIndex,datasetIndex,dataset})=>{
          const m = monthly[dataIndex]
          return dataset.label+': '+currency([m.receitas,m.despesas,m.resultado][datasetIndex])
        }}},
      },
    },
  }
  const breakdown:ChartConfiguration<'doughnut', number[], string> = {
    type:'doughnut',
    data:{
      labels:categories.map(c=>c.categoria),
      datasets:[{label:'Despesas',data:categories.map(c=>Number(c.valor)),backgroundColor:colors}],
    },
    options:{
      ...plotOptions, cutout:'65%',
      plugins:{
        legend:{position:'bottom'},
        tooltip:{callbacks:{label:({dataIndex,label})=>label+': '+currency(categories[dataIndex].valor)}},
      },
    },
  }
  return <Stack>
    <Heading><div><h1>Visão geral</h1><p>Acompanhe seu saldo e o resultado do mês.</p></div>
      <Input label="Mês de referência" type="month" min="2000-01" max="2099-12" value={month || current?.mesReferencia || ''}
        onChange={event=>{ if (/^20\d{2}-\d{2}$/.test(event.target.value)) setMonth(event.target.value) }} />
    </Heading>
    <Status error={error} loading={!current} />
    {current && <>
      <Row>{[
        ['Saldo total',current.saldo],['Receitas do mês',current.receitas],
        ['Despesas do mês',current.despesas],['Resultado do mês',current.resultado],
      ].map(([label,value],index)=><Metric key={label} $primary={index===0}><span>{label}</span><strong>{currency(value)}</strong></Metric>)}</Row>
      <Charts>
        <Chart<'bar'|'line'> title="Evolução financeira" config={flow} summary={monthly.map(m=>`${m.mes}: receitas ${currency(m.receitas)}, despesas ${currency(m.despesas)}, resultado ${currency(m.resultado)}`)} />
        <Chart<'doughnut'> title="Despesas por categoria" config={breakdown} summary={categories.map(c=>c.categoria+' · '+currency(c.valor))} />
      </Charts>
    </>}
  </Stack>
}
