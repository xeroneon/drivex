import { isAbsolute, resolve, sep } from 'node:path'

export const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'lost+found', '@eaDir'])

/** Split a relative path into safe segments; rejects absolute paths and `..`. */
export function relSegments(relPath: string): string[] {
  if (relPath.includes('\0') || relPath.includes('\\') || relPath.startsWith('/')) {
    throw new Error('invalid path')
  }
  const parts = relPath.split('/')
  const out: string[] = []
  for (const part of parts) {
    if (part === '' || part === '.') continue
    if (part === '..') throw new Error('invalid path')
    out.push(part)
  }
  return out
}

/** Resolve a relative path under the configured root, rejecting escapes. */
export function resolveUnderRoot(root: string, relPath: string): string {
  if (!isAbsolute(root)) throw new Error('root must be an absolute path')
  const base = resolve(root)
  const full = resolve(base, ...relSegments(relPath))
  if (full !== base && !full.startsWith(base + sep)) throw new Error('path escapes root')
  return full
}
