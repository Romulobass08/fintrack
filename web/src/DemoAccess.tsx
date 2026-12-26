import { useEffect, useState, type ComponentType, type ComponentProps } from 'react'
import type { AxiosInstance } from 'axios'
import { demoPreparing, isTemporaryReadError, readDemo } from './demo-read.js'

type Phase = 'loading' | 'available' | 'disabled' | 'unreachable' | 'invalid'

export function DemoAccess({ api, Button, disabled, enter, recover }: {
  api: AxiosInstance
  Button: ComponentType<ComponentProps<'button'>>
  disabled: boolean
  enter: () => Promise<void>
  recover: number
}) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    setPhase('loading')
    const controller = new AbortController()
    void readDemo<{ status: boolean; resultado: { disponivel: boolean }[] }>(
      api, '/auth/demo', controller.signal,
    ).then(data => {
      if (controller.signal.aborted) return
      const available = data?.resultado?.[0]?.disponivel
      if (data?.status !== true || typeof available !== 'boolean') setPhase('invalid')
      else setPhase(available ? 'available' : 'disabled')
    }).catch(error => {
      if (!controller.signal.aborted) setPhase(isTemporaryReadError(error) ? 'unreachable' : 'invalid')
    })
    return () => controller.abort()
  }, [api, revision, recover])

  if (phase === 'disabled') return null
  return <>
    <Button type="button" disabled={disabled || phase !== 'available'} onClick={() => void enter()}>
      Experimentar demonstração
    </Button>
    {phase === 'loading' && <p role="status">
      <progress aria-label="Verificando disponibilidade da demonstração" style={{ maxWidth: '100%' }} />{' '}
      {demoPreparing}
    </p>}
    {phase === 'unreachable' && <>
      <p role="alert">A demonstração continua indisponível. Tente novamente em instantes.</p>
      <Button type="button" onClick={() => { setPhase('loading'); setRevision(value => value + 1) }}>
        Tentar novamente
      </Button>
    </>}
    {phase === 'invalid' && <p role="alert">Não foi possível confirmar a configuração da demonstração.</p>}
  </>
}
