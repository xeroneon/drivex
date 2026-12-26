import type { NodeSummary } from '@drivex/contract'
import { useEffect } from 'react'
import { useMe } from '~/hooks/useAuth'
import { useRestoreNode, useTrash } from '~/hooks/files'
import { fileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate } from '~/lib/format'
import { useShell } from '../ShellContext'
import { useToast } from '../Toast'
import { RotateCcwIcon, TrashIcon } from '../icons'
import { FileGlyph } from './FileGlyph'

export function TrashView() {
  const toast = useToast()
  const { setBreadcrumb, setFolderActions } = useShell()
  const me = useMe()
  const root = me.data?.drives[0]
  const query = useTrash()
  const restoreM = useRestoreNode()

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
  const restoringId = restoreM.isPending ? restoreM.variables : null

  async function restore(node: NodeSummary) {
    try {
      await restoreM.mutateAsync(node.id)
      toast(`Restored “${node.name}”`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not restore item.', 'error')
    }
  }

  return (
    <div className="dx-content">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Trash</h1>
          <p className="dx-page-sub">
            {query.isSuccess
              ? `${items.length} ${items.length === 1 ? 'item' : 'items'}`
              : 'Loading…'}
          </p>
        </div>
      </header>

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
                    {formatDate(node.trashedAt ?? node.modifiedAt)}
                  </span>
                </div>
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                  disabled={restoringId === node.id}
                  onClick={() => void restore(node)}
                >
                  <RotateCcwIcon size={14} />
                  {restoringId === node.id ? 'Restoring…' : 'Restore'}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
