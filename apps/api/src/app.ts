import {
  API_PREFIX,
  ERROR_CODES,
  loginRequestSchema,
  signupRequestSchema,
  type AuthData,
  type MeData,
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
  getDriveUsage,
  listDrivesForUser,
  listSessionsForUser,
  rateLimitCheck,
  rateLimitClear,
  rateLimitFailure,
  revokeSessionForUser,
  type Db,
  type Session,
  type SessionKind,
  type User,
} from '@drivex/db'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import type { ApiConfig } from './config.ts'
import { clearCookieFor, cookieShouldBeSecure, effectiveSession, fail, isInteractiveAuth, requireAuth, serializeSessionCookie } from './auth.ts'
import { writeAudit } from './audit.ts'
import { parseBody } from './body.ts'
import { buildOpenApiDocument, renderOpenApiHtml } from './openapi.ts'
import { registerAdminRoutes } from './routes/admin.ts'
import { registerDriveRoutes } from './routes/drives.ts'
import { registerVolumeRoutes } from './routes/volumes.ts'
import { registerCommentRoutes } from './routes/comments.ts'
import { registerNotificationRoutes } from './routes/notifications.ts'
import { registerOnlyOfficeRoutes } from './routes/onlyoffice.ts'
import { registerTemplateRoutes } from './routes/templates.ts'
import { registerContentRoutes } from './routes/content.ts'
import { registerDiscoveryRoutes } from './routes/discovery.ts'
import { registerPublicLinkRoutes } from './routes/links.ts'
import { registerNodeRoutes } from './routes/nodes.ts'
import { registerSharingRoutes } from './routes/sharing.ts'
import { registerTokenRoutes } from './routes/tokens.ts'
import { registerUploadRoutes } from './routes/uploads.ts'
import { registerWebDavRoutes } from './routes/webdav.ts'
import { serializeSession, serializeStorage, serializeUser } from './serialize.ts'
import { applyServerSettings } from './settings.ts'

export type AppOptions = {
  config: ApiConfig
  db: Db
  now?: () => number
  logger?: boolean
}

const DUMMY_PASSWORD_HASH = hashPassword('drivex-timing-equalizer-not-a-real-password')

function deviceNameFor(kind: SessionKind, raw: string | undefined): string | null {
  if (kind !== 'device') return null
  const trimmed = raw?.trim()
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 80) : 'Android device'
}

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? ''
  return code.includes('SQLITE_CONSTRAINT')
}

const LOGIN_EMAIL_RULE = { limit: 5, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
const LOGIN_IP_RULE = { limit: 20, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }

function retryMessage(prefix: string, retryAfterMs: number): string {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000))
  return `${prefix} Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`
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
  applyServerSettings(db, config)

  // Raw stream parser for binary upload chunks; application/json keeps the default parser.
  app.addContentTypeParser('*', (_req, payload, done) => {
    done(null, payload)
  })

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
      storage: serializeStorage(getDriveUsage(db, user.id), user.quotaBytes),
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
        quotaBytes: config.defaultQuotaBytes,
      })
    } catch (err) {
      if (isUniqueViolation(err)) {
        return fail(reply, 409, ERROR_CODES.emailTaken, 'An account with that email already exists.')
      }
      throw err
    }
    const { session, token } = issueSession(created.user.id, kind, body.deviceName, ts)
    writeAudit(deps, req, created.user, 'auth.signup', { type: 'user', id: created.user.id }, { client: kind })
    return sendAuth(req, reply, 201, created.user, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/login`, async (req, reply) => {
    const parsed = parseBody(loginRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const email = normalizeEmail(body.email)
    const loginKeys = [`login:email:${email}`, `login:ip:${req.ip ?? 'unknown'}`]
    const emailCheck = rateLimitCheck(db, loginKeys[0]!, LOGIN_EMAIL_RULE, now())
    const ipCheck = rateLimitCheck(db, loginKeys[1]!, LOGIN_IP_RULE, now())
    const blocked = emailCheck.blocked ? emailCheck : ipCheck.blocked ? ipCheck : null
    if (blocked) {
      const seconds = Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))
      reply.header('retry-after', String(seconds))
      writeAudit(deps, req, { email }, 'auth.login_blocked', { type: 'user', id: null }, {
        retryAfterSeconds: seconds,
      })
      return fail(reply, 429, ERROR_CODES.rateLimited, retryMessage('Too many sign-in attempts.', blocked.retryAfterMs), {
        retryAfterSeconds: seconds,
      })
    }
    const user = findUserByEmail(db, email)
    const valid = user
      ? verifyPassword(body.password, user.passwordHash)
      : (verifyPassword(body.password, DUMMY_PASSWORD_HASH) && false)
    if (!user || !valid) {
      rateLimitFailure(db, loginKeys[0]!, LOGIN_EMAIL_RULE, now())
      rateLimitFailure(db, loginKeys[1]!, LOGIN_IP_RULE, now())
      writeAudit(deps, req, { email }, 'auth.login_failed', { type: 'user', id: user?.id ?? null }, { reason: 'invalid_credentials' })
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Email or password is incorrect.')
    }
    if (user.status !== 'active') {
      rateLimitFailure(db, loginKeys[0]!, LOGIN_EMAIL_RULE, now())
      rateLimitFailure(db, loginKeys[1]!, LOGIN_IP_RULE, now())
      writeAudit(deps, req, user, 'auth.login_failed', { type: 'user', id: user.id }, { reason: 'account_disabled' })
      return fail(reply, 403, ERROR_CODES.accountDisabled, 'This account is disabled.')
    }
    for (const key of loginKeys) rateLimitClear(db, key)
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    const { session, token } = issueSession(user.id, kind, body.deviceName, ts)
    writeAudit(deps, req, user, 'auth.login', { type: 'session', id: session.id }, { client: kind })
    return sendAuth(req, reply, 200, user, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/logout`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    if (!auth.session || !isInteractiveAuth(auth)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'App passwords cannot sign out interactive sessions.')
    }
    revokeSessionForUser(db, auth.session.id, auth.user.id, now())
    writeAudit(deps, req, auth.user, 'auth.logout', { type: 'session', id: auth.session.id })
    if (auth.transport === 'cookie') {
      reply.header('set-cookie', clearCookieFor(req, config))
    }
    return reply.send({ ok: true, data: { revoked: true } })
  })

  app.get(`${API_PREFIX}/auth/me`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const data: MeData = {
      user: serializeUser(auth.user),
      drives: listDrivesForUser(db, auth.user.id),
      storage: serializeStorage(getDriveUsage(db, auth.user.id), auth.user.quotaBytes),
      session: serializeSession(effectiveSession(auth, config, now())),
    }
    return reply.send({ ok: true, data })
  })

  app.get(`${API_PREFIX}/auth/sessions`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    if (!auth.session || !isInteractiveAuth(auth)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Use a signed-in session to manage devices.')
    }
    const ts = now()
    const currentSessionId = auth.session.id
    const sessions = listSessionsForUser(db, auth.user.id)
      .filter((session) => session.revokedAt === null && session.expiresAt > ts)
      .map((session) => ({
        ...serializeSession(session),
        current: session.id === currentSessionId,
      }))
    return reply.send({ ok: true, data: { sessions } })
  })

  app.delete(`${API_PREFIX}/auth/sessions/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    if (!auth.session || !isInteractiveAuth(auth)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Use a signed-in session to manage devices.')
    }
    const params = req.params as { id?: string }
    const id = params.id?.trim() ?? ''
    if (!id) return fail(reply, 404, ERROR_CODES.notFound, 'Session not found.')
    const revoked = revokeSessionForUser(db, id, auth.user.id, now())
    if (!revoked) return fail(reply, 404, ERROR_CODES.notFound, 'Session not found.')
    writeAudit(deps, req, auth.user, 'auth.session.revoke', { type: 'session', id })
    if (auth.session && id === auth.session.id && auth.transport === 'cookie') {
      reply.header('set-cookie', clearCookieFor(req, config))
    }
    return reply.send({ ok: true, data: { id } })
  })

  // ── Tokens, API docs & WebDAV (M6) ────────────────────────────────────────
  registerTokenRoutes(app, deps)
  registerWebDavRoutes(app, deps)
  registerVolumeRoutes(app, deps)
  registerDriveRoutes(app, deps)

  app.get(`${API_PREFIX}/openapi.json`, async (_req, reply) => {
    return reply.type('application/json; charset=utf-8').send(JSON.stringify(buildOpenApiDocument(config), null, 2))
  })
  app.get(`${API_PREFIX}/docs`, async (_req, reply) => {
    return reply.type('text/html; charset=utf-8').send(renderOpenApiHtml(config))
  })

  // ── Files (M1) ────────────────────────────────────────────────────────────
  registerNodeRoutes(app, deps)
  registerContentRoutes(app, deps)
  registerUploadRoutes(app, deps)
  registerDiscoveryRoutes(app, deps)
  registerSharingRoutes(app, deps)
  registerPublicLinkRoutes(app, deps)
  registerAdminRoutes(app, deps)
  registerCommentRoutes(app, deps)
  registerTemplateRoutes(app, deps)
  registerOnlyOfficeRoutes(app, deps)
  registerNotificationRoutes(app, deps)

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
