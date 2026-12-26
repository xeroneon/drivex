import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchChildren } from '~/lib/api'
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, FolderIcon } from '../icons'
import { Modal } from '../ui/Modal'

function FolderNode({
  nodeId,
  name,
  depth,
  excludeIds,
  selected,
  onSelect,
}: {
  nodeId: string
  name: string
  depth: number
  excludeIds: string[]
  selected: string
  onSelect: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(depth === 0)
  const query = useQuery({
    queryKey: ['nodes', nodeId, 'picker'] as const,
    queryFn: ({ signal }) => fetchChildren(nodeId, {}, signal),
    enabled: expanded,
    staleTime: 15_000,
  })
  const folders = (query.data?.children ?? []).filter(
    (child) => child.kind === 'folder' && !excludeIds.includes(child.id),
  )
  const isSelected = selected === nodeId

  return (
    <div className="dx-tree-group">
      <div
        className="dx-tree-row"
        style={{ paddingLeft: depth * 18 + 6 }}
        role="treeitem"
        aria-expanded={expanded}
        aria-selected={isSelected}
      >
        <button
          type="button"
          className="dx-tree-toggle"
          aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDownIcon size={14} /> : <ChevronRightIcon size={14} />}
        </button>
        <button
          type="button"
          className={`dx-tree-item${isSelected ? ' is-selected' : ''}`}
          onClick={() => onSelect(nodeId)}
        >
          <FolderIcon size={15} />
          <span className="dx-tree-name">{name}</span>
          {isSelected ? <CheckIcon size={14} /> : null}
        </button>
      </div>
      {expanded ? (
        <div className="dx-tree-children" role="group">
          {query.isLoading ? (
            <div className="dx-tree-note" style={{ paddingLeft: depth * 18 + 32 }}>
              Loading…
            </div>
          ) : null}
          {query.isError ? (
            <div className="dx-tree-note" style={{ paddingLeft: depth * 18 + 32 }}>
              Couldn’t load folders.
            </div>
          ) : null}
          {query.isSuccess && folders.length === 0 ? (
            <div className="dx-tree-note" style={{ paddingLeft: depth * 18 + 32 }}>
              No subfolders
            </div>
          ) : null}
          {folders.map((folder) => (
            <FolderNode
              key={folder.id}
              nodeId={folder.id}
              name={folder.name}
              depth={depth + 1}
              excludeIds={excludeIds}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function MoveDialog({
  rootId,
  rootName,
  movingIds,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  rootId: string
  rootName: string
  movingIds: string[]
  pending: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (targetId: string) => void
}) {
  const [selected, setSelected] = useState(rootId)

  return (
    <Modal
      title={movingIds.length === 1 ? 'Move item' : `Move ${movingIds.length} items`}
      size="md"
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            className="dx-btn dx-btn-secondary"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dx-btn dx-btn-primary"
            onClick={() => onConfirm(selected)}
            disabled={pending || !selected}
          >
            {pending ? 'Moving…' : 'Move here'}
          </button>
        </>
      }
    >
      <p className="dx-muted-text">Choose a destination folder.</p>
      <div className="dx-tree" role="tree" aria-label="Choose destination folder">
        <FolderNode
          nodeId={rootId}
          name={rootName}
          depth={0}
          excludeIds={movingIds}
          selected={selected}
          onSelect={setSelected}
        />
      </div>
      {error ? (
        <p className="dx-alert" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  )
}
