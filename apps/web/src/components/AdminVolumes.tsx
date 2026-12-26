import type { VolumeDriver } from '@drivex/contract'
import { useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useAdminVolumes, useCreateVolume, useDeleteVolume, useScanVolume } from '~/hooks/m7'
import { useToast } from './Toast'
import { formatDate } from '~/lib/format'

export function AdminVolumes() {
  const toast = useToast()
  const me = useMe()
  const isAdmin = me.data?.user.role === 'admin'
  const query = useAdminVolumes(isAdmin)
  const createM = useCreateVolume()
  const scanM = useScanVolume()
  const deleteM = useDeleteVolume()

  const [name, setName] = useState('')
  const [driveName, setDriveName] = useState('')
  const [driver, setDriver] = useState<VolumeDriver>('local')
  const [root, setRoot] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)

  const volumes = query.data?.volumes ?? []
  const busy = createM.isPending || scanM.isPending || deleteM.isPending

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const base = {
      name: name.trim(),
      driver,
      ...(driveName.trim() ? { driveName: driveName.trim() } : {}),
    }
    try {
      if (driver === 'local') {
        if (!root.trim()) {
          setError('Enter the server directory to mount.')
          return
        }
        await createM.mutateAsync({ ...base, root: root.trim() })
      } else {
        if (!url.trim()) {
          setError('Enter the agent URL.')
          return
        }
        await createM.mutateAsync({ ...base, url: url.trim() })
      }
      toast(`Mounted “${name.trim()}”`, 'success')
      setName('')
      setDriveName('')
      setRoot('')
      setUrl('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the volume.')
    }
  }

  async function rescan(id: string, label: string) {
    try {
      const res = await scanM.mutateAsync(id)
      toast(
        `Rescanned “${label}”: ${res.created} new, ${res.updated} updated, ${res.missing} missing`,
        'success',
      )
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Rescan failed.', 'error')
    }
  }

  async function remove(id: string, label: string) {
    if (!window.confirm(`Remove the mounted volume “${label}”? Files on disk are left untouched.`)) return
    try {
      await deleteM.mutateAsync(id)
      toast(`Removed “${label}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove the volume.', 'error')
    }
  }

  if (!isAdmin) return null

  return (
    <section className="dx-m7-section" aria-labelledby="dx-volumes-title">
      <div className="dx-m7-head">
        <div>
          <h2 className="dx-m7-title" id="dx-volumes-title">
            Mounted volumes
          </h2>
          <p className="dx-m7-sub">
            Read-only storage mounted as drives for everyone. Local paths are read by the API process;
            agent volumes are served by <code>drivex-agent</code> on another host.
          </p>
        </div>
      </div>

      <form className="dx-m7-form" onSubmit={(event) => void submit(event)}>
        <label className="dx-field">
          <span>Volume name</span>
          <input
            className="dx-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Media"
            required
          />
        </label>
        <label className="dx-field">
          <span>Drive name (optional)</span>
          <input
            className="dx-input"
            value={driveName}
            onChange={(event) => setDriveName(event.target.value)}
            placeholder={name || 'Media'}
          />
        </label>
        <label className="dx-field">
          <span>Driver</span>
          <select
            className="dx-input"
            value={driver}
            onChange={(event) => setDriver(event.target.value as VolumeDriver)}
          >
            <option value="local">Local path (API host)</option>
            <option value="agent">drivex-agent URL</option>
          </select>
        </label>
        {driver === 'local' ? (
          <label className="dx-field dx-m7-form-wide">
            <span>Absolute directory path</span>
            <input
              className="dx-input"
              value={root}
              onChange={(event) => setRoot(event.target.value)}
              placeholder="/mnt/user/media"
              required
            />
          </label>
        ) : (
          <label className="dx-field dx-m7-form-wide">
            <span>Agent base URL</span>
            <input
              className="dx-input"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="http://192.168.1.108:3210"
              required
            />
          </label>
        )}
        <button type="submit" className="dx-btn dx-btn-primary" disabled={busy}>
          {createM.isPending ? 'Mounting…' : 'Mount volume'}
        </button>
      </form>
      {driver === 'agent' ? (
        <p className="dx-m7-hint">
          Agent builds authenticate with the <code>DRIVEX_AGENT_TOKEN</code> env var on the API server.
          Mounts are always read-only.
        </p>
      ) : null}
      {error ? <p className="dx-share-error">{error}</p> : null}

      {query.isPending ? (
        <p className="dx-m7-hint">Loading volumes…</p>
      ) : query.isError ? (
        <p className="dx-share-error">
          {query.error instanceof Error ? query.error.message : 'Could not load volumes.'}
        </p>
      ) : volumes.length === 0 ? (
        <p className="dx-m7-hint">No mounted volumes yet.</p>
      ) : (
        <div className="dx-admin-list">
          {volumes.map((volume) => (
            <div className="dx-admin-row dx-m7-row" key={volume.id}>
              <div className="dx-admin-user">
                <span className="dx-admin-name">{volume.name}</span>
                <span className="dx-admin-email">
                  {volume.driver === 'local' ? volume.rootPath : volume.url} · drive “{volume.driveName ?? volume.name}”
                </span>
                <span className="dx-admin-meta">
                  {volume.status} · last scan {volume.lastScanAt ? formatDate(volume.lastScanAt) : 'never'}
                </span>
              </div>
              <div className="dx-admin-badges">
                <span className="dx-chip">{volume.driver}</span>
                <span className={`dx-chip${volume.status === 'online' ? '' : ' dx-chip-danger'}`}>
                  {volume.status}
                </span>
              </div>
              <div className="dx-admin-actions">
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                  disabled={busy}
                  onClick={() => void rescan(volume.id, volume.name)}
                >
                  Rescan
                </button>
                <button
                  type="button"
                  className="dx-btn dx-btn-danger dx-btn-sm"
                  disabled={busy}
                  onClick={() => void remove(volume.id, volume.name)}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
