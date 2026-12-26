import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAgentServer } from '../src/server.ts'
import { resolveUnderRoot, relSegments } from '../src/paths.ts'

const TOKEN = 'agent-test-token'

function start(root: string): Promise<{ server: Server; base: string }> {
  const server = createAgentServer({ root, token: TOKEN })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({ server, base: `http://127.0.0.1:${port}` })
    })
  })
}

let root: string
let server: Server
let base: string

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'drivex-agent-test-'))
  mkdirSync(join(root, 'docs'))
  writeFileSync(join(root, 'docs', 'hello.txt'), 'hello from the agent')
  writeFileSync(join(root, '.DS_Store'), 'ignored')
  const started = await start(root)
  server = started.server
  base = started.base
})

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  rmSync(root, { recursive: true, force: true })
})

describe('agent path helpers', () => {
  it('rejects traversal and absolute paths', () => {
    expect(() => relSegments('../etc/passwd')).toThrow()
    expect(() => relSegments('/etc/passwd')).toThrow()
    expect(() => resolveUnderRoot(root, '../outside')).toThrow()
    expect(resolveUnderRoot(root, 'docs/hello.txt')).toBe(join(root, 'docs', 'hello.txt'))
  })
})

describe('drivex-agent HTTP API', () => {
  it('requires the bearer token for /v1 endpoints', async () => {
    const health = await fetch(`${base}/health`)
    expect(health.status).toBe(200)
    const unauth = await fetch(`${base}/v1/readdir?path=`)
    expect(unauth.status).toBe(401)
    const auth = await fetch(`${base}/v1/readdir?path=`, { headers: { authorization: `Bearer ${TOKEN}` } })
    expect(auth.status).toBe(200)
  })

  it('lists entries, skips ignored files and supports stats/statfs', async () => {
    const headers = { authorization: `Bearer ${TOKEN}` }
    type Listing = { ok: boolean; data: { entries: Array<{ name: string; kind: string; sizeBytes: number }> } }
    type Stat = { data: { kind: string } }
    type Statfs = { data: { totalBytes: number; freeBytes: number } }
    const listing = (await (await fetch(`${base}/v1/readdir?path=`, { headers })).json()) as Listing
    expect(listing.ok).toBe(true)
    expect(listing.data.entries.map((entry) => entry.name)).toEqual(['docs'])
    const docs = (await (await fetch(`${base}/v1/readdir?path=docs`, { headers })).json()) as Listing
    expect(docs.data.entries[0]).toMatchObject({ name: 'hello.txt', kind: 'file', sizeBytes: 20 })
    const stat = (await (await fetch(`${base}/v1/stat?path=docs/hello.txt`, { headers })).json()) as Stat
    expect(stat.data.kind).toBe('file')
    const statfs = (await (await fetch(`${base}/v1/statfs`, { headers })).json()) as Statfs
    expect(statfs.data.totalBytes).toBeGreaterThan(0)
  })

  it('streams content, supports Range and blocks path escapes', async () => {
    const headers = { authorization: `Bearer ${TOKEN}` }
    const full = await fetch(`${base}/v1/content?path=docs/hello.txt`, { headers })
    expect(full.status).toBe(200)
    expect(await full.text()).toBe('hello from the agent')
    const partial = await fetch(`${base}/v1/content?path=docs/hello.txt`, {
      headers: { ...headers, range: 'bytes=0-4' },
    })
    expect(partial.status).toBe(206)
    expect(partial.headers.get('content-range')).toBe('bytes 0-4/20')
    expect(await partial.text()).toBe('hello')
    const escape = await fetch(`${base}/v1/content?path=..%2Fetc%2Fpasswd`, { headers })
    expect(escape.status).toBe(400)
  })
})
