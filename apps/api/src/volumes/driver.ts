import { createReadStream, statfsSync } from 'node:fs'
import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'

export type DriverEntry = {
  name: string
  kind: 'folder' | 'file'
  sizeBytes: number
  modifiedAt: number
}

export type DriverStat = {
  kind: 'folder' | 'file'
  sizeBytes: number
  modifiedAt: number
}

export type DriverRange = { start: number; end: number }

export type VolumeDriver = {
  readdir(relPath: string): Promise<DriverEntry[]>
  stat(relPath: string): Promise<DriverStat>
  openRead(relPath: string, range?: DriverRange): Promise<Readable>
  statfs(): Promise<{ totalBytes: number; freeBytes: number }>
}

export type VolumeDriverSpec = {
  driver: 'managed' | 'local' | 'agent'
  driverConfig: string
}

const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'lost+found', '@eaDir'])

function parseConfig(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Split a DB rel_path into safe path segments (no `..`, no absolute paths). */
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

/** Resolve a relative path under a root, rejecting escape attempts. */
export function resolveUnderRoot(root: string, relPath: string): string {
  if (!isAbsolute(root)) throw new Error('volume root must be absolute')
  const segments = relSegments(relPath)
  const base = resolve(root)
  const full = resolve(base, ...segments)
  if (full !== base && !full.startsWith(base + sep)) throw new Error('path escapes volume root')
  return full
}

class LocalVolumeDriver implements VolumeDriver {
  private readonly root: string

  constructor(root: string) {
    if (!isAbsolute(root)) throw new Error('local volume root must be an absolute path')
    this.root = resolve(root)
  }

  private pathFor(relPath: string): string {
    return resolveUnderRoot(this.root, relPath)
  }

  async readdir(relPath: string): Promise<DriverEntry[]> {
    const dir = this.pathFor(relPath)
    const entries = await readdir(dir, { withFileTypes: true })
    const out: DriverEntry[] = []
    for (const entry of entries) {
      if (IGNORED_NAMES.has(entry.name)) continue
      // Never follow symlinks out of a mount (or into one, for scan simplicity).
      if (entry.isSymbolicLink()) continue
      if (!entry.isDirectory() && !entry.isFile()) continue
      const full = this.pathFor(relPath ? `${relPath}/${entry.name}` : entry.name)
      try {
        const info = await lstat(full)
        if (info.isSymbolicLink()) continue
        out.push({
          name: entry.name,
          kind: info.isDirectory() ? 'folder' : 'file',
          sizeBytes: info.isDirectory() ? 0 : info.size,
          modifiedAt: Math.floor(info.mtimeMs),
        })
      } catch {
        // Raced deletion during scan — skip this entry.
      }
    }
    return out
  }

  async stat(relPath: string): Promise<DriverStat> {
    const full = this.pathFor(relPath)
    const info = await stat(full)
    return {
      kind: info.isDirectory() ? 'folder' : 'file',
      sizeBytes: info.isDirectory() ? 0 : info.size,
      modifiedAt: Math.floor(info.mtimeMs),
    }
  }

  async openRead(relPath: string, range?: DriverRange): Promise<Readable> {
    const candidate = this.pathFor(relPath)
    const rootReal = await realpath(this.root)
    const real = await realpath(candidate)
    if (real !== rootReal && !real.startsWith(rootReal + sep)) {
      throw new Error('path escapes volume root')
    }
    const info = await stat(real)
    if (!info.isFile()) throw new Error('not a file')
    if (range) {
      if (range.start < 0 || range.end < range.start || range.end >= info.size) {
        throw new Error('invalid range')
      }
      return createReadStream(real, { start: range.start, end: range.end })
    }
    return createReadStream(real)
  }

  async statfs(): Promise<{ totalBytes: number; freeBytes: number }> {
    const fs = statfsSync(this.root)
    return {
      totalBytes: Number(fs.bsize) * Number(fs.blocks),
      freeBytes: Number(fs.bsize) * Number(fs.bavail),
    }
  }
}

type AgentEnvelope<T> = { ok: true; data: T } | { ok: false; error?: { message?: string; code?: string } }

class AgentVolumeDriver implements VolumeDriver {
  private readonly baseUrl: string
  private readonly token: string

  constructor(baseUrl: string, token: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.token = token
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      accept: 'application/json',
      ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      ...extra,
    }
  }

  private async call<T>(path: string, signal?: AbortSignal): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      headers: this.headers(),
      signal: signal ?? AbortSignal.timeout(15_000),
    })
    let payload: AgentEnvelope<T> | null = null
    try {
      payload = (await res.json()) as AgentEnvelope<T>
    } catch {
      payload = null
    }
    if (!res.ok || !payload || payload.ok !== true) {
      const message = payload && payload.ok === false ? payload.error?.message : undefined
      throw new Error(message || `agent request failed (${res.status})`)
    }
    return payload.data
  }

  async readdir(relPath: string): Promise<DriverEntry[]> {
    const data = await this.call<{ entries: DriverEntry[] }>(
      `/v1/readdir?path=${encodeURIComponent(relPath)}`,
    )
    return data.entries
  }

  async stat(relPath: string): Promise<DriverStat> {
    const data = await this.call<DriverStat>(`/v1/stat?path=${encodeURIComponent(relPath)}`)
    return data
  }

  async openRead(relPath: string, range?: DriverRange): Promise<Readable> {
    const headers = this.headers(
      range ? { range: `bytes=${range.start}-${range.end}` } : {},
    )
    const res = await fetch(`${this.baseUrl}/v1/content?path=${encodeURIComponent(relPath)}`, {
      headers,
    })
    if (!res.ok || !res.body) throw new Error(`agent content request failed (${res.status})`)
    return Readable.fromWeb(res.body as import('node:stream/web').ReadableStream)
  }

  async statfs(): Promise<{ totalBytes: number; freeBytes: number }> {
    return this.call<{ totalBytes: number; freeBytes: number }>('/v1/statfs')
  }
}

export function createVolumeDriver(spec: VolumeDriverSpec): VolumeDriver {
  const config = parseConfig(spec.driverConfig)
  if (spec.driver === 'local') {
    const root = typeof config.root === 'string' ? config.root.trim() : ''
    if (!root) throw new Error('local volume is missing its root path')
    return new LocalVolumeDriver(root)
  }
  if (spec.driver === 'agent') {
    const url = typeof config.url === 'string' ? config.url.trim() : ''
    if (!url) throw new Error('agent volume is missing its URL')
    const token = (process.env.DRIVEX_AGENT_TOKEN ?? '').trim()
    return new AgentVolumeDriver(url, token)
  }
  throw new Error(`volume driver ${spec.driver} does not support mounted reads`)
}

/** Human-readable label for paths without leaking a full root if not needed. */
export function volumePathLabel(relPath: string): string {
  return relPath.split('/').filter(Boolean).join('/') || basename(relPath)
}
