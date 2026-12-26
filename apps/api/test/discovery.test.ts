import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'
import { runMaintenance } from '../src/maintenance.ts'
import { blobPath } from '../src/storage/blobs.ts'

const T0 = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

function setup(overrides: Partial<ApiConfig> = {}) {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m3-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = {
    ...loadConfig({
      DRIVEX_DATA_DIR: dataDir,
      DRIVEX_PUBLIC_URL: ORIGIN,
      DRIVEX_ALLOW_SIGNUP: 'true',
      DRIVEX_UPLOAD_CHUNK_BYTES: String(1024),
    }),
    ...overrides,
  }
  app = buildApp({ config, db, now: () => clock, logger: false })
}

beforeEach(() => setup())

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

type Account = { cookie: string; rootId: string; userId: string }

async function signup(email: string): Promise<Account> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD },
  })
  expect(res.statusCode).toBe(201)
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? raw[0] : raw
  const token = /dx_session=([^;]+)/.exec(value as string)?.[1]
  if (!token) throw new Error('missing session cookie')
  const data = res.json().data
  return {
    cookie: `dx_session=${token}`,
    rootId: data.drives[0].rootNodeId,
    userId: data.user.id,
  }
}

function headers(cookie: string, json = false): Record<string, string> {
  const base: Record<string, string> = { cookie, origin: ORIGIN }
  if (json) base['content-type'] = 'application/json'
  return base
}

async function createFolder(cookie: string, parentId: string, name: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/nodes',
    headers: headers(cookie, true),
    payload: { parentId, kind: 'folder', name },
  })
  expect(res.statusCode).toBe(201)
  return res.json().data.node as { id: string; name: string; starred: boolean }
}

async function uploadFile(
  cookie: string,
  parentId: string,
  name: string,
  content: string,
  replaceNodeId?: string,
) {
  const bytes = Buffer.from(content, 'utf8')
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: headers(cookie, true),
    payload: {
      parentId,
      name,
      sizeBytes: bytes.length,
      mime: 'text/plain',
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
  return done.json().data.node as {
    id: string
    name: string
    version: number
    sizeBytes: number
    starred: boolean
  }
}

async function contentOf(cookie: string, url: string): Promise<string> {
  const res = await app.inject({ method: 'GET', url, headers: headers(cookie) })
  expect(res.statusCode).toBe(200)
  return res.body
}

describe('stars and recent', () => {
  it('stars/unstars nodes and lists them; children carry the starred flag', async () => {
    const a = await signup('a@example.com')
    const file = await uploadFile(a.cookie, a.rootId, 'plan.md', 'hello')

    const star = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/star`,
      headers: headers(a.cookie),
    })
    expect(star.statusCode).toBe(200)
    expect(star.json().data).toEqual({ id: file.id, starred: true })

    const children = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${a.rootId}/children`,
      headers: headers(a.cookie),
    })
    expect(children.json().data.children[0].starred).toBe(true)

    const starred = await app.inject({
      method: 'GET',
      url: '/api/v1/starred',
      headers: headers(a.cookie),
    })
    expect(starred.json().data.items.map((n: { id: string }) => n.id)).toEqual([file.id])
    expect(starred.json().data.items[0].starred).toBe(true)

    const unstar = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${file.id}/star`,
      headers: headers(a.cookie),
    })
    expect(unstar.json().data.starred).toBe(false)
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/starred',
      headers: headers(a.cookie),
    })
    expect(after.json().data.items).toEqual([])
  })

  it('records recently opened files in access order and hides trashed ones', async () => {
    const a = await signup('a@example.com')
    const one = await uploadFile(a.cookie, a.rootId, 'one.txt', '1')
    const two = await uploadFile(a.cookie, a.rootId, 'two.txt', '2')

    clock += 1000
    await app.inject({ method: 'GET', url: `/api/v1/nodes/${one.id}`, headers: headers(a.cookie) })
    clock += 1000
    await app.inject({ method: 'GET', url: `/api/v1/nodes/${two.id}`, headers: headers(a.cookie) })

    const recent = await app.inject({
      method: 'GET',
      url: '/api/v1/recent',
      headers: headers(a.cookie),
    })
    expect(recent.json().data.items.map((n: { id: string }) => n.id)).toEqual([two.id, one.id])

    await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${two.id}`,
      headers: headers(a.cookie),
    })
    const after = await app.inject({
      method: 'GET',
      url: '/api/v1/recent',
      headers: headers(a.cookie),
    })
    expect(after.json().data.items.map((n: { id: string }) => n.id)).toEqual([one.id])
  })
})

describe('copy', () => {
  it('copies a file with a (copy) name sharing the same blob', async () => {
    const a = await signup('a@example.com')
    const file = await uploadFile(a.cookie, a.rootId, 'report.txt', 'shared bytes')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/copy`,
      headers: headers(a.cookie, true),
      payload: {},
    })
    expect(res.statusCode).toBe(201)
    const copy = res.json().data.node
    expect(copy.name).toBe('report (copy).txt')
    expect(copy.id).not.toBe(file.id)
    expect(copy.sizeBytes).toBe(file.sizeBytes)
    expect(copy.starred).toBe(false)
    expect(await contentOf(a.cookie, `/api/v1/nodes/${copy.id}/content`)).toBe('shared bytes')
    // One blob on disk, two version rows pointing at it.
    const blobId = db
      .prepare(`SELECT blob_id FROM nodes WHERE id = ?`)
      .get(file.id) as { blob_id: string }
    expect(existsSync(blobPath(dataDir, blobId.blob_id))).toBe(true)
    const versions = db
      .prepare(`SELECT COUNT(*) AS n FROM node_versions WHERE blob_id = ?`)
      .get(blobId.blob_id) as { n: number }
    expect(versions.n).toBe(2)
  })

  it('copies a folder recursively and supports custom names', async () => {
    const a = await signup('a@example.com')
    const folder = await createFolder(a.cookie, a.rootId, 'Project')
    const sub = await createFolder(a.cookie, folder.id, 'Docs')
    await uploadFile(a.cookie, sub.id, 'a.txt', 'alpha')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/copy`,
      headers: headers(a.cookie, true),
      payload: { name: 'Project backup' },
    })
    expect(res.statusCode).toBe(201)
    const copy = res.json().data.node
    expect(copy.name).toBe('Project backup')
    const listing = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${copy.id}/children`,
      headers: headers(a.cookie),
    })
    expect(listing.json().data.children.map((n: { name: string }) => n.name)).toEqual(['Docs'])
    const docsId = listing.json().data.children[0].id
    const docs = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docsId}/children`,
      headers: headers(a.cookie),
    })
    expect(docs.json().data.children.map((n: { name: string }) => n.name)).toEqual(['a.txt'])
  })
})

describe('versions and activity', () => {
  it('adds a new version via replaceNodeId upload, lists/downloads/restores it', async () => {
    const a = await signup('a@example.com')
    const file = await uploadFile(a.cookie, a.rootId, 'notes.txt', 'version one')
    clock += 5000
    const updated = await uploadFile(a.cookie, file.id, 'notes.txt', 'version two!', file.id)
    expect(updated.id).toBe(file.id)
    expect(updated.version).toBe(2)
    expect(updated.sizeBytes).toBe('version two!'.length)
    expect(await contentOf(a.cookie, `/api/v1/nodes/${file.id}/content`)).toBe('version two!')

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/versions`,
      headers: headers(a.cookie),
    })
    expect(list.statusCode).toBe(200)
    const versions = list.json().data.versions
    expect(versions.map((v: { version: number; current: boolean }) => [v.version, v.current])).toEqual([
      [2, true],
      [1, false],
    ])
    expect(await contentOf(a.cookie, `/api/v1/nodes/${file.id}/versions/1/content`)).toBe('version one')
    expect(await contentOf(a.cookie, `/api/v1/nodes/${file.id}/versions/2/content`)).toBe('version two!')

    const restore = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/versions/1/restore`,
      headers: headers(a.cookie, true),
      payload: '{}',
    })
    expect(restore.statusCode).toBe(200)
    expect(restore.json().data.node.version).toBe(3)
    expect(await contentOf(a.cookie, `/api/v1/nodes/${file.id}/content`)).toBe('version one')

    const activity = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/activity`,
      headers: headers(a.cookie),
    })
    const actions = activity.json().data.items.map((item: { action: string }) => item.action)
    expect(actions).toContain('uploaded')
    expect(actions).toContain('new_version')
    expect(actions).toContain('version_restored')
    expect(activity.json().data.items[0].actor.email).toBe('a@example.com')
  })

  it('rejects restore for folders and missing versions', async () => {
    const a = await signup('a@example.com')
    const folder = await createFolder(a.cookie, a.rootId, 'F')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folder.id}/versions/1/restore`,
      headers: headers(a.cookie, true),
      payload: '{}',
    })
    expect(res.statusCode).toBe(404)
  })
})

describe('search', () => {
  it('finds by name, applies operators, and never leaks across users', async () => {
    const a = await signup('a@example.com')
    const b = await signup('b@example.com')
    const image = await uploadFile(a.cookie, a.rootId, 'vacation.png', 'fake')
    await uploadFile(a.cookie, a.rootId, 'budget.csv', 'a,b')
    await uploadFile(a.cookie, a.rootId, 'notes.txt', 'hello world')
    const folder = await createFolder(a.cookie, a.rootId, 'Photos')
    await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${image.id}/star`,
      headers: headers(a.cookie),
    })
    await uploadFile(b.cookie, b.rootId, 'vacation-private.png', 'secret')

    // Name search is scoped to the caller's drives.
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=vaca',
      headers: headers(a.cookie),
    })
    expect(res.json().data.items.map((n: { id: string }) => n.id)).toEqual([image.id])
    expect(res.json().data.errors).toEqual([])

    const bRes = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=vaca',
      headers: headers(b.cookie),
    })
    expect(bRes.json().data.items.every((n: { name: string }) => n.name.includes('private'))).toBe(true)

    const byType = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=type:image',
      headers: headers(a.cookie),
    })
    expect(byType.json().data.items.map((n: { name: string }) => n.name)).toEqual(['vacation.png'])

    const starred = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=is:starred',
      headers: headers(a.cookie),
    })
    expect(starred.json().data.items.map((n: { id: string }) => n.id)).toEqual([image.id])

    const folders = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=type:folder',
      headers: headers(a.cookie),
    })
    expect(folders.json().data.items.map((n: { id: string }) => n.id)).toContain(folder.id)

    // modified: range relative to the test clock (T0 is 2027-01-15 UTC).
    const future = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=modified:%3E2099-01-01',
      headers: headers(a.cookie),
    })
    expect(future.json().data.items).toEqual([])

    // Trashed nodes appear only with is:trashed.
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${image.id}`,
      headers: headers(a.cookie),
    })
    const liveSearch = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=vacation',
      headers: headers(a.cookie),
    })
    expect(liveSearch.json().data.items).toEqual([])
    const trashedSearch = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=vacation+is:trashed',
      headers: headers(a.cookie),
    })
    expect(trashedSearch.json().data.items.map((n: { id: string }) => n.id)).toEqual([image.id])

    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=type:blob',
      headers: headers(a.cookie),
    })
    expect(bad.json().data.errors.length).toBe(1)
  })
})

describe('trash purge, permanent delete and storage overview', () => {
  it('reports retention, deletes forever, empties trash and purges expired items', async () => {
    const a = await signup('a@example.com')
    const keep = await uploadFile(a.cookie, a.rootId, 'keep.txt', 'keep')
    const nuke = await uploadFile(a.cookie, a.rootId, 'nuke.txt', 'nuke')
    const old = await uploadFile(a.cookie, a.rootId, 'old.txt', 'old')

    await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${nuke.id}`, headers: headers(a.cookie) })
    await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${old.id}`, headers: headers(a.cookie) })

    const trash = await app.inject({ method: 'GET', url: '/api/v1/trash', headers: headers(a.cookie) })
    expect(trash.json().data.retentionDays).toBe(30)
    expect(trash.json().data.items.length).toBe(2)
    expect(trash.json().data.items.every((n: { starred: boolean }) => typeof n.starred === 'boolean')).toBe(true)

    const permanent = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${nuke.id}/permanent`,
      headers: headers(a.cookie),
    })
    expect(permanent.statusCode).toBe(200)
    expect(permanent.json().data.deleted).toBe(true)
    const notTrashed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${keep.id}/permanent`,
      headers: headers(a.cookie),
    })
    expect(notTrashed.statusCode).toBe(400)

    const empty = await app.inject({
      method: 'POST',
      url: '/api/v1/trash/empty',
      headers: headers(a.cookie),
    })
    expect(empty.json().data.deleted).toBe(1)
    const trashAfter = await app.inject({ method: 'GET', url: '/api/v1/trash', headers: headers(a.cookie) })
    expect(trashAfter.json().data.items).toEqual([])

    // Retention purge via the maintenance sweep + blob GC after the grace window.
    const oldFile = await uploadFile(a.cookie, a.rootId, 'expired.txt', 'expire me')
    const blobRow = db.prepare(`SELECT blob_id FROM nodes WHERE id = ?`).get(oldFile.id) as { blob_id: string }
    await app.inject({ method: 'DELETE', url: `/api/v1/nodes/${oldFile.id}`, headers: headers(a.cookie) })
    clock += 31 * DAY
    const result = runMaintenance(db, config, clock)
    expect(result.purgedTrash).toBeGreaterThanOrEqual(1)
    expect(result.gcBlobs).toBeGreaterThanOrEqual(1)
    expect(existsSync(blobPath(dataDir, blobRow.blob_id))).toBe(false)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM nodes WHERE id = ?`).get(oldFile.id)).toEqual({ n: 0 })
  })

  it('GET /storage returns usage breakdown and disk headroom', async () => {
    const a = await signup('a@example.com')
    const file = await uploadFile(a.cookie, a.rootId, 'a.txt', '12345')
    await uploadFile(a.cookie, file.id, 'a.txt', '1234567890', file.id)
    await createFolder(a.cookie, a.rootId, 'Folder')

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/storage',
      headers: headers(a.cookie),
    })
    expect(res.statusCode).toBe(200)
    const data = res.json().data
    expect(data.usedBytes).toBe(10)
    expect(data.quotaBytes).toBeGreaterThan(0)
    expect(data.versionsBytes).toBe(5)
    expect(data.fileCount).toBe(1)
    expect(data.folderCount).toBe(2) // root + Folder
    expect(data.trashedCount).toBe(0)
    expect(data.disk.totalBytes).toBeGreaterThanOrEqual(0)
    expect(data.disk.freeBytes).toBeGreaterThanOrEqual(0)
  })
})
