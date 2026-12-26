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
const LOCK_MS = 15 * 60_000

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8rate-test-'))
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

function cookieFrom(res: { headers: Record<string, unknown> }, name = 'dx_session'): string {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of list) {
    const match = new RegExp(`${name}=([^;]+)`).exec(String(value))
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
    payload: { email, password: PASSWORD, displayName: email.split('@')[0] },
  })
  expect(res.statusCode).toBe(201)
  return { cookie: cookieFrom(res), rootId: res.json().data.drives[0].rootNodeId as string }
}

describe('sign-in and link-unlock rate limits', () => {
  it('locks sign-in after repeated bad passwords, blocks even the right password until the lock expires, and audits it', async () => {
    const admin = await signup('admin@example.com')
    await signup('bob@example.com')

    for (let i = 0; i < 5; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'bob@example.com', password: 'wrong password' },
      })
      expect(res.statusCode).toBe(401)
    }
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@example.com', password: PASSWORD },
    })
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json().error.code).toBe('rate_limited')
    expect(blocked.json().error.details.retryAfterSeconds).toBeGreaterThan(0)
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)
    expect(blocked.json().error.message).toContain('Too many sign-in attempts')

    // Another account is unaffected (per-email bucket, IP still under limit).
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'admin@example.com', password: PASSWORD },
    })
    expect(adminLogin.statusCode).toBe(200)

    // Audit log records the blocked attempt.
    const audit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?action=auth.login_blocked',
      headers: headers(admin.cookie),
    })
    expect(audit.statusCode).toBe(200)
    expect(audit.json().data.entries.length).toBe(1)
    expect(audit.json().data.entries[0]).toMatchObject({
      action: 'auth.login_blocked',
      actorEmail: 'bob@example.com',
    })

    // After the lock window, the correct password works again.
    clock += LOCK_MS + 1
    const retry = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@example.com', password: PASSWORD },
    })
    expect(retry.statusCode).toBe(200)
    expect(retry.json().data.user.email).toBe('bob@example.com')
  })

  it('locks public-link password attempts with 429 + Retry-After and recovers after the window', async () => {
    const owner = await signup('owner@example.com')
    const folder = await app.inject({
      method: 'POST',
      url: '/api/v1/nodes',
      headers: headers(owner.cookie, true),
      payload: { parentId: owner.rootId, kind: 'folder', name: 'Public' },
    })
    expect(folder.statusCode).toBe(201)
    const folderId = folder.json().data.node.id as string
    const linkRes = await app.inject({
      method: 'POST',
      url: `/api/v1/nodes/${folderId}/link`,
      headers: headers(owner.cookie, true),
      payload: { role: 'viewer', allowDownload: true, password: 'open sesame' },
    })
    expect(linkRes.statusCode).toBe(201)
    const token = linkRes.json().data.link.token as string

    for (let i = 0; i < 10; i += 1) {
      const wrong = await app.inject({
        method: 'POST',
        url: `/api/v1/links/${token}/unlock`,
        payload: { password: 'nope' },
      })
      expect(wrong.statusCode).toBe(401)
      expect(wrong.json().error.code).toBe('invalid_link_password')
    }
    const blocked = await app.inject({
      method: 'POST',
      url: `/api/v1/links/${token}/unlock`,
      payload: { password: 'open sesame' },
    })
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json().error.code).toBe('rate_limited')
    expect(blocked.json().error.message).toContain('Too many password attempts for this link')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)

    clock += LOCK_MS + 1
    const unlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/links/${token}/unlock`,
      payload: { password: 'open sesame' },
    })
    expect(unlocked.statusCode).toBe(200)
    expect(cookieFrom(unlocked, `dx_link_${linkRes.json().data.link.id as string}`)).toBeTruthy()
  })

  it('clears sign-in failures after a successful login', async () => {
    await signup('carol@example.com')
    for (let round = 0; round < 3; round += 1) {
      for (let i = 0; i < 3; i += 1) {
        const bad = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          payload: { email: 'carol@example.com', password: 'bad password' },
        })
        expect(bad.statusCode).toBe(401)
      }
      const ok = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'carol@example.com', password: PASSWORD },
      })
      expect(ok.statusCode).toBe(200)
    }
  })
})
