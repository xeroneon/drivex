import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'
import { totpCode } from '../src/totp.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'
const STEP = 30_000

let db: Db
let app: FastifyInstance
let dataDir: string
let clock = T0
let config: ApiConfig

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8-2fa-test-'))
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

async function login(email: string, password = PASSWORD, extra: Record<string, unknown> = {}) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password, ...extra },
  })
}

async function enroll(cookie: string) {
  const setup = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/2fa/setup',
    headers: headers(cookie, true),
    payload: '{}',
  })
  expect(setup.statusCode).toBe(200)
  const data = setup.json().data as { secret: string; otpauthUrl: string; recoveryCodes: string[] }
  const enable = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/2fa/enable',
    headers: headers(cookie, true),
    payload: { code: totpCode(data.secret, clock) },
  })
  expect(enable.statusCode).toBe(200)
  return data
}

async function twoFactorLogin(email: string, code: string, extra: Record<string, unknown> = {}) {
  const first = await login(email)
  expect(first.statusCode).toBe(200)
  const challenge = first.json().data as { twoFactorRequired?: boolean; challengeToken: string }
  expect(challenge.twoFactorRequired).toBe(true)
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login/2fa',
    payload: { challengeToken: challenge.challengeToken, code, ...extra },
  })
}

describe('TOTP two-factor authentication', () => {
  it('enrolls, challenges password logins, accepts TOTP/recovery codes once, expires challenges, and disables', async () => {
    const user = await signup('twofa@example.com')
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/2fa', headers: headers(user.cookie) })).json().data).toEqual({
      enabled: false,
      pending: false,
    })

    const setupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/setup',
      headers: headers(user.cookie, true),
      payload: '{}',
    })
    expect(setupRes.statusCode).toBe(200)
    const setup = setupRes.json().data as { secret: string; otpauthUrl: string; recoveryCodes: string[] }
    expect(setup.otpauthUrl).toContain('otpauth://totp/DriveX:twofa@example.com')
    expect(setup.recoveryCodes).toHaveLength(8)
    const pending = await app.inject({ method: 'GET', url: '/api/v1/auth/2fa', headers: headers(user.cookie) })
    expect(pending.json().data).toEqual({ enabled: false, pending: true })

    const badEnable = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/enable',
      headers: headers(user.cookie, true),
      payload: { code: '000000' },
    })
    expect(badEnable.statusCode).toBe(401)
    expect(badEnable.json().error.code).toBe('invalid_two_factor_code')

    const enable = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/enable',
      headers: headers(user.cookie, true),
      payload: { code: totpCode(setup.secret, clock) },
    })
    expect(enable.statusCode).toBe(200)
    expect(enable.json().data.enabled).toBe(true)
    const againSetup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/setup',
      headers: headers(user.cookie, true),
      payload: '{}',
    })
    expect(againSetup.statusCode).toBe(409)

    // Logout then password login returns a challenge instead of AuthData.
    const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: headers(user.cookie) })
    expect(logout.statusCode).toBe(200)
    const first = await login('twofa@example.com', PASSWORD, { client: 'device', deviceName: 'Pixel' })
    expect(first.statusCode).toBe(200)
    const challenge = first.json().data as { twoFactorRequired: boolean; challengeToken: string; expiresAt: string }
    expect(challenge.twoFactorRequired).toBe(true)
    expect(challenge.challengeToken.length).toBeGreaterThan(20)
    expect(cookieFrom(first)).toBe('')

    clock += STEP
    const badCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/2fa',
      payload: { challengeToken: challenge.challengeToken, code: '000000', client: 'device', deviceName: 'Pixel' },
    })
    expect(badCode.statusCode).toBe(401)
    expect(badCode.json().error.code).toBe('invalid_two_factor_code')

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/2fa',
      payload: {
        challengeToken: challenge.challengeToken,
        code: totpCode(setup.secret, clock),
        client: 'device',
        deviceName: 'Pixel',
      },
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().data.user.email).toBe('twofa@example.com')
    expect(ok.json().data.token).toBeTruthy()
    expect(ok.json().data.session.kind).toBe('device')

    // Challenge is consumed; replaying it fails.
    const reusedChallenge = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/2fa',
      payload: { challengeToken: challenge.challengeToken, code: setup.recoveryCodes[0]! },
    })
    expect(reusedChallenge.statusCode).toBe(401)
    expect(reusedChallenge.json().error.code).toBe('two_factor_challenge_invalid')

    // Fresh challenge with the same TOTP step is rejected (replay), recovery code works.
    const recovery1 = await twoFactorLogin('twofa@example.com', setup.recoveryCodes[0]!)
    expect(recovery1.statusCode).toBe(200)
    expect(recovery1.json().data.user.email).toBe('twofa@example.com')
    const reusedRecovery = await twoFactorLogin('twofa@example.com', setup.recoveryCodes[0]!)
    expect(reusedRecovery.statusCode).toBe(401)
    expect(reusedRecovery.json().error.code).toBe('invalid_two_factor_code')
    const recovery2 = await twoFactorLogin('twofa@example.com', setup.recoveryCodes[1]!)
    expect(recovery2.statusCode).toBe(200)

    // Expired challenges are refused.
    const expiring = await login('twofa@example.com')
    const expiringChallenge = expiring.json().data.challengeToken as string
    clock += 6 * 60_000
    const expired = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/2fa',
      payload: { challengeToken: expiringChallenge, code: setup.recoveryCodes[2]! },
    })
    expect(expired.statusCode).toBe(401)
    expect(expired.json().error.code).toBe('two_factor_challenge_invalid')

    // Disable needs the password and a fresh code.
    const wrongPassword = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/disable',
      headers: headers(recovery2.json().data.session ? cookieFrom(recovery2) : '', true),
      payload: { password: 'not the password', code: totpCode(setup.secret, clock) },
    })
    expect(wrongPassword.statusCode).toBe(401)
    const disable = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/disable',
      headers: headers(cookieFrom(recovery2), true),
      payload: { password: PASSWORD, code: totpCode(setup.secret, clock) },
    })
    expect(disable.statusCode).toBe(200)
    expect(disable.json().data.enabled).toBe(false)

    const plain = await login('twofa@example.com')
    expect(plain.statusCode).toBe(200)
    expect(plain.json().data.user.email).toBe('twofa@example.com')
    expect(plain.json().data.twoFactorRequired).toBeUndefined()
  })

  it('locks second-factor verification after repeated wrong codes', async () => {
    const user = await signup('limited@example.com')
    const setup = await enroll(user.cookie)
    await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: headers(user.cookie) })
    const first = await login('limited@example.com')
    const challengeToken = first.json().data.challengeToken as string
    for (let i = 0; i < 10; i += 1) {
      const wrong = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login/2fa',
        payload: { challengeToken, code: '000000' },
      })
      expect(wrong.statusCode).toBe(401)
    }
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login/2fa',
      payload: { challengeToken, code: setup.recoveryCodes[0]! },
    })
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json().error.code).toBe('rate_limited')
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0)

    // After lock expiry a fresh challenge + correct code succeeds.
    clock += 16 * 60_000
    const retry = await twoFactorLogin('limited@example.com', setup.recoveryCodes[0]!)
    expect(retry.statusCode).toBe(200)
  })
})
