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
let config: ApiConfig

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8linkc-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  config = loadConfig({ DRIVEX_DATA_DIR: dataDir, DRIVEX_PUBLIC_URL: ORIGIN, DRIVEX_ALLOW_SIGNUP: 'true' })
  app = buildApp({ config, db, now: () => T0, logger: false })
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

describe('share-link comment visibility toggle', () => {
  it('off by default, gates the public comments endpoint, and shows author name without email when on', async () => {
    const signup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'owner@example.com', password: PASSWORD, displayName: 'Owner Name' },
    })
    expect(signup.statusCode).toBe(201)
    const cookie = cookieFrom(signup)
    const rootId = signup.json().data.drives[0].rootNodeId as string
    const folderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: headers(cookie, true),
      payload: { parentId: rootId, kind: 'folder', name: 'Docs' },
    })
    expect(folderRes.statusCode).toBe(201)
    const folderId = folderRes.json().data.node.id as string

    const linkRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folderId}/link`,
      headers: headers(cookie, true),
      payload: { role: 'viewer' },
    })
    expect(linkRes.statusCode).toBe(201)
    const link = linkRes.json().data.link as { token: string; allowComments: boolean }
    expect(link.allowComments).toBe(false)

    const createdComment = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folderId}/comments`,
      headers: headers(cookie, true),
      payload: { body: 'Remember the launch checklist.' },
    })
    expect(createdComment.statusCode).toBe(201)

    const hidden = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${folderId}/comments`,
    })
    expect(hidden.statusCode).toBe(403)
    expect(hidden.json().error.code).toBe('forbidden')

    const infoOff = await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}` })
    expect(infoOff.json().data.allowComments).toBe(false)

    const enabled = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folderId}/link`,
      headers: headers(cookie, true),
      payload: { role: 'viewer', allowComments: true },
    })
    expect(enabled.statusCode).toBe(200)
    expect(enabled.json().data.link.allowComments).toBe(true)
    const infoOn = await app.inject({ method: 'GET', url: `/api/v1/links/${link.token}` })
    expect(infoOn.json().data.allowComments).toBe(true)

    const visible = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${folderId}/comments`,
    })
    expect(visible.statusCode).toBe(200)
    const threads = visible.json().data.threads as Array<{
      body: string
      createdBy: { displayName: string; email?: string }
      replies: unknown[]
    }>
    expect(threads).toHaveLength(1)
    expect(threads[0]?.body).toBe('Remember the launch checklist.')
    expect(threads[0]?.createdBy.displayName).toBe('Owner Name')
    expect(threads[0]?.createdBy.email).toBeUndefined()
    expect(threads[0]?.replies).toEqual([])

    // A node outside the link root stays hidden even when comments are enabled.
    const outside = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${rootId}/comments`,
    })
    expect(outside.statusCode).toBe(404)

    const disabled = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folderId}/link`,
      headers: headers(cookie, true),
      payload: { role: 'viewer', allowComments: false },
    })
    expect(disabled.statusCode).toBe(200)
    const hiddenAgain = await app.inject({
      method: 'GET',
      url: `/api/v1/links/${link.token}/nodes/${folderId}/comments`,
    })
    expect(hiddenAgain.statusCode).toBe(403)
  })
})
