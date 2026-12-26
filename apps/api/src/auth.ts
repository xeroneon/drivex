import { ERROR_CODES, type ErrorCode } from '@drivex/contract'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { hashToken } from '@drivex/core'
import {
  findSessionWithUserByTokenHash,
  touchSession,
  type Db,
  type Session,
  type User,
} from '@drivex/db'
import { cookieShouldBeSecure, isOriginAllowed, type ApiConfig } from './config.ts'

export const SESSION_COOKIE = 'dx_session'

export type AuthTransport = 'cookie' | 'bearer'
export type AuthContext = {
  user: User
  session: Session
  transport: AuthTransport
}

export type AuthFailure = {
  ok: false
  status: number
  code: ErrorCode
  message: string
}

export type AuthResult = { ok: true; auth: AuthContext } | AuthFailure

export type AuthDeps = { db: Db; config: ApiConfig; now: () => number }

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    const name = part.slice(0, eq).trim()
    const value = part.slice(eq + 1).trim()
    if (!name) continue
    try {
      out[name] = decodeURIComponent(value)
    } catch {
      out[name] = value
    }
  }
  return out
}

export function serializeSessionCookie(
  token: string,
  opts: { maxAgeSeconds: number; secure: boolean },
): string {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`,
  ]
  if (opts.secure) parts.push('Secure')
  return parts.join('; ')
}

export function serializeClearedSessionCookie(secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0']
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

function failure(status: number, code: ErrorCode, message: string): AuthFailure {
  return { ok: false, status, code, message }
}

function checkSession(session: Session, nowMs: number): boolean {
  if (session.revokedAt !== null) return false
  if (session.expiresAt <= nowMs) return false
  return true
}

/**
 * Resolve the caller from an `Authorization: Bearer` token or the
 * `dx_session` cookie. Bearer takes precedence when the header is present.
 * Cookie-authenticated mutations are checked against the request Origin.
 */
export function authenticate(req: FastifyRequest, deps: AuthDeps): AuthResult {
  const { db, config } = deps
  const nowMs = deps.now()

  const authorization = req.headers.authorization
  if (typeof authorization === 'string' && authorization.trim().length > 0) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    const token = match?.[1]?.trim()
    if (!token) {
      return failure(401, ERROR_CODES.authRequired, 'Authentication required.')
    }
    return resolveToken(db, config, nowMs, token, 'bearer')
  }

  const cookies = parseCookies(req.headers.cookie)
  const token = cookies[SESSION_COOKIE]
  if (!token) return failure(401, ERROR_CODES.authRequired, 'Authentication required.')

  // CSRF guard for cookie-authenticated mutations.
  if (MUTATING_METHODS.has(req.method.toUpperCase())) {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined
    if (!isOriginAllowed(origin, host, config.allowedOrigins)) {
      return failure(403, ERROR_CODES.csrfRejected, 'Cross-site request rejected.')
    }
  }

  return resolveToken(db, config, nowMs, token, 'cookie')
}

function resolveToken(
  db: Db,
  config: ApiConfig,
  nowMs: number,
  token: string,
  transport: AuthTransport,
): AuthResult {
  const found = findSessionWithUserByTokenHash(db, hashToken(token))
  if (!found) return failure(401, ERROR_CODES.authRequired, 'Authentication required.')
  const { session, user } = found
  if (!checkSession(session, nowMs)) {
    return failure(401, ERROR_CODES.authRequired, 'Authentication required.')
  }
  if (user.status !== 'active') {
    return failure(403, ERROR_CODES.accountDisabled, 'This account is disabled.')
  }
  // Sliding expiry: every authenticated request extends the session.
  const expiresAt = nowMs + config.sessionTtlMs
  touchSession(db, session.id, nowMs, expiresAt)
  const touched: Session = { ...session, lastUsedAt: nowMs, expiresAt }
  return { ok: true, auth: { user, session: touched, transport } }
}

export function requireAuth(
  req: FastifyRequest,
  reply: FastifyReply,
  deps: AuthDeps,
): AuthContext | null {
  const result = authenticate(req, deps)
  if (!result.ok) {
    void fail(reply, result.status, result.code, result.message)
    return null
  }
  return result.auth
}

export function clearCookieFor(
  req: FastifyRequest,
  config: ApiConfig,
): string {
  return serializeClearedSessionCookie(cookieShouldBeSecure(req.headers, config.publicUrl))
}

export { cookieShouldBeSecure }
export function fail(
  reply: FastifyReply,
  status: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
) {
  const error = details ? { code, message, details } : { code, message }
  return reply.code(status).send({ ok: false, error })
}
