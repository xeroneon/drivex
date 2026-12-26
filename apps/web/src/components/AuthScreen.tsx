import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError, apiLogin, apiSignup } from '~/lib/api'
import { AUTH_QUERY_KEY, useMe } from '~/hooks/useAuth'
import { Logo } from './Logo'
import { EyeIcon, EyeOffIcon } from './icons'

type Mode = 'login' | 'signup'

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const me = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  useEffect(() => {
    if (me.data) void navigate({ to: '/', replace: true })
  }, [me.data, navigate])

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setShowPassword(false)
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    const cleanEmail = email.trim()
    if (!cleanEmail || !password) {
      setError('Enter your email and password.')
      return
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setPending(true)
    try {
      const data =
        mode === 'signup'
          ? await apiSignup({
              email: cleanEmail,
              password,
              ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
              client: 'browser',
            })
          : await apiLogin({ email: cleanEmail, password, client: 'browser' })
      queryClient.setQueryData(AUTH_QUERY_KEY, data)
      await navigate({ to: '/', replace: true })
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="dx-auth">
      <div className="dx-auth-shell">
        <div className="dx-auth-brand">
          <Logo size={42} />
          <span className="dx-auth-wordmark">DriveX</span>
        </div>

        <form className="dx-auth-card" onSubmit={onSubmit} noValidate>
          <div className="dx-auth-head">
            <h1 className="dx-auth-title">{mode === 'login' ? 'Welcome back' : 'Create your drive'}</h1>
            <p className="dx-auth-sub">
              {mode === 'login'
                ? 'Sign in to your files on your own server.'
                : 'The first account on this server becomes its administrator.'}
            </p>
          </div>

          {error ? (
            <div className="dx-alert" role="alert">
              {error}
            </div>
          ) : null}

          {mode === 'signup' ? (
            <div className="dx-field">
              <label htmlFor="dx-display-name">
                Name <span className="dx-optional">optional</span>
              </label>
              <input
                id="dx-display-name"
                className="dx-input"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ada Lovelace"
                maxLength={80}
              />
            </div>
          ) : null}

          <div className="dx-field">
            <label htmlFor="dx-email">Email</label>
            <input
              id="dx-email"
              className="dx-input"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="dx-field">
            <label htmlFor="dx-password">Password</label>
            <div className="dx-password-wrap">
              <input
                id="dx-password"
                className="dx-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                required
              />
              <button
                type="button"
                className="dx-password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
          </div>

          <button className="dx-btn dx-btn-primary dx-auth-submit" type="submit" disabled={pending}>
            {pending
              ? mode === 'login'
                ? 'Signing in…'
                : 'Creating account…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>

          <p className="dx-auth-switch">
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              className="dx-link"
              onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
            >
              {mode === 'login' ? 'Create one' : 'Sign in'}
            </button>
          </p>
        </form>

        <p className="dx-auth-foot">Self-hosted on your own hardware · DriveX</p>
      </div>
    </div>
  )
}
