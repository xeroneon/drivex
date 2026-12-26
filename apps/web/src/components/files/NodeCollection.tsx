import type { NodeSummary } from '@drivex/contract'
import { Link, useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useCopyNode, useStarNode, useTrashNode, useUpdateNode } from '~/hooks/files'
import { nodeContentUrl } from '~/lib/api'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate } from '~/lib/format'
import { ShareDialog } from '../ShareDialog'
import { DriveFilterBar, type DriveFilter } from '../DriveFilterBar'
import { useShell } from '../ShellContext'
import { useToast } from '../Toast'
import {
  DownloadIcon,
  MoreIcon,
  RefreshIcon,
  StarFilledIcon,
  StarIcon,
} from '../icons'
import { ContextMenu, type ContextMenuState } from './ContextMenu'
import { DetailsPanel, isOnlyOfficeEditable } from './DetailsPanel'
import { FileGlyph } from './FileGlyph'
import { MoveDialog } from './MoveDialog'
import { NameDialog } from './NameDialog'
import { PreviewModal } from './PreviewModal'

type CollectionProps = {
  title: string
  breadcrumbLabel: string
  breadcrumbKey: string
  items: NodeSummary[]
  isLoading: boolean
  isError: boolean
  errorMessage: string | null
  onRetry: () => void
  emptyTitle: string
  emptyText: string
  emptyIcon?: ReactNode
  headerExtra?: ReactNode
  topContent?: ReactNode
  filterActive?: DriveFilter
  live?: boolean
}

/**
 * Shared flat list for Starred / Recent / Search results. Rows open folders or
 * preview files; per-item actions mirror the folder browser context menu.
 */
export function NodeCollection({
  title,
  breadcrumbLabel,
  breadcrumbKey,
  items,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  emptyTitle,
  emptyText,
  emptyIcon,
  headerExtra,
  topContent,
  filterActive,
  live = false,
}: CollectionProps) {
  const navigate = useNavigate()
  const toast = useToast()
  const me = useMe()
  const rootDrive = me.data?.drives[0]
  const { setBreadcrumb, setFolderActions } = useShell()

  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [preview, setPreview] = useState<NodeSummary | null>(null)
  const [shareNode, setShareNode] = useState<NodeSummary | null>(null)
  const [detailsNode, setDetailsNode] = useState<NodeSummary | null>(null)
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [renameNode, setRenameNode] = useState<NodeSummary | null>(null)
  const [moveNode, setMoveNode] = useState<NodeSummary | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [moveError, setMoveError] = useState<string | null>(null)

  const starM = useStarNode()
  const copyM = useCopyNode()
  const trashM = useTrashNode()
  const updateM = useUpdateNode()

  useEffect(() => {
    setFolderActions(null)
  }, [setFolderActions])

  useEffect(() => {
    setBreadcrumb(
      rootDrive
        ? [
            { id: rootDrive.rootNodeId, name: rootDrive.name },
            { id: breadcrumbKey, name: breadcrumbLabel },
          ]
        : [{ id: breadcrumbKey, name: breadcrumbLabel }],
    )
  }, [rootDrive, breadcrumbKey, breadcrumbLabel, setBreadcrumb])

  const openNode = useCallback(
    (node: NodeSummary) => {
      if (node.kind === 'folder') {
        void navigate({ to: '/f/$nodeId', params: { nodeId: node.id } })
      } else {
        setPreview(node)
      }
    },
    [navigate],
  )

  const download = useCallback((node: NodeSummary) => {
    if (node.kind !== 'file') return
    const anchor = document.createElement('a')
    anchor.href = nodeContentUrl(node.id, 'attachment')
    anchor.download = node.name
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }, [])

  async function toggleStar(node: NodeSummary) {
    try {
      await starM.mutateAsync({ id: node.id, starred: !node.starred })
      toast(node.starred ? `Removed star from “${node.name}”` : `Starred “${node.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update star.', 'error')
    }
  }

  async function makeCopy(node: NodeSummary) {
    try {
      const res = await copyM.mutateAsync({ id: node.id })
      toast(`Copied to “${res.node.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not copy item.', 'error')
    }
  }

  async function trash(node: NodeSummary) {
    try {
      await trashM.mutateAsync(node.id)
      setDetailsNode((current) => (current?.id === node.id ? null : current))
      setPreview((current) => (current?.id === node.id ? null : current))
      toast(`“${node.name}” moved to trash`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not move to trash.', 'error')
    }
  }

  async function handleRename(name: string) {
    if (!renameNode) return
    setDialogError(null)
    try {
      await updateM.mutateAsync({ id: renameNode.id, patch: { name } })
      toast(`Renamed to “${name}”`, 'success')
      setRenameNode(null)
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Could not rename item.')
    }
  }

  async function handleMove(targetId: string) {
    if (!moveNode) return
    setMoveError(null)
    try {
      await updateM.mutateAsync({ id: moveNode.id, patch: { parentId: targetId } })
      toast(`Moved “${moveNode.name}”`, 'success')
      setMoveNode(null)
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Could not move item.')
    }
  }

  function openMenu(node: NodeSummary, x: number, y: number) {
    setAnchorId(node.id)
    setMenu({ x, y, node })
  }

  function onRowKeyDown(event: KeyboardEvent, node: NodeSummary) {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter') {
      event.preventDefault()
      openNode(node)
    }
  }

  return (
    <div className="dx-content dx-collection">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">{title}</h1>
          <p className="dx-page-sub">
            {isLoading
              ? 'Loading…'
              : isError
                ? 'Couldn’t load items'
                : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}
          </p>
        </div>
        <div className="dx-toolbar">
          {headerExtra}
          {live ? (
            <button
              type="button"
              className="dx-icon-btn"
              aria-label="Refresh"
              title="Refresh"
              onClick={onRetry}
            >
              <RefreshIcon size={16} />
            </button>
          ) : null}
        </div>
      </header>
      {filterActive ? <DriveFilterBar active={filterActive} /> : null}


      {topContent}

      {isLoading ? (
        <div className="dx-collection-list" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="dx-skeleton dx-skeleton-row" />
          ))}
        </div>
      ) : isError ? (
        <div className="dx-empty" role="alert">
          <div className="dx-empty-glow">
            <RefreshIcon size={28} />
          </div>
          <h2 className="dx-empty-title">Couldn’t load this view</h2>
          <p className="dx-empty-text">{errorMessage ?? 'Something went wrong.'}</p>
          <div className="dx-empty-actions">
            <button type="button" className="dx-btn dx-btn-secondary" onClick={onRetry}>
              Try again
            </button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="dx-empty">
          <div className="dx-empty-glow">{emptyIcon ?? <StarIcon size={30} />}</div>
          <h2 className="dx-empty-title">{emptyTitle}</h2>
          <p className="dx-empty-text">{emptyText}</p>
        </div>
      ) : (
        <div className="dx-collection-list" role="list">
          {items.map((node) => {
            const visual = fileVisual(node)
            const active = anchorId === node.id
            return (
              <div
                key={node.id}
                role="listitem"
                tabIndex={0}
                className={`dx-collection-row${active ? ' is-active' : ''}`}
                onClick={() => setAnchorId(node.id)}
                onDoubleClick={() => openNode(node)}
                onKeyDown={(event) => onRowKeyDown(event, node)}
                onContextMenu={(event: MouseEvent) => {
                  event.preventDefault()
                  openMenu(node, event.clientX, event.clientY)
                }}
              >
                <span className="dx-collection-glyph">
                  <FileGlyph visual={visual} size="md" />
                </span>
                <button
                  type="button"
                  className="dx-collection-name"
                  title={node.kind === 'folder' ? 'Open folder' : 'Preview'}
                  onClick={(event) => {
                    event.stopPropagation()
                    openNode(node)
                  }}
                >
                  <span className="dx-collection-name-text">{node.name}</span>
                  <span className="dx-collection-meta">
                    {visual.label}
                    {node.kind === 'file' ? ` · ${formatBytes(node.sizeBytes ?? 0)}` : ''} ·{' '}
                    {formatDate(node.modifiedAt)}
                    {node.inTrash ? ' · In trash' : ''}
                    {node.shared ? ' · Shared' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className={`dx-icon-btn dx-collection-star${node.starred ? ' is-starred' : ''}`}
                  aria-label={node.starred ? `Remove star from ${node.name}` : `Star ${node.name}`}
                  aria-pressed={node.starred}
                  title={node.starred ? 'Remove star' : 'Star'}
                  onClick={(event) => {
                    event.stopPropagation()
                    void toggleStar(node)
                  }}
                >
                  {node.starred ? <StarFilledIcon size={16} /> : <StarIcon size={16} />}
                </button>
                {node.kind === 'file' ? (
                  <button
                    type="button"
                    className="dx-icon-btn dx-collection-download"
                    aria-label={`Download ${node.name}`}
                    title="Download"
                    onClick={(event) => {
                      event.stopPropagation()
                      download(node)
                    }}
                  >
                    <DownloadIcon size={16} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="dx-icon-btn"
                  aria-label={`Actions for ${node.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    const rect = event.currentTarget.getBoundingClientRect()
                    openMenu(node, rect.right - 200, rect.bottom + 6)
                  }}
                >
                  <MoreIcon size={16} />
                </button>
              </div>
            )
          })}
        </div>
      )}

      <div className="dx-collection-hint">
        <Link to="/f/$nodeId" params={{ nodeId: rootDrive?.rootNodeId ?? '' }} className="dx-link">
          Back to My Drive
        </Link>
      </div>

      {detailsNode ? <DetailsPanel node={detailsNode} onClose={() => setDetailsNode(null)} /> : null}

      {renameNode ? (
        <NameDialog
          title="Rename"
          initialName={renameNode.name}
          confirmLabel="Rename"
          pending={updateM.isPending}
          error={dialogError}
          onCancel={() => {
            setRenameNode(null)
            setDialogError(null)
          }}
          onSubmit={(name) => void handleRename(name)}
        />
      ) : null}

      {moveNode ? (
        <MoveDialog
          rootId={rootDrive?.rootNodeId ?? ''}
          rootName={rootDrive?.name ?? 'My Drive'}
          movingIds={[moveNode.id]}
          pending={updateM.isPending}
          error={moveError}
          onCancel={() => {
            setMoveNode(null)
            setMoveError(null)
          }}
          onConfirm={(targetId) => void handleMove(targetId)}
        />
      ) : null}

      {preview ? <PreviewModal node={preview} onClose={() => setPreview(null)} /> : null}

      {shareNode ? <ShareDialog node={shareNode} onClose={() => setShareNode(null)} /> : null}

      {menu ? (
        <ContextMenu
          state={menu}
          onClose={() => setMenu(null)}
          onOpen={() => openNode(menu.node)}
          onDownload={() => download(menu.node)}
          onStar={() => void toggleStar(menu.node)}
          onCopy={() => void makeCopy(menu.node)}
          onShare={() => setShareNode(menu.node)}
          onOnlyOffice={
            isOnlyOfficeEditable(menu.node)
              ? () => void navigate({ to: '/edit/$nodeId', params: { nodeId: menu.node.id }, search: { ticket: undefined } })
              : undefined
          }
          onRename={() => {
            setDialogError(null)
            setRenameNode(menu.node)
          }}
          onMove={() => {
            setMoveError(null)
            setMoveNode(menu.node)
          }}
          onDetails={() => setDetailsNode(menu.node)}
          onTrash={() => void trash(menu.node)}
        />
      ) : null}
    </div>
  )
}
