import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { AuthConfig, AuthData, LoginResult, TwoFactorChallengeData } from '@drivex/contract'
import { useEffect, useState, type FormEvent } from 'react'
import {
  ApiClientError,
  apiForgotPassword,
  apiLogin,
  apiLoginTwoFactor,
  apiSignup,
  fetchAuthConfig,
} from '~/lib/api'
import { AUTH_QUERY_KEY, useMe } from '~/hooks/useAuth'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'
import { EyeIcon, EyeOffIcon } from './icons'

type Mode = 'login' | 'signup' | 'forgot'

function isTwoFactorChallenge(data: LoginResult): data is TwoFactorChallengeData {
  return 'twoFactorRequired' in data && data.twoFactorRequired === true
}

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [challenge, setChallenge] = useState<{ token: string; expiresAt: string } | null>(null)
  const [code, setCode] = useState('')
  const [forgotSent, setForgotSent] = useState(false)

  const me = useMe()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  useEffect(() => {
    if (me.data) void navigate({ to: '/', replace: true })
  }, [me.data, navigate])

  useEffect(() => {
    let active = true
    fetchAuthConfig()
      .then((next) => {
        if (active) setConfig(next)
      })
      .catch(() => {
        // Keep the default sign-in/sign-up screen when config cannot be loaded.
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (config && !config.signup && mode === 'signup') setMode('login')
  }, [config, mode])

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setForgotSent(false)
    setShowPassword(false)
    setChallenge(null)
    setCode('')
  }

  function resetChallenge() {
    setChallenge(null)
    setCode('')
    setError(null)
  }

  async function finishSignIn(data: AuthData) {
    queryClient.setQueryData(AUTH_QUERY_KEY, data)
    await navigate({ to: '/', replace: true })
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    if (mode === 'forgot' && !challenge) {
      const cleanEmail = email.trim()
      if (!cleanEmail) {
        setError('Enter your email address.')
        return
      }
      setPending(true)
      try {
        await apiForgotPassword({ email: cleanEmail })
        setForgotSent(true)
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Something went wrong. Try again.')
      } finally {
        setPending(false)
      }
      return
    }
    if (challenge) {
      if (!code.trim()) {
        setError('Enter the code from your authenticator app or a recovery code.')
        return
      }
      setPending(true)
      try {
        const data = await apiLoginTwoFactor({
          challengeToken: challenge.token,
          code: code.trim(),
          client: 'browser',
        })
        await finishSignIn(data)
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'two_factor_challenge_invalid') {
          setChallenge(null)
          setCode('')
        }
        setError(err instanceof ApiClientError ? err.message : 'Something went wrong. Try again.')
      } finally {
        setPending(false)
      }
      return
    }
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
      if (mode === 'signup') {
        const data = await apiSignup({
          email: cleanEmail,
          password,
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
          client: 'browser',
        })
        await finishSignIn(data)
      } else {
        const data = await apiLogin({ email: cleanEmail, password, client: 'browser' })
        if (isTwoFactorChallenge(data)) {
          setChallenge({ token: data.challengeToken, expiresAt: data.expiresAt })
          setCode('')
          setPassword('')
          return
        }
        await finishSignIn(data)
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Something went wrong. Try again.')
    } finally {
      setPending(false)
    }
  }

  const signupAllowed = config?.signup !== false
  const passwordResetAvailable = config?.passwordReset === true
  const forgot = mode === 'forgot' && !challenge

  return (
    <div className="dx-auth">
      <ThemeToggle className="dx-auth-theme" />
      <div className="dx-auth-shell">
        <div className="dx-auth-brand">
          <Logo size={48} />
          <span className="dx-auth-wordmark">DriveX</span>
        </div>

        <form className="dx-auth-card" onSubmit={onSubmit} noValidate>
          <div className="dx-auth-head">
            <h1 className="dx-auth-title">
              {challenge
                ? 'Two-factor verification'
                : forgot
                  ? 'Reset your password'
                  : mode === 'login'
                    ? 'Welcome back'
                    : 'Create your drive'}
            </h1>
            <p className="dx-auth-sub">
              {challenge
                ? 'Enter the 6-digit code from your authenticator app, or one of your recovery codes.'
                : forgot
                  ? 'Enter your account email and we will send you a link to choose a new password.'
                  : mode === 'login'
                    ? 'Sign in to your files on your own server.'
                    : 'The first account on this server becomes its administrator.'}
            </p>
          </div>

          {error ? (
            <div className="dx-alert" role="alert">
              {error}
            </div>
          ) : null}
          {forgotSent ? (
            <div className="dx-alert" role="status">
              If an account exists for that email, a reset link is on its way. The link expires in 30 minutes.
            </div>
          ) : null}

          {challenge ? (
            <div className="dx-field">
              <label htmlFor="dx-2fa-code">Authentication code</label>
              <input
                id="dx-2fa-code"
                className="dx-input"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456 or abcd-1234"
                maxLength={64}
                autoFocus
                required
              />
              <p className="dx-auth-hint">Signed in as {email}. Recovery codes work once each.</p>
            </div>
          ) : (
            <>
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

              {!forgot ? (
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
              ) : null}
            </>
          )}

          <button className="dx-btn dx-btn-primary dx-auth-submit" type="submit" disabled={pending}>
            {pending
              ? challenge
                ? 'Verifying…'
                : forgot
                  ? 'Sending…'
                  : mode === 'login'
                    ? 'Signing in…'
                    : 'Creating account…'
              : challenge
                ? 'Verify'
                : forgot
                  ? 'Send reset link'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
          </button>

          <p className="dx-auth-switch">
            {challenge ? (
              <>
                Wrong account?{' '}
                <button type="button" className="dx-link" onClick={resetChallenge}>
                  Start over
                </button>
              </>
            ) : forgot ? (
              <>
                Remembered it?{' '}
                <button type="button" className="dx-link" onClick={() => switchMode('login')}>
                  Back to sign in
                </button>
              </>
            ) : (
              <>
                {mode === 'signup' ? 'Already have an account? ' : "Don't have an account? "}
                {signupAllowed ? (
                  <button
                    type="button"
                    className="dx-link"
                    onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                  >
                    {mode === 'login' ? 'Create one' : 'Sign in'}
                  </button>
                ) : (
                  <span className="dx-auth-hint">Ask the server administrator for an invite.</span>
                )}
              </>
            )}
          </p>
          {mode === 'login' && !challenge && passwordResetAvailable ? (
            <p className="dx-auth-switch">
              <button type="button" className="dx-link" onClick={() => switchMode('forgot')}>
                Forgot password?
              </button>
            </p>
          ) : null}
        </form>

        <p className="dx-auth-foot">Self-hosted on your own hardware · DriveX</p>
      </div>
    </div>
  )
}
