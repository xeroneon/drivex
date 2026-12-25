import {
  authResponseSchema,
  healthResponseSchema,
  meResponseSchema,
  sessionsResponseSchema,
} from '@drivex/contract'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { isOriginAllowed, loadConfig, type ApiConfig } from '../src/config.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

let db: Db
let app: FastifyInstance
let clock = T0

function makeConfig(overrides: Partial<ApiConfig> = {}): ApiConfig {
  return {
    ...loadConfig({
      DRIVEX_DATA_DIR: '/tmp/drivex-test-unused',
      DRIVEX_PUBLIC_URL: ORIGIN,
      DRIVEX_ALLOW_SIGNUP: 'true',
    }),
    ...overrides,
  }
}

function setup(configOverrides: Partial<ApiConfig> = {}) {
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  clock = T0
  app = buildApp({
    config: makeConfig(configOverrides),
    db,
    now: () => clock,
    logger: false,
  })
}

beforeEach(() => setup())

afterEach(async () => {
  await app.close()
  db.close()
})

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') throw new Error('missing set-cookie header')
  return value
}

function sessionTokenFrom(res: { headers: Record<string, unknown> }): string {
  const cookie = cookieFrom(res)
  const match = /dx_session=([^;]+)/.exec(cookie)
  if (!match?.[1]) throw new Error('missing session cookie')
  return match[1]
}

async function signupBrowser(email: string, extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, ...extra },
  })
}

async function signupDevice(email: string, deviceName = 'Pixel 9', extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, client: 'device', deviceName, ...extra },
  })
}

describe('health and fallbacks', () => {
  it('GET /api/v1/health matches the contract', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.statusCode).toBe(200)
    const parsed = healthResponseSchema.parse(res.json())
    expect(parsed.ok && parsed.data).toEqual({ name: 'drivex', version: '0.1.0', status: 'ok' })
  })

  it('unknown routes return the 404 envelope', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({
      ok: false,
      error: { code: 'not_found', message: 'Not found.' },
    })
  })

  it('protected endpoints require authentication', async () => {
    for (const [method, url] of [
      ['GET', '/api/v1/auth/me'],
      ['GET', '/api/v1/auth/sessions'],
      ['POST', '/api/v1/auth/logout'],
      ['DELETE', '/api/v1/auth/sessions/ses_whatever'],
    ] as const) {
      const res = await app.inject({ method, url })
      expect(res.statusCode).toBe(401)
      expect(res.json()).toMatchObject({ ok: false, error: { code: 'auth_required' } })
    }
  })
})

describe('signup (browser)', () => {
  it('creates the first user as admin, their My Drive, and a cookie session', async () => {
    const res = await signupBrowser('jane@example.com')
    expect(res.statusCode).toBe(201)
    const parsed = authResponseSchema.parse(res.json())
    if (!parsed.ok) throw new Error('expected ok')
    expect(parsed.data.user.role).toBe('admin')
    expect(parsed.data.user.email).toBe('jane@example.com')
    expect(parsed.data.user.displayName).toBe('Jane')
    expect(parsed.data.drives).toEqual([
      expect.objectContaining({ kind: 'personal', name: 'My Drive', role: 'owner' }),
    ])
    expect(parsed.data.session.kind).toBe('browser')
    expect(parsed.data.token).toBeUndefined()

    const cookie = cookieFrom(res)
    expect(cookie).toContain('dx_session=')
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('Max-Age=2592000')
    expect(cookie).not.toContain('Secure') // http://localhost dev origin

    // database side effects
    const users = db.prepare('SELECT id, email, role FROM users').all() as Array<{
      id: string
      email: string
      role: string
    }>
    expect(users).toHaveLength(1)
    const drives = db.prepare('SELECT id, kind, name, owner_id FROM drives').all() as Array<{
      id: string
      kind: string
      name: string
      owner_id: string
    }>
    expect(drives).toEqual([
      { id: parsed.data.drives[0]!.id, kind: 'personal', name: 'My Drive', owner_id: users[0]!.id },
    ])
    const root = db
      .prepare('SELECT kind, name, parent_id, drive_id FROM nodes WHERE drive_id = ?')
      .get(drives[0]!.id) as { kind: string; name: string; parent_id: string | null; drive_id: string }
    expect(root).toEqual({ kind: 'folder', name: 'My Drive', parent_id: null, drive_id: drives[0]!.id })

    // cookie works for /me
    const token = sessionTokenFrom(res)
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${token}` },
    })
    expect(me.statusCode).toBe(200)
    const meParsed = meResponseSchema.parse(me.json())
    expect(meParsed.ok && meParsed.data.user.email).toBe('jane@example.com')
  })

  it('makes later accounts regular users and normalizes email', async () => {
    await signupBrowser('first@example.com')
    const res = await signupBrowser('  Second@Example.COM ')
    expect(res.statusCode).toBe(201)
    const parsed = authResponseSchema.parse(res.json())
    expect(parsed.ok && parsed.data.user.role).toBe('user')
    expect(parsed.ok && parsed.data.user.email).toBe('second@example.com')
  })

  it('rejects duplicate emails', async () => {
    await signupBrowser('dup@example.com')
    const res = await signupBrowser('DUP@example.com')
    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ ok: false, error: { code: 'email_taken' } })
  })

  it('validates email, password and display name', async () => {
    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'not-an-email', password: PASSWORD },
    })
    expect(badEmail.statusCode).toBe(400)
    expect(badEmail.json()).toMatchObject({ ok: false, error: { code: 'validation_error' } })

    const shortPw = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'ok@example.com', password: 'short' },
    })
    expect(shortPw.statusCode).toBe(400)
    expect(shortPw.json().error.message).toMatch(/at least 8/)

    const badName = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'ok@example.com', password: PASSWORD, displayName: '   ' },
    })
    expect(badName.statusCode).toBe(400)
  })

  it('respects DRIVEX_ALLOW_SIGNUP=false after the first account exists', async () => {
    setup({ allowSignup: false })
    const first = await signupBrowser('first@example.com')
    expect(first.statusCode).toBe(201)
    const second = await signupBrowser('second@example.com')
    expect(second.statusCode).toBe(403)
    expect(second.json()).toMatchObject({ ok: false, error: { code: 'signup_disabled' } })
  })
})

describe('login, sessions and logout', () => {
  it('logs a device in with a bearer token (no cookie) and /me works with it', async () => {
    await signupBrowser('device@example.com')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'device@example.com', password: PASSWORD, client: 'device', deviceName: 'Pixel 9' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.headers['set-cookie']).toBeUndefined()
    const parsed = authResponseSchema.parse(res.json())
    if (!parsed.ok) throw new Error('expected ok')
    expect(parsed.data.session.kind).toBe('device')
    expect(parsed.data.session.deviceName).toBe('Pixel 9')
    expect(parsed.data.token).toMatch(/^dxs_/)

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${parsed.data.token}` },
    })
    expect(me.statusCode).toBe(200)
    const meParsed = meResponseSchema.parse(me.json())
    expect(meParsed.ok && meParsed.data.user.email).toBe('device@example.com')
  })

  it('rejects bad credentials and unknown emails with the same 401', async () => {
    await signupBrowser('login@example.com')
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'login@example.com', password: 'wrong password' },
    })
    expect(wrong.statusCode).toBe(401)
    expect(wrong.json()).toMatchObject({ ok: false, error: { code: 'invalid_credentials' } })
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'nobody@example.com', password: PASSWORD },
    })
    expect(unknown.statusCode).toBe(401)
    expect(unknown.json()).toMatchObject({ ok: false, error: { code: 'invalid_credentials' } })
  })

  it('logout with a bearer token revokes it', async () => {
    const signup = await signupDevice('phone@example.com')
    const token = authResponseSchema.parse(signup.json())
    if (!token.ok || !token.data.token) throw new Error('expected device token')
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${token.data.token}` },
    })
    expect(out.statusCode).toBe(200)
    expect(out.json()).toEqual({ ok: true, data: { revoked: true } })
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token.data.token}` },
    })
    expect(me.statusCode).toBe(401)
  })

  it('logout with a cookie requires a same-origin Origin header, then revokes and clears the cookie', async () => {
    const res = await signupBrowser('cookie@example.com')
    const token = sessionTokenFrom(res)

    const noOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: `dx_session=${token}` },
    })
    expect(noOrigin.statusCode).toBe(403)
    expect(noOrigin.json()).toMatchObject({ ok: false, error: { code: 'csrf_rejected' } })

    const crossSite = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: `dx_session=${token}`, origin: 'https://evil.example' },
    })
    expect(crossSite.statusCode).toBe(403)

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: `dx_session=${token}`, origin: ORIGIN },
    })
    expect(ok.statusCode).toBe(200)
    expect(String(ok.headers['set-cookie'])).toContain('Max-Age=0')

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${token}` },
    })
    expect(me.statusCode).toBe(401)
  })

  it('lists sessions per user and lets one device revoke another', async () => {
    const browser = await signupBrowser('multi@example.com')
    const cookieToken = sessionTokenFrom(browser)
    const device = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'multi@example.com', password: PASSWORD, client: 'device', deviceName: 'Pixel 9' },
    })
    const deviceData = authResponseSchema.parse(device.json())
    if (!deviceData.ok || !deviceData.data.token) throw new Error('expected device token')
    const deviceToken = deviceData.data.token

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/sessions',
      headers: { cookie: `dx_session=${cookieToken}` },
    })
    expect(list.statusCode).toBe(200)
    const parsed = sessionsResponseSchema.parse(list.json())
    if (!parsed.ok) throw new Error('expected ok')
    expect(parsed.data.sessions).toHaveLength(2)
    const current = parsed.data.sessions.find((s) => s.current)
    const other = parsed.data.sessions.find((s) => !s.current)
    expect(current?.kind).toBe('browser')
    expect(other?.kind).toBe('device')
    expect(other?.deviceName).toBe('Pixel 9')

    // revoke the device session from the browser session
    const revoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${other!.id}`,
      headers: { cookie: `dx_session=${cookieToken}`, origin: ORIGIN },
    })
    expect(revoke.statusCode).toBe(200)
    const deviceMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${deviceToken}` },
    })
    expect(deviceMe.statusCode).toBe(401)
    // current browser session still valid
    const browserMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${cookieToken}` },
    })
    expect(browserMe.statusCode).toBe(200)
  })

  it('cannot revoke another user’s session', async () => {
    const a = await signupBrowser('alice@example.com')
    const aToken = sessionTokenFrom(a)
    const b = await signupBrowser('bob@example.com')
    const bToken = sessionTokenFrom(b)
    const aList = sessionsResponseSchema.parse(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/auth/sessions',
          headers: { cookie: `dx_session=${aToken}` },
        })
      ).json(),
    )
    if (!aList.ok) throw new Error('expected ok')
    const aSessionId = aList.data.sessions[0]!.id

    const attempt = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${aSessionId}`,
      headers: { cookie: `dx_session=${bToken}`, origin: ORIGIN },
    })
    expect(attempt.statusCode).toBe(404)
    const aMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${aToken}` },
    })
    expect(aMe.statusCode).toBe(200)
  })

  it('rejects expired sessions', async () => {
    const res = await signupBrowser('expire@example.com')
    const token = sessionTokenFrom(res)
    db.prepare('UPDATE sessions SET expires_at = ?').run(T0 - 1)
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${token}` },
    })
    expect(me.statusCode).toBe(401)
  })

  it('slides the session expiry on use', async () => {
    const res = await signupBrowser('slide@example.com')
    const token = sessionTokenFrom(res)
    clock = T0 + 5 * 24 * 60 * 60 * 1000 // five days later
    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: `dx_session=${token}` },
    })
    const parsed = meResponseSchema.parse(me.json())
    if (!parsed.ok) throw new Error('expected ok')
    expect(new Date(parsed.data.session.expiresAt).getTime()).toBe(clock + 30 * 24 * 60 * 60 * 1000)
  })

  it('marks the cookie Secure behind an https proxy', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { host: 'drive.xeroneon.dev', 'x-forwarded-proto': 'https' },
      payload: { email: 'https@example.com', password: PASSWORD },
    })
    expect(res.statusCode).toBe(201)
    expect(cookieFrom(res)).toContain('Secure')
  })
})

describe('origin checks', () => {
  it('allows configured origins and same-host origins only', () => {
    expect(isOriginAllowed('http://localhost:3200', 'localhost:3201', ['http://localhost:3200'])).toBe(true)
    expect(isOriginAllowed('https://drive.xeroneon.dev', 'drive.xeroneon.dev', [])).toBe(true)
    expect(isOriginAllowed('https://evil.example', 'drive.xeroneon.dev', ['https://drive.xeroneon.dev'])).toBe(false)
    expect(isOriginAllowed(undefined, 'drive.xeroneon.dev', ['https://drive.xeroneon.dev'])).toBe(false)
    expect(isOriginAllowed('null', 'drive.xeroneon.dev', [])).toBe(false)
  })
})
