import type { NodeSummary } from '@drivex/contract'
import { useEffect, useRef } from 'react'
import {
  CopyIcon,
  DownloadIcon,
  FolderIcon,
  InfoIcon,
  MoveIcon,
  PencilIcon,
  StarFilledIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
} from '../icons'

export type ContextMenuState = { x: number; y: number; node: NodeSummary }

export function ContextMenu({
  state,
  onClose,
  onOpen,
  onDownload,
  onDownloadZip,
  onRename,
  onMove,
  onDetails,
  onTrash,
  onStar,
  onCopy,
  onShare,
  onOnlyOffice,
  readOnly = false,
}: {
  state: ContextMenuState
  onClose: () => void
  onOpen: () => void
  onDownload: () => void
  onDownloadZip?: () => void
  onRename: () => void
  onMove: () => void
  onDetails: () => void
  onTrash: () => void
  onStar?: () => void
  onCopy?: () => void
  onShare?: () => void
  onOnlyOffice?: () => void
  readOnly?: boolean
}) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as globalThis.Node)) onClose()
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onClose)
    window.addEventListener('scroll', onClose, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  const left = Math.max(8, Math.min(state.x, window.innerWidth - 228))
  const top = Math.max(8, Math.min(state.y, window.innerHeight - 430))
  const { node } = state

  const run = (action: () => void) => {
    onClose()
    action()
  }

  return (
    <div
      ref={menuRef}
      className="dx-menu"
      role="menu"
      aria-label={`Actions for ${node.name}`}
      style={{ left, top }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        role="menuitem"
        className="dx-menu-item"
        onClick={() => run(onOpen)}
      >
        <FolderIcon size={15} />
        {node.kind === 'folder' ? 'Open' : 'Preview'}
      </button>
      {node.kind === 'file' ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onDownload)}
        >
          <DownloadIcon size={15} />
          Download
        </button>
      ) : null}
      {node.kind === 'folder' && onDownloadZip ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onDownloadZip)}
        >
          <DownloadIcon size={15} />
          Download as ZIP
        </button>
      ) : null}
      {onOnlyOffice ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onOnlyOffice)}
        >
          <PencilIcon size={15} />
          Open in OnlyOffice
        </button>
      ) : null}
      {onStar ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onStar)}
        >
          {node.starred ? <StarFilledIcon size={15} /> : <StarIcon size={15} />}
          {node.starred ? 'Remove star' : 'Star'}
        </button>
      ) : null}
      {onCopy ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onCopy)}
        >
          <CopyIcon size={15} />
          Make a copy
        </button>
      ) : null}
      {onShare ? (
        <button
          type="button"
          role="menuitem"
          className="dx-menu-item"
          onClick={() => run(onShare)}
        >
          <UsersIcon size={15} />
          Share
        </button>
      ) : null}
      <div className="dx-menu-sep" role="separator" />
      {!readOnly ? (
        <>
          <button
            type="button"
            role="menuitem"
            className="dx-menu-item"
            onClick={() => run(onRename)}
          >
            <PencilIcon size={15} />
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            className="dx-menu-item"
            onClick={() => run(onMove)}
          >
            <MoveIcon size={15} />
            Move to…
          </button>
        </>
      ) : null}
      <button
        type="button"
        role="menuitem"
        className="dx-menu-item"
        onClick={() => run(onDetails)}
      >
        <InfoIcon size={15} />
        Details
      </button>
      {node.parentId !== null && !readOnly ? (
        <>
          <div className="dx-menu-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="dx-menu-item dx-menu-item-danger"
            onClick={() => run(onTrash)}
          >
            <TrashIcon size={15} />
            Move to trash
          </button>
        </>
      ) : null}
    </div>
  )
}
