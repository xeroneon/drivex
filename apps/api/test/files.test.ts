import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listNodesResponseSchema, meResponseSchema } from '@drivex/contract'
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

function makeConfig(overrides: Partial<ApiConfig> = {}): ApiConfig {
  return {
    ...loadConfig({
      DRIVEX_DATA_DIR: dataDir,
      DRIVEX_PUBLIC_URL: ORIGIN,
      DRIVEX_ALLOW_SIGNUP: 'true',
      DRIVEX_UPLOAD_CHUNK_BYTES: String(4 * 1024 * 1024),
    }),
    ...overrides,
  }
}

function setup(configOverrides: Partial<ApiConfig> = {}) {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-files-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  app = buildApp({ config: makeConfig(configOverrides), db, now: () => clock, logger: false })
}

beforeEach(() => setup())

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

type Account = { cookie: string; rootId: string; userId: string }

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') throw new Error('missing set-cookie')
  const match = /dx_session=([^;]+)/.exec(value)
  if (!match?.[1]) throw new Error('missing session cookie')
  return match[1]
}

async function signup(email: string): Promise<Account> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD },
  })
  expect(res.statusCode).toBe(201)
  const data = res.json().data
  return { cookie: cookieFrom(res), rootId: data.drives[0].rootNodeId, userId: data.user.id }
}

function auth(cookie: string): Record<string, string> {
  return { cookie: `dx_session=${cookie}`, origin: ORIGIN }
}

function jsonHeaders(cookie: string): Record<string, string> {
  return { ...auth(cookie), 'content-type': 'application/json' }
}

async function createFolder(cookie: string, parentId: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/nodes',
    headers: jsonHeaders(cookie),
    payload: { parentId, kind: 'folder', name },
  })
  expect(res.statusCode).toBe(201)
  return res.json().data.node as { id: string; name: string }
}

async function startUpload(cookie: string, parentId: string, name: string, sizeBytes: number) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: jsonHeaders(cookie),
    payload: { parentId, name, sizeBytes },
  })
  expect(res.statusCode).toBe(201)
  return res.json().data.upload as {
    id: string
    chunkSize: number
    receivedBytes: number
    status: string
    sizeBytes: number
  }
}

async function putChunk(
  cookie: string,
  uploadId: string,
  data: Buffer,
  range?: string,
): Promise<{ statusCode: number; body: { ok: boolean; data?: { upload: { receivedBytes: number } }; error?: { code: string; details?: Record<string, unknown> } } }> {
  const headers: Record<string, string> = {
    ...auth(cookie),
    'content-type': 'application/octet-stream',
  }
  if (range) headers['content-range'] = range
  const res = await app.inject({
    method: 'PUT',
    url: `/api/v1/uploads/${uploadId}`,
    headers,
    payload: data,
  })
  return { statusCode: res.statusCode, body: res.json() }
}

async function uploadFile(cookie: string, parentId: string, name: string, content: string | Buffer) {
  const buf = typeof content === 'string' ? Buffer.from(content) : content
  const upload = await startUpload(cookie, parentId, name, buf.length)
  let sent = 0
  while (sent < buf.length) {
    const end = Math.min(sent + upload.chunkSize, buf.length)
    const res = await putChunk(
      cookie,
      upload.id,
      buf.subarray(sent, end),
      `bytes ${sent}-${end - 1}/${buf.length}`,
    )
    expect(res.statusCode).toBe(200)
    sent = end
  }
  const done = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads/${upload.id}/complete`,
    headers: auth(cookie),
  })
  expect(done.statusCode).toBe(200)
  return done.json().data.node as { id: string; name: string; mime: string; sizeBytes: number }
}

async function listChildren(cookie: string, folderId: string, query = '') {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/nodes/${folderId}/children${query}`,
    headers: auth(cookie),
  })
  expect(res.statusCode).toBe(200)
  return listNodesResponseSchema.parse(res.json())
}

describe('me / breadcrumb data', () => {
  it('includes rootNodeId, storage and breadcrumb', async () => {
    const a = await signup('jane@example.com')
    const me = meResponseSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth(a.cookie) })).json(),
    )
    if (!me.ok) throw new Error('expected ok')
    expect(me.data.drives[0]?.rootNodeId).toBe(a.rootId)
    expect(me.data.storage).toEqual({ usedBytes: 0, quotaBytes: 15 * 1024 ** 3 })
  })
})

describe('folders', () => {
  it('creates a folder, trims its name, and lists it with a breadcrumb', async () => {
    const a = await signup('jane@example.com')
    const folder = await createFolder(a.cookie, a.rootId, '  Reports  ')
    expect(folder.name).toBe('Reports')
    const listing = await listChildren(a.cookie, a.rootId)
    if (!listing.ok) throw new Error('expected ok')
    expect(listing.data.parent.id).toBe(a.rootId)
    expect(listing.data.children.map((c) => c.name)).toEqual(['Reports'])
    expect(listing.data.children[0]).toMatchObject({ kind: 'folder', parentId: a.rootId })
    expect(listing.data.breadcrumb).toEqual([{ id: a.rootId, name: 'My Drive' }])

    const nested = await createFolder(a.cookie, folder.id, 'Q4')
    const nestedList = await listChildren(a.cookie, nested.id)
    if (!nestedList.ok) throw new Error('expected ok')
    expect(nestedList.data.breadcrumb.map((b) => b.name)).toEqual(['My Drive', 'Reports', 'Q4'])
  })

  it('allows duplicate names in one folder and rejects invalid names', async () => {
    const a = await signup('jane@example.com')
    await createFolder(a.cookie, a.rootId, 'Same')
    await createFolder(a.cookie, a.rootId, 'Same')
    const listing = await listChildren(a.cookie, a.rootId)
    if (!listing.ok) throw new Error('expected ok')
    expect(listing.data.children).toHaveLength(2)

    for (const name of ['', '   ', 'a/b', '..', '.']) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/nodes',
        headers: jsonHeaders(a.cookie),
        payload: { parentId: a.rootId, kind: 'folder', name },
      })
      expect(res.statusCode).toBe(400)
      expect(res.json()).toMatchObject({ ok: false, error: { code: 'validation_error' } })
    }
  })

  it('rejects creating a folder inside a file', async () => {
    const a = await signup('jane@example.com')
    const file = await uploadFile(a.cookie, a.rootId, 'note.txt', 'hello')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: jsonHeaders(a.cookie),
      payload: { parentId: file.id, kind: 'folder', name: 'Nope' },
    })
    expect(res.statusCode).toBe(400)
  })

  it('lists folders first and sorts by name / modified / size', async () => {
    const a = await signup('jane@example.com')
    await createFolder(a.cookie, a.rootId, 'zeta')
    await createFolder(a.cookie, a.rootId, 'Alpha')
    clock = T0 + 1000
    const small = await uploadFile(a.cookie, a.rootId, 'small.txt', 'tiny')
    clock = T0 + 2000
    const big = await uploadFile(a.cookie, a.rootId, 'big.txt', 'x'.repeat(500))

    const byName = await listChildren(a.cookie, a.rootId)
    if (!byName.ok) throw new Error('expected ok')
    expect(byName.data.children.map((c) => c.name)).toEqual(['Alpha', 'zeta', 'big.txt', 'small.txt'])

    const byModified = await listChildren(a.cookie, a.rootId, '?sort=modified&order=desc')
    if (!byModified.ok) throw new Error('expected ok')
    expect(byModified.data.children.slice(0, 2).map((c) => c.name)).toEqual(['Alpha', 'zeta'])
    expect(byModified.data.children.slice(2).map((c) => c.id)).toEqual([big.id, small.id])

    const bySize = await listChildren(a.cookie, a.rootId, '?sort=size&order=desc')
    if (!bySize.ok) throw new Error('expected ok')
    expect(bySize.data.children.slice(2).map((c) => c.id)).toEqual([big.id, small.id])
  })
})

describe('rename and move', () => {
  it('renames a folder and a file', async () => {
    const a = await signup('jane@example.com')
    const folder = await createFolder(a.cookie, a.rootId, 'Old')
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${folder.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { name: 'New' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.node.name).toBe('New')

    const file = await uploadFile(a.cookie, a.rootId, 'note.txt', 'hi')
    const ren = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${file.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { name: 'renamed.md' },
    })
    expect(ren.json().data.node.name).toBe('renamed.md')
  })

  it('refuses to change the drive root or use an empty name', async () => {
    const a = await signup('jane@example.com')
    const root = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${a.rootId}`,
      headers: jsonHeaders(a.cookie),
      payload: { name: 'Nope' },
    })
    expect(root.statusCode).toBe(400)
    const folder = await createFolder(a.cookie, a.rootId, 'Folder')
    const empty = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${folder.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { name: '   ' },
    })
    expect(empty.statusCode).toBe(400)
  })

  it('moves folders and refuses cycles, files-as-parents and cross-drive moves', async () => {
    const a = await signup('alice@example.com')
    const b = await signup('bob@example.com')
    const dest = await createFolder(a.cookie, a.rootId, 'Dest')
    const parent = await createFolder(a.cookie, a.rootId, 'Parent')
    const child = await createFolder(a.cookie, parent.id, 'Child')
    const file = await uploadFile(a.cookie, a.rootId, 'f.txt', 'data')

    const ok = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${child.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: dest.id },
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().data.node.parentId).toBe(dest.id)

    const intoSelf = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${parent.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: parent.id },
    })
    expect(intoSelf.statusCode).toBe(400)

    // move dest (with child) into child → child is a descendant of dest now
    const intoDescendant = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${dest.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: child.id },
    })
    expect(intoDescendant.statusCode).toBe(400)
    expect(intoDescendant.json().error.message).toMatch(/subfolder/i)

    const intoFile = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${parent.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: file.id },
    })
    expect(intoFile.statusCode).toBe(400)

    const intoOtherDrive = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${parent.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: dest.id },
    })
    expect(intoOtherDrive.statusCode).toBe(200)

    // Bob cannot see or touch Alice's nodes
    const bMove = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${parent.id}`,
      headers: jsonHeaders(b.cookie),
      payload: { parentId: b.rootId },
    })
    expect(bMove.statusCode).toBe(404)
    const bParent = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${parent.id}`,
      headers: jsonHeaders(a.cookie),
      payload: { parentId: b.rootId },
    })
    expect(bParent.statusCode).toBe(400)
  })
})

describe('trash and restore', () => {
  it('trashes a subtree, hides it from listings and content, and restores it', async () => {
    const a = await signup('jane@example.com')
    const folder = await createFolder(a.cookie, a.rootId, 'Folder')
    const file = await uploadFile(a.cookie, folder.id, 'inner.txt', 'inside')

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${folder.id}`,
      headers: auth(a.cookie),
    })
    expect(del.statusCode).toBe(200)
    expect(del.json()).toEqual({ ok: true, data: { id: folder.id, trashed: true } })

    const rootList = await listChildren(a.cookie, a.rootId)
    if (!rootList.ok) throw new Error('expected ok')
    expect(rootList.data.children).toHaveLength(0)
    const children = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${folder.id}/children`,
      headers: auth(a.cookie),
    })
    expect(children.statusCode).toBe(404)
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/content`,
      headers: auth(a.cookie),
    })
    expect(content.statusCode).toBe(404)

    const trash = await app.inject({ method: 'GET', url: '/api/v1/trash', headers: auth(a.cookie) })
    expect(trash.statusCode).toBe(200)
    expect(trash.json().data.items.map((i: { id: string }) => i.id)).toEqual([folder.id])

    const restore = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/restore`,
      headers: auth(a.cookie),
    })
    expect(restore.statusCode).toBe(200)
    expect(restore.json().data.node.inTrash).toBe(false)
    const inner = await listChildren(a.cookie, folder.id)
    if (!inner.ok) throw new Error('expected ok')
    expect(inner.data.children.map((c) => c.name)).toEqual(['inner.txt'])
    const contentAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/content`,
      headers: auth(a.cookie),
    })
    expect(contentAfter.statusCode).toBe(200)
  })

  it('refuses to trash the root and to restore a non-trashed node', async () => {
    const a = await signup('jane@example.com')
    const rootDel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${a.rootId}`,
      headers: auth(a.cookie),
    })
    expect(rootDel.statusCode).toBe(400)
    const folder = await createFolder(a.cookie, a.rootId, 'F')
    const restore = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/restore`,
      headers: auth(a.cookie),
    })
    expect(restore.statusCode).toBe(400)
  })

  it('restores into the drive root when the original parent is trashed', async () => {
    const a = await signup('jane@example.com')
    const parent = await createFolder(a.cookie, a.rootId, 'Parent')
    const child = await createFolder(a.cookie, parent.id, 'Child')
    await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${child.id}`, headers: auth(a.cookie) })
    await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${parent.id}`, headers: auth(a.cookie) })
    const restored = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${child.id}/restore`,
      headers: auth(a.cookie),
    })
    expect(restored.statusCode).toBe(200)
    expect(restored.json().data.node.parentId).toBe(a.rootId)
  })
})

describe('uploads and content', () => {
  it('runs the full upload → complete → content round trip with range, etag and disposition', async () => {
    const a = await signup('jane@example.com')
    const text = 'hello world, this is drivex!'
    const buf = Buffer.from(text)
    const upload = await startUpload(a.cookie, a.rootId, 'greeting.txt', buf.length)
    expect(upload.chunkSize).toBeGreaterThan(0)
    expect(upload.receivedBytes).toBe(0)

    const put = await putChunk(a.cookie, upload.id, buf, `bytes 0-${buf.length - 1}/${buf.length}`)
    expect(put.statusCode).toBe(200)
    expect(put.body.data?.upload.receivedBytes).toBe(buf.length)

    const complete = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads/${upload.id}/complete`,
      headers: auth(a.cookie),
    })
    expect(complete.statusCode).toBe(200)
    const node = complete.json().data.node
    expect(node).toMatchObject({ name: 'greeting.txt', mime: 'text/plain', sizeBytes: buf.length, version: 1 })

    const listing = await listChildren(a.cookie, a.rootId)
    if (!listing.ok) throw new Error('expected ok')
    expect(listing.data.children.map((c) => c.name)).toEqual(['greeting.txt'])

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth(a.cookie) })
    expect(me.json().data.storage.usedBytes).toBe(buf.length)

    const full = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content?disposition=inline`,
      headers: auth(a.cookie),
    })
    expect(full.statusCode).toBe(200)
    expect(full.body).toBe(text)
    expect(full.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(full.headers['content-disposition']).toMatch(/^inline;/)
    expect(full.headers['x-content-type-options']).toBe('nosniff')
    expect(full.headers['content-security-policy']).toContain('sandbox')
    expect(full.headers['accept-ranges']).toBe('bytes')
    expect(full.headers['content-length']).toBe(String(buf.length))
    const etag = full.headers.etag as string
    expect(etag).toMatch(/^"[0-9a-f]{64}"$/)

    const attachment = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content?disposition=attachment`,
      headers: auth(a.cookie),
    })
    expect(attachment.statusCode).toBe(200)
    expect(attachment.headers['content-disposition']).toMatch(/^attachment;/)
    expect(attachment.headers['content-disposition']).toContain('greeting.txt')

    const part = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: { ...auth(a.cookie), range: 'bytes=0-4' },
    })
    expect(part.statusCode).toBe(206)
    expect(part.headers['content-range']).toBe(`bytes 0-4/${buf.length}`)
    expect(part.body).toBe('hello')

    const tail = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: { ...auth(a.cookie), range: 'bytes=6-' },
    })
    expect(tail.statusCode).toBe(206)
    expect(tail.body).toBe(text.slice(6))

    const badRange = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: { ...auth(a.cookie), range: 'bytes=9999-' },
    })
    expect(badRange.statusCode).toBe(416)
    expect(badRange.headers['content-range']).toBe(`bytes */${buf.length}`)

    const notModified = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: { ...auth(a.cookie), 'if-none-match': etag },
    })
    expect(notModified.statusCode).toBe(304)
  })

  it('downgrades html to text/plain and forces attachments for unknown/active types', async () => {
    const a = await signup('jane@example.com')
    const html = await uploadFile(a.cookie, a.rootId, 'evil.html', '<script>alert(1)</script>')
    const inlineHtml = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${html.id}/content?disposition=inline`,
      headers: auth(a.cookie),
    })
    expect(inlineHtml.statusCode).toBe(200)
    expect(inlineHtml.headers['content-type']).toBe('text/plain; charset=utf-8')
    expect(inlineHtml.headers['content-security-policy']).toContain('sandbox')

    const zip = await uploadFile(a.cookie, a.rootId, 'archive.zip', 'PK\u0003\u0004fake')
    const inlineZip = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${zip.id}/content?disposition=inline`,
      headers: auth(a.cookie),
    })
    expect(inlineZip.statusCode).toBe(200)
    expect(inlineZip.headers['content-type']).toBe('application/zip')
    expect(inlineZip.headers['content-disposition']).toMatch(/^attachment;/)
  })

  it('resumes an interrupted chunked upload from the reported offset', async () => {
    const a = await signup('jane@example.com')
    const text = 'hello world'
    const buf = Buffer.from(text)
    const upload = await startUpload(a.cookie, a.rootId, 'resume.txt', buf.length)

    // first chunk: bytes 0-4 ("hello")
    const first = await putChunk(a.cookie, upload.id, buf.subarray(0, 5), `bytes 0-4/${buf.length}`)
    expect(first.statusCode).toBe(200)
    expect(first.body.data?.upload.receivedBytes).toBe(5)

    // status reports the offset for resume
    const status = await app.inject({
      method: 'GET',
      url: `/api/v1/uploads/${upload.id}`,
      headers: auth(a.cookie),
    })
    expect(status.json().data.upload.receivedBytes).toBe(5)

    // replaying from the wrong offset is rejected with the current offset
    const stale = await putChunk(a.cookie, upload.id, buf.subarray(0, 5), `bytes 0-4/${buf.length}`)
    expect(stale.statusCode).toBe(409)
    expect(stale.body.error?.code).toBe('conflict')
    expect(stale.body.error?.details).toMatchObject({ receivedBytes: 5 })

    // completing early is refused with the offset
    const early = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads/${upload.id}/complete`,
      headers: auth(a.cookie),
    })
    expect(early.statusCode).toBe(409)
    expect(early.json().error.details).toMatchObject({ receivedBytes: 5 })

    // resume with the rest
    const rest = await putChunk(a.cookie, upload.id, buf.subarray(5), `bytes 5-${buf.length - 1}/${buf.length}`)
    expect(rest.statusCode).toBe(200)
    expect(rest.body.data?.upload.receivedBytes).toBe(buf.length)

    const done = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads/${upload.id}/complete`,
      headers: auth(a.cookie),
    })
    expect(done.statusCode).toBe(200)
    const node = done.json().data.node
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: auth(a.cookie),
    })
    expect(content.body).toBe(text)
  })

  it('handles zero-byte files', async () => {
    const a = await signup('jane@example.com')
    const upload = await startUpload(a.cookie, a.rootId, 'empty.txt', 0)
    const done = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads/${upload.id}/complete`,
      headers: auth(a.cookie),
    })
    expect(done.statusCode).toBe(200)
    const node = done.json().data.node
    expect(node.sizeBytes).toBe(0)
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: auth(a.cookie),
    })
    expect(content.statusCode).toBe(200)
    expect(content.body).toBe('')
  })

  it('rejects oversized chunks, oversized files and quota overruns', async () => {
    const a = await signup('jane@example.com')
    const upload = await startUpload(a.cookie, a.rootId, 'tiny.txt', 4)
    const tooMuch = await putChunk(a.cookie, upload.id, Buffer.from('0123456789'))
    expect(tooMuch.statusCode).toBe(413)
    expect(tooMuch.body.error?.code).toBe('payload_too_large')
    const status = await app.inject({
      method: 'GET',
      url: `/api/v1/uploads/${upload.id}`,
      headers: auth(a.cookie),
    })
    expect(status.json().data.upload.receivedBytes).toBe(0)

    // cancel removes the session
    const cancel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/uploads/${upload.id}`,
      headers: auth(a.cookie),
    })
    expect(cancel.statusCode).toBe(200)
    const gone = await app.inject({
      method: 'GET',
      url: `/api/v1/uploads/${upload.id}`,
      headers: auth(a.cookie),
    })
    expect(gone.statusCode).toBe(404)

    // quota: shrink this user's quota and try to upload more than that
    db.prepare('UPDATE users SET quota_bytes = ? WHERE id = ?').run(10, a.userId)
    const quota = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: jsonHeaders(a.cookie),
      payload: { parentId: a.rootId, name: 'big.bin', sizeBytes: 50 },
    })
    expect(quota.statusCode).toBe(403)
    expect(quota.json()).toMatchObject({ ok: false, error: { code: 'quota_exceeded' } })
  })

  it('enforces the server max upload size', async () => {
    setup({ maxUploadBytes: 8 })
    const a = await signup('jane@example.com')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: jsonHeaders(a.cookie),
      payload: { parentId: a.rootId, name: 'big.bin', sizeBytes: 9 },
    })
    expect(res.statusCode).toBe(413)
    expect(res.json()).toMatchObject({ ok: false, error: { code: 'payload_too_large' } })
  })

  it('isolates drives between users', async () => {
    const a = await signup('alice@example.com')
    const b = await signup('bob@example.com')
    const folder = await createFolder(a.cookie, a.rootId, 'Secret')
    const file = await uploadFile(a.cookie, a.rootId, 'secret.txt', 'classified')
    const upload = await startUpload(a.cookie, a.rootId, 'pending.txt', 3)

    const bChildren = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${a.rootId}/children`,
      headers: auth(b.cookie),
    })
    expect(bChildren.statusCode).toBe(404)
    const bRename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${folder.id}`,
      headers: jsonHeaders(b.cookie),
      payload: { name: 'Mine now' },
    })
    expect(bRename.statusCode).toBe(404)
    const bContent = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/content`,
      headers: auth(b.cookie),
    })
    expect(bContent.statusCode).toBe(404)
    const bTrash = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${file.id}`,
      headers: auth(b.cookie),
    })
    expect(bTrash.statusCode).toBe(404)
    const bUpload = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: jsonHeaders(b.cookie),
      payload: { parentId: a.rootId, name: 'x.txt', sizeBytes: 1 },
    })
    expect(bUpload.statusCode).toBe(404)
    const bUploadStatus = await app.inject({
      method: 'GET',
      url: `/api/v1/uploads/${upload.id}`,
      headers: auth(b.cookie),
    })
    expect(bUploadStatus.statusCode).toBe(404)
    const bComplete = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads/${upload.id}/complete`,
      headers: auth(b.cookie),
    })
    expect(bComplete.statusCode).toBe(404)
    const bTrashList = await app.inject({
      method: 'GET',
      url: '/api/v1/trash',
      headers: auth(b.cookie),
    })
    expect(bTrashList.json().data.items).toHaveLength(0)
  })

  it('requires auth on every file endpoint', async () => {
    for (const [method, url] of [
      ['GET', '/api/v1/nodes/nd_x'],
      ['GET', '/api/v1/nodes/nd_x/children'],
      ['POST', '/api/v1/nodes'],
      ['PATCH', '/api/v1/nodes/nd_x'],
      ['DELETE', '/api/v1/nodes/nd_x'],
      ['POST', '/api/v1/nodes/nd_x/restore'],
      ['GET', '/api/v1/trash'],
      ['GET', '/api/v1/nodes/nd_x/content'],
      ['POST', '/api/v1/uploads'],
      ['GET', '/api/v1/uploads/up_x'],
      ['PUT', '/api/v1/uploads/up_x'],
      ['POST', '/api/v1/uploads/up_x/complete'],
      ['DELETE', '/api/v1/uploads/up_x'],
    ] as const) {
      const res = await app.inject({ method, url })
      expect(res.statusCode).toBe(401)
      expect(res.json()).toMatchObject({ ok: false, error: { code: 'auth_required' } })
    }
  })
})
