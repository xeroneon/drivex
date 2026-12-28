import type { ApiTokenScope, ApiTokenSummary, SessionListItem, TwoFactorSetup } from '@drivex/contract'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useCreateApiToken, useApiTokens, useRevokeApiToken } from '~/hooks/developers'
import { useMe } from '~/hooks/useAuth'
import {
  apiChangePassword,
  apiRevokeSession,
  apiTwoFactorDisable,
  apiTwoFactorEnable,
  apiTwoFactorSetup,
  fetchSessions,
  fetchTwoFactorStatus,
} from '~/lib/api'
import { formatDate } from '~/lib/format'
import { CopyIcon } from './icons'
import { useShell } from './ShellContext'
import { useToast } from './Toast'
import { Modal } from './ui/Modal'

type OpenApiOperation = { summary?: string }
type OpenApiSpec = {
  info: { title: string; version: string; description: string }
  paths: Record<string, Record<string, OpenApiOperation>>
}
type ApiDocsData = { spec: OpenApiSpec; operations: Array<{ method: string; path: string; summary: string }> }

const SCOPE_LABELS: Record<ApiTokenScope, string> = {
  webdav: 'WebDAV',
  api: 'REST API',
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const toast = useToast()
  return (
    <button
      type="button"
      className="dx-btn dx-btn-secondary dx-btn-sm"
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => toast('Copied to clipboard', 'success'))
          .catch(() => toast('Could not copy to clipboard', 'error'))
      }}
    >
      <CopyIcon size={14} />
      {label}
    </button>
  )
}

function TokenRow({
  token,
  onRevoke,
  pending,
}: {
  token: ApiTokenSummary
  onRevoke: (id: string) => void
  pending: boolean
}) {
  return (
    <div className="dx-dev-token-row">
      <div className="dx-dev-token-main">
        <span className="dx-dev-token-name">{token.name}</span>
        <span className="dx-dev-token-meta">
          Created {formatDate(token.createdAt)} ·{' '}
          {token.lastUsedAt ? `Last used ${formatDate(token.lastUsedAt)}` : 'Never used'}
        </span>
      </div>
      <div className="dx-dev-scopes">
        {token.scopes.map((scope) => (
          <span key={scope} className="dx-chip dx-chip-accent">
            {SCOPE_LABELS[scope]}
          </span>
        ))}
      </div>
      <button
        type="button"
        className="dx-btn dx-btn-danger dx-btn-sm"
        disabled={pending}
        onClick={() => onRevoke(token.id)}
      >
        Revoke
      </button>
    </div>
  )
}

async function fetchOpenApi(): Promise<ApiDocsData> {
  const res = await fetch('/api/v1/openapi.json', { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`Could not load the API description (${res.status}).`)
  const spec = (await res.json()) as OpenApiSpec
  const operations: ApiDocsData['operations'] = []
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      operations.push({
        method: method.toUpperCase(),
        path,
        summary: op.summary ?? '',
      })
    }
  }
  return { spec, operations }
}

export function DevelopersView() {
  const me = useMe()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { setBreadcrumb, setFolderActions } = useShell()
  const tokensQuery = useApiTokens()
  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'] as const,
    queryFn: ({ signal }) => fetchSessions(signal),
  })
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const twoFactorQuery = useQuery({
    queryKey: ['auth-2fa'] as const,
    queryFn: ({ signal }) => fetchTwoFactorStatus(signal),
  })
  const [setupData, setSetupData] = useState<TwoFactorSetup | null>(null)
  const [enableCode, setEnableCode] = useState('')
  const [disablePassword, setDisablePassword] = useState('')
  const [disableCode, setDisableCode] = useState('')
  const [twoFactorError, setTwoFactorError] = useState<string | null>(null)
  const [twoFactorBusy, setTwoFactorBusy] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordBusy, setPasswordBusy] = useState(false)

  async function changePassword(event: React.FormEvent) {
    event.preventDefault()
    if (passwordBusy) return
    setPasswordError(null)
    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The two new passwords do not match.')
      return
    }
    setPasswordBusy(true)
    try {
      await apiChangePassword({ currentPassword, newPassword })
      toast('Password updated. Other devices were signed out.', 'success')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      void queryClient.invalidateQueries({ queryKey: ['auth-sessions'] })
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not change your password.')
    } finally {
      setPasswordBusy(false)
    }
  }

  async function startTwoFactorSetup() {
    setTwoFactorError(null)
    setTwoFactorBusy(true)
    try {
      const data = await apiTwoFactorSetup()
      setSetupData(data)
      setEnableCode('')
    } catch (err) {
      setTwoFactorError(err instanceof Error ? err.message : 'Could not start two-factor setup.')
    } finally {
      setTwoFactorBusy(false)
    }
  }

  async function enableTwoFactor(event: React.FormEvent) {
    event.preventDefault()
    if (!setupData || twoFactorBusy) return
    setTwoFactorError(null)
    setTwoFactorBusy(true)
    try {
      await apiTwoFactorEnable(enableCode.trim())
      toast('Two-factor authentication enabled', 'success')
      setSetupData(null)
      setEnableCode('')
      setDisablePassword('')
      setDisableCode('')
      void queryClient.invalidateQueries({ queryKey: ['auth-2fa'] })
    } catch (err) {
      setTwoFactorError(err instanceof Error ? err.message : 'Could not enable two-factor authentication.')
    } finally {
      setTwoFactorBusy(false)
    }
  }

  async function disableTwoFactor(event: React.FormEvent) {
    event.preventDefault()
    if (twoFactorBusy) return
    setTwoFactorError(null)
    setTwoFactorBusy(true)
    try {
      await apiTwoFactorDisable(disablePassword, disableCode.trim())
      toast('Two-factor authentication disabled', 'success')
      setDisablePassword('')
      setDisableCode('')
      setSetupData(null)
      void queryClient.invalidateQueries({ queryKey: ['auth-2fa'] })
    } catch (err) {
      setTwoFactorError(err instanceof Error ? err.message : 'Could not disable two-factor authentication.')
    } finally {
      setTwoFactorBusy(false)
    }
  }

  async function revokeDevice(session: SessionListItem) {
    if (session.current || revokingId) return
    const label = session.deviceName || (session.kind === 'browser' ? 'browser session' : 'Android device')
    if (!window.confirm(`Sign out "${label}"? It will need to sign in again.`)) return
    setRevokingId(session.id)
    try {
      await apiRevokeSession(session.id)
      toast(`Signed out ${label}`, 'success')
      void queryClient.invalidateQueries({ queryKey: ['auth-sessions'] })
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not revoke that session.', 'error')
    } finally {
      setRevokingId(null)
    }
  }
  const createM = useCreateApiToken()
  const revokeM = useRevokeApiToken()
  const docsQuery = useQuery({ queryKey: ['openapi-docs'] as const, queryFn: fetchOpenApi, staleTime: Infinity })

  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState<Record<ApiTokenScope, boolean>>({ webdav: true, api: true })
  const [formError, setFormError] = useState<string | null>(null)
  const [createdToken, setCreatedToken] = useState<string | null>(null)
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setFolderActions(null)
    setBreadcrumb([{ id: '__developers__', name: 'Developers · App passwords & API' }])
  }, [setBreadcrumb, setFolderActions])

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const email = me.data?.user.email ?? ''
  const webdavUrl = `${origin || 'https://drive.example.com'}/dav/`
  const tokens = tokensQuery.data?.tokens ?? []
  const operations = useMemo(() => docsQuery.data?.operations ?? [], [docsQuery.data])

  async function createToken(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    const selected = (Object.keys(scopes) as ApiTokenScope[]).filter((scope) => scopes[scope])
    if (selected.length === 0) {
      setFormError('Choose at least one scope.')
      return
    }
    if (name.trim().length === 0) {
      setFormError('Give this app password a name.')
      return
    }
    try {
      const result = await createM.mutateAsync({ name: name.trim(), scopes: selected })
      setCreateOpen(false)
      setName('')
      setScopes({ webdav: true, api: true })
      setCreatedToken(result.token)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create the app password.')
    }
  }

  async function revokeToken(id: string) {
    try {
      await revokeM.mutateAsync(id)
      toast('App password revoked', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not revoke the app password.', 'error')
    }
  }

  return (
    <div className="dx-content">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Developers</h1>
          <p className="dx-page-sub">App passwords for WebDAV, REST API tokens and API docs</p>
        </div>
        <div className="dx-toolbar">
          <button type="button" className="dx-btn dx-btn-primary dx-btn-sm" onClick={() => setCreateOpen(true)}>
            New app password
          </button>
        </div>
      </header>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">WebDAV mount</h2>
            <p className="dx-dev-card-sub">
              Map DriveX as a network drive in Finder, Explorer or rclone. Use this URL, your account email and a
              WebDAV app password.
            </p>
          </div>
          <CopyButton text={webdavUrl} label="Copy URL" />
        </div>
        <div className="dx-dev-facts">
          <div className="dx-dev-fact">
            <span className="dx-dev-fact-label">WebDAV URL</span>
            <code className="dx-dev-code">{webdavUrl}</code>
          </div>
          <div className="dx-dev-fact">
            <span className="dx-dev-fact-label">Username</span>
            <code className="dx-dev-code">{email || 'your account email'}</code>
          </div>
          <div className="dx-dev-fact">
            <span className="dx-dev-fact-label">Password</span>
            <span className="dx-dev-fact-value">An app password with the WebDAV scope</span>
          </div>
        </div>
        <div className="dx-dev-examples">
          <div>
            <span className="dx-dev-example-label">rclone</span>
            <code className="dx-dev-code">
              rclone config → WebDAV → URL {webdavUrl} → user {email || 'you@example.com'} → app password
            </code>
          </div>
          <div>
            <span className="dx-dev-example-label">Finder / Explorer</span>
            <code className="dx-dev-code">Connect to Server → {webdavUrl}</code>
          </div>
          <div>
            <span className="dx-dev-example-label">curl check</span>
            <code className="dx-dev-code">
              curl -u &apos;{email || 'you@example.com'}:dx_…&apos; -X PROPFIND -H &apos;Depth: 1&apos; {webdavUrl}
            </code>
          </div>
        </div>
      </section>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">Change password</h2>
            <p className="dx-dev-card-sub">
              Update the password you use to sign in. Your current session stays signed in; all other devices
              are signed out.
            </p>
          </div>
        </div>
        {passwordError ? (
          <div className="dx-alert" role="alert">
            {passwordError}
          </div>
        ) : null}
        <form className="dx-2fa-form" onSubmit={changePassword}>
          <div className="dx-2fa-fields">
            <div className="dx-field">
              <label htmlFor="dx-current-password">Current password</label>
              <input
                id="dx-current-password"
                className="dx-input"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="dx-field">
              <label htmlFor="dx-new-password">New password</label>
              <input
                id="dx-new-password"
                className="dx-input"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                required
              />
            </div>
            <div className="dx-field">
              <label htmlFor="dx-confirm-password">Confirm new password</label>
              <input
                id="dx-confirm-password"
                className="dx-input"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
          </div>
          <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm" disabled={passwordBusy}>
            {passwordBusy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      </section>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">Two-factor authentication</h2>
            <p className="dx-dev-card-sub">
              Require a 6-digit code from an authenticator app (or a one-time recovery code) when signing in with
              your password.
            </p>
          </div>
          {twoFactorQuery.data?.enabled ? (
            <span className="dx-chip dx-chip-accent">Enabled</span>
          ) : (
            <span className="dx-chip">Not enabled</span>
          )}
        </div>
        {twoFactorError ? (
          <div className="dx-alert" role="alert">
            {twoFactorError}
          </div>
        ) : null}
        {twoFactorQuery.isPending ? (
          <p className="dx-dev-empty">Checking two-factor status…</p>
        ) : twoFactorQuery.isError ? (
          <p className="dx-dev-empty">
            {twoFactorQuery.error instanceof Error
              ? twoFactorQuery.error.message
              : 'Could not load two-factor status.'}
          </p>
        ) : twoFactorQuery.data?.enabled ? (
          <form className="dx-2fa-form" onSubmit={disableTwoFactor}>
            <p className="dx-dev-empty">
              Two-factor authentication is on. To turn it off, confirm your password and a current authenticator
              or recovery code.
            </p>
            <div className="dx-2fa-fields">
              <div className="dx-field">
                <label htmlFor="dx-2fa-disable-password">Password</label>
                <input
                  id="dx-2fa-disable-password"
                  className="dx-input"
                  type="password"
                  autoComplete="current-password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  required
                />
              </div>
              <div className="dx-field">
                <label htmlFor="dx-2fa-disable-code">Authentication or recovery code</label>
                <input
                  id="dx-2fa-disable-code"
                  className="dx-input"
                  type="text"
                  autoComplete="one-time-code"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value)}
                  placeholder="123456 or abcd-1234"
                  required
                />
              </div>
            </div>
            <button type="submit" className="dx-btn dx-btn-danger dx-btn-sm" disabled={twoFactorBusy}>
              {twoFactorBusy ? 'Disabling…' : 'Disable two-factor authentication'}
            </button>
          </form>
        ) : setupData ? (
          <div className="dx-2fa-setup">
            <ol className="dx-2fa-steps">
              <li>
                Add this account in your authenticator app using the setup key, or open the setup link on your
                phone:
                <div className="dx-2fa-secret-row">
                  <code className="dx-code dx-2fa-secret">{setupData.secret}</code>
                  <CopyButton text={setupData.secret} label="Copy key" />
                  <a className="dx-btn dx-btn-secondary dx-btn-sm" href={setupData.otpauthUrl}>
                    Open setup link
                  </a>
                </div>
              </li>
              <li>
                Save these one-time recovery codes somewhere safe. They are shown only once and each works once:
                <div className="dx-2fa-codes">
                  {setupData.recoveryCodes.map((recoveryCode) => (
                    <code key={recoveryCode} className="dx-code">
                      {recoveryCode}
                    </code>
                  ))}
                </div>
                <CopyButton text={setupData.recoveryCodes.join('\n')} label="Copy recovery codes" />
              </li>
              <li>
                <form className="dx-2fa-enable-form" onSubmit={enableTwoFactor}>
                  <div className="dx-field">
                    <label htmlFor="dx-2fa-enable-code">Enter a code from the app to finish</label>
                    <input
                      id="dx-2fa-enable-code"
                      className="dx-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={enableCode}
                      onChange={(e) => setEnableCode(e.target.value)}
                      placeholder="123456"
                      maxLength={6}
                      required
                    />
                  </div>
                  <div className="dx-2fa-actions">
                    <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm" disabled={twoFactorBusy}>
                      {twoFactorBusy ? 'Enabling…' : 'Enable two-factor authentication'}
                    </button>
                    <button
                      type="button"
                      className="dx-btn dx-btn-secondary dx-btn-sm"
                      disabled={twoFactorBusy}
                      onClick={() => {
                        setSetupData(null)
                        setEnableCode('')
                        setTwoFactorError(null)
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </li>
            </ol>
          </div>
        ) : (
          <div className="dx-2fa-start">
            <p className="dx-dev-empty">
              {twoFactorQuery.data?.pending
                ? 'A setup is already in progress. Start setup again to get a fresh key and recovery codes.'
                : 'Protect your account with an authenticator app such as Aegis, Ente Auth or 1Password.'}
            </p>
            <button
              type="button"
              className="dx-btn dx-btn-primary dx-btn-sm"
              disabled={twoFactorBusy}
              onClick={() => void startTwoFactorSetup()}
            >
              {twoFactorBusy ? 'Preparing…' : twoFactorQuery.data?.pending ? 'Restart setup' : 'Set up two-factor'}
            </button>
          </div>
        )}
      </section>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">Devices &amp; sessions</h2>
            <p className="dx-dev-card-sub">
              Devices currently signed in to your account. Sign out any device you no longer use.
            </p>
          </div>
          <button
            type="button"
            className="dx-btn dx-btn-secondary dx-btn-sm"
            disabled={sessionsQuery.isFetching}
            onClick={() => void sessionsQuery.refetch()}
          >
            Refresh
          </button>
        </div>
        {sessionsQuery.isPending ? (
          <p className="dx-dev-empty">Loading devices…</p>
        ) : sessionsQuery.isError ? (
          <p className="dx-dev-empty">
            {sessionsQuery.error instanceof Error ? sessionsQuery.error.message : 'Could not load devices.'}
          </p>
        ) : (sessionsQuery.data?.sessions ?? []).length === 0 ? (
          <p className="dx-dev-empty">No signed-in devices found.</p>
        ) : (
          <div className="dx-dev-token-list">
            {(sessionsQuery.data?.sessions ?? []).map((session) => {
              const label = session.deviceName || (session.kind === 'browser' ? 'Browser session' : 'Android device')
              return (
                <div className="dx-dev-token-row" key={session.id}>
                  <div className="dx-dev-token-main">
                    <span className="dx-dev-token-name">
                      {label}
                      {session.current ? <span className="dx-chip dx-chip-accent dx-session-current">This device</span> : null}
                    </span>
                    <span className="dx-dev-token-meta">
                      Created {formatDate(session.createdAt)} · Last used {formatDate(session.lastUsedAt)} · Expires{' '}
                      {formatDate(session.expiresAt)}
                    </span>
                  </div>
                  <div className="dx-dev-scopes">
                    <span className="dx-chip">{session.kind === 'browser' ? 'Web' : 'Android'}</span>
                  </div>
                  <button
                    type="button"
                    className="dx-btn dx-btn-danger dx-btn-sm"
                    disabled={session.current || revokingId !== null}
                    title={session.current ? 'This is the device you are using' : `Sign out ${label}`}
                    onClick={() => void revokeDevice(session)}
                  >
                    {session.current ? 'This device' : revokingId === session.id ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">App passwords &amp; API tokens</h2>
            <p className="dx-dev-card-sub">
              Shown once at creation; only a hash is stored on the server. Revoke any token to cut off access
              immediately.
            </p>
          </div>
        </div>
        {tokensQuery.isPending ? (
          <p className="dx-dev-empty">Loading app passwords…</p>
        ) : tokens.length === 0 ? (
          <p className="dx-dev-empty">
            No app passwords yet. Create one to connect WebDAV or call the REST API from a script.
          </p>
        ) : (
          <div className="dx-dev-token-list">
            {tokens.map((token) => (
              <TokenRow
                key={token.id}
                token={token}
                onRevoke={(id) => void revokeToken(id)}
                pending={revokeM.isPending}
              />
            ))}
          </div>
        )}
      </section>

      <section className="dx-dev-card">
        <div className="dx-dev-card-head">
          <div>
            <h2 className="dx-dev-card-title">REST API</h2>
            <p className="dx-dev-card-sub">
              Send an app password with the REST API scope as <code>Authorization: Bearer dx_…</code>. All endpoints
              return an envelope: <code>{'{ ok: true, data }'}</code> or <code>{'{ ok: false, error }'}</code>.
            </p>
          </div>
          <div className="dx-dev-links">
            <a className="dx-btn dx-btn-secondary dx-btn-sm" href="/api/v1/docs" target="_blank" rel="noreferrer">
              API docs
            </a>
            <a className="dx-btn dx-btn-secondary dx-btn-sm" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
              OpenAPI JSON
            </a>
          </div>
        </div>
        <div className="dx-dev-examples">
          <div>
            <span className="dx-dev-example-label">curl</span>
            <code className="dx-dev-code">
              curl -H &apos;Authorization: Bearer dx_…&apos; {origin || 'https://drive.example.com'}/api/v1/auth/me
            </code>
          </div>
          <div>
            <span className="dx-dev-example-label">Example: list a folder</span>
            <code className="dx-dev-code">
              curl -H &apos;Authorization: Bearer dx_…&apos; {origin || 'https://drive.example.com'}
              /api/v1/nodes/&lt;nodeId&gt;/children
            </code>
          </div>
        </div>
        {docsQuery.isPending ? (
          <p className="dx-dev-empty">Loading API reference…</p>
        ) : docsQuery.isError ? (
          <p className="dx-dev-empty">{docsQuery.error.message}</p>
        ) : (
          <div className="dx-dev-docs">
            <table className="dx-dev-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Path</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {operations.map((op) => (
                  <tr key={`${op.method} ${op.path}`}>
                    <td>
                      <span className={`dx-dev-method dx-dev-method-${op.method.toLowerCase()}`}>{op.method}</span>
                    </td>
                    <td>
                      <code>{op.path}</code>
                    </td>
                    <td>{op.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {createOpen ? (
        <Modal
          title="New app password"
          onClose={() => {
            setCreateOpen(false)
            setFormError(null)
          }}
          footer={
            <>
              <button
                type="button"
                className="dx-btn dx-btn-secondary"
                onClick={() => {
                  setCreateOpen(false)
                  setFormError(null)
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="dx-dev-create-form"
                className="dx-btn dx-btn-primary"
                disabled={createM.isPending}
              >
                {createM.isPending ? 'Creating…' : 'Create app password'}
              </button>
            </>
          }
        >
          <form id="dx-dev-create-form" className="dx-dev-form" onSubmit={(event) => void createToken(event)}>
            <label className="dx-field">
              <span>Name</span>
              <input
                className="dx-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="rclone on laptop"
                maxLength={80}
                autoFocus
              />
            </label>
            <fieldset className="dx-dev-scope-set">
              <legend>Scopes</legend>
              <label className="dx-dev-check">
                <input
                  type="checkbox"
                  checked={scopes.webdav}
                  onChange={(event) => setScopes((s) => ({ ...s, webdav: event.target.checked }))}
                />
                <span>
                  <strong>WebDAV</strong> — mount in Finder, Explorer or rclone at /dav/
                </span>
              </label>
              <label className="dx-dev-check">
                <input
                  type="checkbox"
                  checked={scopes.api}
                  onChange={(event) => setScopes((s) => ({ ...s, api: event.target.checked }))}
                />
                <span>
                  <strong>REST API</strong> — call /api/v1/ from scripts with a Bearer token
                </span>
              </label>
            </fieldset>
            {formError ? <div className="dx-alert dx-alert-danger">{formError}</div> : null}
          </form>
        </Modal>
      ) : null}

      {createdToken ? (
        <Modal
          title="App password created"
          onClose={() => setCreatedToken(null)}
          footer={
            <>
              <CopyButton text={createdToken} label="Copy password" />
              <button type="button" className="dx-btn dx-btn-primary" onClick={() => setCreatedToken(null)}>
                Done
              </button>
            </>
          }
        >
          <p className="dx-dev-secret-warning">
            Copy this app password now. For your security it will not be shown again.
          </p>
          <code className="dx-dev-secret">{createdToken}</code>
        </Modal>
      ) : null}
    </div>
  )
}
