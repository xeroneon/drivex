import { describe, expect, it } from 'vitest'
import { hashPassword, hashToken, newSessionToken, verifyPassword } from '../src/crypto.ts'

describe('password hashing', () => {
  it('round-trips and uses a fresh salt each time', () => {
    const a = hashPassword('correct horse battery staple')
    const b = hashPassword('correct horse battery staple')
    expect(a).not.toBe(b)
    expect(a.startsWith('scrypt$')).toBe(true)
    expect(verifyPassword('correct horse battery staple', a)).toBe(true)
    expect(verifyPassword('correct horse battery stapl', a)).toBe(false)
    expect(verifyPassword('anything', 'not-a-hash')).toBe(false)
  })
})

describe('session tokens', () => {
  it('are opaque, unique and hashed with sha256', () => {
    const t1 = newSessionToken()
    const t2 = newSessionToken()
    expect(t1).not.toBe(t2)
    expect(t1.startsWith('dxs_')).toBe(true)
    expect(t1.length).toBeGreaterThan(40)
    expect(hashToken(t1)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(t1)).not.toBe(t1)
  })
})
