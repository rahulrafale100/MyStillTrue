import { useEffect, useState, type SubmitEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, User } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { Dashboard } from './Dashboard'
import { supabase } from './supabase'
import books from './library.svg'
import '@fontsource-variable/inter'
import './style.css'

const redirectTo = window.location.origin + '/'
const callbackFailed = [location.search.slice(1), location.hash.slice(1)]
  .some(value => new URLSearchParams(value).has('error'))

function GoogleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.57c2.09-1.92 3.27-4.75 3.27-8.09Z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.76c-.98.66-2.23 1.05-3.71 1.05-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/>
    <path fill="#FBBC05" d="M5.84 14.1a6.61 6.61 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z"/>
    <path fill="#EA4335" d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37Z"/>
  </svg>
}

type Mode = 'signup' | 'verify' | 'login' | 'forgot' | 'reset' | 'sent'

function ResetPasswordField() {
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const type = visible ? 'text' : 'password'

  return <div className="field">
    <LockKeyhole />
    {/* Mount a fresh text field on reveal so the browser drops password masking. */}
    <input key={type} id="password" name="password" required type={type}
      value={password} onChange={event => setPassword(event.currentTarget.value)}
      autoComplete={visible ? 'off' : 'new-password'} autoCapitalize="none"
      autoCorrect="off" spellCheck={false} placeholder="Enter a new password" />
    <button type="button" aria-controls="password" aria-label={visible ? 'Hide password' : 'Show password'}
      onClick={() => setVisible(previous => !previous)}>
      {visible ? <EyeOff /> : <Eye />}
    </button>
  </div>
}

function AuthPage() {
  const [session, setSession] = useState<Session | null>()
  const [mode, setMode] = useState<Mode>(location.pathname === '/signup' ? 'signup' : 'login')
  const [error, setError] = useState(callbackFailed ? 'This link is invalid or expired. Please try again.' : '')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [email, setEmail] = useState('')

  const [resent, setResent] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  useEffect(() => {
    const titles = { login: 'Sign in', signup: 'Create account', verify: 'Verify your email',
      forgot: 'Forgot password', reset: 'Reset password', sent: 'Check your email' }
    if (session && mode !== 'reset') {
      if (!/^\/(dashboard|library|responses\/[a-f0-9-]{36})$/i.test(location.pathname)) {
        history.replaceState(null, '', '/dashboard')
      }
    } else if (session !== undefined) {
      if (!session && ['/dashboard', '/library'].includes(location.pathname)) history.replaceState(null, '', '/')
      document.title = titles[mode] + ' | MyStillTrue'
    }
  }, [mode, session])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, current) => {
      if (event === 'PASSWORD_RECOVERY') setMode('reset')
      if (event === 'SIGNED_OUT') {
        history.replaceState(null, '', '/')
        change('login')
        setEmail('')
      }
      setSession(current)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function change(next: Mode) {
    setMode(next)
    setError('')
    setVisible(false)
    setShowConfirm(false)
    setResent(false)
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password') ?? '')
    if (mode === 'signup' && password !== fields.get('confirm')) {
      setError('Passwords do not match. Please re-enter your confirmation.')
      event.currentTarget.querySelector<HTMLInputElement>('#confirm')?.focus()
      return
    }
    void run(async () => {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: String(fields.get('full_name') ?? '').trim() },
            emailRedirectTo: redirectTo,
          },
        })
        if (error) throw error
        if (data.session) {
          // An immediate session indicates that email confirmation was disabled.
          await supabase.auth.signOut({ scope: 'local' })
          throw new Error('Email verification is unavailable. Please contact support.')
        }
        change('verify')
      } else if (mode === 'forgot') {
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo }).then(({ error }) => {
          if (error) throw error
        })
        change('sent')
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        change('login')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error?.code === 'email_not_confirmed') {
          change('verify')
          return
        }
        if (error) throw error
      }
    })
  }

  if (session && mode !== 'reset') return <Dashboard key={session.user.id} user={session.user} />

  return (
    <main className="auth">
      <aside>
        <div className="brand"><span><ShieldCheck /></span>MyStillTrue</div>
        <div className="intro">
          <img src={books} alt="" />
          <h2>Your AI answers,<br /><em>kept up to date.</em></h2>
          <p>Save your favorite answers, verify claims, and follow the topics that matter to you.</p>
        </div>
      </aside>
      <section><div className="panel">{renderForm()}</div></section>
    </main>
  )

  function renderForm() {
    const alert = error && <p role="alert">{error}</p>
    if (session === undefined) return <p role="status">Checking your session…</p>
    if (mode === 'verify') return <>
      <span className="mail-icon"><Mail /></span>
      <h1>Verify your email</h1>
      <p>Open the confirmation link sent to <strong>{email}</strong> to finish signing up. Check your spam folder if you can’t find it.</p>
      {alert}
      {resent && !error && <p role="status">Another verification email was requested.</p>}
      <button className="primary" disabled={busy} onClick={() => run(async () => {
        const { error } = await supabase.auth.resend({
          type: 'signup', email: email.trim(), options: { emailRedirectTo: redirectTo },
        })
        if (error) throw error
        setResent(true)
      })}>{busy ? 'Sending…' : 'Resend verification email'}</button>
      <div className="switch"><a href="/">Back to sign in</a></div>
    </>
    if (mode === 'sent') return <>
      <h1>Check your email</h1>
      <p>If your account exists, you’ll receive a link to reset your password.</p>
      <button className="primary" onClick={() => change('login')}>Back to sign in</button>
    </>

    const signup = mode === 'signup'
    const login = mode === 'login'
    const reset = mode === 'reset'
    return <>
      <h1>{signup ? 'Create your account' : login ? 'Welcome back' : reset ? 'Set a new password' : 'Forgot your password?'}</h1>
      <p>{signup ? 'Start your personal AI answer library.' : login ? 'Sign in to your MyStillTrue account.' : reset ? 'Choose a new password for your account.' : 'Enter your email to receive a password reset link.'}</p>
      {(login || signup) && <>
        <button className="google" disabled={busy} onClick={() => run(async () => {
          const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
          if (error) throw error
        })}><GoogleIcon />Continue with Google</button>
        <div className="divider">or sign {signup ? 'up' : 'in'} with email</div>
      </>}
      <form onSubmit={submit} aria-busy={busy}>
        {signup && <div>
          <label htmlFor="full_name">Full name</label>
          <div className="field">
            <User />
            <input id="full_name" name="full_name" autoComplete="name" required
              pattern=".*\S.*" title="Enter your full name" placeholder="Enter your full name" readOnly={busy} />
          </div>
        </div>}
        {!reset && <div>
          <label htmlFor="email">Email address</label>
          <div className="field">
            <Mail />
            <input id="email" type="email" autoComplete="username" required placeholder="you@example.com"
              value={email} readOnly={busy} onChange={e => setEmail(e.target.value)} />
          </div>
        </div>}
        {mode !== 'forgot' && <div>
          <div className="row">
            <label htmlFor="password">{reset ? 'New password' : 'Password'}</label>
            {login && <button type="button" disabled={busy} onClick={() => change('forgot')}>Forgot password?</button>}
          </div>
          {reset ? <ResetPasswordField /> : <div className="field">
            <LockKeyhole />
            <input id="password" name="password" required type={visible ? 'text' : 'password'}
              autoComplete={signup ? 'new-password' : 'current-password'}
              placeholder={signup ? 'Create a password' : 'Enter your password'} />
            <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>}
        </div>}
        {signup && <div>
          <label htmlFor="confirm">Confirm password</label>
          <div className="field">
            <LockKeyhole />
            <input id="confirm" name="confirm" type={showConfirm ? 'text' : 'password'} required
              autoComplete="new-password" placeholder="Re-enter your password" />
            <button type="button" aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'}
              onClick={() => setShowConfirm(!showConfirm)}>
              {showConfirm ? <EyeOff /> : <Eye />}
            </button>
          </div>
        </div>}
        {signup && <small>We’ll email you a link to verify your address before you can sign in.</small>}
        {alert}
        <button className="primary" disabled={busy}>
          {busy ? 'Please wait…' : signup ? 'Create account' : login ? 'Sign in' : reset ? 'Save password' : 'Send reset link'}<ArrowRight />
        </button>
        {mode === 'forgot' && <button type="button" disabled={busy} onClick={() => change('login')}>Back to sign in</button>}
      </form>
      {login && <div className="switch">Don’t have an account? <a href="/signup">Sign up</a></div>}
      {signup && <div className="switch">Already have an account? <a href="/">Sign in</a></div>}
    </>
  }
}

createRoot(document.getElementById('root')!).render(<AuthPage />)
