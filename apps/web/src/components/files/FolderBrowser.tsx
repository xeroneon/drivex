import type { NodeSummary, SortField, SortOrder } from '@drivex/contract'
import { Link, useNavigate } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { ShareDialog } from '../ShareDialog'
import { useMe } from '~/hooks/useAuth'
import { createTemplate } from '~/lib/api'
import { useChildren, useCopyNode, useCreateFolder, useStarNode, useTrashNode, useUpdateNode } from '~/hooks/files'
import { ApiClientError, importTakeoutZip, nodeContentUrl, nodeExportUrl } from '~/lib/api'
import { dedupeName, fileVisual, type FileVisual } from '~/lib/file-visual'
import { formatBytes, formatDate, formatShortDate } from '~/lib/format'
import {
  entryFromDataTransferItem,
  readDroppedDirectory,
  readDroppedFile,
  treeFromRelativeFiles,
  type DroppedEntry,
  type UploadFolderNode,
} from '~/lib/folderUpload'
import { useShell } from '../ShellContext'
import { useToast } from '../Toast'
import { useUploads } from '../UploadProvider'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  DocumentIcon,
  DownloadIcon,
  FolderIcon,
  FolderPlusIcon,
  PlusIcon,
  PresentationIcon,
  SpreadsheetIcon,
  GridIcon,
  ListIcon,
  MoreIcon,
  RefreshIcon,
  StarFilledIcon,
  UploadIcon,
  UsersIcon,
} from '../icons'
import { ContextMenu, type ContextMenuState } from './ContextMenu'
import { DetailsPanel, isOnlyOfficeEditable } from './DetailsPanel'
import { FileGlyph } from './FileGlyph'
import { MoveDialog } from './MoveDialog'
import { NameDialog } from './NameDialog'
import { PreviewModal } from './PreviewModal'

function NodeThumb({ node, visual }: { node: NodeSummary; visual: FileVisual }) {
  const [failed, setFailed] = useState(false)
  if (visual.thumbnail && !failed) {
    return (
      <img
        className="dx-card-img"
        src={nodeContentUrl(node.id, 'inline')}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
      />
    )
  }
  return <FileGlyph visual={visual} size="lg" />
}

function hasFiles(dataTransfer: DataTransfer | null): boolean {
  return !!dataTransfer && Array.from(dataTransfer.types).includes('Files')
}

type DialogState = { mode: 'folder' } | { mode: 'rename'; node: NodeSummary } | null

export function FolderBrowser({ nodeId }: { nodeId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { enqueue } = useUploads()
  const { setBreadcrumb, setFolderActions, folderActions } = useShell()
  const me = useMe()
  const rootDrive = me.data?.drives.find((drive) => drive.kind === 'personal') ?? me.data?.drives[0]
  const rootId = rootDrive?.rootNodeId ?? ''

  const [sort, setSort] = useState<SortField>('name')
  const [order, setOrder] = useState<SortOrder>('asc')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [selection, setSelection] = useState<Set<string>>(() => new Set())
  const [anchorId, setAnchorId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [moveTargets, setMoveTargets] = useState<NodeSummary[] | null>(null)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [preview, setPreview] = useState<NodeSummary | null>(null)
  const [shareNode, setShareNode] = useState<NodeSummary | null>(null)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [menu, setMenu] = useState<ContextMenuState | null>(null)
  const [dragging, setDragging] = useState(false)

  const gridRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const folderInputRef = useRef<HTMLInputElement | null>(null)
  const takeoutInputRef = useRef<HTMLInputElement | null>(null)
  const [takeoutBusy, setTakeoutBusy] = useState(false)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const newMenuRef = useRef<HTMLDivElement | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const dragDepth = useRef(0)

  useEffect(() => {
    if (!newMenuOpen) return
    function onPointerDown(event: MouseEvent) {
      if (newMenuRef.current && !newMenuRef.current.contains(event.target as Node)) {
        setNewMenuOpen(false)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setNewMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [newMenuOpen])

  const childrenQuery = useChildren(nodeId, sort, order)
  const data = childrenQuery.data
  const children = useMemo(() => data?.children ?? [], [data])
  const readOnly = Boolean(data?.parent.readOnly) || children.some((child) => child.readOnly)
  const folderName = data?.parent.name ?? '…'

  const createFolderM = useCreateFolder()
  const updateNodeM = useUpdateNode()
  const trashNodeM = useTrashNode()
  const starNodeM = useStarNode()
  const copyNodeM = useCopyNode()

  // Restore view preferences after mount so SSR and the first client render agree.
  useEffect(() => {
    try {
      const storedSort = window.localStorage.getItem('dx:sort')
      if (storedSort === 'name' || storedSort === 'modified' || storedSort === 'size') {
        setSort(storedSort)
      }
      const storedOrder = window.localStorage.getItem('dx:order')
      if (storedOrder === 'asc' || storedOrder === 'desc') setOrder(storedOrder)
      const storedView = window.localStorage.getItem('dx:view')
      if (storedView === 'grid' || storedView === 'list') setView(storedView)
    } catch {
      // storage unavailable — defaults are fine
    }
  }, [])
  useEffect(() => {
    try {
      window.localStorage.setItem('dx:sort', sort)
      window.localStorage.setItem('dx:order', order)
      window.localStorage.setItem('dx:view', view)
    } catch {
      // ignore
    }
  }, [sort, order, view])

  // Breadcrumb in the top bar.
  useEffect(() => {
    if (!data) return
    setBreadcrumb(data.breadcrumb.length > 0 ? data.breadcrumb : [{ id: nodeId, name: 'My Drive' }])
  }, [data, nodeId, setBreadcrumb])

  // Sidebar "New" button drives this folder's actions.
  useEffect(() => {
    if (readOnly) {
      setFolderActions(null)
      return () => setFolderActions(null)
    }
    const makeTemplate = (kind: 'doc' | 'sheet' | 'slide') => {
      void createTemplate({ parentId: nodeId, kind })
        .then((res) => {
          toast(`Created “${res.node.name}”`, 'success')
          void queryClient.invalidateQueries({ queryKey: ['nodes', nodeId] })
          void navigate({ to: '/edit/$nodeId', params: { nodeId: res.node.id }, search: { ticket: undefined } })
        })
        .catch((err: unknown) => {
          toast(err instanceof Error ? err.message : 'Could not create the file.', 'error')
        })
    }
    setFolderActions({
      newFolder: () => {
        setDialogError(null)
        setDialog({ mode: 'folder' })
      },
      uploadFiles: () => fileInputRef.current?.click(),
      uploadFolder: () => folderInputRef.current?.click(),
      importTakeout: () => takeoutInputRef.current?.click(),
      newDocument: () => makeTemplate('doc'),
      newSpreadsheet: () => makeTemplate('sheet'),
      newPresentation: () => makeTemplate('slide'),
    })
    return () => setFolderActions(null)
  }, [setFolderActions, nodeId, navigate, queryClient, toast, readOnly])

  const selectedNodes = useMemo(
    () => children.filter((child) => selection.has(child.id)),
    [children, selection],
  )
  const detailsNode = detailsId ? (children.find((child) => child.id === detailsId) ?? null) : null
  const modalOpen = dialog !== null || moveTargets !== null || preview !== null || menu !== null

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

  const downloadNode = useCallback((node: NodeSummary) => {
    if (node.kind !== 'file') return
    const anchor = document.createElement('a')
    anchor.href = nodeContentUrl(node.id, 'attachment')
    anchor.download = node.name
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }, [])

  const downloadZipNode = useCallback((node: NodeSummary) => {
    if (node.kind !== 'folder') return
    const anchor = document.createElement('a')
    anchor.href = nodeExportUrl(node.id)
    anchor.download = `${node.name}.zip`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }, [])

  const trashNodes = useCallback(
    async (nodes: NodeSummary[]) => {
      if (nodes.length === 0) return
      try {
        await Promise.all(nodes.map((node) => trashNodeM.mutateAsync(node.id)))
        setSelection(new Set())
        setDetailsId((current) => (nodes.some((node) => node.id === current) ? null : current))
        setPreview((current) =>
          current && nodes.some((node) => node.id === current.id) ? null : current,
        )
        toast(
          nodes.length === 1
            ? `“${nodes[0]!.name}” moved to trash`
            : `${nodes.length} items moved to trash`,
        )
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not move to trash.', 'error')
      }
    },
    [toast, trashNodeM],
  )

  const toggleStar = useCallback(
    async (node: NodeSummary) => {
      try {
        await starNodeM.mutateAsync({ id: node.id, starred: !node.starred })
        toast(node.starred ? `Removed star from “${node.name}”` : `Starred “${node.name}”`, 'success')
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not update star.', 'error')
      }
    },
    [starNodeM, toast],
  )

  const copyNodes = useCallback(
    async (nodes: NodeSummary[]) => {
      if (nodes.length === 0) return
      try {
        for (const node of nodes) {
          await copyNodeM.mutateAsync({ id: node.id })
        }
        toast(
          nodes.length === 1 ? `Copied “${nodes[0]!.name}”` : `Copied ${nodes.length} items`,
          'success',
        )
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not copy item.', 'error')
      }
    },
    [copyNodeM, toast],
  )

  const queueFiles = useCallback(
    (files: File[]) => {
      if (readOnly || files.length === 0) return
      const existing = new Set(children.map((child) => child.name))
      const entries = files.map((file) => {
        const name = dedupeName(file.name || 'Untitled', existing)
        existing.add(name)
        return { file, name }
      })
      enqueue(entries, nodeId)
    },
    [children, enqueue, nodeId, readOnly],
  )

  const uploadFolderTree = useCallback(
    async (parentId: string, tree: UploadFolderNode, existingNames: Set<string>): Promise<number> => {
      async function walk(
        targetParentId: string,
        node: UploadFolderNode,
        siblingNames: Set<string>,
      ): Promise<number> {
        const folderName = dedupeName(node.name || 'Untitled folder', siblingNames)
        siblingNames.add(folderName)
        const created = await createFolderM.mutateAsync({ parentId: targetParentId, name: folderName })
        const entries: Array<{ file: File; name: string }> = []
        const usedFileNames = new Set<string>()
        for (const item of node.files) {
          const fileName = dedupeName(item.file.name || 'Untitled', usedFileNames)
          usedFileNames.add(fileName)
          entries.push({ file: item.file, name: fileName })
        }
        if (entries.length > 0) enqueue(entries, created.node.id)
        let count = entries.length
        for (const child of node.folders) {
          count += await walk(created.node.id, child, new Set())
        }
        return count
      }
      return walk(parentId, tree, existingNames)
    },
    [createFolderM, enqueue],
  )

  const uploadFolderTrees = useCallback(
    async (trees: UploadFolderNode[]) => {
      if (readOnly || trees.length === 0) return
      const existingNames = new Set(children.map((child) => child.name))
      try {
        let total = 0
        for (const tree of trees) total += await uploadFolderTree(nodeId, tree, existingNames)
        toast(
          total > 0
            ? `Uploading ${total} ${total === 1 ? 'file' : 'files'} from ${trees.length === 1 ? `“${trees[0]!.name}”` : `${trees.length} folders`}`
            : `Created ${trees.length === 1 ? 'folder' : 'folders'} (empty)`,
          'success',
        )
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not create the uploaded folder.', 'error')
      }
    },
    [children, nodeId, readOnly, toast, uploadFolderTree],
  )

  function handleFolderInput(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (readOnly || files.length === 0) return
    const trees = treeFromRelativeFiles(
      files.map((file) => ({
        file,
        relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      })),
    )
    void uploadFolderTrees(trees)
  }

  async function uploadDroppedEntries(entries: DroppedEntry[]) {
    const rootFiles: File[] = []
    const trees: UploadFolderNode[] = []
    for (const entry of entries) {
      if (entry.isDirectory) {
        trees.push(await readDroppedDirectory(entry))
      } else if (entry.isFile) {
        const file = await readDroppedFile(entry)
        if (file) rootFiles.push(file)
      }
    }
    if (rootFiles.length > 0) queueFiles(rootFiles)
    if (trees.length > 0) await uploadFolderTrees(trees)
  }

  // Paste files from the clipboard → upload.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (readOnly) return
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      const files = Array.from(event.clipboardData?.files ?? [])
      if (files.length > 0) {
        event.preventDefault()
        queueFiles(files)
      }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [queueFiles])

  // Global shortcuts (only when no dialog/menu is open and not typing).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return
      }
      if (modalOpen || readOnly) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        setSelection(new Set(children.map((child) => child.id)))
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedNodes.length > 0) {
          event.preventDefault()
          void trashNodes(selectedNodes)
        }
        return
      }
      if (event.key === 'F2' && selectedNodes.length === 1) {
        event.preventDefault()
        setDialogError(null)
        setDialog({ mode: 'rename', node: selectedNodes[0]! })
        return
      }
      if (event.key === 'Escape' && selection.size > 0) {
        setSelection(new Set())
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [children, modalOpen, selectedNodes, selection.size, trashNodes])

  function selectOnly(id: string) {
    setSelection(new Set([id]))
    setAnchorId(id)
  }

  function toggle(id: string) {
    setSelection((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    setAnchorId(id)
  }

  function selectRange(id: string) {
    if (!anchorId) {
      selectOnly(id)
      return
    }
    const from = children.findIndex((child) => child.id === anchorId)
    const to = children.findIndex((child) => child.id === id)
    if (from < 0 || to < 0) {
      selectOnly(id)
      return
    }
    const [lo, hi] = from < to ? [from, to] : [to, from]
    setSelection(new Set(children.slice(lo, hi + 1).map((child) => child.id)))
  }

  function onItemClick(event: ReactMouseEvent, node: NodeSummary) {
    if (event.shiftKey) selectRange(node.id)
    else if (event.metaKey || event.ctrlKey) toggle(node.id)
    else if (node.kind === 'folder') openNode(node)
    else selectOnly(node.id)
  }

  useEffect(() => {
    if (!sortMenuOpen) return
    function onPointerDown(event: MouseEvent) {
      if (sortMenuRef.current && !sortMenuRef.current.contains(event.target as Node)) {
        setSortMenuOpen(false)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setSortMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [sortMenuOpen])

  function gridColumns(): number {
    const grid = gridRef.current
    if (!grid) return 1
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length
    return Math.max(1, columns)
  }

  function moveFocus(index: number, direction: 'left' | 'right' | 'up' | 'down') {
    let next = index
    if (view === 'grid') {
      const cols = gridColumns()
      if (direction === 'right') next = index + 1
      else if (direction === 'left') next = index - 1
      else if (direction === 'down') next = index + cols
      else next = index - cols
    } else if (direction === 'down' || direction === 'right') next = index + 1
    else next = index - 1
    if (next < 0 || next >= children.length) return
    const element = gridRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)
    if (element) {
      element.focus()
      element.scrollIntoView({ block: 'nearest' })
    }
  }

  function onItemKeyDown(event: ReactKeyboardEvent, node: NodeSummary, index: number) {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter') {
      event.preventDefault()
      openNode(node)
    } else if (event.key === ' ') {
      event.preventDefault()
      toggle(node.id)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      moveFocus(index, 'right')
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      moveFocus(index, 'left')
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveFocus(index, 'down')
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(index, 'up')
    }
  }

  function openMenuFor(node: NodeSummary, x: number, y: number) {
    if (!selection.has(node.id)) selectOnly(node.id)
    setMenu({ x, y, node })
  }

  function handleFileInput(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    queueFiles(files)
  }

  async function handleTakeoutInput(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || readOnly || takeoutBusy) return
    if (!/\.zip$/i.test(file.name) && file.type !== 'application/zip' && file.type !== 'application/x-zip-compressed') {
      toast('Choose a Google Takeout .zip archive.', 'error')
      return
    }
    setTakeoutBusy(true)
    toast(`Importing “${file.name}”… large Takeout archives can take a few minutes.`, 'info')
    try {
      const result = await importTakeoutZip(nodeId, file)
      toast(
        `Imported ${result.files} ${result.files === 1 ? 'file' : 'files'} and ${result.folders} ${result.folders === 1 ? 'folder' : 'folders'}${result.skipped ? ` · ${result.skipped} skipped` : ''}`,
        'success',
      )
      for (const key of ['nodes', 'storage', 'search', 'recent', 'activity']) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not import that Takeout archive.', 'error')
    } finally {
      setTakeoutBusy(false)
    }
  }

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (readOnly || !hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }
  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (readOnly || !hasFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (readOnly || !hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (readOnly || !hasFiles(event.dataTransfer)) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const items = event.dataTransfer.items ? Array.from(event.dataTransfer.items) : []
    const entries = items
      .map((item) => entryFromDataTransferItem(item))
      .filter((entry): entry is DroppedEntry => entry !== null)
    if (entries.some((entry) => entry.isDirectory)) {
      void uploadDroppedEntries(entries)
      return
    }
    const files = Array.from(event.dataTransfer.files)
    if (files.length > 0) queueFiles(files)
  }

  async function handleNameSubmit(name: string) {
    if (!dialog) return
    setDialogError(null)
    try {
      if (dialog.mode === 'folder') {
        await createFolderM.mutateAsync({ parentId: nodeId, name })
        toast(`Created folder “${name}”`, 'success')
      } else {
        await updateNodeM.mutateAsync({ id: dialog.node.id, patch: { name } })
        toast(`Renamed to “${name}”`, 'success')
      }
      setDialog(null)
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : 'Could not save. Try again.')
    }
  }

  async function handleMoveConfirm(targetId: string) {
    if (!moveTargets) return
    setMoveError(null)
    try {
      await Promise.all(
        moveTargets.map((node) =>
          updateNodeM.mutateAsync({ id: node.id, patch: { parentId: targetId } }),
        ),
      )
      const moved = moveTargets
      setMoveTargets(null)
      setSelection(new Set())
      toast(
        moved.length === 1 ? `Moved “${moved[0]!.name}”` : `Moved ${moved.length} items`,
        'success',
      )
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Could not move. Try again.')
    }
  }

  const dialogPending = createFolderM.isPending || updateNodeM.isPending
  const errorMessage =
    childrenQuery.error instanceof ApiClientError
      ? childrenQuery.error.status === 404
        ? 'This folder doesn’t exist or was moved to the trash.'
        : childrenQuery.error.message
      : childrenQuery.isError
        ? 'Could not load this folder. Try again.'
        : null

  const menuNode = menu?.node ?? null

  return (
    <div
      className="dx-browser"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="dx-visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFileInput}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="dx-visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleFolderInput}
        {...({ webkitdirectory: '' } as Record<string, string>)}
      />
      <input
        ref={takeoutInputRef}
        type="file"
        accept=".zip,application/zip"
        className="dx-visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={handleTakeoutInput}
      />

      <header className="dx-page-head">
        {selectedNodes.length > 0 ? (
          <div className="dx-selection-bar" role="region" aria-label="Selection actions">
            <span className="dx-selection-count">
              {selectedNodes.length} selected
            </span>
            <div className="dx-selection-actions">
              {selectedNodes.length === 1 && selectedNodes[0]?.kind === 'file' ? (
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                  onClick={() => downloadNode(selectedNodes[0]!)}
                >
                  Download
                </button>
              ) : null}
              {selectedNodes.length === 1 && selectedNodes[0]?.kind === 'folder' ? (
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary dx-btn-sm"
                  onClick={() => downloadZipNode(selectedNodes[0]!)}
                >
                  Download as ZIP
                </button>
              ) : null}
              <button
                type="button"
                className="dx-btn dx-btn-secondary dx-btn-sm"
                onClick={() => void copyNodes(selectedNodes)}
              >
                Make a copy
              </button>
              {!readOnly ? (
                <>
                  <button
                    type="button"
                    className="dx-btn dx-btn-secondary dx-btn-sm"
                    onClick={() => {
                      setMoveError(null)
                      setMoveTargets(selectedNodes)
                    }}
                  >
                    Move to…
                  </button>
                  <button
                    type="button"
                    className="dx-btn dx-btn-danger dx-btn-sm"
                    onClick={() => void trashNodes(selectedNodes)}
                  >
                    Move to trash
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="dx-icon-btn"
                aria-label="Clear selection"
                title="Clear selection"
                onClick={() => setSelection(new Set())}
              >
                <CloseIcon size={15} />
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="dx-page-heading">
              <h1 className="dx-page-title">{folderName}</h1>
              <p className="dx-page-sub">
                {childrenQuery.isSuccess
                  ? `${children.length} ${children.length === 1 ? 'item' : 'items'}${readOnly ? ' · Read-only mount' : ''}`
                  : childrenQuery.isError
                    ? 'Couldn’t load this folder'
                    : 'Loading…'}
              </p>
            </div>
            <div className="dx-toolbar">
              {!readOnly ? (
                <>
                  <div className="dx-new-wrap" ref={newMenuRef}>
                    <button
                      type="button"
                      className="dx-btn dx-btn-primary dx-btn-sm"
                      aria-haspopup="menu"
                      aria-expanded={newMenuOpen}
                      disabled={!folderActions}
                      onClick={() => setNewMenuOpen((open) => !open)}
                    >
                      <PlusIcon size={15} />
                      New
                      <ChevronDownIcon size={13} />
                    </button>
                    {newMenuOpen && folderActions ? (
                      <div className="dx-menu dx-new-page-menu" role="menu" aria-label="Create new">
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.newFolder()
                          }}
                        >
                          <FolderPlusIcon size={15} />
                          New folder
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.uploadFiles()
                          }}
                        >
                          <UploadIcon size={15} />
                          Upload files
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.uploadFolder()
                          }}
                        >
                          <FolderIcon size={15} />
                          Upload folder
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.importTakeout()
                          }}
                        >
                          <DownloadIcon size={15} />
                          Import Google Takeout
                        </button>
                        <div className="dx-new-menu-sep" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.newDocument()
                          }}
                        >
                          <DocumentIcon size={15} />
                          New document
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.newSpreadsheet()
                          }}
                        >
                          <SpreadsheetIcon size={15} />
                          New spreadsheet
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="dx-menu-item"
                          onClick={() => {
                            setNewMenuOpen(false)
                            folderActions.newPresentation()
                          }}
                        >
                          <PresentationIcon size={15} />
                          New presentation
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <span className="dx-toolbar-divider" aria-hidden="true" />
                </>
              ) : (
                <span className="dx-chip">Read-only mount</span>
              )}
              <div className="dx-sort-wrap" ref={sortMenuRef}>
                <button
                  type="button"
                  className="dx-select dx-select-btn"
                  aria-label="Sort by"
                  aria-haspopup="menu"
                  aria-expanded={sortMenuOpen}
                  onClick={() => setSortMenuOpen((open) => !open)}
                >
                  <span>{sort === 'name' ? 'Name' : sort === 'modified' ? 'Modified' : 'Size'}</span>
                  <ChevronDownIcon size={14} />
                </button>
                {sortMenuOpen ? (
                  <div className="dx-menu dx-sort-menu" role="menu" aria-label="Sort by">
                    {(
                      [
                        ['name', 'Name'],
                        ['modified', 'Modified'],
                        ['size', 'Size'],
                      ] as Array<[SortField, string]>
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={sort === value}
                        className="dx-menu-item"
                        onClick={() => {
                          setSort(value)
                          setSortMenuOpen(false)
                        }}
                      >
                        {label}
                        {sort === value ? (
                          <span className="dx-menu-check" aria-hidden="true">
                            <CheckIcon size={14} />
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="dx-icon-btn"
                aria-label={order === 'asc' ? 'Sort descending' : 'Sort ascending'}
                title={order === 'asc' ? 'Sort descending' : 'Sort ascending'}
                onClick={() => setOrder((current) => (current === 'asc' ? 'desc' : 'asc'))}
              >
                {order === 'asc' ? <ArrowUpIcon size={16} /> : <ArrowDownIcon size={16} />}
              </button>
              <button
                type="button"
                className="dx-icon-btn"
                aria-label={view === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
                title={view === 'grid' ? 'List view' : 'Grid view'}
                onClick={() => setView((current) => (current === 'grid' ? 'list' : 'grid'))}
              >
                {view === 'grid' ? <ListIcon size={17} /> : <GridIcon size={17} />}
              </button>
              <button
                type="button"
                className="dx-icon-btn"
                aria-label="Refresh"
                title="Refresh"
                onClick={() => void childrenQuery.refetch()}
              >
                <RefreshIcon size={16} />
              </button>
            </div>
          </>
        )}
      </header>

      <div className={`dx-browser-layout${detailsNode ? ' has-details' : ''}`}>
        <div className="dx-browser-main">
          {childrenQuery.isPending ? (
            view === 'grid' ? (
              <div className="dx-grid" aria-hidden="true">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className="dx-skeleton" />
                ))}
              </div>
            ) : (
              <div className="dx-skeleton-rows" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="dx-skeleton dx-skeleton-row" />
                ))}
              </div>
            )
          ) : childrenQuery.isError ? (
            <div className="dx-empty" role="alert">
              <div className="dx-empty-glow">
                <RefreshIcon size={30} />
              </div>
              <h2 className="dx-empty-title">This folder couldn’t be loaded</h2>
              <p className="dx-empty-text">{errorMessage}</p>
              <div className="dx-empty-actions">
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary"
                  onClick={() => void childrenQuery.refetch()}
                >
                  Try again
                </button>
                {rootId && nodeId !== rootId ? (
                  <Link
                    to="/f/$nodeId"
                    params={{ nodeId: rootId }}
                    className="dx-btn dx-btn-primary"
                  >
                    Go to My Drive
                  </Link>
                ) : null}
              </div>
            </div>
          ) : children.length === 0 ? (
            <div className="dx-empty">
              <div className="dx-empty-glow">
                <FolderPlusIcon size={32} />
              </div>
              <h2 className="dx-empty-title">This folder is empty</h2>
              <p className="dx-empty-text">
                Drop files or folders here, or upload something to get started.
              </p>
              <div className="dx-empty-actions">
                <button
                  type="button"
                  className="dx-btn dx-btn-secondary"
                  onClick={() => {
                    setDialogError(null)
                    setDialog({ mode: 'folder' })
                  }}
                >
                  <FolderPlusIcon size={15} />
                  New folder
                </button>
                <button
                  type="button"
                  className="dx-btn dx-btn-primary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <UploadIcon size={15} />
                  Upload files
                </button>
              </div>
            </div>
          ) : view === 'grid' ? (
            <div
              ref={gridRef}
              className="dx-grid"
              role="listbox"
              aria-multiselectable="true"
              aria-label={`${folderName} items`}
              onClick={(event) => {
                if (event.target === event.currentTarget) setSelection(new Set())
              }}
            >
              {children.map((node, index) => {
                const visual = fileVisual(node)
                const selected = selection.has(node.id)
                return (
                  <div
                    key={node.id}
                    data-index={index}
                    role="option"
                    aria-selected={selected}
                    aria-label={`${node.kind === 'folder' ? 'Folder' : 'File'}: ${node.name}`}
                    tabIndex={0}
                    className={`dx-card${selected ? ' is-selected' : ''}${
                      node.kind === 'folder' ? ' is-folder' : ''
                    }`}
                    onClick={(event) => onItemClick(event, node)}
                    onDoubleClick={() => openNode(node)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      openMenuFor(node, event.clientX, event.clientY)
                    }}
                    onKeyDown={(event) => onItemKeyDown(event, node, index)}
                  >
                    <div className="dx-card-thumb">
                      <NodeThumb node={node} visual={visual} />
                      {node.starred ? (
                        <span className="dx-card-star" title="Starred" aria-label="Starred">
                          <StarFilledIcon size={13} />
                        </span>
                      ) : null}
                      {node.shared ? (
                        <span className="dx-shared-badge dx-card-shared" title="Shared" aria-label="Shared">
                          <UsersIcon size={11} />
                        </span>
                      ) : null}
                      {selected ? (
                        <span className="dx-card-check" aria-hidden="true">
                          <CheckIcon size={12} />
                        </span>
                      ) : null}
                      <button
                        type="button"
                        className="dx-card-more"
                        aria-label={`Actions for ${node.name}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          const rect = event.currentTarget.getBoundingClientRect()
                          openMenuFor(node, rect.right - 200, rect.bottom + 6)
                        }}
                        onDoubleClick={(event) => event.stopPropagation()}
                      >
                        <MoreIcon size={16} />
                      </button>
                    </div>
                    <div className="dx-card-body">
                      <div
                        className="dx-card-name"
                        title={`${node.name} · Modified ${formatDate(node.modifiedAt)}`}
                      >
                        {node.name}
                      </div>
                      <div className="dx-card-meta">
                        {node.kind === 'folder'
                          ? formatShortDate(node.modifiedAt)
                          : `${formatShortDate(node.modifiedAt)} · ${formatBytes(node.sizeBytes ?? 0)}`}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div
              ref={gridRef}
              className="dx-table"
              role="listbox"
              aria-multiselectable="true"
              aria-label={`${folderName} items`}
              onClick={(event) => {
                if (event.target === event.currentTarget) setSelection(new Set())
              }}
            >
              <div className="dx-row dx-row-head" aria-hidden="true">
                <span />
                <span>Name</span>
                <span className="dx-cell-size">Size</span>
                <span className="dx-cell-date">Modified</span>
                <span />
              </div>
              {children.map((node, index) => {
                const visual = fileVisual(node)
                const selected = selection.has(node.id)
                return (
                  <div
                    key={node.id}
                    data-index={index}
                    role="option"
                    aria-selected={selected}
                    aria-label={`${node.kind === 'folder' ? 'Folder' : 'File'}: ${node.name}`}
                    tabIndex={0}
                    className={`dx-row${selected ? ' is-selected' : ''}`}
                    onClick={(event) => onItemClick(event, node)}
                    onDoubleClick={() => openNode(node)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      openMenuFor(node, event.clientX, event.clientY)
                    }}
                    onKeyDown={(event) => onItemKeyDown(event, node, index)}
                  >
                    <span className={`dx-row-check${selected ? ' is-checked' : ''}`} aria-hidden="true">
                      {selected ? <CheckIcon size={12} /> : null}
                    </span>
                    <span className="dx-row-name">
                      <NodeThumb node={node} visual={visual} />
                      <span className="dx-row-label" title={node.name}>
                        {node.name}
                        {node.starred ? (
                          <span className="dx-row-star" title="Starred" aria-label="Starred">
                            <StarFilledIcon size={12} />
                          </span>
                        ) : null}
                        {node.shared ? (
                          <span className="dx-shared-badge dx-row-shared" title="Shared" aria-label="Shared">
                            <UsersIcon size={10} />
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="dx-cell-size">
                      {node.kind === 'folder' ? '—' : formatBytes(node.sizeBytes ?? 0)}
                    </span>
                    <span className="dx-cell-date">{formatDate(node.modifiedAt)}</span>
                    <button
                      type="button"
                      className="dx-icon-btn dx-icon-btn-sm"
                      aria-label={`Actions for ${node.name}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        const rect = event.currentTarget.getBoundingClientRect()
                        openMenuFor(node, rect.right - 200, rect.bottom + 6)
                      }}
                      onDoubleClick={(event) => event.stopPropagation()}
                    >
                      <MoreIcon size={16} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {dragging && !readOnly ? (
            <div className="dx-dropzone" aria-hidden="true">
              <div className="dx-dropzone-card">
                <UploadIcon size={26} />
                <span>Drop files or folders to upload into “{folderName}”</span>
              </div>
            </div>
          ) : null}
        </div>

        {detailsNode ? (
          <DetailsPanel node={detailsNode} onClose={() => setDetailsId(null)} />
        ) : null}
      </div>

      {dialog ? (
        <NameDialog
          title={dialog.mode === 'folder' ? 'New folder' : 'Rename'}
          initialName={dialog.mode === 'folder' ? '' : dialog.node.name}
          confirmLabel={dialog.mode === 'folder' ? 'Create' : 'Rename'}
          pending={dialogPending}
          error={dialogError}
          onCancel={() => {
            setDialog(null)
            setDialogError(null)
          }}
          onSubmit={(name) => void handleNameSubmit(name)}
        />
      ) : null}

      {moveTargets ? (
        <MoveDialog
          rootId={rootId || nodeId}
          rootName={rootDrive?.name ?? 'My Drive'}
          movingIds={moveTargets.map((node) => node.id)}
          pending={updateNodeM.isPending}
          error={moveError}
          onCancel={() => {
            setMoveTargets(null)
            setMoveError(null)
          }}
          onConfirm={(targetId) => void handleMoveConfirm(targetId)}
        />
      ) : null}

      {preview ? <PreviewModal node={preview} onClose={() => setPreview(null)} /> : null}

      {shareNode ? <ShareDialog node={shareNode} onClose={() => setShareNode(null)} /> : null}

      {menu && menuNode ? (
        <ContextMenu
          state={menu}
          onClose={() => setMenu(null)}
          onOpen={() => openNode(menuNode)}
          onDownload={() => downloadNode(menuNode)}
          onDownloadZip={menuNode.kind === 'folder' ? () => downloadZipNode(menuNode) : undefined}
          onRename={() => {
            setDialogError(null)
            setDialog({ mode: 'rename', node: menuNode })
          }}
          onMove={() => {
            setMoveError(null)
            setMoveTargets(selection.has(menuNode.id) ? selectedNodes : [menuNode])
          }}
          onDetails={() => setDetailsId(menuNode.id)}
          onStar={() => void toggleStar(menuNode)}
          onCopy={() => void copyNodes(selection.has(menuNode.id) ? selectedNodes : [menuNode])}
          onShare={() => setShareNode(menuNode)}
          readOnly={readOnly}
          onOnlyOffice={
            !readOnly && isOnlyOfficeEditable(menuNode)
              ? () => void navigate({ to: '/edit/$nodeId', params: { nodeId: menuNode.id }, search: { ticket: undefined } })
              : undefined
          }
          onTrash={() => void trashNodes(selection.has(menuNode.id) ? selectedNodes : [menuNode])}
        />
      ) : null}
    </div>
  )
}
