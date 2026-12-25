import {
  API_PREFIX,
  ERROR_CODES,
  loginRequestSchema,
  signupRequestSchema,
  type AuthData,
  type MeData,
  type PublicUser,
  type SessionInfo,
} from '@drivex/contract'
import {
  displayNameFromEmail,
  hashPassword,
  hashToken,
  isValidEmail,
  newSessionToken,
  normalizeEmail,
  validateDisplayName,
  validatePassword,
  verifyPassword,
} from '@drivex/core'
import {
  countUsers,
  createSession,
  createUserWithDrive,
  findUserByEmail,
  listDrivesForUser,
  listSessionsForUser,
  revokeSessionForUser,
  type Db,
  type Session,
  type SessionKind,
  type User,
} from '@drivex/db'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import type { ZodType } from 'zod'
import {
  authenticate,
  clearCookieFor,
  cookieShouldBeSecure,
  fail,
  serializeSessionCookie,
  type AuthContext,
} from './auth.ts'
import type { ApiConfig } from './config.ts'

export type AppOptions = {
  config: ApiConfig
  db: Db
  now?: () => number
  logger?: boolean
}

const DUMMY_PASSWORD_HASH = hashPassword('drivex-timing-equalizer-not-a-real-password')

const iso = (ms: number): string => new Date(ms).toISOString()

function serializeUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    quotaBytes: user.quotaBytes,
    createdAt: iso(user.createdAt),
  }
}

function serializeSession(session: Session): SessionInfo {
  return {
    id: session.id,
    kind: session.kind,
    deviceName: session.deviceName,
    createdAt: iso(session.createdAt),
    lastUsedAt: iso(session.lastUsedAt),
    expiresAt: iso(session.expiresAt),
  }
}

function parseBody<T>(
  schema: ZodType<T>,
  body: unknown,
): { ok: true; data: T } | { ok: false; details: Record<string, unknown> } {
  const result = schema.safeParse(body ?? {})
  if (result.success) return { ok: true, data: result.data }
  return {
    ok: false,
    details: {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.') || '(body)',
        message: issue.message,
      })),
    },
  }
}

function deviceNameFor(kind: SessionKind, raw: string | undefined): string | null {
  if (kind !== 'device') return null
  const trimmed = raw?.trim()
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 80) : 'Android device'
}

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? ''
  return code.includes('SQLITE_CONSTRAINT')
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const { config, db } = opts
  const now = opts.now ?? (() => Date.now())
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: config.logLevel,
            redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
          },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  })

  const deps = { db, config, now }

  const requireAuth = (req: FastifyRequest, reply: FastifyReply): AuthContext | null => {
    const result = authenticate(req, deps)
    if (!result.ok) {
      void fail(reply, result.status, result.code, result.message)
      return null
    }
    return result.auth
  }

  const issueSession = (
    userId: string,
    kind: SessionKind,
    deviceName: string | undefined,
    ts: number,
  ): { session: Session; token: string } => {
    const token = newSessionToken()
    const session = createSession(db, {
      userId,
      tokenHash: hashToken(token),
      kind,
      deviceName: deviceNameFor(kind, deviceName),
      createdAt: ts,
      expiresAt: ts + config.sessionTtlMs,
    })
    return { session, token }
  }

  const sendAuth = (
    req: FastifyRequest,
    reply: FastifyReply,
    status: number,
    user: User,
    session: Session,
    token: string,
    kind: SessionKind,
  ) => {
    if (kind === 'browser') {
      reply.header(
        'set-cookie',
        serializeSessionCookie(token, {
          maxAgeSeconds: config.sessionTtlMs / 1000,
          secure: cookieShouldBeSecure(req.headers, config.publicUrl),
        }),
      )
    }
    const data: AuthData = {
      user: serializeUser(user),
      drives: listDrivesForUser(db, user.id),
      session: serializeSession(session),
      ...(kind === 'device' ? { token } : {}),
    }
    return reply.code(status).send({ ok: true, data })
  }

  // ── Health ────────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/health`, async () => ({
    ok: true as const,
    data: { name: 'drivex' as const, version: config.version, status: 'ok' as const },
  }))

  // ── Auth ──────────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/auth/signup`, async (req, reply) => {
    const parsed = parseBody(signupRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    if (!config.allowSignup && countUsers(db) > 0) {
      return fail(reply, 403, ERROR_CODES.signupDisabled, 'Sign-up is disabled on this server.')
    }
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.', {
        issues: [{ path: 'email', message: 'Enter a valid email address.' }],
      })
    }
    const password = validatePassword(body.password)
    if (!password.ok) {
      return fail(reply, 400, ERROR_CODES.validation, password.reason, {
        issues: [{ path: 'password', message: password.reason }],
      })
    }
    let displayName = displayNameFromEmail(email)
    if (body.displayName !== undefined) {
      const checked = validateDisplayName(body.displayName)
      if (!checked.ok) {
        return fail(reply, 400, ERROR_CODES.validation, checked.reason, {
          issues: [{ path: 'displayName', message: checked.reason }],
        })
      }
      displayName = checked.value
    }
    if (findUserByEmail(db, email)) {
      return fail(reply, 409, ERROR_CODES.emailTaken, 'An account with that email already exists.')
    }
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    let created: ReturnType<typeof createUserWithDrive>
    try {
      created = createUserWithDrive(db, {
        email,
        displayName,
        passwordHash: hashPassword(password.value),
        now: ts,
      })
    } catch (err) {
      if (isUniqueViolation(err)) {
        return fail(reply, 409, ERROR_CODES.emailTaken, 'An account with that email already exists.')
      }
      throw err
    }
    const { session, token } = issueSession(created.user.id, kind, body.deviceName, ts)
    return sendAuth(req, reply, 201, created.user, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/login`, async (req, reply) => {
    const parsed = parseBody(loginRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const email = normalizeEmail(body.email)
    const user = findUserByEmail(db, email)
    const valid = user
      ? verifyPassword(body.password, user.passwordHash)
      : (verifyPassword(body.password, DUMMY_PASSWORD_HASH) && false)
    if (!user || !valid) {
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Email or password is incorrect.')
    }
    if (user.status !== 'active') {
      return fail(reply, 403, ERROR_CODES.accountDisabled, 'This account is disabled.')
    }
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    const { session, token } = issueSession(user.id, kind, body.deviceName, ts)
    return sendAuth(req, reply, 200, user, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/logout`, async (req, reply) => {
    const auth = requireAuth(req, reply)
    if (!auth) return
    revokeSessionForUser(db, auth.session.id, auth.user.id, now())
    if (auth.transport === 'cookie') {
      reply.header('set-cookie', clearCookieFor(req, config))
    }
    return reply.send({ ok: true, data: { revoked: true } })
  })

  app.get(`${API_PREFIX}/auth/me`, async (req, reply) => {
    const auth = requireAuth(req, reply)
    if (!auth) return
    const data: MeData = {
      user: serializeUser(auth.user),
      drives: listDrivesForUser(db, auth.user.id),
      session: serializeSession(auth.session),
    }
    return reply.send({ ok: true, data })
  })

  app.get(`${API_PREFIX}/auth/sessions`, async (req, reply) => {
    const auth = requireAuth(req, reply)
    if (!auth) return
    const ts = now()
    const sessions = listSessionsForUser(db, auth.user.id)
      .filter((session) => session.revokedAt === null && session.expiresAt > ts)
      .map((session) => ({
        ...serializeSession(session),
        current: session.id === auth.session.id,
      }))
    return reply.send({ ok: true, data: { sessions } })
  })

  app.delete(`${API_PREFIX}/auth/sessions/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply)
    if (!auth) return
    const params = req.params as { id?: string }
    const id = params.id?.trim() ?? ''
    if (!id) return fail(reply, 404, ERROR_CODES.notFound, 'Session not found.')
    const revoked = revokeSessionForUser(db, id, auth.user.id, now())
    if (!revoked) return fail(reply, 404, ERROR_CODES.notFound, 'Session not found.')
    if (id === auth.session.id && auth.transport === 'cookie') {
      reply.header('set-cookie', clearCookieFor(req, config))
    }
    return reply.send({ ok: true, data: { id } })
  })

  // ── Fallbacks ─────────────────────────────────────────────────────────────
  app.setNotFoundHandler((_req, reply) => fail(reply, 404, ERROR_CODES.notFound, 'Not found.'))

  app.setErrorHandler((err, req, reply) => {
    const statusCode = (err as { statusCode?: number }).statusCode
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      const code = statusCode === 413 ? ERROR_CODES.payloadTooLarge : ERROR_CODES.validation
      return fail(reply, statusCode, code, statusCode === 413 ? 'Payload too large.' : 'Invalid request.')
    }
    req.log.error({ err }, 'unhandled error')
    return fail(reply, 500, ERROR_CODES.internal, 'Something went wrong.')
  })

  return app
}
