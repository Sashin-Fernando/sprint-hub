import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { errorText, isConfigured, supabase } from '../lib/supabase'
import { Alert, Button, Field, Input } from '../components/ui'
import { Logo } from '../components/Layout'

const DEMO_PASSWORD = 'SprintHub2026!'
const DEMO_ACCOUNTS = [
  { email: 'admin@sprinthub.demo', who: 'Administrator' },
  { email: 'officer@sprinthub.demo', who: 'Data entry officer' },
  { email: 'coach@sprinthub.demo', who: 'Coach, Lakeside Central College' },
  { email: 'athlete@sprinthub.demo', who: 'Athlete' },
]
const showDemo = import.meta.env.VITE_SHOW_DEMO_ACCOUNTS !== 'false'

export default function Login() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stats, setStats] = useState<{ athletes: number; schools: number; clubs: number } | null>(null)

  useEffect(() => {
    supabase.rpc('public_stats').then(({ data }) => data && setStats(data))
  }, [])

  if (session) return <Navigate to={from} replace />

  async function signIn(e?: FormEvent, override?: { email: string; password: string }) {
    e?.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const creds = override ?? { email, password }
    const { error } = await supabase.auth.signInWithPassword(creds)
    setBusy(false)
    if (error) setError(error.message === 'Invalid login credentials' ? 'E-mail or password is wrong.' : error.message)
    else navigate(from, { replace: true })
  }

  async function forgot() {
    if (!email) {
      setError('Type your e-mail first, then press "Forgot password?".')
      return
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/set-password` })
    if (error) setError(errorText(error))
    else setNotice('If that e-mail has an account, a reset link is on its way.')
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#141110] p-10 text-white lg:flex">
        <Logo dark />
        <div className="absolute -right-40 -top-40 size-[520px] rounded-full border-[90px] border-[#e8531f]/90" aria-hidden />
        <div className="relative max-w-xl">
          <p className="mb-6 text-[17px] text-white/70">Sri Lanka youth sprints · U12 to U19</p>
          <h1 className="display text-[76px]">One athlete. One ID. Every race.</h1>
          <p className="mt-8 text-[19px] leading-relaxed text-white/80">
            Schools, clubs and officials share one record per athlete. Results go in once, leaderboards update after every meet.
          </p>
        </div>
        <div className="relative flex gap-4">
          <div className="w-52 rounded-[24px] bg-[#e8531f] p-5">
            <div className="text-[40px]">{stats?.athletes ?? '—'}</div>
            <div className="text-[15px] text-white/90">athletes, one ID each</div>
          </div>
          <div className="w-52 rounded-[24px] bg-white/10 p-5">
            <div className="text-[40px]">3</div>
            <div className="text-[15px] text-white/80">events: 100m, 200m, 400m</div>
          </div>
          <div className="w-52 rounded-[24px] bg-white/10 p-5">
            <div className="text-[40px]">{stats ? stats.schools + stats.clubs : '—'}</div>
            <div className="text-[15px] text-white/80">schools and clubs</div>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center bg-bg p-6">
        <div className="w-full max-w-[520px]">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <h2 className="display text-[44px]">Sign in</h2>
          <p className="mt-3 text-[17px] text-muted">Use the account from your invitation e-mail.</p>

          {!isConfigured && (
            <div className="mt-6">
              <Alert tone="warn">
                Supabase is not configured. Copy <code>.env.example</code> to <code>.env</code> and set <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code>.
              </Alert>
            </div>
          )}

          <form onSubmit={signIn} className="mt-8 space-y-5">
            <Field label="E-mail">
              <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.lk" />
            </Field>
            <Field label="Password">
              <div className="relative">
                <Input
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-20"
                />
                <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-5 top-1/2 -translate-y-1/2 text-[15px] text-muted hover:text-ink">
                  {show ? 'Hide' : 'Show'}
                </button>
              </div>
            </Field>
            <div className="flex justify-end">
              <button type="button" onClick={forgot} className="text-[15px] text-muted hover:text-ink">
                Forgot password?
              </button>
            </div>
            {error && <Alert>{error}</Alert>}
            {notice && <Alert tone="good">{notice}</Alert>}
            <Button type="submit" disabled={busy} className="h-14 w-full text-[17px]">
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          {showDemo && (
            <details className="mt-8 rounded-[24px] bg-surface p-5">
              <summary className="cursor-pointer text-[15px]">
                Demo accounts (click to sign in) · password <code className="font-mono">{DEMO_PASSWORD}</code>
              </summary>
              <ul className="mt-3 space-y-1">
                {DEMO_ACCOUNTS.map((a) => (
                  <li key={a.email}>
                    <button
                      onClick={() => {
                        setEmail(a.email)
                        setPassword(DEMO_PASSWORD)
                        void signIn(undefined, { email: a.email, password: DEMO_PASSWORD })
                      }}
                      className="flex w-full justify-between rounded-2xl px-3 py-2 text-left hover:bg-sunken"
                    >
                      <span>{a.who}</span>
                      <span className="font-mono text-[13px] text-muted">{a.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-8 text-center text-sm text-muted">Athletes do not sign up here: your data entry officer sends you an invitation by e-mail and SMS.</p>
        </div>
      </section>
    </div>
  )
}
