import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { styled, ThemeProvider } from 'styled-components'
import { api, AuthProvider, errorMessage, useAuth, type Envelope } from './auth.js'
import { Actions, Button, ErrorMessage, Input, Loading, Modal } from './components.js'
import { GlobalStyle, theme } from './theme.js'
import { Dashboard } from './dashboard.js'
import { Catalog, Entries } from './management.js'

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 18px clamp(18px, 5vw, 72px);
  background: ${({ theme }) => theme.dark};
  color: white;
  a { color: white; font-weight: 650; text-decoration: none; }
`

const Main = styled.main`
  max-width: 1020px;
  margin: auto;
  padding: clamp(22px, 5vw, 56px) clamp(16px, 4vw, 36px);
`

const AuthLayout = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 16px;
`

const Card = styled.section`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: clamp(20px, 4vw, 36px);
  border: 1px solid ${({ theme }) => theme.line};
  border-radius: ${({ theme }) => theme.radius};
  background: ${({ theme }) => theme.surface};
  h1 { font-size: clamp(1.9rem, 4vw, 2.65rem); }
`

const Intro = styled(Card)`
  flex: 1 1 265px;
  justify-content: center;
  color: ${({ theme }) => theme.dark};
  background: ${({ theme }) => theme.accent};
  h2 { font-size: clamp(1.45rem, 3vw, 2.15rem); line-height: 1.2; }
`

const FormCard = styled(Card)`
  flex: 1.2 1 320px;
  min-width: 0;
`

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 15px;
`

const Muted = styled.p`color: ${({ theme }) => theme.muted};`
const showSignup = import.meta.env.MODE !== 'vercel'
function SessionStatus() {
  const auth = useAuth()
  const [retrying, setRetrying] = useState(false)
  if (auth.loading) return <Loading />
  if (!auth.restoreError) return null
  return (
    <Card>
      <ErrorMessage>{auth.restoreError}</ErrorMessage>
      <Button disabled={retrying} onClick={async () => {
        setRetrying(true)
        try { await auth.restore() } finally { setRetrying(false) }
      }}>Tentar novamente</Button>
    </Card>
  )
}

function AccessForm({ signup = false }: { signup?: boolean }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [demoAvailable, setDemoAvailable] = useState(false)
  useEffect(() => {
    if (signup) return
    const controller = new AbortController()
    void api.get<Envelope<{ disponivel: boolean }>>('/auth/demo', { signal: controller.signal })
      .then(response => setDemoAvailable(response.data.resultado[0]?.disponivel === true))
      .catch(() => { if (!controller.signal.aborted) setDemoAvailable(false) })
    return () => controller.abort()
  }, [signup])
  if (auth.loading) return <SessionStatus />
  if (auth.user) return <Navigate to="/dashboard" replace />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const credentials = { email: String(fields.get('email')), senha: String(fields.get('senha')) }
    if (new TextEncoder().encode(credentials.senha).length > 72) {
      setError('A senha deve ter até 72 bytes em UTF-8.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (signup) {
        await auth.register({ ...credentials, nome: String(fields.get('nome')) })
        navigate('/login', { replace: true, state: { registered: true } })
      } else {
        await auth.login(credentials)
        navigate('/dashboard', { replace: true })
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function enterDemo() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await auth.loginDemo()
      navigate('/dashboard', { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <Intro as="aside">
        <h2>Seu dinheiro, em perspectiva</h2>
        <p>Organize contas, acompanhe seus gastos e saiba quanto sobra a cada mês.</p>
      </Intro>
      <FormCard>
        <h1>{signup ? 'Criar conta' : 'Entrar'}</h1>
        {!signup && location.state?.registered && <p role="status">Conta criada. Entre para continuar.</p>}
        {(error || auth.restoreError) && <ErrorMessage>{error || auth.restoreError}</ErrorMessage>}
        <Form onSubmit={submit} aria-busy={busy}>
          {signup && <Input label="Nome" name="nome" autoComplete="name" minLength={2} maxLength={100} required />}
          <Input label="E-mail" name="email" type="email" autoComplete="email" maxLength={254} required />
          <Input label="Senha" name="senha" type="password" autoComplete={signup ? 'new-password' : 'current-password'}
            minLength={12} maxLength={72} required aria-describedby={signup ? 'password-help' : undefined} />
          {signup && <Muted id="password-help">Use pelo menos 12 caracteres e até 72 bytes.</Muted>}
          <Button type="submit" disabled={busy}>{busy ? 'Aguarde…' : signup ? 'Criar conta' : 'Entrar'}</Button>
        </Form>
        {!signup && demoAvailable && (
          <Button type="button" disabled={busy} onClick={() => void enterDemo()}>Experimentar demonstração</Button>
        )}
        {signup && <p>Já tem conta? <Link to="/login">Entrar</Link></p>}
        {!signup && showSignup && <p>Primeiro acesso? <Link to="/cadastro">Criar conta</Link></p>}
      </FormCard>
    </AuthLayout>
  )
}

function ProtectedRoute() {
  const auth = useAuth()
  if (auth.loading || auth.restoreError) return <SessionStatus />
  return auth.user ? <Outlet /> : <Navigate to="/login" replace />
}


const Shell = styled.div`
  min-height:100vh;
  display:flex;
  @media(max-width:800px) { flex-direction:column; }
`
const Sidebar = styled.aside`
  position:sticky;
  top:0;
  flex:0 0 226px;
  height:100vh;
  padding:24px 15px;
  background:#102e24;
  color:white;
  display:flex;
  flex-direction:column;
  gap:28px;
  .brand { color:white; text-decoration:none; font-weight:800; font-size:1.37rem; padding:0 9px; }
  .brand span { color:#79e2b2; }
  nav { display:flex; flex-direction:column; gap:5px; }
  nav a { text-decoration:none; color:#e7f4ed; padding:10px 12px; border-radius:9px; }
  nav a:hover, nav a[aria-current='page'] { color:white; background:#275241; }
  .account { margin-top:auto; padding:9px; display:flex; flex-direction:column; gap:8px; overflow-wrap:anywhere; }
  .account button { color:white; background:transparent; border:1px solid #58816e; }
  @media(max-width:800px) {
    position:static; height:auto; flex:0 0 auto; padding:12px 14px; gap:9px;
    nav { flex-direction:row; flex-wrap:wrap; }
    nav a { padding:6px 9px; font-size:.9rem; }
    .account { flex-direction:row; align-items:center; justify-content:space-between; margin:0; padding:0 8px; }
    .account button { min-height:36px; padding:4px 11px; }
  }
`
const Workspace = styled.main`
  flex:1;
  min-width:0;
  max-width:1490px;
  padding:clamp(16px,4vw,45px);
`

function FinTrackLayout() {
  const { user,logout } = useAuth()
  const [confirm,setConfirm] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')

  async function endSession() {
    setBusy(true); setError('')
    try { await logout(); setConfirm(false) }
    catch (failure) { setError(errorMessage(failure)) }
    finally { setBusy(false) }
  }

  return <Shell>
    <Sidebar>
      <Link className="brand" to="/dashboard">Fin<span>Track</span></Link>
      <nav aria-label="Navegação principal">
        <NavLink to="/dashboard">Visão geral</NavLink>
        <NavLink to="/movimentacoes">Movimentações</NavLink>
        <NavLink to="/cadastros">Contas e categorias</NavLink>
      </nav>
      <div className="account"><span>{user?.nome}</span>
        <Button onClick={()=>{setError('');setConfirm(true)}}>Sair</Button>
      </div>
    </Sidebar>
    <Workspace>
      {user?.somenteLeitura && <p>Conta de demonstração em modo somente leitura. Todos os dados são fictícios.</p>}
      <Outlet />
    </Workspace>
    {confirm && <Modal title="Encerrar sessão?" close={()=>{if (!busy) setConfirm(false)}}>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Actions><Button disabled={busy} onClick={()=>setConfirm(false)}>Cancelar</Button>
        <Button disabled={busy} onClick={endSession}>{busy?'Saindo…':'Confirmar saída'}</Button></Actions>
    </Modal>}
  </Shell>
}

function PublicLayout() {
  return <><Header><Link to="/">FinTrack</Link></Header><Main><Outlet /></Main></>
}

function App() {
  return <ThemeProvider theme={theme}>
    <GlobalStyle />
    <BrowserRouter><AuthProvider><Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route element={<PublicLayout />}>
        <Route path="/login" element={<AccessForm key="login" />} />
        <Route path="/cadastro" element={showSignup ? <AccessForm key="signup" signup /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Card><h1>Página não encontrada</h1><Link to="/">Voltar ao início</Link></Card>} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<FinTrackLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/movimentacoes" element={<Entries />} />
          <Route path="/cadastros" element={<Catalog />} />
        </Route>
      </Route>
    </Routes></AuthProvider></BrowserRouter>
  </ThemeProvider>
}

createRoot(document.getElementById('root')!).render(<App />)
