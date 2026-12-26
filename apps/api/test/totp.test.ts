import { describe, expect, it } from 'vitest'
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  otpauthUrl,
  totpCode,
  verifyTotp,
} from '../src/totp.ts'

describe('TOTP helpers', () => {
  it('round-trips base32 and matches the RFC 6238 SHA-1 vector', () => {
    const bytes = Buffer.from('12345678901234567890', 'ascii')
    const secret = base32Encode(bytes)
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
    expect(base32Decode(secret).equals(bytes)).toBe(true)
    // T = 59s, 30s period → counter 1, 8-digit SHA-1 TOTP = 94287082.
    expect(totpCode(secret, 59_000, 30, 8)).toBe('94287082')
    expect(totpCode(generateTotpSecret(), Date.now())).toMatch(/^\d{6}$/)
  })

  it('verifies within the window and rejects replay or malformed input', () => {
    const secret = generateTotpSecret()
    const now = 1_800_000_000_000
    const code = totpCode(secret, now)
    expect(verifyTotp(secret, code, now)).toEqual({ step: Math.floor(now / 30_000) })
    expect(verifyTotp(secret, code.replace(/(\d{3})/, '$1 '), now)).not.toBeNull()
    expect(verifyTotp(secret, 'abcdef', now)).toBeNull()
    expect(verifyTotp(secret, '12', now)).toBeNull()
    expect(verifyTotp('not-base32!!', code, now)).toBeNull()
    const step = Math.floor(now / 30_000)
    expect(verifyTotp(secret, code, now, { lastUsedStep: step })).toBeNull()
    // Neighbouring step is accepted during its own window.
    const next = totpCode(secret, now + 30_000)
    expect(verifyTotp(secret, next, now + 30_000, { lastUsedStep: step })).toEqual({ step: step + 1 })
  })

  it('generates and normalizes one-time recovery codes', () => {
    const codes = generateRecoveryCodes(8)
    expect(new Set(codes).size).toBe(8)
    for (const code of codes) {
      expect(code).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}$/)
      expect(normalizeRecoveryCode(code.toUpperCase())).toMatch(/^[0-9a-f]{8}$/)
      expect(hashRecoveryCode(code)).toBe(hashRecoveryCode(` ${code.replace('-', ' ')} `))
    }
    expect(otpauthUrl('ABCDEF', 'a@example.com')).toMatch(
      /^otpauth:\/\/totp\/DriveX:a@example\.com\?secret=ABCDEF&issuer=DriveX/,
    )
  })
})
