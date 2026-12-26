import { createReadStream, readdirSync, realpathSync, statSync, statfsSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { IGNORED_NAMES, relSegments, resolveUnderRoot } from './paths.ts'

const VERSION = '0.1.0'

export type AgentOptions = {
  root: string
  token: string
}

type Entry = { name: string; kind: 'folder' | 'file'; sizeBytes: number; modifiedAt: number }

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  })
  res.end(body)
}

function ok(res: ServerResponse, data: unknown): void {
  sendJson(res, 200, { ok: true, data })
}

function fail(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { ok: false, error: { code, message } })
}

function parseRange(header: string | undefined, size: number): { start: number; end: number } | 'invalid' | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return 'invalid'
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return 'invalid'
  let start: number
  let end: number
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? size - 1 : Number(rawEnd)
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return 'invalid'
  if (start < 0 || end < start || start >= size) return 'invalid'
  return { start, end: Math.min(end, size - 1) }
}

function insideRoot(root: string, candidate: string): boolean {
  const base = realpathSync(root)
  const real = realpathSync(candidate)
  return real === base || real.startsWith(base + '/')
}

function queryPath(url: URL): string | null {
  const raw = url.searchParams.get('path') ?? ''
  try {
    relSegments(raw)
  } catch {
    return null
  }
  return raw
}

function readdir(root: string, relPath: string): Entry[] {
  const dir = resolveUnderRoot(root, relPath)
  const entries = readdirSync(dir, { withFileTypes: true })
  const out: Entry[] = []
  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue
    if (entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())) continue
    const full = join(dir, entry.name)
    try {
      const info = statSync(full)
      if (!insideRoot(root, full)) continue
      out.push({
        name: entry.name,
        kind: info.isDirectory() ? 'folder' : 'file',
        sizeBytes: info.isDirectory() ? 0 : info.size,
        modifiedAt: Math.floor(info.mtimeMs),
      })
    } catch {
      // skip raced/deleted entries
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name))
  return out
}

export function createAgentServer(options: AgentOptions): Server {
  const root = resolve(options.root)
  const token = options.token.trim()
  if (!token) throw new Error('DRIVEX_AGENT_TOKEN is required')

  const authorized = (req: IncomingMessage): boolean => {
    const header = req.headers.authorization
    return typeof header === 'string' && header === `Bearer ${token}`
  }

  return createServer((req, res) => {
    void (async () => {
      const method = req.method ?? 'GET'
      if (method !== 'GET') {
        fail(res, 405, 'validation_error', 'Only GET is supported.')
        return
      }
      const url = new URL(req.url ?? '/', 'http://agent.local')
      if (url.pathname === '/health') {
        ok(res, { name: 'drivex-agent', version: VERSION, status: 'ok' })
        return
      }
      if (!url.pathname.startsWith('/v1/')) {
        fail(res, 404, 'not_found', 'Not found.')
        return
      }
      if (!authorized(req)) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="DriveX agent"')
        fail(res, 401, 'auth_required', 'Authentication required.')
        return
      }
      if (url.pathname === '/v1/statfs') {
        const fs = statfsSync(root)
        ok(res, {
          totalBytes: Number(fs.bsize) * Number(fs.blocks),
          freeBytes: Number(fs.bsize) * Number(fs.bavail),
        })
        return
      }
      const relPath = queryPath(url)
      if (relPath === null) {
        fail(res, 400, 'validation_error', 'Invalid path.')
        return
      }
      let full: string
      try {
        full = resolveUnderRoot(root, relPath)
      } catch {
        fail(res, 400, 'validation_error', 'Invalid path.')
        return
      }
      if (url.pathname === '/v1/readdir') {
        try {
          if (!insideRoot(root, full)) throw new Error('outside root')
          if (!statSync(full).isDirectory()) throw new Error('not a directory')
          ok(res, { entries: readdir(root, relPath) })
        } catch (err) {
          const missing = (err as NodeJS.ErrnoException).code === 'ENOENT'
          fail(res, missing ? 404 : 400, missing ? 'not_found' : 'validation_error', missing ? 'Not found.' : 'Not a folder.')
        }
        return
      }
      if (url.pathname === '/v1/stat') {
        try {
          if (!insideRoot(root, full)) throw new Error('outside root')
          const info = statSync(full)
          ok(res, {
            kind: info.isDirectory() ? 'folder' : 'file',
            sizeBytes: info.isDirectory() ? 0 : info.size,
            modifiedAt: Math.floor(info.mtimeMs),
          })
        } catch (err) {
          const missing = (err as NodeJS.ErrnoException).code === 'ENOENT'
          fail(res, missing ? 404 : 400, missing ? 'not_found' : 'validation_error', missing ? 'Not found.' : 'Not a file.')
        }
        return
      }
      if (url.pathname === '/v1/content') {
        try {
          if (relPathSegmentsEmpty(relPath)) throw new Error('not a file')
          if (!insideRoot(root, full)) throw new Error('outside root')
          const real = realpathSync(full)
          const info = statSync(real)
          if (!info.isFile()) throw new Error('not a file')
          const size = info.size
          const range = parseRange(req.headers.range, size)
          if (range === 'invalid') {
            res.writeHead(416, { 'Content-Range': `bytes */${size}` })
            res.end()
            return
          }
          const headers: Record<string, string | number> = {
            'Content-Type': 'application/octet-stream',
            'Accept-Ranges': 'bytes',
            'ETag': `"m-${Math.floor(info.mtimeMs)}-${size}"`,
            'Last-Modified': new Date(info.mtimeMs).toUTCString(),
          }
          let start: number | undefined
          let end: number | undefined
          if (range) {
            start = range.start
            end = range.end
            res.writeHead(206, {
              ...headers,
              'Content-Range': `bytes ${start}-${end}/${size}`,
              'Content-Length': end - start + 1,
            })
          } else {
            res.writeHead(200, { ...headers, 'Content-Length': size })
          }
          const stream = createReadStream(real, range ? { start: range.start, end: range.end } : undefined)
          stream.on('error', () => res.destroy())
          stream.pipe(res)
        } catch (err) {
          const missing = (err as NodeJS.ErrnoException).code === 'ENOENT'
          fail(res, missing ? 404 : 400, missing ? 'not_found' : 'validation_error', missing ? 'Not found.' : 'Not a file.')
        }
        return
      }
      fail(res, 404, 'not_found', 'Not found.')
    })().catch(() => {
      if (!res.headersSent) fail(res, 500, 'internal_error', 'Something went wrong.')
      else res.destroy()
    })
  })
}

function relPathSegmentsEmpty(relPath: string): boolean {
  return relPath.split('/').filter((part) => part.length > 0).length === 0
}

export function agentRootExists(root: string): boolean {
  try {
    return statSync(root).isDirectory()
  } catch {
    return false
  }
}
