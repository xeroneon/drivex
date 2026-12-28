import { resolve } from 'node:path'

export const DRIVEX_VERSION = '0.1.0'
export const DEFAULT_SESSION_TTL_DAYS = 30
export const DEFAULT_QUOTA_BYTES = 15 * 1024 * 1024 * 1024

export type SmtpSettings = {
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  from: string
}

export type OnlyOfficeSettings = {
  /** Public URL the browser loads the editor from. */
  publicUrl: string
  /** Internal URL the API uses to reach DocumentServer (e.g. http://onlyoffice-documentserver). */
  internalUrl: string
  /** Shared HS256 JWT secret configured in DocumentServer local.json. */
  jwtSecret: string
  /** Base URL DocumentServer uses to reach this API (document download + callback). */
  apiBaseUrl: string
}

export type AiSettings = {
  baseUrl: string
  apiKey: string
  model: string
  timeoutMs: number
  /** Stable relay-affinity session header (needed by OpenCode Go). */
  sessionId: string
}

export type ApiConfig = {
  port: number
  host: string
  dataDir: string
  publicUrl: string
  allowedOrigins: string[]
  allowSignup: boolean
  sessionTtlMs: number
  maxUploadBytes: number
  defaultQuotaBytes: number
  uploadChunkBytes: number
  uploadTtlMs: number
  trashRetentionDays: number
  mountPurgeDays: number
  logLevel: string
  version: string
  onlyOffice: OnlyOfficeSettings | null
  /** Optional SMTP settings for password-reset / invite / notification email. */
  smtp: SmtpSettings | null
  /** Send best-effort notification emails in addition to in-app + UnifiedPush. */
  emailNotifications: boolean
  /** Max time to wait on a UnifiedPush endpoint POST before dropping it. */
  pushTimeoutMs: number
  /** OpenAI-compatible inference endpoint for Ask DriveX; null when not configured. */
  ai: AiSettings | null
}

const MIB = 1024 * 1024

function intFromEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const publicUrl = (env.DRIVEX_PUBLIC_URL?.trim() || 'http://localhost:3200').replace(/\/+$/, '')
  const extraOrigins = (env.DRIVEX_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  let publicOrigin: string | null = null
  try {
    publicOrigin = new URL(publicUrl).origin
  } catch {
    publicOrigin = null
  }
  const ttlDays = Number(env.DRIVEX_SESSION_TTL_DAYS)
  const chunkBytes = intFromEnv(env.DRIVEX_UPLOAD_CHUNK_BYTES, 4 * MIB)
  const ttlHours = Number(env.DRIVEX_UPLOAD_TTL_HOURS)
  const trashDays = Number(env.DRIVEX_TRASH_RETENTION_DAYS)
  const mountPurgeDays = Number(env.DRIVEX_MOUNT_PURGE_DAYS)
  const defaultQuotaBytes = Number(env.DRIVEX_DEFAULT_QUOTA_BYTES)
  const port = intFromEnv(env.DRIVEX_PORT, 3201)
  const stripSlash = (value: string) => value.replace(/\/+$/, '')
  const smtpHost = env.DRIVEX_SMTP_HOST?.trim() || ''
  const smtpFrom = env.DRIVEX_SMTP_FROM?.trim() || ''
  const smtpPort = intFromEnv(env.DRIVEX_SMTP_PORT, 587)
  const smtpSecureRaw = env.DRIVEX_SMTP_SECURE?.trim().toLowerCase()
  const smtp: SmtpSettings | null =
    smtpHost && smtpFrom
      ? {
          host: smtpHost,
          port: smtpPort,
          secure: smtpSecureRaw === undefined || smtpSecureRaw === ''
            ? smtpPort === 465
            : smtpSecureRaw === 'true' || smtpSecureRaw === '1',
          user: env.DRIVEX_SMTP_USER?.trim() || '',
          password: env.DRIVEX_SMTP_PASSWORD ?? '',
          from: smtpFrom,
        }
      : null
  const onlyOfficePublic = env.DRIVEX_ONLYOFFICE_PUBLIC_URL?.trim()
  const onlyOfficeInternal = env.DRIVEX_ONLYOFFICE_URL?.trim()
  const onlyOfficeSecret = env.DRIVEX_ONLYOFFICE_JWT_SECRET?.trim()
  const internalApiUrl = stripSlash(env.DRIVEX_INTERNAL_URL?.trim() || `http://127.0.0.1:${port}`)
  const onlyOffice: OnlyOfficeSettings | null =
    onlyOfficePublic && onlyOfficeInternal && onlyOfficeSecret
      ? {
          publicUrl: stripSlash(onlyOfficePublic),
          internalUrl: stripSlash(onlyOfficeInternal),
          jwtSecret: onlyOfficeSecret,
          apiBaseUrl: internalApiUrl,
        }
      : null
  const aiBaseUrl = stripSlash(env.DRIVEX_AI_BASE_URL?.trim() || '')
  const aiModel = env.DRIVEX_AI_MODEL?.trim() || ''
  const ai: AiSettings | null =
    aiBaseUrl && aiModel
      ? {
          baseUrl: aiBaseUrl,
          apiKey: env.DRIVEX_AI_API_KEY?.trim() || '',
          model: aiModel,
          timeoutMs: Math.min(120_000, Math.max(5_000, intFromEnv(env.DRIVEX_AI_TIMEOUT_MS, 30_000))),
          sessionId: env.DRIVEX_AI_SESSION_ID?.trim() || '',
        }
      : null
  return {
    port,
    host: env.DRIVEX_HOST?.trim() || '127.0.0.1',
    dataDir: resolve(env.DRIVEX_DATA_DIR?.trim() || '.data'),
    publicUrl,
    allowedOrigins: extraOrigins.length > 0 ? extraOrigins : publicOrigin ? [publicOrigin] : [],
    allowSignup: (env.DRIVEX_ALLOW_SIGNUP ?? 'false').trim().toLowerCase() === 'true',
    sessionTtlMs:
      (Number.isFinite(ttlDays) && ttlDays > 0 ? ttlDays : DEFAULT_SESSION_TTL_DAYS) *
      24 *
      60 *
      60 *
      1000,
    maxUploadBytes: intFromEnv(env.DRIVEX_MAX_UPLOAD_BYTES, 2 * 1024 * MIB),
    defaultQuotaBytes:
      Number.isFinite(defaultQuotaBytes) && defaultQuotaBytes >= 0
        ? Math.floor(defaultQuotaBytes)
        : DEFAULT_QUOTA_BYTES,
    uploadChunkBytes: Math.min(Math.max(chunkBytes, 16 * 1024), 64 * MIB),
    uploadTtlMs: (Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours : 24) * 60 * 60 * 1000,
    trashRetentionDays:
      Number.isFinite(trashDays) && trashDays >= 1 ? Math.floor(trashDays) : 30,
    mountPurgeDays:
      Number.isFinite(mountPurgeDays) && mountPurgeDays >= 1 ? Math.floor(mountPurgeDays) : 30,
    logLevel: env.DRIVEX_LOG_LEVEL?.trim() || 'info',
    version: env.DRIVEX_VERSION?.trim() || DRIVEX_VERSION,
    onlyOffice,
    smtp,
    emailNotifications:
      (env.DRIVEX_EMAIL_NOTIFICATIONS ?? 'false').trim().toLowerCase() === 'true',
    pushTimeoutMs: intFromEnv(env.DRIVEX_PUSH_TIMEOUT_MS, 4000),
    ai,
  }
}

/**
 * True when a browser Origin is allowed to make a cookie-authenticated
 * mutating request: either explicitly allowed in config, or same-host as the
 * request itself (LAN access through the same reverse proxy).
 */
export function isOriginAllowed(
  origin: string | undefined,
  hostHeader: string | undefined,
  allowedOrigins: string[],
): boolean {
  if (!origin) return false
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.origin === 'null') return false
  if (allowedOrigins.includes(parsed.origin)) return true
  if (hostHeader) {
    const host = hostHeader.trim().toLowerCase()
    if (parsed.host.toLowerCase() === host) return true
  }
  return false
}

/**
 * Whether the session cookie should carry the `Secure` attribute for this
 * request. Honors X-Forwarded-Proto (tunnel/Caddy); falls back to the public
 * URL for public hostnames and plain HTTP for loopback/LAN addresses.
 */
export function cookieShouldBeSecure(
  headers: Record<string, string | string[] | undefined>,
  publicUrl: string,
): boolean {
  const raw = headers['x-forwarded-proto']
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim().toLowerCase()
  if (first === 'https') return true
  if (first === 'http') return false
  const hostHeader = Array.isArray(headers.host) ? headers.host[0] : headers.host
  const host = (hostHeader ?? '').split(':')[0]?.toLowerCase() ?? ''
  if (host === 'localhost' || host === '127.0.0.1' || /^[0-9.]+$/.test(host)) return false
  if (host.endsWith('.local') || host.endsWith('.lan')) return false
  return publicUrl.startsWith('https://')
}
