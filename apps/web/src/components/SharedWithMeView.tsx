import type { NodeSummary } from '@drivex/contract'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useSharedWithMe } from '~/hooks/sharing'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate } from '~/lib/format'
import { useShell } from './ShellContext'
import { DriveFilterBar } from './DriveFilterBar'
import { RefreshIcon, UsersIcon } from './icons'
import { DetailsPanel } from './files/DetailsPanel'
import { FileGlyph } from './files/FileGlyph'
import { PreviewModal } from './files/PreviewModal'

const ROLE_LABEL: Record<string, string> = {
  viewer: 'Viewer',
  commenter: 'Commenter',
  editor: 'Editor',
}

export function SharedWithMeView() {
  const query = useSharedWithMe()
  const me = useMe()
  const navigate = useNavigate()
  const { setBreadcrumb, setFolderActions } = useShell()
  const [preview, setPreview] = useState<NodeSummary | null>(null)
  const [detailsNode, setDetailsNode] = useState<NodeSummary | null>(null)

  const root = me.data?.drives[0]
  useEffect(() => {
    setFolderActions(null)
    setBreadcrumb(
      root
        ? [
            { id: root.rootNodeId, name: root.name },
            { id: '__shared__', name: 'Shared with me' },
          ]
        : [{ id: '__shared__', name: 'Shared with me' }],
    )
  }, [root, setBreadcrumb, setFolderActions])

  const items = query.data?.items ?? []
  const groups = useMemo(() => {
    const map = new Map<string, { ownerName: string; ownerEmail: string; items: typeof items }>()
    for (const item of items) {
      const key = item.owner.id
      const existing = map.get(key)
      if (existing) existing.items.push(item)
      else
        map.set(key, {
          ownerName: item.owner.displayName,
          ownerEmail: item.owner.email,
          items: [item],
        })
    }
    return [...map.values()]
  }, [items])

  function openNode(node: NodeSummary) {
    if (node.kind === 'folder') {
      void navigate({ to: '/f/$nodeId', params: { nodeId: node.id } })
    } else {
      setPreview(node)
    }
  }

  return (
    <div className="dx-content dx-collection">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Shared with me</h1>
          <p className="dx-page-sub">
            {query.isPending
              ? 'Loading…'
              : query.isError
                ? 'Couldn’t load shared items'
                : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}
          </p>
        </div>
        <div className="dx-toolbar">
          <button
            type="button"
            className="dx-icon-btn"
            aria-label="Refresh"
            title="Refresh"
            onClick={() => void query.refetch()}
          >
            <RefreshIcon size={16} />
          </button>
        </div>
      </header>
      <DriveFilterBar active="shared" />


      {query.isPending ? (
        <div className="dx-collection-list" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="dx-skeleton dx-skeleton-row" />
          ))}
        </div>
      ) : query.isError ? (
        <div className="dx-empty" role="alert">
          <div className="dx-empty-glow">
            <RefreshIcon size={28} />
          </div>
          <h2 className="dx-empty-title">Couldn’t load shared items</h2>
          <p className="dx-empty-text">
            {query.error instanceof Error ? query.error.message : 'Something went wrong.'}
          </p>
          <div className="dx-empty-actions">
            <button type="button" className="dx-btn dx-btn-secondary" onClick={() => void query.refetch()}>
              Try again
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="dx-empty">
          <div className="dx-empty-glow">
            <UsersIcon size={30} />
          </div>
          <h2 className="dx-empty-title">Nothing shared with you yet</h2>
          <p className="dx-empty-text">
            When someone shares a file or folder with you, it shows up here grouped by who shared it.
          </p>
        </div>
      ) : (
        <div className="dx-shared-groups">
          {groups.map((group) => (
            <section key={group.ownerEmail} className="dx-shared-group">
              <header className="dx-shared-group-head">
                <span className="dx-shared-owner">{group.ownerName}</span>
                <span className="dx-shared-owner-email">{group.ownerEmail}</span>
              </header>
              <div className="dx-collection-list">
                {group.items.map((item) => {
                  const visual = fileVisual(item)
                  return (
                    <div key={item.id} className="dx-collection-row">
                      <span className="dx-collection-glyph">
                        <FileGlyph visual={visual} size="md" />
                      </span>
                      <button
                        type="button"
                        className="dx-collection-name"
                        onClick={() => openNode(item)}
                        title={item.kind === 'folder' ? 'Open folder' : 'Preview'}
                      >
                        <span className="dx-collection-name-text">{item.name}</span>
                        <span className="dx-collection-meta">
                          {visual.label}
                          {item.kind === 'file' ? ` · ${formatBytes(item.sizeBytes ?? 0)}` : ''} ·{' '}
                          {formatDate(item.modifiedAt)}
                        </span>
                      </button>
                      <span className="dx-chip dx-chip-accent">{ROLE_LABEL[item.role] ?? item.role}</span>
                      <button
                        type="button"
                        className="dx-btn dx-btn-secondary dx-btn-sm"
                        onClick={() => setDetailsNode(item)}
                      >
                        Details
                      </button>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {preview ? <PreviewModal node={preview} onClose={() => setPreview(null)} /> : null}
      {detailsNode ? <DetailsPanel node={detailsNode} onClose={() => setDetailsNode(null)} /> : null}
    </div>
  )
}
