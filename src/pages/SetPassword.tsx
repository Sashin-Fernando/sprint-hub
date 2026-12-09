import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { errorText, supabase } from '../lib/supabase'
import { Alert, Button, Field, Input, Spinner } from '../components/ui'
import { Logo } from '../components/Layout'

/** Landing page for invitation and password-reset links. */
export default function SetPassword() {
  const { session, profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [waited, setWaited] = useState(false)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), 2500)
    return () => clearTimeout(t)
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (pw.length < 8) return setError('Use at least 8 characters.')
    if (pw !== pw2) return setError('The two passwords do not match.')
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) {
      setBusy(false)
      return setError(errorText(error))
    }
    if (profile?.role === 'athlete') await supabase.rpc('mark_my_account_active')
    await refreshProfile()
    navigate(profile?.role === 'athlete' ? '/me' : '/', { replace: true })
  }

  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-[480px] rounded-[var(--radius-card)] bg-surface p-8">
        <Logo />
        <h1 className="display mt-10 text-[40px]">Set your password</h1>
        {!session && !waited && (
          <div className="mt-8 flex items-center gap-3 text-muted">
            <Spinner /> Checking your link…
          </div>
        )}
        {!session && waited && (
          <div className="mt-6">
            <Alert tone="warn">This link has expired or was already used. Ask your data entry officer to resend the invitation, or use "Forgot password?" on the sign-in page.</Alert>
            <Button variant="secondary" className="mt-6" onClick={() => navigate('/login')}>
              Go to sign in
            </Button>
          </div>
        )}
        {session && (
          <form onSubmit={submit} className="mt-6 space-y-5">
            <p className="text-muted">
              Signed in as <strong className="text-ink">{session.user.email}</strong>
              {session.user.user_metadata?.athlete_uid && (
                <>
                  {' '}
                  · athlete ID <span className="font-mono">{String(session.user.user_metadata.athlete_uid)}</span>
                </>
              )}
            </p>
            <Field label="New password" hint="At least 8 characters">
              <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
            </Field>
            <Field label="Repeat password">
              <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" disabled={busy} className="h-14 w-full">
              {busy ? 'Saving…' : 'Save password and continue'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
