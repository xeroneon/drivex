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
const GB = 1024 * 1024 * 1024

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

function makeConfig(): ApiConfig {
  return loadConfig({
    DRIVEX_DATA_DIR: dataDir,
    DRIVEX_PUBLIC_URL: ORIGIN,
    DRIVEX_ALLOW_SIGNUP: 'true',
  })
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  config = makeConfig()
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

const headers = (cookie: string) => ({ cookie: `dx_session=${cookie}`, origin: ORIGIN })

async function signup(email: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, displayName: email.split('@')[0] },
  })
  expect(res.statusCode).toBe(201)
  return { cookie: cookieFrom(res), email, userId: res.json().data.user.id as string }
}

describe('admin settings', () => {
  it('reads defaults, updates runtime settings, applies quota/upload/signup/retention, and audits changes', async () => {
    const admin = await signup('admin@example.com')
    const bob = await signup('bob@example.com')

    const forbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/settings',
      headers: headers(bob.cookie),
    })
    expect(forbidden.statusCode).toBe(403)

    const defaults = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
    })
    expect(defaults.statusCode).toBe(200)
    expect(defaults.json().data.settings).toEqual({
      trashRetentionDays: 30,
      mountPurgeDays: 30,
      defaultQuotaBytes: 15 * GB,
      maxUploadBytes: config.maxUploadBytes,
      allowSignup: true,
    })

    const empty = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
      payload: {},
    })
    expect(empty.statusCode).toBe(400)
    const invalid = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
      payload: { trashRetentionDays: 0 },
    })
    expect(invalid.statusCode).toBe(400)

    const updated = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
      payload: {
        trashRetentionDays: 7,
        mountPurgeDays: 14,
        defaultQuotaBytes: GB,
        maxUploadBytes: 1024 * 1024,
        allowSignup: false,
      },
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json().data.settings).toEqual({
      trashRetentionDays: 7,
      mountPurgeDays: 14,
      defaultQuotaBytes: GB,
      maxUploadBytes: 1024 * 1024,
      allowSignup: false,
    })

    // New admin-created users inherit the new default quota.
    const carol = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: headers(admin.cookie),
      payload: { email: 'carol@example.com', password: PASSWORD },
    })
    expect(carol.statusCode).toBe(201)
    expect(carol.json().data.user.quotaBytes).toBe(GB)

    // Runtime signup toggle applies immediately (admin already exists).
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'dave@example.com', password: PASSWORD },
    })
    expect(blocked.statusCode).toBe(403)
    expect(blocked.json().error.code).toBe('signup_disabled')

    // Upload cap applies immediately.
    const tooBig = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads',
      headers: headers(admin.cookie),
      payload: {
        parentId: (
          await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: headers(admin.cookie) })
        ).json().data.drives[0].rootNodeId,
        name: 'big.bin',
        sizeBytes: 1024 * 1024 + 1,
      },
    })
    expect(tooBig.statusCode).toBe(413)

    // Retention is exposed in the trash view from live config.
    const trash = await app.inject({
      method: 'GET',
      url: '/api/v1/trash',
      headers: headers(admin.cookie),
    })
    expect(trash.statusCode).toBe(200)
    expect(trash.json().data.retentionDays).toBe(7)

    // Failed + successful login audit entries.
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@example.com', password: 'wrong password' },
    })
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'bob@example.com', password: PASSWORD },
    })

    // Token create/revoke audit entries.
    const tokenRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: headers(admin.cookie),
      payload: { name: 'audit-test', scopes: ['api'] },
    })
    expect(tokenRes.statusCode).toBe(201)
    const tokenId = tokenRes.json().data.apiToken.id as string
    await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${tokenId}`,
      headers: headers(admin.cookie),
    })

    const audit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?limit=100',
      headers: headers(admin.cookie),
    })
    expect(audit.statusCode).toBe(200)
    const entries = audit.json().data.entries as Array<{
      id: number
      actorEmail: string
      action: string
      targetType: string | null
      targetId: string | null
      detail: Record<string, unknown> | null
      createdAt: string
    }>
    const actions = entries.map((entry) => entry.action)
    expect(actions).toContain('auth.signup')
    expect(actions).toContain('auth.login_failed')
    expect(actions).toContain('auth.login')
    expect(actions).toContain('admin.settings.update')
    expect(actions).toContain('admin.user.create')
    expect(actions).toContain('token.create')
    expect(actions).toContain('token.revoke')
    expect(entries.find((entry) => entry.action === 'admin.settings.update')?.detail).toMatchObject({
      changes: { trashRetentionDays: 7, allowSignup: false },
    })
    expect(entries.find((entry) => entry.action === 'auth.login_failed')?.actorEmail).toBe(
      'bob@example.com',
    )
    // Newest first.
    const ids = entries.map((entry) => entry.id)
    expect(ids).toEqual([...ids].sort((a, b) => b - a))

    // Filter by action and actor.
    const settingsAudit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?action=admin.settings.update',
      headers: headers(admin.cookie),
    })
    expect(settingsAudit.json().data.entries.map((entry: { action: string }) => entry.action)).toEqual([
      'admin.settings.update',
    ])
    const actorAudit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?actor=bob@example.com&action=auth.login',
      headers: headers(admin.cookie),
    })
    expect(actorAudit.json().data.entries.every((entry: { actorEmail: string }) => entry.actorEmail === 'bob@example.com')).toBe(true)

    // Cursor pagination: limit=2 then before=nextBefore returns disjoint older entries.
    const page1 = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?limit=2',
      headers: headers(admin.cookie),
    })
    const p1 = page1.json().data
    expect(p1.entries).toHaveLength(2)
    expect(typeof p1.nextBefore).toBe('number')
    const page2 = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/audit?limit=2&before=${p1.nextBefore}`,
      headers: headers(admin.cookie),
    })
    const p2 = page2.json().data
    expect(p2.entries).toHaveLength(2)
    expect(p2.entries[0].id).toBeLessThan(p1.entries[1].id)

    // Non-admin cannot read the audit log; invalid filters are rejected.
    const denied = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit',
      headers: headers(bob.cookie),
    })
    expect(denied.statusCode).toBe(403)
    const badLimit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?limit=0',
      headers: headers(admin.cookie),
    })
    expect(badLimit.statusCode).toBe(400)
    const badFrom = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/audit?from=not-a-date',
      headers: headers(admin.cookie),
    })
    expect(badFrom.statusCode).toBe(400)
  })

  it('persists settings across app restart and applies stored overrides on boot', async () => {
    const admin = await signup('admin@example.com')
    const patch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
      payload: { trashRetentionDays: 9, mountPurgeDays: 11, allowSignup: false },
    })
    expect(patch.statusCode).toBe(200)
    await app.close()

    const freshConfig = makeConfig()
    expect(freshConfig.trashRetentionDays).toBe(30)
    app = buildApp({ config: freshConfig, db, now: () => clock, logger: false })
    expect(freshConfig.trashRetentionDays).toBe(9)
    expect(freshConfig.mountPurgeDays).toBe(11)
    expect(freshConfig.allowSignup).toBe(false)
    const settings = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/settings',
      headers: headers(admin.cookie),
    })
    expect(settings.statusCode).toBe(200)
    expect(settings.json().data.settings).toMatchObject({
      trashRetentionDays: 9,
      mountPurgeDays: 11,
      allowSignup: false,
    })
  })
})
