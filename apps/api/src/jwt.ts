import { createHmac, timingSafeEqual } from 'node:crypto'

/** Minimal HS256 JWT (OnlyOffice signs configs/callbacks with HS256). */

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url')
}

export function signJwt(payload: Record<string, unknown>, secret: string, ttlSeconds?: number): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const bodyPayload = { ...payload }
  if (ttlSeconds !== undefined) bodyPayload.exp = Math.floor(Date.now() / 1000) + ttlSeconds
  const body = b64url(JSON.stringify(bodyPayload))
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url')
  return `${header}.${body}.${signature}`
}

export type JwtVerifyResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; reason: string }

export function verifyJwt(token: string, secret: string): JwtVerifyResult {
  const parts = token.split('.')
  if (parts.length !== 3) return { ok: false, reason: 'malformed token' }
  const [headerPart, bodyPart, signaturePart] = parts as [string, string, string]
  let header: { alg?: string }
  try {
    header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8')) as { alg?: string }
  } catch {
    return { ok: false, reason: 'bad header' }
  }
  if (header.alg !== 'HS256') return { ok: false, reason: 'unsupported algorithm' }
  const expected = createHmac('sha256', secret).update(`${headerPart}.${bodyPart}`).digest()
  let actual: Buffer
  try {
    actual = Buffer.from(signaturePart, 'base64url')
  } catch {
    return { ok: false, reason: 'bad signature encoding' }
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, reason: 'bad signature' }
  }
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(Buffer.from(bodyPart, 'base64url').toString('utf8')) as Record<string, unknown>
  } catch {
    return { ok: false, reason: 'bad payload' }
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
    return { ok: false, reason: 'expired' }
  }
  return { ok: true, payload }
}
