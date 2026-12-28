import { Link, createFileRoute } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { ApiClientError, apiResetPassword } from '~/lib/api'
import { Logo } from '~/components/Logo'
import { EyeIcon, EyeOffIcon } from '~/components/icons'

export const Route = createFileRoute('/reset')({
  component: ResetPasswordPage,
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : undefined,
  }),
  head: () => ({ meta: [{ title: 'Reset password — DriveX' }] }),
})

function ResetPasswordPage() {
  const { token } = Route.useSearch()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !token) return
    setError(null)
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    setPending(true)
    try {
      await apiResetPassword({ token, newPassword: password })
      setDone(true)
      setPassword('')
      setConfirm('')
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
            <h1 className="dx-auth-title">Choose a new password</h1>
            <p className="dx-auth-sub">
              {done
                ? 'Your password has been updated. Sign in with the new password.'
                : token
                  ? 'Enter a new password for your account. Reset links expire after 30 minutes and work once.'
                  : 'This reset link is missing its token. Open the full link from your email, or request a new one.'}
            </p>
          </div>

          {error ? (
            <div className="dx-alert" role="alert">
              {error}
            </div>
          ) : null}

          {done ? (
            <Link className="dx-btn dx-btn-primary dx-auth-submit" to="/login">
              Go to sign in
            </Link>
          ) : token ? (
            <>
              <div className="dx-field">
                <label htmlFor="dx-reset-password">New password</label>
                <div className="dx-password-wrap">
                  <input
                    id="dx-reset-password"
                    className="dx-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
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
              <div className="dx-field">
                <label htmlFor="dx-reset-confirm">Confirm new password</label>
                <input
                  id="dx-reset-confirm"
                  className="dx-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
              </div>
              <button className="dx-btn dx-btn-primary dx-auth-submit" type="submit" disabled={pending}>
                {pending ? 'Updating…' : 'Update password'}
              </button>
            </>
          ) : (
            <Link className="dx-btn dx-btn-secondary dx-auth-submit" to="/login">
              Back to sign in
            </Link>
          )}

          {!done ? (
            <p className="dx-auth-switch">
              <Link className="dx-link" to="/login">
                Back to sign in
              </Link>
            </p>
          ) : null}
        </form>

        <p className="dx-auth-foot">Self-hosted on your own hardware · DriveX</p>
      </div>
    </div>
  )
}
