/**
 * Input validation helpers shared by the API (and mirrored by clients).
 * Pure and dependency-free so the rules stay unit-testable.
 */
export const MAX_NAME_BYTES = 255
export const MAX_EMAIL_LENGTH = 254
export const MAX_DISPLAY_NAME_LENGTH = 80
export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_LENGTH = 200

export type ValidationResult = { ok: true; value: string } | { ok: false; reason: string }

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email)
  if (normalized.length < 3 || normalized.length > MAX_EMAIL_LENGTH) return false
  if (/\s/.test(normalized)) return false
  return /^[^@]+@[^@]+\.[^@]+$/.test(normalized)
}

export function validatePassword(password: string): ValidationResult {
  if (typeof password !== 'string') return { ok: false, reason: 'password must be a string' }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, reason: `password must be at least ${MIN_PASSWORD_LENGTH} characters` }
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, reason: `password must be at most ${MAX_PASSWORD_LENGTH} characters` }
  }
  return { ok: true, value: password }
}

export function validateDisplayName(name: string): ValidationResult {
  if (typeof name !== 'string') return { ok: false, reason: 'display name must be a string' }
  const trimmed = name.trim().replace(/\s+/g, ' ')
  if (trimmed.length === 0) return { ok: false, reason: 'display name cannot be empty' }
  if (hasControlCharacters(trimmed)) {
    return { ok: false, reason: 'display name cannot contain control characters' }
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return { ok: false, reason: `display name must be at most ${MAX_DISPLAY_NAME_LENGTH} characters` }
  }
  return { ok: true, value: trimmed }
}

/**
 * File/folder name rules (docs/PLAN.md §4.2). Managed drives allow duplicate
 * names in one folder; this only enforces what a single name may contain.
 */
export function validateNodeName(name: string): ValidationResult {
  if (typeof name !== 'string') return { ok: false, reason: 'name must be a string' }
  const trimmed = name.trim()
  if (trimmed.length === 0) return { ok: false, reason: 'name cannot be empty' }
  if (trimmed === '.' || trimmed === '..') return { ok: false, reason: 'name is reserved' }
  if (trimmed.includes('/')) return { ok: false, reason: 'name cannot contain "/"' }
  if (hasControlCharacters(trimmed)) {
    return { ok: false, reason: 'name cannot contain control characters' }
  }
  if (Buffer.byteLength(trimmed, 'utf8') > MAX_NAME_BYTES) {
    return { ok: false, reason: `name must be at most ${MAX_NAME_BYTES} bytes` }
  }
  return { ok: true, value: trimmed }
}

/** "jane.doe@example.com" → "Jane Doe" when no display name was provided. */
export function displayNameFromEmail(email: string): string {
  const local = normalizeEmail(email).split('@')[0] ?? ''
  const cleaned = local.replace(/[._-]+/g, ' ').trim()
  if (!cleaned) return 'User'
  const titled = cleaned
    .split(/\s+/)
    .map((word) => (word[0] ?? '').toUpperCase() + word.slice(1))
    .join(' ')
  return titled.slice(0, MAX_DISPLAY_NAME_LENGTH)
}
