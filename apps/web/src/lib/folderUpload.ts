export type UploadFolderFile = { file: File; path: string }

export type UploadFolderNode = {
  name: string
  files: UploadFolderFile[]
  folders: UploadFolderNode[]
}

/** Build nested folder tree from `<input webkitdirectory>` File paths. */
export function treeFromRelativeFiles(
  files: Array<{ file: File; relativePath: string }>,
): UploadFolderNode[] {
  const roots = new Map<string, UploadFolderNode>()
  for (const { file, relativePath } of files) {
    const parts = relativePath.replace(/\\/g, '/').split('/').filter(Boolean)
    if (parts.length < 2) continue
    const rootName = parts[0] as string
    const existing = roots.get(rootName)
    let current: UploadFolderNode
    if (existing) {
      current = existing
    } else {
      current = { name: rootName, files: [], folders: [] }
      roots.set(rootName, current)
    }
    for (const part of parts.slice(1, -1)) {
      const found = current.folders.find((folder) => folder.name === part)
      if (found) {
        current = found
      } else {
        const created: UploadFolderNode = { name: part, files: [], folders: [] }
        current.folders.push(created)
        current = created
      }
    }
    current.files.push({ file, path: parts.join('/') })
  }
  return [...roots.values()]
}

/** Structural subset of the File and Directory Entries API used for drag/drop. */
export type DroppedEntry = {
  isFile: boolean
  isDirectory: boolean
  name: string
  file?: (success: (file: File) => void, error?: (err: unknown) => void) => void
  createReader?: () => {
    readEntries: (success: (entries: DroppedEntry[]) => void, error?: (err: unknown) => void) => void
  }
}

export function readDroppedFile(entry: DroppedEntry): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.isFile || !entry.file) {
      resolve(null)
      return
    }
    entry.file(
      (file) => resolve(file),
      () => resolve(null),
    )
  })
}

export async function readDroppedDirectory(entry: DroppedEntry): Promise<UploadFolderNode> {
  const node: UploadFolderNode = { name: entry.name, files: [], folders: [] }
  if (!entry.isDirectory || !entry.createReader) return node
  const reader = entry.createReader()
  while (true) {
    const batch = await new Promise<DroppedEntry[]>((resolve) => {
      reader.readEntries(
        (entries) => resolve(entries),
        () => resolve([]),
      )
    })
    if (batch.length === 0) break
    for (const child of batch) {
      if (child.isFile) {
        const file = await readDroppedFile(child)
        if (file) node.files.push({ file, path: `${entry.name}/${file.name}` })
      } else if (child.isDirectory) {
        node.folders.push(await readDroppedDirectory(child))
      }
    }
  }
  return node
}

export function entryFromDataTransferItem(item: DataTransferItem): DroppedEntry | null {
  const getter = (
    item as unknown as { webkitGetAsEntry?: () => DroppedEntry | null }
  ).webkitGetAsEntry
  if (typeof getter !== 'function') return null
  try {
    return getter.call(item)
  } catch {
    return null
  }
}
