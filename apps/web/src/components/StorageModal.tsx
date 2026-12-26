import { useStorageOverview } from '~/hooks/files'
import { formatBytes, usagePercent } from '~/lib/format'
import { Modal } from './ui/Modal'

export function StorageModal({ onClose, usedBytes, quotaBytes }: { onClose: () => void; usedBytes: number; quotaBytes: number }) {
  const query = useStorageOverview()
  const data = query.data
  const used = data?.usedBytes ?? usedBytes
  const quota = data?.quotaBytes ?? quotaBytes
  const pct = usagePercent(used, quota)
  const diskPct = data && data.disk.totalBytes > 0 ? usagePercent(data.disk.totalBytes - data.disk.freeBytes, data.disk.totalBytes) : 0

  return (
    <Modal title="Storage" onClose={onClose} size="md">
      {query.isPending ? (
        <p className="dx-modal-text">Loading storage overview…</p>
      ) : query.isError ? (
        <p className="dx-modal-text">Couldn’t load the storage overview. Try again.</p>
      ) : data ? (
        <div className="dx-storage-overview">
          <div className="dx-storage-hero">
            <div className="dx-storage-hero-row">
              <span className="dx-storage-hero-value">{formatBytes(used)}</span>
              <span className="dx-storage-hero-label">of {formatBytes(quota)} used</span>
            </div>
            <div className="dx-meter dx-meter-lg" role="presentation">
              <div className="dx-meter-fill" style={{ width: `${pct}%` }} />
            </div>
            {quota - used > 0 ? (
              <p className="dx-storage-note">{formatBytes(Math.max(0, quota - used))} available</p>
            ) : (
              <p className="dx-storage-note">Your storage is full.</p>
            )}
          </div>

          <div className="dx-storage-grid">
            <div className="dx-storage-stat">
              <span className="dx-storage-stat-label">Files</span>
              <span className="dx-storage-stat-value">{data.fileCount}</span>
            </div>
            <div className="dx-storage-stat">
              <span className="dx-storage-stat-label">Folders</span>
              <span className="dx-storage-stat-value">{data.folderCount}</span>
            </div>
            <div className="dx-storage-stat">
              <span className="dx-storage-stat-label">In trash</span>
              <span className="dx-storage-stat-value">
                {formatBytes(data.trashedBytes)}
                <small>{data.trashedCount} {data.trashedCount === 1 ? 'item' : 'items'}</small>
              </span>
            </div>
            <div className="dx-storage-stat">
              <span className="dx-storage-stat-label">Older versions</span>
              <span className="dx-storage-stat-value">{formatBytes(data.versionsBytes)}</span>
            </div>
          </div>

          <div className="dx-storage-disk">
            <div className="dx-storage-disk-head">
              <span>Server disk</span>
              <span>
                {formatBytes(data.disk.freeBytes)} free of {formatBytes(data.disk.totalBytes)}
              </span>
            </div>
            <div className="dx-meter" role="presentation">
              <div className="dx-meter-fill" style={{ width: `${diskPct}%` }} />
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
