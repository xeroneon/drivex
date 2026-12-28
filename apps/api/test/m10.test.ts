import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { restoreBackupArchive } from '../src/archive.ts'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'
import type { MailMessage, Mailer } from '../src/mail.ts'
import { ensureDataDirs } from '../src/storage/blobs.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'
const NEW_PASSWORD = 'another correct battery staple'

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let sentMail: MailMessage[]
let mailer: Mailer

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

function setup(options: { config?: Partial<ApiConfig>; mailer?: Mailer | null; allowSignup?: boolean } = {}) {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m10-test-'))
  ensureDataDirs(dataDir)
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  sentMail = []
  mailer = {
    send: async (message) => {
      sentMail.push(message)
      return true
    },
  }
  const base = makeConfig({
    allowSignup: options.allowSignup ?? true,
    ...(options.config ?? {}),
  })
  app = buildApp({
    config: base,
    db,
    now: () => clock,
    logger: false,
    mailer: options.mailer === undefined ? mailer : options.mailer,
  })
}

beforeEach(() => setup())

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') throw new Error('missing set-cookie')
  const match = /dx_session=([^;]+)/.exec(value)
  if (!match?.[1]) throw new Error('missing session cookie')
  return match[1]
}

function headers(cookie: string): Record<string, string> {
  return { cookie: `dx_session=${cookie}`, origin: ORIGIN }
}

function jsonHeaders(cookie: string): Record<string, string> {
  return { ...headers(cookie), 'content-type': 'application/json' }
}

type Account = { cookie: string; rootId: string; userId: string; email: string; token?: string }

async function signup(email: string): Promise<Account> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD },
  })
  expect(res.statusCode).toBe(201)
  const data = res.json().data
  return {
    cookie: cookieFrom(res),
    rootId: data.drives[0].rootNodeId,
    userId: data.user.id,
    email,
  }
}

async function loginDevice(email: string, password = PASSWORD): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password, client: 'device', deviceName: 'Test phone' },
  })
  expect(res.statusCode).toBe(200)
  return res.json().data.token as string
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

async function uploadFile(cookie: string, parentId: string, name: string, content: string) {
  const buf = Buffer.from(content)
  const start = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: jsonHeaders(cookie),
    payload: { parentId, name, sizeBytes: buf.length },
  })
  expect(start.statusCode).toBe(201)
  const upload = start.json().data.upload as { id: string; chunkSize: number }
  let sent = 0
  while (sent < buf.length) {
    const end = Math.min(sent + upload.chunkSize, buf.length)
    const chunk = await app.inject({
      method: 'PUT',
      url: `/api/v1/uploads/${upload.id}`,
      headers: {
        ...headers(cookie),
        'content-type': 'application/octet-stream',
        'content-range': `bytes ${sent}-${end - 1}/${buf.length}`,
      },
      payload: buf.subarray(sent, end),
    })
    expect(chunk.statusCode).toBe(200)
    sent = end
  }
  const done = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads/${upload.id}/complete`,
    headers: headers(cookie),
  })
  expect(done.statusCode).toBe(200)
  return done.json().data.node as { id: string; name: string }
}

/** Minimal stored-ZIP reader using the central directory (handles data descriptors). */
function unzipStored(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {}
  // Find End of Central Directory record.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('not a zip file')
  const count = buf.readUInt16LE(eocd + 10)
  let offset = buf.readUInt32LE(eocd + 16)
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad central directory')
    const method = buf.readUInt16LE(offset + 10)
    if (method !== 0) throw new Error('expected stored entries')
    const size = buf.readUInt32LE(offset + 20)
    const nameLen = buf.readUInt16LE(offset + 28)
    const extraLen = buf.readUInt16LE(offset + 30)
    const commentLen = buf.readUInt16LE(offset + 32)
    const localOffset = buf.readUInt32LE(offset + 42)
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8')
    if (!name.endsWith('/')) {
      const localNameLen = buf.readUInt16LE(localOffset + 26)
      const localExtraLen = buf.readUInt16LE(localOffset + 28)
      const start = localOffset + 30 + localNameLen + localExtraLen
      out[name] = buf.subarray(start, start + size).toString('utf8')
    }
    offset += 46 + nameLen + extraLen + commentLen
  }
  return out
}

describe('M10 defaults and auth config', () => {
  it('defaults to signup locked after bootstrap and a 2 GiB upload cap', () => {
    const config = loadConfig({})
    expect(config.allowSignup).toBe(false)
    expect(config.maxUploadBytes).toBe(2 * 1024 * 1024 * 1024)
    expect(config.smtp).toBeNull()
  })

  it('first account bootstraps admin, later signups are closed, /auth/config reflects features', async () => {
    setup({ allowSignup: false, mailer: null })
    const before = await app.inject({ method: 'GET', url: '/api/v1/auth/config' })
    expect(before.statusCode).toBe(200)
    expect(before.json().data).toEqual({ passwordReset: false, signup: true })

    const admin = await signup('first@example.com')
    expect(admin.userId).toBeTruthy()
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'second@example.com', password: PASSWORD },
    })
    expect(second.statusCode).toBe(403)

    const after = await app.inject({ method: 'GET', url: '/api/v1/auth/config' })
    expect(after.json().data).toEqual({ passwordReset: false, signup: false })

    app.close()
    db.close()
    rmSync(dataDir, { recursive: true, force: true })
    setup({ allowSignup: false })
    const withMail = await app.inject({ method: 'GET', url: '/api/v1/auth/config' })
    expect(withMail.json().data.passwordReset).toBe(true)
  })
})

describe('self-service password change', () => {
  it('verifies the current password, revokes other sessions and keeps the current one', async () => {
    const admin = await signup('admin@example.com')
    const deviceToken = await loginDevice('admin@example.com')

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password',
      headers: jsonHeaders(admin.cookie),
      payload: { currentPassword: 'wrong password', newPassword: NEW_PASSWORD },
    })
    expect(wrong.statusCode).toBe(401)

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password',
      headers: jsonHeaders(admin.cookie),
      payload: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
    })
    expect(changed.statusCode).toBe(200)
    expect(changed.json().data).toEqual({ changed: true })

    // Current browser session still valid.
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(admin.cookie) })
    expect(me.statusCode).toBe(200)

    // Other device session revoked.
    const deviceMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${deviceToken}` },
    })
    expect(deviceMe.statusCode).toBe(401)

    // Old password no longer works; new password does.
    const oldLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin@example.com', password: PASSWORD },
    })
    expect(oldLogin.statusCode).toBe(401)
    const newLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin@example.com', password: NEW_PASSWORD },
    })
    expect(newLogin.statusCode).toBe(200)
  })
})

describe('password reset email flow', () => {
  it('returns 503 when SMTP is not configured', async () => {
    setup({ mailer: null })
    await signup('user@example.com')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/forgot',
      payload: { email: 'user@example.com' },
    })
    expect(res.statusCode).toBe(503)
    expect(res.json().error.code).toBe('mail_unavailable')
  })

  it('emails a single-use reset link, revokes sessions and does not enumerate users', async () => {
    const admin = await signup('admin@example.com')
    await loginDevice('admin@example.com')

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/forgot',
      payload: { email: 'nobody@example.com' },
    })
    expect(unknown.statusCode).toBe(200)
    expect(unknown.json().data).toEqual({ sent: true })
    expect(sentMail).toHaveLength(0)

    const forgot = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/forgot',
      payload: { email: 'admin@example.com' },
    })
    expect(forgot.statusCode).toBe(200)
    expect(sentMail).toHaveLength(1)
    const body = sentMail[0]!.text
    const match = /\/reset\?token=([A-Za-z0-9_-]+)/.exec(body)
    expect(match?.[1]).toBeTruthy()
    const token = match![1]!

    const short = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword: 'short' },
    })
    expect(short.statusCode).toBe(400)

    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword: NEW_PASSWORD },
    })
    expect(reset.statusCode).toBe(200)
    expect(reset.json().data).toEqual({ reset: true })

    // Token is single-use.
    const reuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword: NEW_PASSWORD },
    })
    expect(reuse.statusCode).toBe(400)
    expect(reuse.json().error.code).toBe('reset_token_invalid')

    // Existing browser session revoked, new password works.
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(admin.cookie) })
    expect(me.statusCode).toBe(401)
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin@example.com', password: NEW_PASSWORD },
    })
    expect(login.statusCode).toBe(200)
  })

  it('rejects expired reset tokens', async () => {
    await signup('admin@example.com')
    const forgot = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/forgot',
      payload: { email: 'admin@example.com' },
    })
    expect(forgot.statusCode).toBe(200)
    const token = /\/reset\?token=([A-Za-z0-9_-]+)/.exec(sentMail[0]!.text)![1]!
    clock += 31 * 60_000
    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword: NEW_PASSWORD },
    })
    expect(reset.statusCode).toBe(400)
    expect(reset.json().error.code).toBe('reset_token_invalid')
  })
})

describe('admin user management', () => {
  it('creates an invited user with a single-use link and emails the invite', async () => {
    const admin = await signup('admin@example.com')
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: jsonHeaders(admin.cookie),
      payload: { email: 'invitee@example.com', sendInvite: true },
    })
    expect(created.statusCode).toBe(201)
    const data = created.json().data
    expect(data.user.email).toBe('invitee@example.com')
    expect(data.emailed).toBe(true)
    expect(data.inviteUrl).toContain('/reset?token=')
    expect(sentMail.some((m) => m.to === 'invitee@example.com')).toBe(true)

    const token = /token=([A-Za-z0-9_-]+)/.exec(data.inviteUrl)![1]!
    const before = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'invitee@example.com', password: PASSWORD },
    })
    expect(before.statusCode).toBe(401)

    const reset = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/password/reset',
      payload: { token, newPassword: NEW_PASSWORD },
    })
    expect(reset.statusCode).toBe(200)
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'invitee@example.com', password: NEW_PASSWORD },
    })
    expect(login.statusCode).toBe(200)
  })

  it('admin resets a password and revokes that user sessions; non-admins cannot', async () => {
    const admin = await signup('admin@example.com')
    const bob = await signup('bob@example.com')
    const bobDevice = await loginDevice('bob@example.com')

    const forbidden = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${bob.userId}/password`,
      headers: jsonHeaders(bob.cookie),
      payload: { password: NEW_PASSWORD },
    })
    expect(forbidden.statusCode).toBe(403)

    const reset = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${bob.userId}/password`,
      headers: jsonHeaders(admin.cookie),
      payload: { password: NEW_PASSWORD },
    })
    expect(reset.statusCode).toBe(200)

    const bobMe = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(bob.cookie) })
    expect(bobMe.statusCode).toBe(401)
    const deviceMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${bobDevice}` },
    })
    expect(deviceMe.statusCode).toBe(401)
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@example.com', password: NEW_PASSWORD },
    })
    expect(login.statusCode).toBe(200)
  })

  it('sends optional notification emails when DRIVEX_EMAIL_NOTIFICATIONS is on', async () => {
    setup({ config: { emailNotifications: true } })
    const admin = await signup('admin@example.com')
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: jsonHeaders(admin.cookie),
      payload: { email: 'bob@example.com', password: PASSWORD },
    })
    expect(created.statusCode).toBe(201)
    const bobId = created.json().data.user.id as string
    const file = await uploadFile(admin.cookie, admin.rootId, 'notes.txt', 'hello')
    sentMail = []
    const grant = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/grants`,
      headers: jsonHeaders(admin.cookie),
      payload: { email: 'bob@example.com', role: 'viewer' },
    })
    expect(grant.statusCode).toBe(201)
    await Promise.resolve()
    expect(sentMail.some((m) => m.to === 'bob@example.com' && /shared/i.test(m.subject))).toBe(true)
    expect(bobId).toBeTruthy()
  })
})

describe('ZIP export', () => {
  it('exports a folder subtree with folders, unique duplicate names and file bytes', async () => {
    const admin = await signup('admin@example.com')
    const folder = await createFolder(admin.cookie, admin.rootId, 'Docs')
    await uploadFile(admin.cookie, folder.id, 'a.txt', 'hello world')
    await uploadFile(admin.cookie, folder.id, 'a.txt', 'second copy')
    const nested = await createFolder(admin.cookie, folder.id, 'Empty')
    expect(nested.id).toBeTruthy()

    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${folder.id}/export`,
      headers: headers(admin.cookie),
    })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('application/zip')
    expect(String(res.headers['content-disposition'])).toContain('Docs.zip')
    const files = unzipStored(res.rawPayload)
    expect(Object.keys(files).sort()).toEqual(['Docs/a (2).txt', 'Docs/a.txt'])
    expect([files['Docs/a.txt'], files['Docs/a (2).txt']].sort()).toEqual(['hello world', 'second copy'])
    expect(Object.keys(files).some((name) => name.startsWith('Docs/Empty/'))).toBe(false)

    // Exporting a single file yields a zip with just that file.
    const single = await uploadFile(admin.cookie, admin.rootId, 'single.txt', 'only file')
    const fileZip = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${single.id}/export`,
      headers: headers(admin.cookie),
    })
    expect(fileZip.statusCode).toBe(200)
    expect(unzipStored(fileZip.rawPayload)).toEqual({ 'single.txt': 'only file' })
  })

  it('denies export to users without access', async () => {
    const admin = await signup('admin@example.com')
    const bob = await signup('bob@example.com')
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${admin.rootId}/export`,
      headers: headers(bob.cookie),
    })
    expect(res.statusCode).toBe(404)
  })
})

describe('backup and restore', () => {
  it('streams a backup as admin and restores DB + blobs into a fresh data directory', async () => {
    const admin = await signup('admin@example.com')
    const file = await uploadFile(admin.cookie, admin.rootId, 'notes.txt', 'backup bytes')
    const bob = await signup('bob@example.com')

    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/backup',
      headers: headers(bob.cookie),
    })
    expect(forbidden.statusCode).toBe(403)

    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/backup',
      headers: headers(admin.cookie),
    })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toBe('application/gzip')
    expect(String(res.headers['content-disposition'])).toContain('drivex-backup-')
    const archivePath = join(dataDir, 'test-backup.tar.gz')
    writeFileSync(archivePath, res.rawPayload)
    expect(existsSync(archivePath)).toBe(true)

    const restoreDir = join(dataDir, 'restored')
    const result = await restoreBackupArchive(archivePath, restoreDir)
    expect(result.manifest.format).toBe('drivex-backup')
    expect(result.restored).toContain('drivex.db')
    expect(result.restored).toContain('blobs')

    const restoredDb = openDatabase(join(restoreDir, 'drivex.db'))
    try {
      const users = restoredDb.prepare('SELECT email FROM users ORDER BY email').all() as Array<{ email: string }>
      expect(users.map((u) => u.email)).toEqual(['admin@example.com', 'bob@example.com'])
      const nodes = restoredDb.prepare('SELECT name, kind FROM nodes ORDER BY name').all() as Array<{ name: string }>
      expect(nodes.some((n) => n.name === 'notes.txt')).toBe(true)
    } finally {
      restoredDb.close()
    }
    const blobSha = db.prepare('SELECT blob_id FROM nodes WHERE id = ?').get(file.id) as { blob_id: string }
    const restoredBlob = join(restoreDir, 'blobs', blobSha.blob_id.slice(0, 2), blobSha.blob_id.slice(2, 4), blobSha.blob_id)
    expect(readFileSync(restoredBlob).toString('utf8')).toBe('backup bytes')

    // Refuses to overwrite without --force, and moves old data aside with force.
    await expect(restoreBackupArchive(archivePath, restoreDir)).rejects.toThrow(/already contains drivex\.db/)
    const forced = await restoreBackupArchive(archivePath, restoreDir, { force: true })
    expect(forced.restored).toContain('drivex.db')
    const backups = readdirSync(restoreDir)
    expect(backups.some((name) => name.startsWith('drivex.db.bak-'))).toBe(true)
  })
})
