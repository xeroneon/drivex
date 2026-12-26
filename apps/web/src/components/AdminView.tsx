import type { AdminUser } from '@drivex/contract'
import { useEffect, useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useAdminCreateUser, useAdminUpdateUser, useAdminUsers } from '~/hooks/sharing'
import { AdminVolumes } from './AdminVolumes'
import { AdminServerSettings } from './AdminServerSettings'
import { AdminAuditLog } from './AdminAuditLog'
import { formatBytes, formatDate, usagePercent } from '~/lib/format'
import { useShell } from './ShellContext'
import { useToast } from './Toast'
import { Modal } from './ui/Modal'

const GB = 1024 * 1024 * 1024

function bytesToGb(bytes: number): string {
  const gb = bytes / GB
  return (Math.round(gb * 100) / 100).toString()
}

function UserRow({
  user,
  isSelf,
  onUpdate,
  pending,
}: {
  user: AdminUser
  isSelf: boolean
  onUpdate: (id: string, patch: { quotaBytes?: number; role?: 'admin' | 'user'; status?: 'active' | 'disabled' }) => Promise<void>
  pending: boolean
}) {
  const [quota, setQuota] = useState(bytesToGb(user.quotaBytes))
  useEffect(() => {
    setQuota(bytesToGb(user.quotaBytes))
  }, [user.quotaBytes])
  const pct = usagePercent(user.usedBytes, user.quotaBytes)

  async function saveQuota() {
    const gb = Number(quota)
    if (!Number.isFinite(gb) || gb < 0) return
    await onUpdate(user.id, { quotaBytes: Math.round(gb * GB) })
  }

  return (
    <div className="dx-admin-row">
      <div className="dx-admin-user">
        <span className="dx-admin-name">{user.displayName}</span>
        <span className="dx-admin-email">{user.email}</span>
        <span className="dx-admin-meta">
          Joined {formatDate(user.createdAt)} · {user.fileCount} file{user.fileCount === 1 ? '' : 's'}
        </span>
      </div>
      <div className="dx-admin-usage">
        <span className="dx-admin-usage-text">
          {formatBytes(user.usedBytes)} of {formatBytes(user.quotaBytes)}
        </span>
        <div className="dx-meter" role="presentation">
          <div className="dx-meter-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="dx-admin-quota">
        <input
          className="dx-input dx-admin-quota-input"
          type="number"
          min={0}
          step="0.5"
          value={quota}
          onChange={(event) => setQuota(event.target.value)}
          aria-label={`Quota in GB for ${user.email}`}
          disabled={pending}
        />
        <span className="dx-admin-unit">GB</span>
        <button
          type="button"
          className="dx-btn dx-btn-secondary dx-btn-sm"
          disabled={pending}
          onClick={() => void saveQuota()}
        >
          Save
        </button>
      </div>
      <div className="dx-admin-badges">
        <span className={`dx-chip${user.role === 'admin' ? ' dx-chip-accent' : ''}`}>{user.role}</span>
        <span className={`dx-chip${user.status === 'disabled' ? ' dx-chip-danger' : ''}`}>
          {user.status}
        </span>
      </div>
      <div className="dx-admin-actions">
        <button
          type="button"
          className="dx-btn dx-btn-secondary dx-btn-sm"
          disabled={pending || isSelf}
          onClick={() => void onUpdate(user.id, { role: user.role === 'admin' ? 'user' : 'admin' })}
        >
          {user.role === 'admin' ? 'Make user' : 'Make admin'}
        </button>
        <button
          type="button"
          className={`dx-btn dx-btn-sm ${user.status === 'disabled' ? 'dx-btn-secondary' : 'dx-btn-danger'}`}
          disabled={pending || isSelf}
          onClick={() =>
            void onUpdate(user.id, { status: user.status === 'disabled' ? 'active' : 'disabled' })
          }
        >
          {user.status === 'disabled' ? 'Enable' : 'Disable'}
        </button>
      </div>
    </div>
  )
}

export function AdminView() {
  const me = useMe()
  const toast = useToast()
  const { setBreadcrumb, setFolderActions } = useShell()
  const isAdmin = me.data?.user.role === 'admin'
  const query = useAdminUsers(isAdmin)
  const createM = useAdminCreateUser()
  const updateM = useAdminUpdateUser()
  const [createOpen, setCreateOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'user' | 'admin'>('user')
  const [quota, setQuota] = useState('15')
  const [createError, setCreateError] = useState<string | null>(null)

  useEffect(() => {
    setFolderActions(null)
    setBreadcrumb([{ id: '__admin__', name: 'Admin · Users & quotas' }])
  }, [setBreadcrumb, setFolderActions])

  if (!isAdmin) {
    return (
      <div className="dx-content">
        <div className="dx-empty">
          <h2 className="dx-empty-title">Administrator access required</h2>
          <p className="dx-empty-text">Only server administrators can manage users and quotas.</p>
        </div>
      </div>
    )
  }

  async function updateUser(
    id: string,
    patch: { quotaBytes?: number; role?: 'admin' | 'user'; status?: 'active' | 'disabled' },
  ) {
    try {
      await updateM.mutateAsync({ id, patch })
      toast('User updated', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update user.', 'error')
    }
  }

  async function createUser(event: React.FormEvent) {
    event.preventDefault()
    setCreateError(null)
    const gb = Number(quota)
    if (!Number.isFinite(gb) || gb < 0) {
      setCreateError('Enter a valid quota in GB.')
      return
    }
    try {
      await createM.mutateAsync({
        email: email.trim(),
        password,
        displayName: displayName.trim() || undefined,
        role,
        quotaBytes: Math.round(gb * GB),
      })
      toast(`Created account for ${email.trim()}`, 'success')
      setCreateOpen(false)
      setEmail('')
      setDisplayName('')
      setPassword('')
      setRole('user')
      setQuota('15')
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create the user.')
    }
  }

  const users = query.data?.users ?? []

  return (
    <div className="dx-content">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Users &amp; quotas</h1>
          <p className="dx-page-sub">
            {query.isPending ? 'Loading…' : `${users.length} account${users.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="dx-toolbar">
          <button type="button" className="dx-btn dx-btn-primary dx-btn-sm" onClick={() => setCreateOpen(true)}>
            New user
          </button>
        </div>
      </header>

      {query.isPending ? (
        <div className="dx-empty" aria-busy="true">
          <p className="dx-empty-text">Loading users…</p>
        </div>
      ) : query.isError ? (
        <div className="dx-empty" role="alert">
          <h2 className="dx-empty-title">Couldn’t load users</h2>
          <p className="dx-empty-text">
            {query.error instanceof Error ? query.error.message : 'Something went wrong.'}
          </p>
          <button type="button" className="dx-btn dx-btn-secondary" onClick={() => void query.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <div className="dx-admin-list">
          {users.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              isSelf={user.id === me.data?.user.id}
              pending={updateM.isPending}
              onUpdate={updateUser}
            />
          ))}
        </div>
      )}

      {createOpen ? (
        <Modal
          title="New user"
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <button type="button" className="dx-btn dx-btn-secondary" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="dx-admin-create-form"
                className="dx-btn dx-btn-primary"
                disabled={createM.isPending}
              >
                {createM.isPending ? 'Creating…' : 'Create user'}
              </button>
            </>
          }
        >
          <form id="dx-admin-create-form" className="dx-form" onSubmit={(event) => void createUser(event)}>
            <label className="dx-field">
              <span>Email</span>
              <input
                className="dx-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="dx-field">
              <span>Display name (optional)</span>
              <input
                className="dx-input"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </label>
            <label className="dx-field">
              <span>Password</span>
              <input
                className="dx-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
              />
            </label>
            <div className="dx-field">
              <span>Role</span>
              <div className="dx-role-picker" role="radiogroup" aria-label="Role">
                {(['user', 'admin'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={role === option}
                    className={`dx-role-btn${role === option ? ' is-active' : ''}`}
                    onClick={() => setRole(option)}
                  >
                    {option === 'admin' ? 'Admin' : 'User'}
                  </button>
                ))}
              </div>
            </div>
            <label className="dx-field">
              <span>Quota (GB)</span>
              <input
                className="dx-input"
                type="number"
                min={0}
                step="0.5"
                value={quota}
                onChange={(event) => setQuota(event.target.value)}
              />
            </label>
            {createError ? <p className="dx-share-error">{createError}</p> : null}
          </form>
        </Modal>
      ) : null}

      <AdminVolumes />
      <AdminServerSettings />
      <AdminAuditLog />
    </div>
  )
}
