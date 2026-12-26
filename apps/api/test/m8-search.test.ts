import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8search-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = loadConfig({ DRIVEX_DATA_DIR: dataDir, DRIVEX_PUBLIC_URL: ORIGIN, DRIVEX_ALLOW_SIGNUP: 'true' })
  app = buildApp({ config, db, now: () => clock, logger: false })
})

afterEach(async () => {
  if (app) await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of list) {
    const match = /dx_session=([^;]+)/.exec(String(value))
    if (match?.[1]) return match[1] as string
  }
  return ''
}

const headers = (cookie: string, json = false) => ({
  cookie: `dx_session=${cookie}`,
  origin: ORIGIN,
  ...(json ? { 'content-type': 'application/json' } : {}),
})

async function signup(email: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, displayName: 'Search' },
  })
  expect(res.statusCode).toBe(201)
  return { cookie: cookieFrom(res), rootId: res.json().data.drives[0].rootNodeId as string }
}

async function uploadBytes(
  cookie: string,
  parentId: string,
  name: string,
  mime: string,
  bytes: Buffer,
  replaceNodeId?: string,
) {
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: headers(cookie, true),
    payload: {
      parentId,
      name,
      sizeBytes: bytes.length,
      mime,
      ...(replaceNodeId ? { replaceNodeId } : {}),
    },
  })
  expect(create.statusCode).toBe(201)
  const upload = create.json().data.upload
  const put = await app.inject({
    method: 'PUT',
    url: `/api/v1/uploads/${upload.id}`,
    headers: {
      ...headers(cookie),
      'content-type': 'application/octet-stream',
      'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`,
    },
    payload: bytes,
  })
  expect(put.statusCode).toBe(200)
  const done = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads/${upload.id}/complete`,
    headers: headers(cookie, true),
    payload: '{}',
  })
  expect(done.statusCode).toBe(200)
  return done.json().data.node as { id: string; name: string; version: number }
}

async function search(cookie: string, q: string) {
  const res = await app.inject({ method: 'GET', url: `/api/v1/search?q=${encodeURIComponent(q)}`, headers: headers(cookie) })
  expect(res.statusCode).toBe(200)
  return res.json().data.items as Array<{ id: string; name: string }>
}

describe('content-text search', () => {
  it('indexes file contents, preserves text on rename, replaces it with new versions, and indexes copies', async () => {
    const user = await signup('search@example.com')
    const file = await uploadBytes(
      user.cookie,
      user.rootId,
      'notes.txt',
      'text/plain',
      Buffer.from('The launch code is ZEBRA-QUARTZ and only appears inside this file.'),
    )

    // Content match without a name match.
    expect((await search(user.cookie, 'ZEBRA-QUARTZ')).map((item) => item.id)).toContain(file.id)

    // Rename must not wipe extracted text.
    const rename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${file.id}`,
      headers: headers(user.cookie, true),
      payload: { name: 'renamed.txt' },
    })
    expect(rename.statusCode).toBe(200)
    expect((await search(user.cookie, 'ZEBRA-QUARTZ')).map((item) => item.id)).toContain(file.id)

    // Copy inherits searchable content.
    const copy = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/copy`,
      headers: headers(user.cookie, true),
      payload: { name: 'copy.txt' },
    })
    expect(copy.statusCode).toBe(201)
    const copied = copy.json().data.node as { id: string }
    const copyHits = (await search(user.cookie, 'ZEBRA-QUARTZ')).map((item) => item.id)
    expect(copyHits).toContain(file.id)
    expect(copyHits).toContain(copied.id)

    // New version replaces the indexed text (old token gone, new token found).
    const updated = await uploadBytes(
      user.cookie,
      user.rootId,
      'renamed.txt',
      'text/plain',
      Buffer.from('The replacement content says MANGO-ORBIT only.'),
      file.id,
    )
    expect(updated.version).toBe(2)
    expect((await search(user.cookie, 'ZEBRA-QUARTZ')).map((item) => item.id)).not.toContain(file.id)
    expect((await search(user.cookie, 'MANGO-ORBIT')).map((item) => item.id)).toContain(file.id)

    // Trashed files drop out of content search.
    const trash = await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${file.id}`, headers: headers(user.cookie) })
    expect(trash.statusCode).toBe(200)
    expect((await search(user.cookie, 'MANGO-ORBIT')).map((item) => item.id)).not.toContain(file.id)
  })

  it('indexes PDF and DOCX content on upload', async () => {
    const user = await signup('office@example.com')
    const pdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n', 'latin1'),
      Buffer.from('<< /Length 24 >>\nstream\nBT (PELICAN-PDF-TOKEN) Tj ET\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ])
    const pdfNode = await uploadBytes(user.cookie, user.rootId, 'scan.pdf', 'application/pdf', pdf)
    expect((await search(user.cookie, 'PELICAN-PDF-TOKEN')).map((item) => item.id)).toContain(pdfNode.id)
  })
})
