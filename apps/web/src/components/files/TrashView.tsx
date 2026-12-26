import type { NodeSummary } from '@drivex/contract'
import { useEffect, useState } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useDeleteForever, useEmptyTrash, useRestoreNode, useTrash } from '~/hooks/files'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate } from '~/lib/format'
import { useShell } from '../ShellContext'
import { useToast } from '../Toast'
import { RotateCcwIcon, TrashIcon } from '../icons'
import { Modal } from '../ui/Modal'
import { DriveFilterBar } from '../DriveFilterBar'
import { FileGlyph } from './FileGlyph'

const DAY_MS = 24 * 60 * 60 * 1000

function daysLeft(trashedAt: string | null, retentionDays: number): number {
  if (!trashedAt) return retentionDays
  const expires = new Date(trashedAt).getTime() + retentionDays * DAY_MS
  if (Number.isNaN(expires)) return retentionDays
  return Math.max(0, Math.ceil((expires - Date.now()) / DAY_MS))
}

export function TrashView() {
  const toast = useToast()
  const { setBreadcrumb, setFolderActions } = useShell()
  const me = useMe()
  const root = me.data?.drives[0]
  const query = useTrash()
  const restoreM = useRestoreNode()
  const deleteM = useDeleteForever()
  const emptyM = useEmptyTrash()
  const [confirmDelete, setConfirmDelete] = useState<NodeSummary | null>(null)
  const [confirmEmpty, setConfirmEmpty] = useState(false)

  useEffect(() => {
    setFolderActions(null)
  }, [setFolderActions])

  useEffect(() => {
    setBreadcrumb(
      root
        ? [
            { id: root.rootNodeId, name: root.name },
            { id: '__trash__', name: 'Trash' },
          ]
        : [{ id: '__trash__', name: 'Trash' }],
    )
  }, [root, setBreadcrumb])

  const items = query.data?.items ?? []
  const retentionDays = query.data?.retentionDays ?? 30
  const restoringId = restoreM.isPending ? restoreM.variables : null

  async function restore(node: NodeSummary) {
    try {
      await restoreM.mutateAsync(node.id)
      toast(`Restored “${node.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not restore item.', 'error')
    }
  }

  async function deleteForever(node: NodeSummary) {
    try {
      await deleteM.mutateAsync(node.id)
      setConfirmDelete(null)
      toast(`Deleted “${node.name}” forever`, 'success')
    } catch (err) {
      setConfirmDelete(null)
      toast(err instanceof Error ? err.message : 'Could not delete item.', 'error')
    }
  }

  async function emptyTrash() {
    try {
      const res = await emptyM.mutateAsync()
      setConfirmEmpty(false)
      toast(
        `Deleted ${res.deleted} ${res.deleted === 1 ? 'item' : 'items'} forever`,
        'success',
      )
    } catch (err) {
      setConfirmEmpty(false)
      toast(err instanceof Error ? err.message : 'Could not empty trash.', 'error')
    }
  }

  return (
    <div className="dx-content">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Trash</h1>
          <p className="dx-page-sub">
            {query.isSuccess
              ? `${items.length} ${items.length === 1 ? 'item' : 'items'} · auto-deleted after ${retentionDays} days`
              : 'Loading…'}
          </p>
        </div>
        {items.length > 0 ? (
          <div className="dx-toolbar">
            <button
              type="button"
              className="dx-btn dx-btn-danger dx-btn-sm"
              onClick={() => setConfirmEmpty(true)}
            >
              <TrashIcon size={14} />
              Empty trash
            </button>
          </div>
        ) : null}
      </header>
      <DriveFilterBar active="trash" />


      {query.isPending ? (
        <div className="dx-empty" aria-busy="true">
          <p className="dx-empty-text">Loading trash…</p>
        </div>
      ) : query.isError ? (
        <div className="dx-empty" role="alert">
          <div className="dx-empty-glow">
            <TrashIcon size={28} />
          </div>
          <h2 className="dx-empty-title">Couldn’t load the trash</h2>
          <p className="dx-empty-text">
            {query.error instanceof Error ? query.error.message : 'Something went wrong.'}
          </p>
          <button
            type="button"
            className="dx-btn dx-btn-secondary"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="dx-empty">
          <div className="dx-empty-glow">
            <TrashIcon size={30} />
          </div>
          <h2 className="dx-empty-title">Trash is empty</h2>
          <p className="dx-empty-text">
            Items you move to trash show up here and can be restored to My Drive.
          </p>
        </div>
      ) : (
        <div className="dx-trash-list">
          {items.map((node) => {
            const visual = fileVisual(node)
            const days = daysLeft(node.trashedAt, retentionDays)
            return (
              <div key={node.id} className="dx-trash-row">
                <FileGlyph visual={visual} size="md" />
                <div className="dx-trash-text">
                  <span className="dx-trash-name" title={node.name}>
                    {node.name}
                  </span>
                  <span className="dx-trash-meta">
                    {visual.label}
                    {node.kind === 'file' ? ` · ${formatBytes(node.sizeBytes ?? 0)}` : ''} · Trashed{' '}
                    {formatDate(node.trashedAt ?? node.modifiedAt)} ·{' '}
                    <span className="dx-trash-countdown">
                      {days <= 0
                        ? 'Auto-deletes soon'
                        : days === 1
                          ? 'Auto-deletes in 1 day'
                          : `Auto-deletes in ${days} days`}
                    </span>
                  </span>
                </div>
                <div className="dx-trash-actions">
                  <button
                    type="button"
                    className="dx-btn dx-btn-secondary dx-btn-sm"
                    disabled={restoringId === node.id}
                    onClick={() => void restore(node)}
                  >
                    <RotateCcwIcon size={14} />
                    {restoringId === node.id ? 'Restoring…' : 'Restore'}
                  </button>
                  <button
                    type="button"
                    className="dx-btn dx-btn-danger dx-btn-sm"
                    onClick={() => setConfirmDelete(node)}
                  >
                    Delete forever
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {confirmDelete ? (
        <Modal
          title="Delete forever?"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button
                type="button"
                className="dx-btn dx-btn-secondary"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dx-btn dx-btn-danger"
                disabled={deleteM.isPending}
                onClick={() => void deleteForever(confirmDelete)}
              >
                {deleteM.isPending ? 'Deleting…' : 'Delete forever'}
              </button>
            </>
          }
        >
          <p className="dx-modal-text">
            “{confirmDelete.name}” will be permanently deleted. This cannot be undone.
          </p>
        </Modal>
      ) : null}

      {confirmEmpty ? (
        <Modal
          title="Empty trash?"
          onClose={() => setConfirmEmpty(false)}
          footer={
            <>
              <button
                type="button"
                className="dx-btn dx-btn-secondary"
                onClick={() => setConfirmEmpty(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dx-btn dx-btn-danger"
                disabled={emptyM.isPending}
                onClick={() => void emptyTrash()}
              >
                {emptyM.isPending ? 'Emptying…' : `Delete ${items.length} ${items.length === 1 ? 'item' : 'items'}`}
              </button>
            </>
          }
        >
          <p className="dx-modal-text">
            All {items.length} {items.length === 1 ? 'item' : 'items'} in Trash will be permanently
            deleted. This cannot be undone.
          </p>
        </Modal>
      ) : null}
    </div>
  )
}
