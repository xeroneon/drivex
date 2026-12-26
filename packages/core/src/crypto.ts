/**
 * Password hashing and opaque token helpers (docs/PLAN.md §4.1, §6).
 * scrypt with a per-password random salt; session tokens are random 256-bit
 * values and only their SHA-256 is ever stored.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const KEY_LENGTH = 64
const SALT_BYTES = 16

export function hashPassword(password: string): string {
  const salt = randomBytes(SALT_BYTES)
  const hash = scryptSync(password, salt, KEY_LENGTH, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P })
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('hex'), hash.toString('hex')].join(
    '$',
  )
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = stored.split('$')
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false
    const n = Number(parts[1])
    const r = Number(parts[2])
    const p = Number(parts[3])
    const salt = Buffer.from(parts[4] ?? '', 'hex')
    const expected = Buffer.from(parts[5] ?? '', 'hex')
    if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false
    if (salt.length === 0 || expected.length === 0) return false
    const actual = scryptSync(password, salt, expected.length, { N: n, r, p })
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/** New opaque session token. Returned to the client once; only its hash is stored. */
export function newSessionToken(): string {
  return `dxs_${randomBytes(32).toString('base64url')}`
}

/** Opaque token for a public share link (returned in the URL; capability secret). */
export function newLinkToken(): string {
  return `dxl_${randomBytes(24).toString('base64url')}`
}

/**
 * App password / REST API token (docs/PLAN.md §4.1, §5.10). Returned once to
 * the user; only its SHA-256 hash is stored. `dx_` distinguishes it from a
 * device session bearer (`dxs_`).
 */
export function newApiToken(): string {
  return `dx_${randomBytes(32).toString('base64url')}`
}
