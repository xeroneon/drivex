import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MANAGED_VOLUME_ID, bootstrap, openDatabase, type Db } from '@drivex/db'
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
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m6-test-'))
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
  }
}

const fromCookie = (cookie: string) => ({ cookie: `dx_session=${cookie}`, origin: ORIGIN })

async function createToken(cookie: string, name: string, scopes: string[]) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/tokens',
    headers: { cookie: `dx_session=${cookie}`, origin: ORIGIN },
    payload: { name, scopes },
  })
  return res
}

const basic = (email: string, token: string) => `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`

describe('app passwords / API tokens', () => {
  it('creates a token once, lists metadata only, enforces scopes and revokes', async () => {
    const alice = await signup('alice@example.com', 'Alice')
    const created = await createToken(alice.cookie, 'rclone', ['webdav'])
    expect(created.statusCode).toBe(201)
    const body = created.json().data
    expect(body.token).toMatch(/^dx_/)
    expect(body.apiToken).toMatchObject({ name: 'rclone', scopes: ['webdav'], lastUsedAt: null })
    expect(JSON.stringify(body.apiToken)).not.toContain(body.token)

    const stored = db.prepare(`SELECT token_hash FROM api_tokens WHERE id = ?`).get(body.apiToken.id) as {
      token_hash: string
    }
    expect(stored.token_hash).not.toBe(body.token)
    expect(stored.token_hash).toHaveLength(64)

    const list = await app.inject({ method: 'GET', url: '/api/v1/tokens', headers: fromCookie(alice.cookie) })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.tokens).toHaveLength(1)
    expect(list.body).not.toContain(body.token)
    expect(list.body).not.toContain(stored.token_hash)

    // A WebDAV-only token cannot call the REST API.
    const scopeDenied = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${body.token}` },
    })
    expect(scopeDenied.statusCode).toBe(403)

    // An API token works as Bearer and is marked used; it cannot manage tokens or sign out.
    const apiCreated = await createToken(alice.cookie, 'script', ['api'])
    expect(apiCreated.statusCode).toBe(201)
    const apiToken = apiCreated.json().data.token
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${apiToken}` },
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().data.user.email).toBe('alice@example.com')
    clock += 1000
    const meNodes = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${alice.rootId}/children`,
      headers: { authorization: `Bearer ${apiToken}` },
    })
    expect(meNodes.statusCode).toBe(200)

    const after = await app.inject({ method: 'GET', url: '/api/v1/tokens', headers: fromCookie(alice.cookie) })
    const scriptRow = after.json().data.tokens.find((t: { name: string }) => t.name === 'script')
    expect(scriptRow.lastUsedAt).toBe(new Date(T0 + 1000).toISOString())

    const mint = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { authorization: `Bearer ${apiToken}` },
      payload: { name: 'escalate', scopes: ['api'] },
    })
    expect(mint.statusCode).toBe(403)
    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${apiToken}` },
    })
    expect(logout.statusCode).toBe(403)
    const sessions = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/sessions',
      headers: { authorization: `Bearer ${apiToken}` },
    })
    expect(sessions.statusCode).toBe(403)

    // Revoke the WebDAV token and make sure Basic auth stops working immediately.
    const revoked = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${body.apiToken.id}`,
      headers: fromCookie(alice.cookie),
    })
    expect(revoked.statusCode).toBe(200)
    expect(revoked.json().data).toEqual({ id: body.apiToken.id, revoked: true })
    const afterRevoke = await app.inject({
      method: 'PROPFIND',
      url: '/dav/',
      headers: { authorization: basic(alice.email, body.token), depth: '0' },
    })
    expect(afterRevoke.statusCode).toBe(401)
    expect(afterRevoke.headers['www-authenticate']).toContain('Basic')
    const again = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${body.apiToken.id}`,
      headers: fromCookie(alice.cookie),
    })
    expect(again.statusCode).toBe(404)
  })

  it('defaults scopes to webdav + api and validates input', async () => {
    const alice = await signup('alice2@example.com')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: fromCookie(alice.cookie),
      payload: { name: 'both' },
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().data.apiToken.scopes.sort()).toEqual(['api', 'webdav'])
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: fromCookie(alice.cookie),
      payload: { name: '', scopes: [] },
    })
    expect(bad.statusCode).toBe(400)
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/tokens' })
    expect(unauth.statusCode).toBe(401)
  })

  it('serves OpenAPI JSON and HTML docs', async () => {
    const json = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' })
    expect(json.statusCode).toBe(200)
    const spec = json.json()
    expect(spec.openapi).toBe('3.0.3')
    expect(spec.paths['/api/v1/tokens']).toBeTruthy()
    expect(spec.paths['/api/v1/nodes/{id}/content']).toBeTruthy()
    expect(spec.components.securitySchemes.apiToken).toBeTruthy()
    const html = await app.inject({ method: 'GET', url: '/api/v1/docs' })
    expect(html.statusCode).toBe(200)
    expect(html.headers['content-type']).toContain('text/html')
    expect(html.body).toContain('DriveX API')
    expect(html.body).toContain('/api/v1/tokens')
  })
})

describe('WebDAV gateway', () => {
  async function setupDav() {
    const alice = await signup('dav@example.com', 'DAV Alice')
    const created = await createToken(alice.cookie, 'Finder', ['webdav'])
    expect(created.statusCode).toBe(201)
    const token = created.json().data.token as string
    const auth = basic(alice.email, token)
    return { alice, token, auth }
  }

  it('OPTIONS is open; actions require Basic app-password auth', async () => {
    const opt = await app.inject({ method: 'OPTIONS', url: '/dav' })
    expect(opt.statusCode).toBe(200)
    expect(opt.headers.dav).toContain('1')
    expect(opt.headers.allow).toContain('PROPFIND')
    expect(opt.headers.allow).toContain('MKCOL')
    const noAuth = await app.inject({ method: 'PROPFIND', url: '/dav/' })
    expect(noAuth.statusCode).toBe(401)
    expect(noAuth.headers['www-authenticate']).toContain('Basic')
    const { alice } = await setupDav()
    const wrongPass = await app.inject({
      method: 'PROPFIND',
      url: '/dav/',
      headers: { authorization: basic(alice.email, 'dx_wrong'), depth: '0' },
    })
    expect(wrongPass.statusCode).toBe(401)
  })

  it('PROPFIND root and drive listing', async () => {
    const { auth } = await setupDav()
    const root = await app.inject({ method: 'PROPFIND', url: '/dav/', headers: { authorization: auth, depth: '1' } })
    expect(root.statusCode).toBe(207)
    expect(root.headers['content-type']).toContain('application/xml')
    expect(root.body).toContain('<D:multistatus')
    expect(root.body).toContain('<D:href>/dav/</D:href>')
    expect(root.body).toContain('<D:href>/dav/My%20Drive/</D:href>')

    const drive = await app.inject({
      method: 'PROPFIND',
      url: '/dav/My%20Drive/',
      headers: { authorization: auth, depth: '1' },
    })
    expect(drive.statusCode).toBe(207)
    expect(drive.body).toContain('<D:displayname>My Drive</D:displayname>')
    expect(drive.body).toContain('<D:resourcetype><D:collection/></D:resourcetype>')
    const missing = await app.inject({ method: 'PROPFIND', url: '/dav/Nope/', headers: { authorization: auth } })
    expect(missing.statusCode).toBe(404)
  })

  it('MKCOL, PUT (new + version), GET/HEAD Range, PROPFIND properties', async () => {
    const { alice, auth } = await setupDav()
    const mkcol = await app.inject({
      method: 'MKCOL',
      url: '/dav/My%20Drive/notes',
      headers: { authorization: auth },
    })
    expect(mkcol.statusCode).toBe(201)
    const dup = await app.inject({ method: 'MKCOL', url: '/dav/My%20Drive/notes', headers: { authorization: auth } })
    expect(dup.statusCode).toBe(405)

    const put1 = await app.inject({
      method: 'PUT',
      url: '/dav/My%20Drive/notes/hello.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('hello world'),
    })
    expect(put1.statusCode).toBe(201)
    expect(put1.headers.etag).toBeTruthy()

    const put2 = await app.inject({
      method: 'PUT',
      url: '/dav/My%20Drive/notes/hello.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('hello v2'),
    })
    expect(put2.statusCode).toBe(204)
    expect(put2.headers.etag).not.toBe(put1.headers.etag)

    const get = await app.inject({ method: 'GET', url: '/dav/My%20Drive/notes/hello.txt', headers: { authorization: auth } })
    expect(get.statusCode).toBe(200)
    expect(get.body).toBe('hello v2')
    expect(get.headers['accept-ranges']).toBe('bytes')

    const head = await app.inject({ method: 'HEAD', url: '/dav/My%20Drive/notes/hello.txt', headers: { authorization: auth } })
    expect(head.statusCode).toBe(200)
    expect(head.headers['content-length']).toBe('8')
    expect(head.body).toBe('')

    const range = await app.inject({
      method: 'GET',
      url: '/dav/My%20Drive/notes/hello.txt',
      headers: { authorization: auth, range: 'bytes=0-4' },
    })
    expect(range.statusCode).toBe(206)
    expect(range.body).toBe('hello')
    expect(range.headers['content-range']).toBe('bytes 0-4/8')

    const propfind = await app.inject({
      method: 'PROPFIND',
      url: '/dav/My%20Drive/notes/',
      headers: { authorization: auth, depth: '1' },
    })
    expect(propfind.statusCode).toBe(207)
    expect(propfind.body).toContain('/dav/My%20Drive/notes/hello.txt')
    expect(propfind.body).toContain('<D:getcontentlength>8</D:getcontentlength>')
    expect(propfind.body).toContain('<D:getcontenttype>text/plain')
    expect(propfind.body).toContain('<D:getetag>')

    // Versioning went through the normal API path.
    const cookieHeaders = fromCookie(alice.cookie)
    const rootChildren = await app.inject({ method: 'GET', url: `/api/v1/nodes/${alice.rootId}/children`, headers: cookieHeaders })
    const notes = rootChildren.json().data.children.find((c: { name: string }) => c.name === 'notes')
    const notesChildren = await app.inject({ method: 'GET', url: `/api/v1/nodes/${notes.id}/children`, headers: cookieHeaders })
    const hello = notesChildren.json().data.children.find((c: { name: string }) => c.name === 'hello.txt')
    expect(hello.version).toBe(2)
    expect(hello.sizeBytes).toBe(8)
    const versions = await app.inject({ method: 'GET', url: `/api/v1/nodes/${hello.id}/versions`, headers: cookieHeaders })
    expect(versions.json().data.versions).toHaveLength(2)
    expect(versions.json().data.versions[0].note).toBe('WebDAV upload')
    const content = await app.inject({ method: 'GET', url: `/api/v1/nodes/${hello.id}/content`, headers: cookieHeaders })
    expect(content.body).toBe('hello v2')
  })

  it('MOVE, COPY, overwrite rules, DELETE → trash, LOCK/UNLOCK', async () => {
    const { alice, auth } = await setupDav()
    await app.inject({ method: 'MKCOL', url: '/dav/My%20Drive/proj', headers: { authorization: auth } })
    await app.inject({
      method: 'PUT',
      url: '/dav/My%20Drive/proj/a.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('alpha'),
    })
    await app.inject({
      method: 'PUT',
      url: '/dav/My%20Drive/proj/b.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('beta'),
    })

    const move = await app.inject({
      method: 'MOVE',
      url: '/dav/My%20Drive/proj/a.txt',
      headers: {
        authorization: auth,
        destination: `${ORIGIN}/dav/My%20Drive/proj/renamed.txt`,
        overwrite: 'T',
      },
    })
    expect(move.statusCode).toBe(201)
    expect((await app.inject({ method: 'GET', url: '/dav/My%20Drive/proj/a.txt', headers: { authorization: auth } })).statusCode).toBe(404)
    const renamed = await app.inject({ method: 'GET', url: '/dav/My%20Drive/proj/renamed.txt', headers: { authorization: auth } })
    expect(renamed.statusCode).toBe(200)
    expect(renamed.body).toBe('alpha')

    const copy = await app.inject({
      method: 'COPY',
      url: '/dav/My%20Drive/proj/renamed.txt',
      headers: {
        authorization: auth,
        destination: '/dav/My%20Drive/proj/copy.txt',
        overwrite: 'F',
      },
    })
    expect(copy.statusCode).toBe(201)
    const copied = await app.inject({ method: 'GET', url: '/dav/My%20Drive/proj/copy.txt', headers: { authorization: auth } })
    expect(copied.body).toBe('alpha')

    const copyNoOverwrite = await app.inject({
      method: 'COPY',
      url: '/dav/My%20Drive/proj/renamed.txt',
      headers: {
        authorization: auth,
        destination: '/dav/My%20Drive/proj/copy.txt',
        overwrite: 'F',
      },
    })
    expect(copyNoOverwrite.statusCode).toBe(412)

    const copyOverwrite = await app.inject({
      method: 'COPY',
      url: '/dav/My%20Drive/proj/renamed.txt',
      headers: {
        authorization: auth,
        destination: '/dav/My%20Drive/proj/copy.txt',
        overwrite: 'T',
      },
    })
    expect(copyOverwrite.statusCode).toBe(201)

    const del = await app.inject({ method: 'DELETE', url: '/dav/My%20Drive/proj/copy.txt', headers: { authorization: auth } })
    expect(del.statusCode).toBe(204)
    expect((await app.inject({ method: 'GET', url: '/dav/My%20Drive/proj/copy.txt', headers: { authorization: auth } })).statusCode).toBe(404)
    const trash = await app.inject({ method: 'GET', url: '/api/v1/trash', headers: fromCookie(alice.cookie) })
    expect(trash.json().data.items.some((item: { name: string }) => item.name === 'copy.txt')).toBe(true)

    const lock = await app.inject({ method: 'LOCK', url: '/dav/My%20Drive/proj/b.txt', headers: { authorization: auth } })
    expect(lock.statusCode).toBe(200)
    expect(lock.headers['lock-token']).toContain('opaquelocktoken:')
    expect(lock.body).toContain('lockdiscovery')
    const unlock = await app.inject({
      method: 'UNLOCK',
      url: '/dav/My%20Drive/proj/b.txt',
      headers: { authorization: auth, 'lock-token': lock.headers['lock-token'] as string },
    })
    expect(unlock.statusCode).toBe(204)

    const traversal = await app.inject({
      method: 'GET',
      url: '/dav/My%20Drive/..%2Fetc/passwd',
      headers: { authorization: auth },
    })
    expect(traversal.statusCode).toBe(400)
  })

  it('respects roles on shared drives (viewer can read, cannot write)', async () => {
    const { alice, auth } = await setupDav()
    const bob = await signup('bob@example.com', 'Bob')
    const sharedDriveId = 'drv_sharedm6'
    const rootNodeId = 'nd_sharedm6root'
    db.prepare(
      `INSERT INTO drives (id, kind, name, owner_id, volume_id, root_path, created_at) VALUES (?, 'shared', ?, ?, ?, '', ?)`,
    ).run(sharedDriveId, 'Team', alice.userId, MANAGED_VOLUME_ID, T0)
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, version, owner_id, created_by, modified_by, created_at, modified_at)
       VALUES (?, ?, NULL, 'folder', 'Team', ?, 1, ?, ?, ?, ?, ?)`,
    ).run(rootNodeId, sharedDriveId, MANAGED_VOLUME_ID, alice.userId, alice.userId, alice.userId, T0, T0)
    db.prepare(`INSERT INTO drive_members (drive_id, user_id, role, added_at) VALUES (?, ?, 'organizer', ?)`).run(
      sharedDriveId,
      alice.userId,
      T0,
    )
    db.prepare(`INSERT INTO drive_members (drive_id, user_id, role, added_at) VALUES (?, ?, 'viewer', ?)`).run(
      sharedDriveId,
      bob.userId,
      T0,
    )
    await app.inject({
      method: 'PUT',
      url: '/dav/Team/readme.txt',
      headers: { authorization: auth, 'content-type': 'text/plain' },
      payload: Buffer.from('team notes'),
    })
    const aliceListing = await app.inject({ method: 'PROPFIND', url: '/dav/Team/', headers: { authorization: auth, depth: '0' } })
    expect(aliceListing.statusCode).toBe(207)

    const bobToken = await createToken(bob.cookie, 'Finder', ['webdav'])
    const bobAuth = basic(bob.email, bobToken.json().data.token)
    const bobRead = await app.inject({ method: 'GET', url: '/dav/Team/readme.txt', headers: { authorization: bobAuth } })
    expect(bobRead.statusCode).toBe(200)
    expect(bobRead.body).toBe('team notes')
    const bobWrite = await app.inject({
      method: 'PUT',
      url: '/dav/Team/readme.txt',
      headers: { authorization: bobAuth, 'content-type': 'text/plain' },
      payload: Buffer.from('hacked'),
    })
    expect(bobWrite.statusCode).toBe(403)
    const bobMkcol = await app.inject({ method: 'MKCOL', url: '/dav/Team/newfolder', headers: { authorization: bobAuth } })
    expect(bobMkcol.statusCode).toBe(403)
    const bobDelete = await app.inject({ method: 'DELETE', url: '/dav/Team/readme.txt', headers: { authorization: bobAuth } })
    expect(bobDelete.statusCode).toBe(403)
  })
})
