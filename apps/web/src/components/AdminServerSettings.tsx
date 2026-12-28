import { useEffect, useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useAdminSettings, useUpdateAdminSettings } from '~/hooks/admin'
import { useToast } from './Toast'

const GB = 1024 * 1024 * 1024
const MIB = 1024 * 1024

function bytesToGb(bytes: number): string {
  return (Math.round((bytes / GB) * 100) / 100).toString()
}
function bytesToMib(bytes: number): string {
  return (Math.round((bytes / MIB) * 100) / 100).toString()
}

export function AdminServerSettings() {
  const toast = useToast()
  const me = useMe()
  const isAdmin = me.data?.user.role === 'admin'
  const query = useAdminSettings(isAdmin)
  const updateM = useUpdateAdminSettings()

  const [trashDays, setTrashDays] = useState('30')
  const [mountDays, setMountDays] = useState('30')
  const [quotaGb, setQuotaGb] = useState('15')
  const [maxUploadMib, setMaxUploadMib] = useState('2048')
  const [allowSignup, setAllowSignup] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const settings = query.data?.settings
    if (!settings) return
    setTrashDays(String(settings.trashRetentionDays))
    setMountDays(String(settings.mountPurgeDays))
    setQuotaGb(bytesToGb(settings.defaultQuotaBytes))
    setMaxUploadMib(bytesToMib(settings.maxUploadBytes))
    setAllowSignup(settings.allowSignup)
  }, [query.data])

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const trash = Number(trashDays)
    const mount = Number(mountDays)
    const quota = Number(quotaGb)
    const upload = Number(maxUploadMib)
    if (!Number.isInteger(trash) || trash < 1 || trash > 3650) {
      setError('Trash retention must be a whole number of days between 1 and 3650.')
      return
    }
    if (!Number.isInteger(mount) || mount < 1 || mount > 3650) {
      setError('Missing-mount purge must be a whole number of days between 1 and 3650.')
      return
    }
    if (!Number.isFinite(quota) || quota < 0) {
      setError('Default quota must be zero or more GB.')
      return
    }
    if (!Number.isFinite(upload) || upload <= 0) {
      setError('Max upload size must be greater than zero MiB.')
      return
    }
    try {
      await updateM.mutateAsync({
        trashRetentionDays: trash,
        mountPurgeDays: mount,
        defaultQuotaBytes: Math.round(quota * GB),
        maxUploadBytes: Math.max(1024, Math.round(upload * MIB)),
        allowSignup,
      })
      toast('Server settings saved', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save server settings.')
    }
  }

  if (!isAdmin) return null

  return (
    <section className="dx-admin-section" aria-labelledby="dx-server-settings-title">
      <div className="dx-m7-head">
        <div>
          <h2 className="dx-m7-title" id="dx-server-settings-title">
            Server settings
          </h2>
          <p className="dx-m7-sub">
            Runtime defaults for new accounts and uploads, plus retention and signup policy.
            Changes apply immediately without a restart.
          </p>
        </div>
      </div>

      {query.isPending ? (
        <p className="dx-m7-hint">Loading settings…</p>
      ) : query.isError ? (
        <p className="dx-share-error">
          {query.error instanceof Error ? query.error.message : 'Could not load server settings.'}
        </p>
      ) : (
        <form className="dx-m7-form dx-settings-form" onSubmit={(event) => void save(event)}>
          <label className="dx-field">
            <span>Trash retention (days)</span>
            <input
              className="dx-input"
              type="number"
              min={1}
              max={3650}
              step={1}
              value={trashDays}
              onChange={(event) => setTrashDays(event.target.value)}
              required
            />
          </label>
          <label className="dx-field">
            <span>Missing mount purge (days)</span>
            <input
              className="dx-input"
              type="number"
              min={1}
              max={3650}
              step={1}
              value={mountDays}
              onChange={(event) => setMountDays(event.target.value)}
              required
            />
          </label>
          <label className="dx-field">
            <span>Default quota for new users (GB)</span>
            <input
              className="dx-input"
              type="number"
              min={0}
              step="0.5"
              value={quotaGb}
              onChange={(event) => setQuotaGb(event.target.value)}
              required
            />
          </label>
          <label className="dx-field">
            <span>Max upload size (MiB)</span>
            <input
              className="dx-input"
              type="number"
              min={0.01}
              step="0.01"
              value={maxUploadMib}
              onChange={(event) => setMaxUploadMib(event.target.value)}
              required
            />
          </label>
          <label className="dx-check dx-settings-signup">
            <input
              type="checkbox"
              checked={allowSignup}
              onChange={(event) => setAllowSignup(event.target.checked)}
            />
            <span>
              Allow new sign-ups
              <small>When off (default), only administrators can create accounts or send invites.</small>
            </span>
          </label>
          <button type="submit" className="dx-btn dx-btn-primary" disabled={updateM.isPending}>
            {updateM.isPending ? 'Saving…' : 'Save settings'}
          </button>
        </form>
      )}
      {error ? <p className="dx-share-error">{error}</p> : null}
    </section>
  )
}
