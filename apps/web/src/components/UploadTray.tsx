import { useState } from 'react'
import { formatBytes } from '~/lib/format'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, RefreshIcon } from './icons'
import { useUploads, type UploadItem } from './UploadProvider'

function statusText(item: UploadItem): string {
  switch (item.status) {
    case 'queued':
      return 'Waiting…'
    case 'uploading':
      return `${formatBytes(item.loadedBytes)} of ${formatBytes(item.sizeBytes)}`
    case 'processing':
      return 'Finishing…'
    case 'done':
      return 'Uploaded'
    case 'canceled':
      return 'Canceled'
    case 'error':
      return item.error ?? 'Upload failed'
  }
}

function progressPercent(item: UploadItem): number {
  if (item.status === 'done') return 100
  if (item.sizeBytes <= 0) return item.status === 'uploading' || item.status === 'processing' ? 100 : 0
  return Math.max(0, Math.min(100, Math.round((item.loadedBytes / item.sizeBytes) * 100)))
}

export function UploadTray() {
  const { items, cancel, retry, dismiss, clearFinished } = useUploads()
  const [collapsed, setCollapsed] = useState(false)

  if (items.length === 0) return null

  const active = items.filter(
    (item) => item.status === 'queued' || item.status === 'uploading' || item.status === 'processing',
  )
  const finished = items.filter(
    (item) => item.status !== 'queued' && item.status !== 'uploading' && item.status !== 'processing',
  )
  const headerLabel =
    active.length > 0
      ? `Uploading ${active.length} item${active.length === 1 ? '' : 's'}`
      : finished.length === items.length
        ? 'Uploads finished'
        : 'Uploads'

  return (
    <section className="dx-tray" aria-label="Uploads">
      <header className="dx-tray-head">
        <span className="dx-tray-title">{headerLabel}</span>
        <div className="dx-tray-head-actions">
          {finished.length > 0 ? (
            <button type="button" className="dx-tray-link" onClick={clearFinished}>
              Clear
            </button>
          ) : null}
          <button
            type="button"
            className="dx-icon-btn dx-icon-btn-sm"
            aria-label={collapsed ? 'Expand uploads' : 'Collapse uploads'}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? <ChevronRightIcon size={15} /> : <ChevronDownIcon size={15} />}
          </button>
        </div>
      </header>
      {collapsed ? null : (
        <ul className="dx-tray-list">
          {items.map((item) => {
            const percent = progressPercent(item)
            const isActive = item.status === 'queued' || item.status === 'uploading'
            return (
              <li key={item.key} className={`dx-tray-item is-${item.status}`}>
                <div className="dx-tray-row">
                  <span className="dx-tray-name" title={item.name}>
                    {item.name}
                  </span>
                  <div className="dx-tray-item-actions">
                    {isActive ? (
                      <button
                        type="button"
                        className="dx-icon-btn dx-icon-btn-sm"
                        aria-label={`Cancel upload of ${item.name}`}
                        title="Cancel upload"
                        onClick={() => cancel(item.key)}
                      >
                        <CloseIcon size={14} />
                      </button>
                    ) : null}
                    {item.status === 'error' ? (
                      <>
                        <button
                          type="button"
                          className="dx-icon-btn dx-icon-btn-sm"
                          aria-label={`Retry upload of ${item.name}`}
                          title="Retry upload"
                          onClick={() => retry(item.key)}
                        >
                          <RefreshIcon size={14} />
                        </button>
                        <button
                          type="button"
                          className="dx-icon-btn dx-icon-btn-sm"
                          aria-label={`Dismiss ${item.name}`}
                          title="Dismiss"
                          onClick={() => dismiss(item.key)}
                        >
                          <CloseIcon size={14} />
                        </button>
                      </>
                    ) : null}
                    {item.status === 'done' ? (
                      <>
                        <span className="dx-tray-done" aria-hidden="true">
                          <CheckIcon size={14} />
                        </span>
                        <button
                          type="button"
                          className="dx-icon-btn dx-icon-btn-sm"
                          aria-label={`Dismiss ${item.name}`}
                          title="Dismiss"
                          onClick={() => dismiss(item.key)}
                        >
                          <CloseIcon size={14} />
                        </button>
                      </>
                    ) : null}
                    {item.status === 'canceled' ? (
                      <button
                        type="button"
                        className="dx-icon-btn dx-icon-btn-sm"
                        aria-label={`Dismiss ${item.name}`}
                        title="Dismiss"
                        onClick={() => dismiss(item.key)}
                      >
                        <CloseIcon size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="dx-tray-meta">{statusText(item)}</div>
                {item.status === 'error' ? null : (
                  <div className="dx-tray-bar" aria-hidden="true">
                    <div
                      className={`dx-tray-bar-fill${item.status === 'done' ? ' is-done' : ''}`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
