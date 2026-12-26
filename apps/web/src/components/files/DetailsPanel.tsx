import type { NodeSummary } from '@drivex/contract'
import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { CommentsPanel } from '../CommentsPanel'
import { useActivity, useCopyNode, useRestoreVersion, useStarNode, useVersions } from '~/hooks/files'
import { nodeContentUrl, versionContentUrl } from '~/lib/api'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDateTime } from '~/lib/format'
import { ShareDialog } from '../ShareDialog'
import { useToast } from '../Toast'
import { useUploads } from '../UploadProvider'
import {
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  InfoIcon,
  RotateCcwIcon,
  StarFilledIcon,
  StarIcon,
  UsersIcon,
  CommentIcon,
  PencilIcon,
} from '../icons'
import { FileGlyph } from './FileGlyph'

const ACTION_LABELS: Record<string, string> = {
  created: 'Created',
  uploaded: 'Uploaded',
  renamed: 'Renamed',
  moved: 'Moved',
  trashed: 'Moved to trash',
  restored: 'Restored from trash',
  copied: 'Copied',
  new_version: 'New version',
  version_restored: 'Restored an older version',
  comment_added: 'Commented',
  comment_replied: 'Replied to a comment',
  comment_resolved: 'Resolved a comment',
  comment_reopened: 'Reopened a comment',
  comment_deleted: 'Deleted a comment',
}

const OFFICE_EXTENSIONS = ['docx', 'doc', 'odt', 'rtf', 'xlsx', 'xls', 'ods', 'csv', 'pptx', 'ppt', 'odp']

export function isOnlyOfficeEditable(node: NodeSummary): boolean {
  if (node.kind !== 'file') return false
  const ext = node.name.split('.').pop()?.toLowerCase() ?? ''
  return OFFICE_EXTENSIONS.includes(ext)
}

export function DetailsPanel({ node, onClose }: { node: NodeSummary; onClose: () => void }) {
  const visual = fileVisual(node)
  const toast = useToast()
  const { enqueue } = useUploads()
  const starM = useStarNode()
  const copyM = useCopyNode()
  const restoreM = useRestoreVersion()
  const versionsQuery = useVersions(node.kind === 'file' ? node.id : null)
  const activityQuery = useActivity(node.id)
  const versionInputRef = useRef<HTMLInputElement>(null)
  const [busyVersion, setBusyVersion] = useState<number | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [tab, setTab] = useState<'details' | 'comments'>('details')

  async function toggleStar() {
    try {
      await starM.mutateAsync({ id: node.id, starred: !node.starred })
      toast(node.starred ? 'Removed star' : 'Starred', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update star.', 'error')
    }
  }

  async function makeCopy() {
    try {
      const res = await copyM.mutateAsync({ id: node.id })
      toast(`Copied to “${res.node.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not copy item.', 'error')
    }
  }

  async function restore(version: number) {
    setBusyVersion(version)
    try {
      await restoreM.mutateAsync({ id: node.id, version })
      toast(`Restored version ${version} as the newest version`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not restore version.', 'error')
    } finally {
      setBusyVersion(null)
    }
  }

  function uploadNewVersion(file: File) {
    const parentId = node.parentId
    if (!parentId) return
    enqueue([{ file, name: node.name, replaceNodeId: node.id }], parentId)
    toast(`Uploading new version of “${node.name}”`, 'success')
  }

  const versions = versionsQuery.data?.versions ?? []
  const activity = activityQuery.data?.items ?? []

  return (
    <aside className="dx-details" aria-label="Item details">
      <header className="dx-details-head">
        <span className="dx-details-title">
          <InfoIcon size={16} />
          Details
        </span>
        <button
          type="button"
          className="dx-icon-btn dx-icon-btn-sm"
          aria-label="Close details"
          onClick={onClose}
        >
          <CloseIcon size={15} />
        </button>
      </header>
      <div className="dx-details-hero">
        <FileGlyph visual={visual} size="lg" />
        <div className="dx-details-name" title={node.name}>
          {node.name}
        </div>
        <div className="dx-details-type">
          {visual.label}
          {node.shared ? <span className="dx-chip dx-chip-accent">Shared</span> : null}
        </div>
      </div>
      <div className="dx-details-tabs" role="tablist" aria-label="Item panel">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'details'}
          className={`dx-details-tab${tab === 'details' ? ' is-active' : ''}`}
          onClick={() => setTab('details')}
        >
          Details
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'comments'}
          className={`dx-details-tab${tab === 'comments' ? ' is-active' : ''}`}
          onClick={() => setTab('comments')}
        >
          <CommentIcon size={14} />
          Comments
        </button>
      </div>

      {tab === 'comments' ? (
        <div className="dx-details-comments">
          <CommentsPanel nodeId={node.id} />
        </div>
      ) : (
        <>
      <dl className="dx-details-list">
        {node.kind === 'file' ? (
          <>
            <dt>Size</dt>
            <dd>{formatBytes(node.sizeBytes ?? 0)}</dd>
          </>
        ) : null}
        <dt>Modified</dt>
        <dd>{formatDateTime(node.modifiedAt)}</dd>
        <dt>Created</dt>
        <dd>{formatDateTime(node.createdAt)}</dd>
        <dt>Version</dt>
        <dd>{node.version}</dd>
      </dl>

      <div className="dx-details-actions">
        {node.kind === 'file' ? (
          <a
            className="dx-btn dx-btn-secondary dx-btn-sm dx-details-download"
            href={nodeContentUrl(node.id, 'attachment')}
            download={node.name}
          >
            <DownloadIcon size={14} />
            Download
          </a>
        ) : null}
        <button type="button" className="dx-btn dx-btn-secondary dx-btn-sm" onClick={() => void toggleStar()}>
          {node.starred ? <StarFilledIcon size={14} /> : <StarIcon size={14} />}
          {node.starred ? 'Starred' : 'Star'}
        </button>
        <button
          type="button"
          className="dx-btn dx-btn-secondary dx-btn-sm"
          disabled={node.parentId === null || copyM.isPending}
          onClick={() => void makeCopy()}
        >
          <CopyIcon size={14} />
          Make a copy
        </button>
        <button
          type="button"
          className="dx-btn dx-btn-secondary dx-btn-sm"
          onClick={() => setShareOpen(true)}
        >
          <UsersIcon size={14} />
          Share
        </button>
        {isOnlyOfficeEditable(node) ? (
          <Link
            to="/edit/$nodeId"
            params={{ nodeId: node.id }}
            search={{ ticket: undefined }}
            className="dx-btn dx-btn-secondary dx-btn-sm"
          >
            <PencilIcon size={14} />
            Open in OnlyOffice
          </Link>
        ) : null}
      </div>

      {node.kind === 'file' ? (
        <section className="dx-details-section" aria-label="Version history">
          <div className="dx-details-section-head">
            <h3>Versions</h3>
            <button
              type="button"
              className="dx-btn dx-btn-secondary dx-btn-sm"
              disabled={!node.parentId}
              onClick={() => versionInputRef.current?.click()}
            >
              New version
            </button>
            <input
              ref={versionInputRef}
              type="file"
              className="dx-visually-hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) uploadNewVersion(file)
              }}
            />
          </div>
          {versionsQuery.isPending ? (
            <p className="dx-details-muted">Loading versions…</p>
          ) : versionsQuery.isError ? (
            <p className="dx-details-muted">Could not load version history.</p>
          ) : (
            <ul className="dx-version-list">
              {versions.map((version) => (
                <li key={version.id} className="dx-version-row">
                  <div className="dx-version-main">
                    <span className="dx-version-label">
                      v{version.version}
                      {version.current ? <span className="dx-chip">current</span> : null}
                    </span>
                    <span className="dx-version-meta">
                      {formatBytes(version.sizeBytes)} · {formatDateTime(version.createdAt)}
                      {version.createdByName ? ` · ${version.createdByName}` : ''}
                    </span>
                    {version.note ? <span className="dx-version-note">{version.note}</span> : null}
                  </div>
                  <div className="dx-version-actions">
                    <a
                      className="dx-icon-btn dx-icon-btn-sm"
                      href={versionContentUrl(node.id, version.version, 'attachment')}
                      title={`Download version ${version.version}`}
                      aria-label={`Download version ${version.version}`}
                    >
                      <DownloadIcon size={14} />
                    </a>
                    {!version.current ? (
                      <button
                        type="button"
                        className="dx-icon-btn dx-icon-btn-sm"
                        title={`Restore version ${version.version}`}
                        aria-label={`Restore version ${version.version}`}
                        disabled={busyVersion !== null}
                        onClick={() => void restore(version.version)}
                      >
                        <RotateCcwIcon size={14} />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="dx-details-section" aria-label="Activity">
        <div className="dx-details-section-head">
          <h3>Activity</h3>
        </div>
        {activityQuery.isPending ? (
          <p className="dx-details-muted">Loading activity…</p>
        ) : activityQuery.isError ? (
          <p className="dx-details-muted">Could not load activity.</p>
        ) : activity.length === 0 ? (
          <p className="dx-details-muted">No activity yet.</p>
        ) : (
          <ul className="dx-activity-list">
            {activity.map((item) => (
              <li key={item.id} className="dx-activity-row">
                <span className="dx-activity-action">
                  {ACTION_LABELS[item.action] ?? item.action}
                </span>
                <span className="dx-activity-meta">
                  {item.actor ? `${item.actor.displayName} · ` : ''}
                  {formatDateTime(item.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
        </>
      )}
      {shareOpen ? <ShareDialog node={node} onClose={() => setShareOpen(false)} /> : null}
    </aside>
  )
}
