import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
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
const AGENT_TOKEN = 'm7-agent-test-token'

let db: Db
let app: FastifyInstance
let dataDir: string
let mediaDir: string
let clock = T0
let config: ApiConfig
let agentServer: Server | null = null

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m7-test-'))
  mediaDir = mkdtempSync(join(tmpdir(), 'drivex-m7-media-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = loadConfig({
    DRIVEX_DATA_DIR: dataDir,
    DRIVEX_PUBLIC_URL: ORIGIN,
    DRIVEX_ALLOW_SIGNUP: 'true',
  })
  app = buildApp({ config, db, now: () => clock, logger: false })
})

afterEach(async () => {
  if (agentServer) {
    await new Promise<void>((resolve) => agentServer!.close(() => resolve()))
    agentServer = null
    delete process.env.DRIVEX_AGENT_TOKEN
  }
  if (app) await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(mediaDir, { recursive: true, force: true })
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

async function signup(email: string, displayName?: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, ...(displayName ? { displayName } : {}) },
  })
  expect(res.statusCode).toBe(201)
  const data = res.json().data
  return {
    cookie: cookieFrom(res),
    email,
    userId: data.user.id as string,
    rootId: data.drives[0].rootNodeId as string,
    meDrives: data.drives as Array<{ id: string; name: string; kind: string; role: string; rootNodeId: string }>,
  }
}

const cookieHeaders = (cookie: string) => ({ cookie: `dx_session=${cookie}`, origin: ORIGIN })

async function basic(cookie: string) {
  const tokenRes = await app.inject({
    method: 'POST',
    url: '/api/v1/tokens',
    headers: cookieHeaders(cookie),
    payload: { name: 'webdav-test', scopes: ['webdav'] },
  })
  expect(tokenRes.statusCode).toBe(201)
  return tokenRes.json().data.token as string
}

describe('mounted volumes (local)', () => {
  it('adds a read-only volume, scans, browses, searches, serves Range, and enforces read-only', async () => {
    mkdirSync(join(mediaDir, 'docs'))
    writeFileSync(join(mediaDir, 'docs', 'hello.txt'), 'hello mount')
    writeFileSync(join(mediaDir, 'docs', 'secret-mount.txt'), 'needle in the haystack')
    writeFileSync(join(mediaDir, 'top.txt'), 'top level')

    const admin = await signup('admin@example.com', 'Admin')
    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/volumes',
      headers: cookieHeaders(admin.cookie),
      payload: { name: 'Docs', driver: 'local', root: '/definitely/not/here' },
    })
    expect(denied.statusCode).toBe(400)

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/volumes',
      headers: cookieHeaders(admin.cookie),
      payload: { name: 'Docs', driveName: 'Media', driver: 'local', root: mediaDir },
    })
    expect(created.statusCode).toBe(201)
    const volume = created.json().data.volume
    expect(volume).toMatchObject({
      name: 'Docs',
      driver: 'local',
      readOnly: true,
      status: 'online',
      driveName: 'Media',
      rootPath: mediaDir,
    })
    expect(volume.rootNodeId).toBeTruthy()
    expect(volume.lastScanAt).toBeTruthy()

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: cookieHeaders(admin.cookie) })
    const mountDrive = me.json().data.drives.find((drive: { id: string }) => drive.id === volume.driveId)
    expect(mountDrive).toMatchObject({ kind: 'mount', name: 'Media', role: 'organizer', rootNodeId: volume.rootNodeId })

    const children = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${volume.rootNodeId}/children`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(children.statusCode).toBe(200)
    const names = children.json().data.children.map((child: { name: string }) => child.name)
    expect(names).toEqual(['docs', 'top.txt'])
    expect(children.json().data.children.every((child: { readOnly: boolean }) => child.readOnly)).toBe(true)
    const docsFolder = children.json().data.children.find((child: { name: string }) => child.name === 'docs')
    const docsChildren = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docsFolder.id}/children`,
      headers: cookieHeaders(admin.cookie),
    })
    const hello = docsChildren.json().data.children.find((child: { name: string }) => child.name === 'hello.txt')
    expect(hello).toMatchObject({ kind: 'file', sizeBytes: 11, mime: 'text/plain', readOnly: true })

    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${hello.id}/content`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(content.statusCode).toBe(200)
    expect(content.body).toBe('hello mount')
    const range = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${hello.id}/content`,
      headers: { ...cookieHeaders(admin.cookie), range: 'bytes=0-4' },
    })
    expect(range.statusCode).toBe(206)
    expect(range.body).toBe('hello')
    expect(range.headers['content-range']).toBe('bytes 0-4/11')

    const search = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=secret-mount',
      headers: cookieHeaders(admin.cookie),
    })
    expect(search.statusCode).toBe(200)
    expect(search.json().data.items.some((item: { name: string }) => item.name === 'secret-mount.txt')).toBe(true)

    // Read-only: REST writes, uploads, templates and WebDAV mutation are rejected.
    const mkdir = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: cookieHeaders(admin.cookie),
      payload: { parentId: volume.rootNodeId, kind: 'folder', name: 'nope' },
    })
    expect(mkdir.statusCode).toBe(403)
    expect(mkdir.json().error.code).toBe('read_only')
    const rename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/nodes/${hello.id}`,
      headers: cookieHeaders(admin.cookie),
      payload: { name: 'changed.txt' },
    })
    expect(rename.statusCode).toBe(403)
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${hello.id}`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(del.statusCode).toBe(403)
    const upload = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: cookieHeaders(admin.cookie),
      payload: { parentId: volume.rootNodeId, name: 'new.txt', sizeBytes: 1 },
    })
    expect(upload.statusCode).toBe(403)
    const template = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: cookieHeaders(admin.cookie),
      payload: { parentId: volume.rootNodeId, kind: 'doc' },
    })
    expect(template.statusCode).toBe(403)

    const token = await basic(admin.cookie)
    const auth = `Basic ${Buffer.from(`${admin.email}:${token}`).toString('base64')}`
    const davPut = await app.inject({
      method: 'PUT',
      url: '/dav/Media/new.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('nope'),
    })
    expect(davPut.statusCode).toBe(403)
    const davDelete = await app.inject({
      method: 'DELETE',
      url: '/dav/Media/top.txt',
      headers: { authorization: auth },
    })
    expect(davDelete.statusCode).toBe(403)

    // Rescan detects new/missing files and revives returned files while keeping node ids.
    writeFileSync(join(mediaDir, 'docs', 'extra.txt'), 'extra')
    const scan1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/volumes/${volume.id}/scan`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(scan1.statusCode).toBe(200)
    expect(scan1.json().data.created).toBe(1)
    unlinkSync(join(mediaDir, 'docs', 'extra.txt'))
    const scan2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/volumes/${volume.id}/scan`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(scan2.json().data.missing).toBe(1)
    const afterMissing = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docsFolder.id}/children`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(afterMissing.json().data.children.map((c: { name: string }) => c.name)).toEqual(['hello.txt', 'secret-mount.txt'])
    writeFileSync(join(mediaDir, 'docs', 'extra.txt'), 'extra again')
    const scan3 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/volumes/${volume.id}/scan`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(scan3.json().data.updated).toBeGreaterThanOrEqual(1)
    const revived = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docsFolder.id}/children`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(revived.json().data.children.some((c: { name: string }) => c.name === 'extra.txt')).toBe(true)

    // Grant a mounted folder to another account (viewer): browse/search/preview works, writes do not.
    const bob = await signup('bob@example.com', 'Bob')
    const grant = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${docsFolder.id}/grants`,
      headers: cookieHeaders(admin.cookie),
      payload: { email: bob.email, role: 'viewer' },
    })
    expect(grant.statusCode).toBe(201)
    const bobShared = await app.inject({
      method: 'GET',
      url: '/api/v1/shared-with-me',
      headers: cookieHeaders(bob.cookie),
    })
    expect(bobShared.json().data.items.some((item: { id: string }) => item.id === docsFolder.id)).toBe(true)
    const bobChildren = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docsFolder.id}/children`,
      headers: cookieHeaders(bob.cookie),
    })
    expect(bobChildren.statusCode).toBe(200)
    const bobHello = bobChildren.json().data.children.find((c: { name: string }) => c.name === 'hello.txt')
    const bobContent = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${bobHello.id}/content`,
      headers: cookieHeaders(bob.cookie),
    })
    expect(bobContent.body).toBe('hello mount')
    const bobSearch = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=secret-mount',
      headers: cookieHeaders(bob.cookie),
    })
    const bobSearchItems = bobSearch.json().data.items as Array<{ id: string; name: string }>
    expect(bobSearchItems.some((item) => item.name === 'secret-mount.txt')).toBe(true)
    const bobWrite = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: cookieHeaders(bob.cookie),
      payload: { parentId: docsFolder.id, kind: 'folder', name: 'bob-folder' },
    })
    expect(bobWrite.statusCode).toBe(403)

    const nonAdmin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/volumes',
      headers: cookieHeaders(bob.cookie),
      payload: { name: 'Nope', driver: 'local', root: mediaDir },
    })
    expect(nonAdmin.statusCode).toBe(403)

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/volumes/${volume.id}`,
      headers: cookieHeaders(admin.cookie),
    })
    expect(removed.statusCode).toBe(200)
  })
})

describe('drivex-agent volume', () => {
  it('serves a directory from an agent HTTP host and indexes it read-only', async () => {
    const agentRoot = mkdtempSync(join(tmpdir(), 'drivex-m7-agent-'))
    try {
      writeFileSync(join(agentRoot, 'agent.txt'), 'served by the agent')
      mkdirSync(join(agentRoot, 'nested'))
      writeFileSync(join(agentRoot, 'nested', 'deep.txt'), 'deep agent file')

      const started = await startFakeAgent(agentRoot, AGENT_TOKEN)
      agentServer = started.server
      const port = started.port
      process.env.DRIVEX_AGENT_TOKEN = AGENT_TOKEN

      const admin = await signup('agent-admin@example.com', 'Agent Admin')
      const created = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/volumes',
        headers: cookieHeaders(admin.cookie),
        payload: { name: 'Agent Files', driveName: 'Remote', driver: 'agent', url: `http://127.0.0.1:${port}` },
      })
      expect(created.statusCode).toBe(201)
      const volume = created.json().data.volume
      expect(volume).toMatchObject({ driver: 'agent', status: 'online', url: `http://127.0.0.1:${port}` })

      const rootChildren = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${volume.rootNodeId}/children`,
        headers: cookieHeaders(admin.cookie),
      })
      expect(rootChildren.json().data.children.map((c: { name: string }) => c.name)).toEqual(['nested', 'agent.txt'])
      const file = rootChildren.json().data.children.find((c: { name: string }) => c.name === 'agent.txt')
      const content = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}/content`,
        headers: cookieHeaders(admin.cookie),
      })
      expect(content.statusCode).toBe(200)
      expect(content.body).toBe('served by the agent')
      const range = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${file.id}/content`,
        headers: { ...cookieHeaders(admin.cookie), range: 'bytes=0-5' },
      })
      expect(range.statusCode).toBe(206)
      expect(range.body).toBe('served')

      writeFileSync(join(agentRoot, 'later.txt'), 'new on remote')
      const rescan = await app.inject({
        method: 'POST',
        url: `/api/v1/admin/volumes/${volume.id}/scan`,
        headers: cookieHeaders(admin.cookie),
      })
      expect(rescan.statusCode).toBe(200)
      expect(rescan.json().data.created).toBe(1)

      const write = await app.inject({
        method: 'POST',
        url: '/api/v1/nodes',
        headers: cookieHeaders(admin.cookie),
        payload: { parentId: volume.rootNodeId, kind: 'folder', name: 'nope' },
      })
      expect(write.statusCode).toBe(403)
    } finally {
      rmSync(agentRoot, { recursive: true, force: true })
    }
  })
})


function startFakeAgent(root: string, token: string): Promise<{ server: Server; port: number }> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://agent.local')
    const send = (status: number, payload: unknown) => {
      const body = Buffer.from(JSON.stringify(payload))
      res.writeHead(status, { 'content-type': 'application/json', 'content-length': body.length })
      res.end(body)
    }
    if (req.headers.authorization !== `Bearer ${token}`) {
      send(401, { ok: false, error: { code: 'auth_required', message: 'Authentication required.' } })
      return
    }
    const rel = url.searchParams.get('path') ?? ''
    const full = join(root, ...rel.split('/').filter(Boolean))
    try {
      if (url.pathname === '/v1/statfs') {
        const fs = statfsSync(root)
        send(200, { ok: true, data: { totalBytes: Number(fs.bsize) * Number(fs.blocks), freeBytes: Number(fs.bsize) * Number(fs.bavail) } })
        return
      }
      if (url.pathname === '/v1/readdir') {
        const entries = readdirSync(full, { withFileTypes: true })
          .filter((e) => !e.isSymbolicLink() && (e.isDirectory() || e.isFile()))
          .map((e) => {
            const info = statSync(join(full, e.name))
            return { name: e.name, kind: info.isDirectory() ? 'folder' : 'file', sizeBytes: info.isDirectory() ? 0 : info.size, modifiedAt: Math.floor(info.mtimeMs) }
          })
        send(200, { ok: true, data: { entries } })
        return
      }
      if (url.pathname === '/v1/stat') {
        const info = statSync(full)
        send(200, { ok: true, data: { kind: info.isDirectory() ? 'folder' : 'file', sizeBytes: info.isDirectory() ? 0 : info.size, modifiedAt: Math.floor(info.mtimeMs) } })
        return
      }
      if (url.pathname === '/v1/content') {
        const info = statSync(full)
        const size = info.size
        const header = req.headers.range
        const match = header ? /^bytes=(\d+)-(\d+)$/.exec(header) : null
        const start = match ? Number(match[1]) : 0
        const end = match ? Math.min(Number(match[2]), size - 1) : size - 1
        res.writeHead(match ? 206 : 200, {
          'content-type': 'application/octet-stream',
          'content-length': end - start + 1,
          ...(match ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
        })
        res.end(readFileSync(full).subarray(start, end + 1))
        return
      }
      send(404, { ok: false, error: { code: 'not_found', message: 'Not found.' } })
    } catch {
      send(404, { ok: false, error: { code: 'not_found', message: 'Not found.' } })
    }
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve({ server, port: typeof address === 'object' && address ? address.port : 0 })
    })
  })
}

describe('shared drives', () => {
  it('creates a shared drive, manages members/roles and supports drive-level trash', async () => {
    const alice = await signup('alice@example.com', 'Alice')
    const bob = await signup('bob@example.com', 'Bob')

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/drives',
      headers: cookieHeaders(alice.cookie),
      payload: { name: 'Team' },
    })
    expect(created.statusCode).toBe(201)
    const drive = created.json().data.drive
    expect(drive).toMatchObject({ kind: 'shared', name: 'Team', role: 'organizer' })

    const add = await app.inject({
      method: 'POST',
      url: `/api/v1/drives/${drive.id}/members`,
      headers: cookieHeaders(alice.cookie),
      payload: { email: bob.email, role: 'editor' },
    })
    expect(add.statusCode).toBe(201)
    expect(add.json().data.member).toMatchObject({ email: bob.email, role: 'editor' })

    const bobDrives = await app.inject({ method: 'GET', url: '/api/v1/drives', headers: cookieHeaders(bob.cookie) })
    expect(bobDrives.json().data.drives.some((d: { id: string; role: string }) => d.id === drive.id && d.role === 'editor')).toBe(true)

    const folder = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: cookieHeaders(bob.cookie),
      payload: { parentId: drive.rootNodeId, kind: 'folder', name: 'Projects' },
    })
    expect(folder.statusCode).toBe(201)
    const folderId = folder.json().data.node.id
    const template = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: cookieHeaders(alice.cookie),
      payload: { parentId: folderId, kind: 'doc', name: 'Plan' },
    })
    expect(template.statusCode).toBe(201)
    const docId = template.json().data.node.id
    const trashed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/nodes/${docId}`,
      headers: cookieHeaders(bob.cookie),
    })
    expect(trashed.statusCode).toBe(200)

    const trash = await app.inject({
      method: 'GET',
      url: `/api/v1/drives/${drive.id}/trash`,
      headers: cookieHeaders(alice.cookie),
    })
    expect(trash.statusCode).toBe(200)
    expect(trash.json().data.items.some((item: { id: string }) => item.id === docId)).toBe(true)

    const bobEmpty = await app.inject({
      method: 'POST',
      url: `/api/v1/drives/${drive.id}/trash/empty`,
      headers: cookieHeaders(bob.cookie),
    })
    expect(bobEmpty.statusCode).toBe(403)
    const aliceEmpty = await app.inject({
      method: 'POST',
      url: `/api/v1/drives/${drive.id}/trash/empty`,
      headers: cookieHeaders(alice.cookie),
    })
    expect(aliceEmpty.statusCode).toBe(200)
    expect(aliceEmpty.json().data.deleted).toBe(1)

    const members = await app.inject({
      method: 'GET',
      url: `/api/v1/drives/${drive.id}/members`,
      headers: cookieHeaders(alice.cookie),
    })
    expect(members.json().data.members.map((m: { email: string }) => m.email).sort()).toEqual([
      'alice@example.com',
      'bob@example.com',
    ])
    const promote = await app.inject({
      method: 'PATCH',
      url: `/api/v1/drives/${drive.id}/members/${bob.userId}`,
      headers: cookieHeaders(alice.cookie),
      payload: { role: 'viewer' },
    })
    expect(promote.statusCode).toBe(200)
    expect(promote.json().data.member.role).toBe('viewer')
    const remove = await app.inject({
      method: 'DELETE',
      url: `/api/v1/drives/${drive.id}/members/${bob.userId}`,
      headers: cookieHeaders(alice.cookie),
    })
    expect(remove.statusCode).toBe(200)
    const bobAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${drive.rootNodeId}/children`,
      headers: cookieHeaders(bob.cookie),
    })
    expect(bobAfter.statusCode).toBe(404)

    const rename = await app.inject({
      method: 'PATCH',
      url: `/api/v1/drives/${drive.id}`,
      headers: cookieHeaders(alice.cookie),
      payload: { name: 'Team Renamed' },
    })
    expect(rename.statusCode).toBe(200)
    expect(rename.json().data.drive.name).toBe('Team Renamed')
    const delDrive = await app.inject({
      method: 'DELETE',
      url: `/api/v1/drives/${drive.id}`,
      headers: cookieHeaders(alice.cookie),
    })
    expect(delDrive.statusCode).toBe(200)
  })
})
