import type { GrantRole, NodeSummary } from '@drivex/contract'
import { useEffect, useState } from 'react'
import { useAddGrant, useGroups, useNodeGrants, useRemoveGrant, useRevokeLink, useShareLink } from '~/hooks/sharing'
import { CopyIcon, TrashIcon, UsersIcon } from './icons'
import { useToast } from './Toast'
import { Modal } from './ui/Modal'

const ROLES: GrantRole[] = ['viewer', 'commenter', 'editor']
const ROLE_LABELS: Record<GrantRole, string> = {
  viewer: 'Viewer',
  commenter: 'Commenter',
  editor: 'Editor',
}

function RolePicker({
  value,
  onChange,
  disabled,
}: {
  value: GrantRole
  onChange: (role: GrantRole) => void
  disabled?: boolean
}) {
  return (
    <div className="dx-role-picker" role="radiogroup" aria-label="Permission">
      {ROLES.map((role) => (
        <button
          key={role}
          type="button"
          role="radio"
          aria-checked={value === role}
          className={`dx-role-btn${value === role ? ' is-active' : ''}`}
          disabled={disabled}
          onClick={() => onChange(role)}
        >
          {ROLE_LABELS[role]}
        </button>
      ))}
    </div>
  )
}

function dateInputValue(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function ShareDialog({ node, onClose }: { node: NodeSummary; onClose: () => void }) {
  const toast = useToast()
  const grantsQuery = useNodeGrants(node.id)
  const groupsQuery = useGroups()
  const addGrantM = useAddGrant(node.id)
  const removeGrantM = useRemoveGrant(node.id)
  const shareLinkM = useShareLink(node.id)
  const revokeLinkM = useRevokeLink(node.id)

  const [email, setEmail] = useState('')
  const [role, setRole] = useState<GrantRole>('viewer')
  const [formError, setFormError] = useState<string | null>(null)
  const [linkRole, setLinkRole] = useState<GrantRole>('viewer')
  const [allowDownload, setAllowDownload] = useState(true)
  const [allowComments, setAllowComments] = useState(false)
  const [expiresDate, setExpiresDate] = useState('')
  const [passwordEnabled, setPasswordEnabled] = useState(false)
  const [password, setPassword] = useState('')
  const [linkError, setLinkError] = useState<string | null>(null)

  const link = grantsQuery.data?.link ?? null
  const people = grantsQuery.data?.grants ?? []

  useEffect(() => {
    if (!link) return
    setLinkRole(link.role)
    setAllowDownload(link.allowDownload)
    setAllowComments(link.allowComments ?? false)
    setExpiresDate(dateInputValue(link.expiresAt))
    setPasswordEnabled(link.requiresPassword)
    setPassword('')
  }, [link?.id, link?.role, link?.allowDownload, link?.allowComments, link?.expiresAt, link?.requiresPassword])

  async function submitGrant(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    const clean = email.trim()
    if (!clean) {
      setFormError('Enter the email of someone with a DriveX account.')
      return
    }
    try {
      await addGrantM.mutateAsync({ email: clean, role })
      setEmail('')
      toast(`Shared with ${clean}`, 'success')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not share this item.')
    }
  }

  async function shareWithGroup(groupId: string, groupName: string) {
    setFormError(null)
    try {
      await addGrantM.mutateAsync({ groupId, role })
      toast(`Shared with group “${groupName}”`, 'success')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not share with that group.')
    }
  }

  async function revoke(grantId: string, label: string) {
    try {
      await removeGrantM.mutateAsync(grantId)
      toast(`Removed access for ${label}`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove access.', 'error')
    }
  }

  async function saveLink() {
    setLinkError(null)
    if (passwordEnabled && !link?.requiresPassword && password.trim().length === 0) {
      setLinkError('Enter a password for the link.')
      return
    }
    let expiresAt: string | null | undefined
    if (expiresDate) {
      const date = new Date(`${expiresDate}T23:59:59`)
      if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
        setLinkError('Pick a future expiry date (or leave it empty for no expiry).')
        return
      }
      expiresAt = date.toISOString()
    } else {
      expiresAt = link ? null : undefined
    }
    const passwordValue = passwordEnabled
      ? password.trim().length > 0
        ? password
        : link?.requiresPassword
          ? undefined
          : null
      : link
        ? null
        : undefined
    try {
      await shareLinkM.mutateAsync({
        role: linkRole,
        allowDownload,
        allowComments,
        expiresAt,
        ...(passwordValue !== undefined ? { password: passwordValue } : {}),
      })
      setPassword('')
      toast(link ? 'Link settings saved' : 'Link created', 'success')
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Could not update the link.')
    }
  }

  async function revokeCurrentLink() {
    try {
      await revokeLinkM.mutateAsync()
      setPasswordEnabled(false)
      setPassword('')
      setExpiresDate('')
      toast('Link revoked', 'success')
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Could not revoke the link.')
    }
  }

  async function copyLink() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      toast('Link copied', 'success')
    } catch {
      toast('Could not copy — select the link and copy it manually.', 'error')
    }
  }

  return (
    <Modal title={`Share “${node.name}”`} onClose={onClose} size="md">
      <div className="dx-share">
        <section className="dx-share-section" aria-label="People with access">
          <h3 className="dx-share-heading">People with access</h3>
          {grantsQuery.isPending ? (
            <p className="dx-muted-text">Loading access list…</p>
          ) : grantsQuery.isError ? (
            <p className="dx-share-error">
              {grantsQuery.error instanceof Error
                ? grantsQuery.error.message
                : 'Could not load sharing settings.'}
            </p>
          ) : people.length === 0 ? (
            <p className="dx-muted-text">
              Only you have access right now. Share with someone below or create a link.
            </p>
          ) : (
            <ul className="dx-grant-list">
              {people.map((grant) => {
                const label =
                  grant.granteeType === 'group'
                    ? `${grant.groupName ?? 'Group'}${grant.memberCount !== null ? ` · ${grant.memberCount} member${grant.memberCount === 1 ? '' : 's'}` : ''}`
                    : (grant.displayName ?? grant.email ?? 'Unknown user')
                return (
                  <li key={grant.id} className="dx-grant-row">
                    <span className="dx-grant-icon" aria-hidden="true">
                      <UsersIcon size={16} />
                    </span>
                    <span className="dx-grant-text">
                      <span className="dx-grant-name">{label}</span>
                      {grant.granteeType === 'user' && grant.email ? (
                        <span className="dx-grant-sub">{grant.email}</span>
                      ) : (
                        <span className="dx-grant-sub">Group</span>
                      )}
                    </span>
                    <span className="dx-chip">{ROLE_LABELS[grant.role]}</span>
                    <button
                      type="button"
                      className="dx-icon-btn dx-icon-btn-sm"
                      aria-label={`Remove access for ${label}`}
                      title="Remove access"
                      disabled={removeGrantM.isPending}
                      onClick={() => void revoke(grant.id, label)}
                    >
                      <TrashIcon size={15} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <form className="dx-share-form" onSubmit={(event) => void submitGrant(event)}>
          <label className="dx-field">
            <span>Add people</span>
            <input
              className="dx-input"
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-label="Email to share with"
              autoComplete="off"
            />
          </label>
          <div className="dx-share-controls">
            <RolePicker value={role} onChange={setRole} disabled={addGrantM.isPending} />
            <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm" disabled={addGrantM.isPending}>
              {addGrantM.isPending ? 'Sharing…' : 'Share'}
            </button>
          </div>
          {formError ? <p className="dx-share-error">{formError}</p> : null}
        </form>

        {groupsQuery.data && groupsQuery.data.groups.length > 0 ? (
          <section className="dx-share-section" aria-label="Groups">
            <h3 className="dx-share-heading">Share with a group</h3>
            <div className="dx-group-chips">
              {groupsQuery.data.groups.map((group) => (
                <button
                  key={group.id}
                  type="button"
                  className="dx-chip-btn"
                  onClick={() => void shareWithGroup(group.id, group.name)}
                >
                  {group.name} · {group.members.length} member{group.members.length === 1 ? '' : 's'}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <section className="dx-share-section" aria-label="Link sharing">
          <div className="dx-share-link-head">
            <h3 className="dx-share-heading">Link sharing</h3>
            <span className={`dx-chip${link ? ' dx-chip-accent' : ''}`}>
              {link ? 'Anyone with the link' : 'Off'}
            </span>
          </div>

          {link ? (
            <div className="dx-link-url-row">
              <input
                className="dx-input dx-link-url"
                readOnly
                value={link.url}
                aria-label="Share link"
                onFocus={(event) => event.target.select()}
              />
              <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={() => void copyLink()}>
                <CopyIcon size={14} />
                Copy
              </button>
            </div>
          ) : null}

          <div className="dx-link-options">
            <div className="dx-link-option-row">
              <span className="dx-link-option-label">Anyone with the link can</span>
              <RolePicker value={linkRole} onChange={setLinkRole} disabled={shareLinkM.isPending} />
            </div>
            <label className="dx-check-row">
              <input
                type="checkbox"
                checked={allowDownload}
                onChange={(event) => setAllowDownload(event.target.checked)}
              />
              <span>Allow downloads</span>
            </label>
            <label className="dx-check-row">
              <input
                type="checkbox"
                checked={allowComments}
                onChange={(event) => setAllowComments(event.target.checked)}
              />
              <span>Allow visitors to read comments</span>
            </label>
            <label className="dx-field dx-field-inline">
              <span>Expires</span>
              <input
                className="dx-input dx-link-date"
                type="date"
                value={expiresDate}
                onChange={(event) => setExpiresDate(event.target.value)}
                aria-label="Link expiry date"
              />
            </label>
            <label className="dx-check-row">
              <input
                type="checkbox"
                checked={passwordEnabled}
                onChange={(event) => {
                  setPasswordEnabled(event.target.checked)
                  if (!event.target.checked) setPassword('')
                }}
              />
              <span>Require a password</span>
            </label>
            {passwordEnabled ? (
              <input
                className="dx-input"
                type="password"
                placeholder={link?.requiresPassword ? 'Enter a new password to change it' : 'Link password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-label="Link password"
                autoComplete="new-password"
              />
            ) : null}
          </div>
          {linkError ? <p className="dx-share-error">{linkError}</p> : null}
          <div className="dx-share-link-actions">
            <button
              type="button"
              className="dx-btn dx-btn-primary dx-btn-sm"
              disabled={shareLinkM.isPending}
              onClick={() => void saveLink()}
            >
              {shareLinkM.isPending ? 'Saving…' : link ? 'Save link settings' : 'Create link'}
            </button>
            {link ? (
              <button
                type="button"
                className="dx-btn dx-btn-danger dx-btn-sm"
                disabled={revokeLinkM.isPending}
                onClick={() => void revokeCurrentLink()}
              >
                {revokeLinkM.isPending ? 'Revoking…' : 'Revoke link'}
              </button>
            ) : null}
          </div>
        </section>
      </div>
    </Modal>
  )
}
