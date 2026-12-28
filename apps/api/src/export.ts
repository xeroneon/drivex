import type { NodeRecord } from '@drivex/db'

export type ExportPlanEntry = {
  name: string
  node: NodeRecord
  directory: boolean
}

function safeSegment(raw: string): string {
  let out = ''
  for (const ch of raw) {
    const code = ch.charCodeAt(0)
    if (code < 32 || code === 127) out += ' '
    else if (ch === '/' || ch === '\\' || ch === '\0') out += '_'
    else out += ch
  }
  out = out.trim()
  if (!out || out === '.' || out === '..') return 'Untitled'
  return out
}

function uniqueName(raw: string, kind: 'file' | 'folder', taken: Set<string>): string {
  const base = safeSegment(raw)
  const key = (value: string) => value.toLowerCase()
  if (!taken.has(key(base))) {
    taken.add(key(base))
    return base
  }
  const dot = base.lastIndexOf('.')
  const hasExt = kind === 'file' && dot > 0 && dot < base.length - 1
  const stem = hasExt ? base.slice(0, dot) : base
  const ext = hasExt ? base.slice(dot) : ''
  for (let n = 2; n < 100_000; n += 1) {
    const candidate = `${stem} (${n})${ext}`
    if (!taken.has(key(candidate))) {
      taken.add(key(candidate))
      return candidate
    }
  }
  return `${base} (copy)`
}

/**
 * Build a deterministic ZIP plan for a node subtree: folder entries end with
 * "/", duplicate sibling names are de-duplicated, and nested paths keep their
 * folder hierarchy.
 */
export function planExport(root: NodeRecord, nodes: NodeRecord[]): ExportPlanEntry[] {
  if (root.kind === 'file') {
    return [{ name: safeSegment(root.name), node: root, directory: false }]
  }
  const byParent = new Map<string, NodeRecord[]>()
  for (const node of nodes) {
    if (node.id === root.id) continue
    const parent = node.parentId ?? ''
    const list = byParent.get(parent)
    if (list) list.push(node)
    else byParent.set(parent, [node])
  }
  const rootName = safeSegment(root.name)
  const entries: ExportPlanEntry[] = [{ name: `${rootName}/`, node: root, directory: true }]

  const walk = (folder: NodeRecord, path: string) => {
    const children = byParent.get(folder.id) ?? []
    children.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id)
    })
    const taken = new Set<string>()
    for (const child of children) {
      const kind = child.kind === 'folder' ? 'folder' : 'file'
      const name = uniqueName(child.name, kind, taken)
      const fullPath = `${path}/${name}`
      if (kind === 'folder') {
        entries.push({ name: `${fullPath}/`, node: child, directory: true })
        walk(child, fullPath)
      } else {
        entries.push({ name: fullPath, node: child, directory: false })
      }
    }
  }
  walk(root, rootName)
  return entries
}
