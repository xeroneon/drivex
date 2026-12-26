import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** RFC 4648 base32 (no padding) used by authenticator apps. */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(bytes: Buffer): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[=\s-]/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const index = BASE32_ALPHABET.indexOf(ch)
    if (index < 0) return Buffer.alloc(0)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20))
}

function hotp(secret: Buffer, counter: number, digits = 6): string {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', secret).update(message).digest()
  const offset = (digest[digest.length - 1] as number) & 0x0f
  const binary =
    ((digest[offset] as number) & 0x7f) * 0x1000000 +
    ((digest[offset + 1] as number) * 0x10000) +
    ((digest[offset + 2] as number) * 0x100) +
    (digest[offset + 3] as number)
  return String(binary % 10 ** digits).padStart(digits, '0')
}

export function totpCode(secretBase32: string, nowMs: number, period = 30, digits = 6): string {
  const secret = base32Decode(secretBase32)
  if (secret.length === 0) return ''
  return hotp(secret, Math.floor(nowMs / 1000 / period), digits)
}

export function totpStep(nowMs: number, period = 30): number {
  return Math.floor(nowMs / 1000 / period)
}

/**
 * Verify a 6-digit TOTP code within ±`window` steps. `lastUsedStep` prevents
 * replaying an accepted code on the same or an older step.
 */
export function verifyTotp(
  secretBase32: string,
  rawCode: string,
  nowMs: number,
  opts: { lastUsedStep?: number | null; window?: number; period?: number } = {},
): { step: number } | null {
  const code = rawCode.replace(/[\s-]/g, '')
  if (!/^\d{6}$/.test(code)) return null
  const secret = base32Decode(secretBase32)
  if (secret.length === 0) return null
  const period = opts.period ?? 30
  const window = opts.window ?? 1
  const current = totpStep(nowMs, period)
  const provided = Buffer.from(code)
  for (let delta = -window; delta <= window; delta += 1) {
    const step = current + delta
    if (step < 0) continue
    if (opts.lastUsedStep != null && step <= opts.lastUsedStep) continue
    const candidate = Buffer.from(hotp(secret, step))
    if (candidate.length === provided.length && timingSafeEqual(candidate, provided)) {
      return { step }
    }
  }
  return null
}

export function otpauthUrl(secretBase32: string, accountEmail: string, issuer = 'DriveX'): string {
  const label = encodeURI(`${issuer}:${accountEmail}`)
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  })
  return `otpauth://totp/${label}?${params.toString()}`
}

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = []
  for (let i = 0; i < count; i += 1) {
    const raw = randomBytes(4).toString('hex')
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`)
  }
  return codes
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function hashRecoveryCode(raw: string): string {
  return createHash('sha256').update(normalizeRecoveryCode(raw)).digest('hex')
}
