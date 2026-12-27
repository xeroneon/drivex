import type { DriveMemberRole, DriveSummary } from '@drivex/contract'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import {
  useAddDriveMember,
  useCreateSharedDrive,
  useDeleteSharedDrive,
  useDriveMembers,
  useDriveTrash,
  useDrives,
  useEmptyDriveTrash,
  useRemoveDriveMember,
  useUpdateDriveMember,
} from '~/hooks/m7'
import { useMe } from '~/hooks/useAuth'
import { useToast } from './Toast'
import { UsersIcon } from './icons'
import { Modal } from './ui/Modal'

const ROLES: DriveMemberRole[] = ['viewer', 'commenter', 'editor', 'organizer']

function DriveMembersModal({ drive, onClose }: { drive: DriveSummary; onClose: () => void }) {
  const toast = useToast()
  const me = useMe()
  const membersQ = useDriveMembers(drive.id)
  const trashQ = useDriveTrash(drive.id)
  const addM = useAddDriveMember(drive.id)
  const updateM = useUpdateDriveMember(drive.id)
  const removeM = useRemoveDriveMember(drive.id)
  const emptyM = useEmptyDriveTrash(drive.id)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<DriveMemberRole>('editor')
  const [error, setError] = useState<string | null>(null)
  const pending = addM.isPending || updateM.isPending || removeM.isPending || emptyM.isPending
  const myRole = drive.role

  async function add(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    try {
      const res = await addM.mutateAsync({ email: email.trim(), role })
      toast(`Added ${res.member.email} as ${res.member.role}`, 'success')
      setEmail('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add member.')
    }
  }

  async function changeRole(userId: string, next: DriveMemberRole) {
    try {
      await updateM.mutateAsync({ userId, role: next })
      toast('Member role updated', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update member.', 'error')
    }
  }

  async function remove(userId: string, email: string) {
    try {
      await removeM.mutateAsync(userId)
      toast(`Removed ${email}`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove member.', 'error')
    }
  }

  async function emptyTrash() {
    if (!window.confirm('Empty this shared drive’s trash? Items will be deleted permanently.')) return
    try {
      const res = await emptyM.mutateAsync()
      toast(`Deleted ${res.deleted} ${res.deleted === 1 ? 'item' : 'items'} forever`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not empty drive trash.', 'error')
    }
  }

  const members = membersQ.data?.members ?? []
  const trashItems = trashQ.data?.items ?? []

  return (
    <Modal
      title={`Shared drive · ${drive.name}`}
      onClose={onClose}
      footer={
        <button type="button" className="dx-btn dx-btn-secondary" onClick={onClose}>
          Close
        </button>
      }
    >
      <div className="dx-m7-modal">
        <h3 className="dx-m7-subtitle">Members</h3>
        {membersQ.isPending ? (
          <p className="dx-m7-hint">Loading members…</p>
        ) : membersQ.isError ? (
          <p className="dx-share-error">
            {membersQ.error instanceof Error ? membersQ.error.message : 'Could not load members.'}
          </p>
        ) : (
          <div className="dx-m7-member-list">
            {members.map((member) => (
              <div className="dx-m7-member-row" key={member.userId}>
                <span className="dx-m7-member-text">
                  <span className="dx-admin-name">{member.displayName || member.email}</span>
                  <span className="dx-admin-email">{member.email}</span>
                </span>
                <select
                  className="dx-input dx-m7-role-select"
                  aria-label={`Role for ${member.email}`}
                  value={member.role}
                  disabled={pending || myRole !== 'organizer'}
                  onChange={(event) => void changeRole(member.userId, event.target.value as DriveMemberRole)}
                >
                  {ROLES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="dx-btn dx-btn-danger dx-btn-sm"
                  disabled={pending || myRole !== 'organizer' || member.email === me.data?.user.email}
                  onClick={() => void remove(member.userId, member.email)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        {myRole === 'organizer' ? (
          <form className="dx-m7-add-member" onSubmit={(event) => void add(event)}>
            <input
              className="dx-input"
              type="email"
              placeholder="member@example.com"
              aria-label="Member email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <select
              className="dx-input dx-m7-role-select"
              aria-label="New member role"
              value={role}
              onChange={(event) => setRole(event.target.value as DriveMemberRole)}
            >
              {ROLES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm" disabled={pending}>
              Add
            </button>
          </form>
        ) : (
          <p className="dx-m7-hint">Only an organizer can manage members.</p>
        )}
        {error ? <p className="dx-share-error">{error}</p> : null}

        <h3 className="dx-m7-subtitle">Drive trash</h3>
        {trashQ.isPending ? (
          <p className="dx-m7-hint">Loading trash…</p>
        ) : trashItems.length === 0 ? (
          <p className="dx-m7-hint">Trash is empty.</p>
        ) : (
          <ul className="dx-m7-trash-list">
            {trashItems.map((item) => (
              <li key={item.id}>{item.name}</li>
            ))}
          </ul>
        )}
        {myRole === 'organizer' && trashItems.length > 0 ? (
          <button
            type="button"
            className="dx-btn dx-btn-danger dx-btn-sm"
            disabled={pending}
            onClick={() => void emptyTrash()}
          >
            Empty drive trash
          </button>
        ) : null}
      </div>
    </Modal>
  )
}

export function SharedDrivesPanel() {
  const toast = useToast()
  const drivesQ = useDrives()
  const createM = useCreateSharedDrive()
  const deleteM = useDeleteSharedDrive()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [manage, setManage] = useState<DriveSummary | null>(null)

  const shared = (drivesQ.data?.drives ?? []).filter((drive) => drive.kind === 'shared')

  async function create(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const trimmed = name.trim()
    if (!trimmed) return
    try {
      const res = await createM.mutateAsync(trimmed)
      toast(`Created shared drive “${res.drive.name}”`, 'success')
      setName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the shared drive.')
    }
  }

  async function remove(drive: DriveSummary) {
    if (!window.confirm(`Delete the shared drive “${drive.name}”? Its files and trash are removed for every member.`)) {
      return
    }
    try {
      await deleteM.mutateAsync(drive.id)
      toast(`Deleted shared drive “${drive.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete the shared drive.', 'error')
    }
  }

  return (
    <div className="dx-content dx-shared-drives-panel">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h2 className="dx-page-title dx-section-title">Shared drives</h2>
          <p className="dx-page-sub">
            Team spaces where members share folders and files. Shared drive content belongs to the team.
          </p>
        </div>
      </header>

      <section className="dx-shared-create">
        <form className="dx-shared-create-form" onSubmit={(event) => void create(event)}>
          <label className="dx-shared-create-label" htmlFor="dx-shared-drive-name">
            Create a shared drive
          </label>
          <div className="dx-shared-create-row">
            <input
              id="dx-shared-drive-name"
              className="dx-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Team name, e.g. Marketing"
              aria-label="New shared drive name"
              required
            />
            <button type="submit" className="dx-btn dx-btn-primary" disabled={createM.isPending}>
              {createM.isPending ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
        {error ? <p className="dx-share-error">{error}</p> : null}
        {!drivesQ.isPending && !drivesQ.isError && shared.length === 0 ? (
          <div className="dx-shared-create-empty">
            <div className="dx-empty-glow">
              <UsersIcon size={22} />
            </div>
            <div>
              <strong>No shared drives yet</strong>
              <p>
                Shared drives are team spaces. Create one above, then add members and folders everyone can work
                in together.
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {drivesQ.isPending ? (
        <p className="dx-m7-hint">Loading shared drives…</p>
      ) : drivesQ.isError ? (
        <p className="dx-share-error">
          {drivesQ.error instanceof Error ? drivesQ.error.message : 'Could not load shared drives.'}
        </p>
      ) : shared.length === 0 ? null : (
        <div className="dx-admin-list dx-shared-drives-list">
          {shared.map((drive) => (
            <div className="dx-admin-row dx-m7-row" key={drive.id}>
              <div className="dx-admin-user">
                <span className="dx-admin-name">{drive.name}</span>
                <span className="dx-admin-email">Your role: {drive.role}</span>
              </div>
              <div className="dx-admin-actions">
                <Link
                  to="/f/$nodeId"
                  params={{ nodeId: drive.rootNodeId }}
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                >
                  Open
                </Link>
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                  onClick={() => setManage(drive)}
                >
                  Members &amp; trash
                </button>
                {drive.role === 'organizer' ? (
                  <button
                    type="button"
                    className="dx-btn dx-btn-danger dx-btn-sm"
                    disabled={deleteM.isPending}
                    onClick={() => void remove(drive)}
                  >
                    Delete
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {manage ? <DriveMembersModal drive={manage} onClose={() => setManage(null)} /> : null}
    </div>
  )
}
