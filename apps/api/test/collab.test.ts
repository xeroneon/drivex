import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'
import { signJwt, verifyJwt } from '../src/jwt.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'
const OO_SECRET = 'test-onlyoffice-jwt-secret'

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig
let ooServer: Server
let ooBase = ''
let ooResponder: (url: string, method: string, body: string) => { status: number; body: Buffer | string }
const ooPush: Array<{ path: string; body: string }> = []

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

async function setup(withOnlyOffice = true) {
  ooPush.length = 0
  ooResponder = () => ({ status: 200, body: 'edited-docx-bytes-v2' })
  ooServer = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      if (req.url?.startsWith('/push')) {
        ooPush.push({ path: req.url, body })
        res.writeHead(204).end()
        return
      }
      const out = ooResponder(req.url ?? '/', req.method ?? 'GET', body)
      res.writeHead(out.status, { 'content-type': 'application/octet-stream' }).end(out.body)
    })
  })
  await new Promise<void>((resolve) => ooServer.listen(0, '127.0.0.1', resolve))
  const address = ooServer.address()
  ooBase = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`

  dataDir = mkdtempSync(join(tmpdir(), 'drivex-collab-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = loadConfig({
    DRIVEX_DATA_DIR: dataDir,
    DRIVEX_PUBLIC_URL: ORIGIN,
    DRIVEX_ALLOW_SIGNUP: 'true',
    DRIVEX_PUSH_TIMEOUT_MS: '1500',
    ...(withOnlyOffice
      ? {
          DRIVEX_ONLYOFFICE_PUBLIC_URL: 'https://office.example.test',
          DRIVEX_ONLYOFFICE_URL: ooBase,
          DRIVEX_ONLYOFFICE_JWT_SECRET: OO_SECRET,
          DRIVEX_INTERNAL_URL: 'http://internal.example.test',
        }
      : {}),
  })
  app = buildApp({ config, db, now: () => clock, logger: false })
}

beforeEach(async () => {
  await setup(true)
})

afterEach(async () => {
  await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
  await new Promise<void>((resolve) => ooServer.close(() => resolve()))
})

type Account = { cookie: string; rootId: string; userId: string; email: string }

function cookieFrom(res: { headers: Record<string, unknown> }, name = 'dx_session'): string | null {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of list) {
    const match = new RegExp(`${name}=([^;]+)`).exec(String(value))
    if (match?.[1]) return match[1]
  }
  return null
}

async function signup(email: string, password = PASSWORD): Promise<Account> {
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/signup', payload: { email, password } })
  expect(res.statusCode).toBe(201)
  const data = res.json().data
  const token = cookieFrom(res)
  if (!token) throw new Error('no session cookie')
  return { cookie: `dx_session=${token}`, rootId: data.drives[0].rootNodeId, userId: data.user.id, email }
}

function headers(cookie: string, json = false): Record<string, string> {
  const base: Record<string, string> = { cookie, origin: ORIGIN }
  if (json) base['content-type'] = 'application/json'
  return base
}

async function uploadBytes(
  cookie: string,
  parentId: string,
  name: string,
  bytes: Buffer,
  mime: string,
) {
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: headers(cookie, true),
    payload: { parentId, name, sizeBytes: bytes.length, mime },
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
  return done.json().data.node as { id: string; name: string; version: number; sizeBytes: number }
}

async function share(ownerCookie: string, nodeId: string, email: string, role: string) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/nodes/${nodeId}/grants`,
    headers: headers(ownerCookie, true),
    payload: { email, role },
  })
  expect(res.statusCode).toBe(201)
}

async function notifications(cookie: string) {
  const res = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: headers(cookie) })
  expect(res.statusCode).toBe(200)
  return res.json().data as {
    items: Array<{ id: string; kind: string; title: string; readAt: string | null; nodeId: string | null }>
    unreadCount: number
  }
}

describe('M5 comments', () => {
  it('lets commenters post/reply/resolve, lets viewers only read, and notifies participants', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    const carol = await signup('carol@example.com')
    const file = await uploadBytes(owner.cookie, owner.rootId, 'notes.txt', Buffer.from('hello'), 'text/plain')
    await share(owner.cookie, file.id, bob.email, 'commenter')
    await share(owner.cookie, file.id, carol.email, 'viewer')

    // Viewer can read but cannot post/reply/resolve.
    const empty = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(carol.cookie),
    })
    expect(empty.statusCode).toBe(200)
    expect(empty.json().data.threads).toEqual([])
    const viewerPost = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(carol.cookie, true),
      payload: { body: 'viewer trying to comment' },
    })
    expect(viewerPost.statusCode).toBe(403)

    // Commenter starts a thread → owner gets a notification.
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(bob.cookie, true),
      payload: { body: 'Please fix the typo on line 2' },
    })
    expect(created.statusCode).toBe(201)
    const thread = created.json().data.thread
    expect(thread.body).toBe('Please fix the typo on line 2')
    expect(thread.createdBy.email).toBe(bob.email)
    expect(thread.replies).toEqual([])
    expect(thread.resolvedAt).toBeNull()

    const ownerNotes = await notifications(owner.cookie)
    expect(ownerNotes.unreadCount).toBeGreaterThanOrEqual(1)
    const commentNote = ownerNotes.items.find((n) => n.kind === 'comment')
    expect(commentNote?.title).toContain('notes.txt')

    // Owner replies → bob (thread participant) gets a reply notification.
    clock += 1000
    const reply = await app.inject({
      method: 'POST',
      url: `/api/v1/threads/${thread.id}/replies`,
      headers: headers(owner.cookie, true),
      payload: { body: 'Fixed it in the next upload' },
    })
    expect(reply.statusCode).toBe(201)
    expect(reply.json().data.comment.body).toBe('Fixed it in the next upload')
    const bobNotes = await notifications(bob.cookie)
    expect(bobNotes.items.some((n) => n.kind === 'reply')).toBe(true)

    // Viewer still cannot reply or resolve.
    const viewerReply = await app.inject({
      method: 'POST',
      url: `/api/v1/threads/${thread.id}/replies`,
      headers: headers(carol.cookie, true),
      payload: { body: 'nope' },
    })
    expect(viewerReply.statusCode).toBe(403)
    const viewerResolve = await app.inject({
      method: 'PATCH',
      url: `/api/v1/threads/${thread.id}`,
      headers: headers(carol.cookie, true),
      payload: { resolved: true },
    })
    expect(viewerResolve.statusCode).toBe(403)

    // Commenter resolves; thread persists with resolvedBy.
    clock += 1000
    const resolved = await app.inject({
      method: 'PATCH',
      url: `/api/v1/threads/${thread.id}`,
      headers: headers(bob.cookie, true),
      payload: { resolved: true },
    })
    expect(resolved.statusCode).toBe(200)
    expect(resolved.json().data.thread.resolvedAt).toBeTruthy()
    expect(resolved.json().data.thread.resolvedBy.email).toBe(bob.email)
    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(carol.cookie),
    })
    expect(list.json().data.threads).toHaveLength(1)
    expect(list.json().data.threads[0].replies).toHaveLength(1)

    // Reopen and delete (author bob can delete; carol viewer cannot).
    const reopened = await app.inject({
      method: 'PATCH',
      url: `/api/v1/threads/${thread.id}`,
      headers: headers(owner.cookie, true),
      payload: { resolved: false },
    })
    expect(reopened.json().data.thread.resolvedAt).toBeNull()
    const viewerDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/threads/${thread.id}`,
      headers: headers(carol.cookie),
    })
    expect(viewerDelete.statusCode).toBe(403)
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/threads/${thread.id}`,
      headers: headers(bob.cookie),
    })
    expect(deleted.statusCode).toBe(200)
    expect(deleted.json().data.deleted).toBe(true)

    // Activity feed records comment actions.
    const activity = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${file.id}/activity`,
      headers: headers(owner.cookie),
    })
    const actions = activity.json().data.items.map((item: { action: string }) => item.action)
    expect(actions).toContain('comment_added')
    expect(actions).toContain('comment_replied')
    expect(actions).toContain('comment_resolved')
    expect(actions).toContain('comment_deleted')
  })

  it('rejects empty comment bodies', async () => {
    const owner = await signup('owner@example.com')
    const file = await uploadBytes(owner.cookie, owner.rootId, 'a.txt', Buffer.from('x'), 'text/plain')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(owner.cookie, true),
      payload: { body: '   ' },
    })
    expect(res.statusCode).toBe(400)
  })
})

describe('M5 templates', () => {
  it('creates blank docx/xlsx/pptx files from built-in templates', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    await share(owner.cookie, owner.rootId, bob.email, 'viewer')

    const doc = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'doc', name: 'Meeting notes' },
    })
    expect(doc.statusCode).toBe(201)
    const docNode = doc.json().data.node
    expect(docNode.name).toBe('Meeting notes.docx')
    expect(docNode.mime).toBe(DOCX_MIME)
    const templateBytes = readFileSync(new URL('../templates/empty.docx', import.meta.url))
    expect(docNode.sizeBytes).toBe(templateBytes.length)
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${docNode.id}/content`,
      headers: headers(owner.cookie),
    })
    expect(content.statusCode).toBe(200)
    expect(Buffer.compare(content.rawPayload, templateBytes)).toBe(0)

    const sheet = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'sheet', name: 'Budget.xlsx' },
    })
    expect(sheet.statusCode).toBe(201)
    expect(sheet.json().data.node.name).toBe('Budget.xlsx')
    expect(sheet.json().data.node.mime).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )

    const slide = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'slide' },
    })
    expect(slide.statusCode).toBe(201)
    expect(slide.json().data.node.name).toBe('Untitled presentation.pptx')

    // Viewer cannot create templates.
    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(bob.cookie, true),
      payload: { parentId: owner.rootId, kind: 'doc' },
    })
    expect([403, 404]).toContain(denied.statusCode)
  })
})

describe('M5 OnlyOffice', () => {
  it('builds a signed editor config and returns 503 when not configured', async () => {
    const owner = await signup('owner@example.com')
    const carol = await signup('carol@example.com')
    const doc = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'doc', name: 'Plan' },
    })
    const node = doc.json().data.node
    await share(owner.cookie, node.id, carol.email, 'viewer')

    const ownCfg = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${node.id}/onlyoffice/config`,
      headers: headers(owner.cookie, true),
      payload: '{}',
    })
    expect(ownCfg.statusCode).toBe(200)
    const data = ownCfg.json().data
    expect(data.documentServerUrl).toBe('https://office.example.test')
    expect(data.documentType).toBe('word')
    expect(data.mode).toBe('edit')
    expect(data.config.document.fileType).toBe('docx')
    expect(data.config.document.key).toContain(node.id)
    expect(data.config.editorConfig.mode).toBe('edit')
    const verified = verifyJwt(data.config.token, OO_SECRET)
    expect(verified.ok).toBe(true)

    // Viewer gets read-only mode.
    const viewCfg = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${node.id}/onlyoffice/config`,
      headers: headers(carol.cookie, true),
      payload: '{}',
    })
    expect(viewCfg.statusCode).toBe(200)
    expect(viewCfg.json().data.mode).toBe('view')
    expect(viewCfg.json().data.config.document.permissions.edit).toBe(false)

    // Document source URL works with the short-lived token (no cookie).
    const fileUrl = new URL(data.config.document.url)
    const src = await app.inject({ method: 'GET', url: `${fileUrl.pathname}${fileUrl.search}` })
    expect(src.statusCode).toBe(200)
    expect(src.headers['content-type']).toContain('wordprocessingml')
    expect(src.rawPayload.length).toBeGreaterThan(1000)

    // Tampered token is rejected.
    const bad = await app.inject({
      method: 'GET',
      url: `${fileUrl.pathname}?token=bad.token.value`,
    })
    expect(bad.statusCode).toBe(403)

    // Android "Edit in browser" link minted for an editor; the ticket opens the config
    // without a session cookie, and viewers cannot mint one.
    const link = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${node.id}/onlyoffice/link`,
      headers: headers(owner.cookie, true),
      payload: '{}',
    })
    expect(link.statusCode).toBe(200)
    const editUrl = new URL(link.json().data.url)
    expect(editUrl.pathname).toBe(`/edit/${node.id}`)
    const ticket = editUrl.searchParams.get('ticket')
    expect(ticket).toBeTruthy()
    const ticketCfg = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${node.id}/onlyoffice/config?ticket=${encodeURIComponent(ticket!)}`,
      payload: '{}',
    })
    expect(ticketCfg.statusCode).toBe(200)
    expect(ticketCfg.json().data.mode).toBe('edit')
    const viewerLink = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${node.id}/onlyoffice/link`,
      headers: headers(carol.cookie, true),
      payload: '{}',
    })
    expect(viewerLink.statusCode).toBe(403)
  })

  it('returns 503 when OnlyOffice env is not configured', async () => {
    await app.close()
    db.close()
    rmSync(dataDir, { recursive: true, force: true })
    await new Promise<void>((resolve) => ooServer.close(() => resolve()))
    await setup(false)
    const owner = await signup('owner@example.com')
    const file = await uploadBytes(owner.cookie, owner.rootId, 'a.txt', Buffer.from('x'), 'text/plain')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/onlyoffice/config`,
      headers: headers(owner.cookie, true),
      payload: '{}',
    })
    expect(res.statusCode).toBe(503)
    expect(res.json().error.code).toBe('onlyoffice_unavailable')
  })

  it('saves a callback as a new version, updates size/hash, and notifies the owner', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    const doc = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes/templates',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'doc', name: 'Plan' },
    })
    const node = doc.json().data.node
    const originalSize = node.sizeBytes
    await share(owner.cookie, node.id, bob.email, 'editor')

    const cbToken = signJwt({ n: node.id, k: 'callback', u: bob.userId, iat: Math.floor(clock / 1000) }, OO_SECRET, 3600)

    // Simulate DocumentServer callback (header JWT wraps the callback body).
    const edited = Buffer.from('edited-docx-bytes-v2')
    ooResponder = () => ({ status: 200, body: edited })
    const payload = { status: 2, url: `${ooBase}/cache/files/plan.docx`, key: `${node.id}-1`, users: [bob.userId] }
    const headerJwt = signJwt(payload, OO_SECRET, 300)
    const cb = await app.inject({
      method: 'POST',
      url: `/api/v1/onlyoffice/callback/${node.id}?token=${encodeURIComponent(cbToken)}`,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${headerJwt}` },
      payload,
    })
    expect(cb.statusCode).toBe(200)
    expect(cb.json()).toEqual({ error: 0 })

    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}`,
      headers: headers(owner.cookie),
    })
    expect(detail.json().data.node.version).toBe(2)
    expect(detail.json().data.node.sizeBytes).toBe(edited.length)
    expect(detail.json().data.node.sizeBytes).not.toBe(originalSize)
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/content`,
      headers: headers(owner.cookie),
    })
    expect(Buffer.compare(content.rawPayload, edited)).toBe(0)

    const versions = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}/versions`,
      headers: headers(owner.cookie),
    })
    const v2 = versions.json().data.versions.find((v: { version: number }) => v.version === 2)
    expect(v2.note).toBe('Edited in OnlyOffice')
    expect(v2.current).toBe(true)

    const ownerNotes = await notifications(owner.cookie)
    expect(ownerNotes.items.some((n) => n.kind === 'version' && n.title.includes('Plan.docx'))).toBe(true)

    // Saving identical bytes does not create another version.
    const same = await app.inject({
      method: 'POST',
      url: `/api/v1/onlyoffice/callback/${node.id}?token=${encodeURIComponent(cbToken)}`,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${signJwt(payload, OO_SECRET, 300)}` },
      payload,
    })
    expect(same.json()).toEqual({ error: 0 })
    const afterSame = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${node.id}`,
      headers: headers(owner.cookie),
    })
    expect(afterSame.json().data.node.version).toBe(2)

    // Unsigned callback rejected.
    const unsigned = await app.inject({
      method: 'POST',
      url: `/api/v1/onlyoffice/callback/${node.id}?token=${encodeURIComponent(cbToken)}`,
      headers: { 'content-type': 'application/json' },
      payload,
    })
    expect(unsigned.statusCode).toBe(403)

    // status 1/4 are acknowledged without saving.
    const status1 = await app.inject({
      method: 'POST',
      url: `/api/v1/onlyoffice/callback/${node.id}?token=${encodeURIComponent(cbToken)}`,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${signJwt({ status: 1 }, OO_SECRET, 300)}`,
      },
      payload: { status: 1 },
    })
    expect(status1.json()).toEqual({ error: 0 })
  })
})

describe('M5 notifications', () => {
  it('lists, marks read, registers push endpoints and delivers UnifiedPush POSTs', async () => {
    const owner = await signup('owner@example.com')
    const bob = await signup('bob@example.com')
    const file = await uploadBytes(owner.cookie, owner.rootId, 'notes.txt', Buffer.from('hi'), 'text/plain')
    await share(owner.cookie, file.id, bob.email, 'commenter')

    const bobNotes = await notifications(bob.cookie)
    expect(bobNotes.unreadCount).toBe(1)
    expect(bobNotes.items[0]!.kind).toBe('share')

    const noteId = bobNotes.items[0]!.id
    const readOne = await app.inject({
      method: 'POST',
      url: `/api/v1/notifications/${noteId}/read`,
      headers: headers(bob.cookie, true),
      payload: '{}',
    })
    expect(readOne.statusCode).toBe(200)
    expect(readOne.json().data.read).toBe(true)
    const afterRead = await notifications(bob.cookie)
    expect(afterRead.unreadCount).toBe(0)

    // Register UnifiedPush endpoint; next comment push is delivered.
    const endpoint = `${ooBase}/push/bob`
    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/push/register',
      headers: headers(bob.cookie, true),
      payload: { endpoint, instance: 'test' },
    })
    expect(reg.statusCode).toBe(201)

    clock += 1000
    const created = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${file.id}/comments`,
      headers: headers(owner.cookie, true),
      payload: { body: 'ping bob via push' },
    })
    expect(created.statusCode).toBe(201)
    // Push fan-out is fire-and-forget; poll briefly for the local server hit.
    const deadline = Date.now() + 1500
    while (ooPush.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    expect(ooPush.length).toBeGreaterThanOrEqual(1)
    expect(ooPush[0]!.path).toContain('/push/bob')
    const pushed = JSON.parse(ooPush[0]!.body)
    expect(pushed.kind).toBe('comment')
    expect(pushed.title).toContain('notes.txt')

    // Mark all read.
    const readAll = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/read-all',
      headers: headers(bob.cookie, true),
      payload: '{}',
    })
    expect(readAll.statusCode).toBe(200)
    expect((await notifications(bob.cookie)).unreadCount).toBe(0)

    // Unregister stops future pushes.
    const unreg = await app.inject({
      method: 'POST',
      url: '/api/v1/push/unregister',
      headers: headers(bob.cookie, true),
      payload: { endpoint },
    })
    expect(unreg.statusCode).toBe(200)
    expect(unreg.json().data.removed).toBe(true)
  })
})
