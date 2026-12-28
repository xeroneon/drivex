import {
  API_PREFIX,
  ERROR_CODES,
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  loginTwoFactorRequestSchema,
  resetPasswordRequestSchema,
  signupRequestSchema,
  twoFactorCodeRequestSchema,
  twoFactorDisableRequestSchema,
  type AuthData,
  type MeData,
  type TwoFactorChallengeData,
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
  consumePasswordResetToken,
  consumeTotpRecovery,
  consumeTwoFactorChallenge,
  countUsers,
  createSession,
  createTwoFactorChallenge,
  createUserWithDrive,
  deletePasswordResetTokensForUser,
  deleteTotp,
  deleteTwoFactorChallengesForUser,
  enableTotp,
  findPasswordResetToken,
  findTwoFactorChallenge,
  findUserByEmail,
  getDriveUsage,
  getTotp,
  getUser,
  revokeAllSessionsForUser,
  updateTotpLastStep,
  updateUserPassword,
  upsertTotpSetup,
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
import { registerExportRoutes } from './routes/export.ts'
import { registerDiscoveryRoutes } from './routes/discovery.ts'
import { registerPublicLinkRoutes } from './routes/links.ts'
import { registerAiRoutes } from './routes/ai.ts'
import { registerImportRoutes } from './routes/import.ts'
import { registerNodeRoutes } from './routes/nodes.ts'
import { registerSharingRoutes } from './routes/sharing.ts'
import { registerTokenRoutes } from './routes/tokens.ts'
import { registerUploadRoutes } from './routes/uploads.ts'
import { registerWebDavRoutes } from './routes/webdav.ts'
import { serializeSession, serializeStorage, serializeUser } from './serialize.ts'
import { applyServerSettings } from './settings.ts'
import { issuePasswordResetToken, PASSWORD_RESET_EMAIL_RULE, PASSWORD_RESET_IP_RULE } from './account.ts'
import { createMailer, passwordResetEmail, type Mailer } from './mail.ts'
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUrl,
  verifyTotp,
} from './totp.ts'

export type AppOptions = {
  config: ApiConfig
  db: Db
  now?: () => number
  logger?: boolean
  /** Override the SMTP mailer (tests inject a fake; `null` disables mail). */
  mailer?: Mailer | null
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
const TWO_FACTOR_USER_RULE = { limit: 10, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
const TWO_FACTOR_IP_RULE = { limit: 30, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
const TWO_FACTOR_CHALLENGE_TTL_MS = 5 * 60_000
const TWO_FACTOR_PENDING_TTL_MS = 10 * 60_000
const PASSWORD_CHANGE_RULE = { limit: 10, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }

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

  const mailer = opts.mailer === undefined ? createMailer(config) : opts.mailer
  const deps = { db, config, now, mailer }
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

  const requireInteractive = (
    req: FastifyRequest,
    reply: FastifyReply,
  ): ReturnType<typeof requireAuth> => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return null
    if (!auth.session || !isInteractiveAuth(auth)) {
      void fail(reply, 403, ERROR_CODES.forbidden, 'Use a signed-in session to manage two-factor authentication.')
      return null
    }
    return auth
  }

  /** Verify a TOTP code or consume a one-time recovery code. */
  const verifySecondFactor = (
    userId: string,
    rawCode: string,
    ts: number,
  ): { method: 'totp' | 'recovery' } | null => {
    const record = getTotp(db, userId)
    if (!record || record.enabledAt === null) return null
    const totp = verifyTotp(record.secret, rawCode, ts, { lastUsedStep: record.lastUsedStep })
    if (totp) {
      updateTotpLastStep(db, userId, totp.step)
      return { method: 'totp' }
    }
    if (consumeTotpRecovery(db, userId, hashRecoveryCode(rawCode))) return { method: 'recovery' }
    return null
  }

  const twoFactorKeys = (userId: string, req: FastifyRequest): [string, string] => [
    `login:2fa:user:${userId}`,
    `login:2fa:ip:${req.ip ?? 'unknown'}`,
  ]

  const checkTwoFactorBlock = (
    userId: string,
    req: FastifyRequest,
    reply: FastifyReply,
  ): { seconds: number } | null => {
    const ts = now()
    const keys = twoFactorKeys(userId, req)
    const userCheck = rateLimitCheck(db, keys[0], TWO_FACTOR_USER_RULE, ts)
    const ipCheck = rateLimitCheck(db, keys[1], TWO_FACTOR_IP_RULE, ts)
    const blocked = userCheck.blocked ? userCheck : ipCheck.blocked ? ipCheck : null
    if (!blocked) return null
    const seconds = Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))
    reply.header('retry-after', String(seconds))
    return { seconds }
  }

  const hitTwoFactor = (userId: string, req: FastifyRequest): void => {
    const ts = now()
    const keys = twoFactorKeys(userId, req)
    rateLimitFailure(db, keys[0], TWO_FACTOR_USER_RULE, ts)
    rateLimitFailure(db, keys[1], TWO_FACTOR_IP_RULE, ts)
  }

  const clearTwoFactor = (userId: string, req: FastifyRequest): void => {
    for (const key of twoFactorKeys(userId, req)) rateLimitClear(db, key)
  }

  // ── Health ────────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/health`, async () => ({
    ok: true as const,
    data: { name: 'drivex' as const, version: config.version, status: 'ok' as const },
  }))

  // ── Auth ──────────────────────────────────────────────────────────────────
  // GET /auth/config — public feature flags the sign-in screen can rely on
  app.get(`${API_PREFIX}/auth/config`, async (_req, reply) => {
    return reply.send({
      ok: true,
      data: {
        passwordReset: mailer !== null,
        signup: config.allowSignup || countUsers(db) === 0,
      },
    })
  })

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
    const totp = getTotp(db, user.id)
    if (totp && totp.enabledAt !== null) {
      const started = now()
      const raw = newSessionToken()
      createTwoFactorChallenge(db, {
        tokenHash: hashToken(raw),
        userId: user.id,
        createdAt: started,
        expiresAt: started + TWO_FACTOR_CHALLENGE_TTL_MS,
      })
      writeAudit(deps, req, user, 'auth.login_2fa_challenge', { type: 'user', id: user.id }, {
        client: body.client ?? 'browser',
      })
      const data: TwoFactorChallengeData = {
        twoFactorRequired: true,
        challengeToken: raw,
        expiresAt: new Date(started + TWO_FACTOR_CHALLENGE_TTL_MS).toISOString(),
      }
      return reply.send({ ok: true, data })
    }
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    const { session, token } = issueSession(user.id, kind, body.deviceName, ts)
    writeAudit(deps, req, user, 'auth.login', { type: 'session', id: session.id }, { client: kind })
    return sendAuth(req, reply, 200, user, session, token, kind)
  })

  // POST /auth/login/2fa — finish a password login by proving a TOTP or recovery code.
  app.post(`${API_PREFIX}/auth/login/2fa`, async (req, reply) => {
    const parsed = parseBody(loginTwoFactorRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const ts = now()
    const challenge = findTwoFactorChallenge(db, hashToken(body.challengeToken), ts)
    if (!challenge) {
      return fail(
        reply,
        401,
        ERROR_CODES.twoFactorChallengeInvalid,
        'Your sign-in challenge expired. Sign in again.',
      )
    }
    const user = getUser(db, challenge.userId)
    if (!user || user.status !== 'active') {
      consumeTwoFactorChallenge(db, challenge.tokenHash, ts)
      return fail(
        reply,
        401,
        ERROR_CODES.twoFactorChallengeInvalid,
        'Your sign-in challenge expired. Sign in again.',
      )
    }
    const blocked = checkTwoFactorBlock(user.id, req, reply)
    if (blocked) {
      writeAudit(deps, req, user, 'auth.login_2fa_failed', { type: 'user', id: user.id }, {
        reason: 'rate_limited',
        retryAfterSeconds: blocked.seconds,
      })
      return fail(
        reply,
        429,
        ERROR_CODES.rateLimited,
        `Too many authentication attempts. Try again in ${blocked.seconds} second${blocked.seconds === 1 ? '' : 's'}.`,
        { retryAfterSeconds: blocked.seconds },
      )
    }
    const verified = verifySecondFactor(user.id, body.code, ts)
    if (!verified) {
      hitTwoFactor(user.id, req)
      writeAudit(deps, req, user, 'auth.login_2fa_failed', { type: 'user', id: user.id }, {
        reason: 'invalid_code',
      })
      return fail(reply, 401, ERROR_CODES.invalidTwoFactorCode, 'That authentication code is incorrect.')
    }
    consumeTwoFactorChallenge(db, challenge.tokenHash, ts)
    clearTwoFactor(user.id, req)
    const kind: SessionKind = body.client ?? 'browser'
    const { session, token } = issueSession(user.id, kind, body.deviceName, ts)
    writeAudit(deps, req, user, 'auth.login', { type: 'session', id: session.id }, {
      client: kind,
      method: `2fa:${verified.method}`,
    })
    return sendAuth(req, reply, 200, user, session, token, kind)
  })

  // ── Two-factor authentication management ─────────────────────────────────
  app.get(`${API_PREFIX}/auth/2fa`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const record = getTotp(db, auth.user.id)
    return reply.send({
      ok: true,
      data: { enabled: Boolean(record && record.enabledAt !== null), pending: Boolean(record && record.enabledAt === null) },
    })
  })

  app.post(`${API_PREFIX}/auth/2fa/setup`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const existing = getTotp(db, auth.user.id)
    if (existing && existing.enabledAt !== null) {
      return fail(reply, 409, ERROR_CODES.conflict, 'Two-factor authentication is already enabled.')
    }
    const secret = generateTotpSecret()
    const recoveryCodes = generateRecoveryCodes(8)
    const ts = now()
    upsertTotpSetup(db, {
      userId: auth.user.id,
      secret,
      recoveryHashes: recoveryCodes.map(hashRecoveryCode),
      now: ts,
    })
    writeAudit(deps, req, auth.user, 'auth.2fa_setup', { type: 'user', id: auth.user.id })
    return reply.send({
      ok: true,
      data: { secret, otpauthUrl: otpauthUrl(secret, auth.user.email), recoveryCodes },
    })
  })

  app.post(`${API_PREFIX}/auth/2fa/enable`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const parsed = parseBody(twoFactorCodeRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter the 6-digit code from your authenticator app.', parsed.details)
    }
    const record = getTotp(db, auth.user.id)
    if (!record || record.enabledAt !== null) {
      return fail(
        reply,
        record ? 409 : 400,
        record ? ERROR_CODES.conflict : ERROR_CODES.validation,
        record ? 'Two-factor authentication is already enabled.' : 'Start two-factor setup first.',
      )
    }
    const ts = now()
    if (ts - record.pendingAt > TWO_FACTOR_PENDING_TTL_MS) {
      return fail(reply, 400, ERROR_CODES.validation, 'Two-factor setup expired. Start setup again.')
    }
    const blocked = checkTwoFactorBlock(auth.user.id, req, reply)
    if (blocked) {
      return fail(
        reply,
        429,
        ERROR_CODES.rateLimited,
        `Too many authentication attempts. Try again in ${blocked.seconds} second${blocked.seconds === 1 ? '' : 's'}.`,
        { retryAfterSeconds: blocked.seconds },
      )
    }
    const verified = verifyTotp(record.secret, parsed.data.code, ts, { lastUsedStep: record.lastUsedStep })
    if (!verified) {
      hitTwoFactor(auth.user.id, req)
      return fail(reply, 401, ERROR_CODES.invalidTwoFactorCode, 'That authentication code is incorrect.')
    }
    enableTotp(db, auth.user.id, ts, verified.step)
    clearTwoFactor(auth.user.id, req)
    writeAudit(deps, req, auth.user, 'auth.2fa_enabled', { type: 'user', id: auth.user.id })
    return reply.send({ ok: true, data: { enabled: true } })
  })

  app.post(`${API_PREFIX}/auth/2fa/disable`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const parsed = parseBody(twoFactorDisableRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter your password and a current authentication code.', parsed.details)
    }
    const record = getTotp(db, auth.user.id)
    if (!record || record.enabledAt === null) {
      return fail(reply, 409, ERROR_CODES.conflict, 'Two-factor authentication is not enabled.')
    }
    const blocked = checkTwoFactorBlock(auth.user.id, req, reply)
    if (blocked) {
      return fail(
        reply,
        429,
        ERROR_CODES.rateLimited,
        `Too many authentication attempts. Try again in ${blocked.seconds} second${blocked.seconds === 1 ? '' : 's'}.`,
        { retryAfterSeconds: blocked.seconds },
      )
    }
    if (!verifyPassword(parsed.data.password, auth.user.passwordHash)) {
      hitTwoFactor(auth.user.id, req)
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'That password is incorrect.')
    }
    const verified = verifySecondFactor(auth.user.id, parsed.data.code, now())
    if (!verified) {
      hitTwoFactor(auth.user.id, req)
      return fail(reply, 401, ERROR_CODES.invalidTwoFactorCode, 'That authentication code is incorrect.')
    }
    deleteTotp(db, auth.user.id)
    deleteTwoFactorChallengesForUser(db, auth.user.id)
    clearTwoFactor(auth.user.id, req)
    writeAudit(deps, req, auth.user, 'auth.2fa_disabled', { type: 'user', id: auth.user.id })
    return reply.send({ ok: true, data: { enabled: false } })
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

  // POST /auth/password — self-service password change for a signed-in session
  app.post(`${API_PREFIX}/auth/password`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    if (!auth.session || !isInteractiveAuth(auth)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Use a signed-in session to change your password.')
    }
    const parsed = parseBody(changePasswordRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const user = getUser(db, auth.user.id)
    if (!user) return fail(reply, 401, ERROR_CODES.authRequired, 'Authentication required.')
    const ts = now()
    const changeKey = `password:change:${user.id}`
    const changeCheck = rateLimitCheck(db, changeKey, PASSWORD_CHANGE_RULE, ts)
    if (changeCheck.blocked) {
      const seconds = Math.max(1, Math.ceil(changeCheck.retryAfterMs / 1000))
      reply.header('retry-after', String(seconds))
      return fail(reply, 429, ERROR_CODES.rateLimited, retryMessage('Too many password attempts.', changeCheck.retryAfterMs), {
        retryAfterSeconds: seconds,
      })
    }
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      rateLimitFailure(db, changeKey, PASSWORD_CHANGE_RULE, ts)
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Current password is incorrect.')
    }
    const checked = validatePassword(parsed.data.newPassword)
    if (!checked.ok) {
      return fail(reply, 400, ERROR_CODES.validation, checked.reason, {
        issues: [{ path: 'newPassword', message: checked.reason }],
      })
    }
    if (verifyPassword(checked.value, user.passwordHash)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Choose a password different from your current one.', {
        issues: [{ path: 'newPassword', message: 'Choose a password different from your current one.' }],
      })
    }
    updateUserPassword(db, user.id, hashPassword(checked.value))
    deletePasswordResetTokensForUser(db, user.id)
    const revoked = revokeAllSessionsForUser(db, user.id, ts, auth.session.id)
    rateLimitClear(db, changeKey)
    writeAudit(deps, req, user, 'auth.password_changed', { type: 'user', id: user.id }, {
      revokedSessions: revoked,
    })
    return reply.send({ ok: true, data: { changed: true } })
  })

  // POST /auth/password/forgot — email a reset link (always generic; no user enumeration)
  app.post(`${API_PREFIX}/auth/password/forgot`, async (req, reply) => {
    if (!mailer) {
      return fail(
        reply,
        503,
        ERROR_CODES.mailUnavailable,
        'Password reset email is not configured on this server. Ask an administrator to reset your password.',
      )
    }
    const parsed = parseBody(forgotPasswordRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const email = normalizeEmail(parsed.data.email)
    if (!isValidEmail(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.', {
        issues: [{ path: 'email', message: 'Enter a valid email address.' }],
      })
    }
    const ts = now()
    const keys = [`reset:email:${email}`, `reset:ip:${req.ip ?? 'unknown'}`]
    const emailCheck = rateLimitCheck(db, keys[0]!, PASSWORD_RESET_EMAIL_RULE, ts)
    const ipCheck = rateLimitCheck(db, keys[1]!, PASSWORD_RESET_IP_RULE, ts)
    const blocked = emailCheck.blocked ? emailCheck : ipCheck.blocked ? ipCheck : null
    if (blocked) {
      const seconds = Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))
      reply.header('retry-after', String(seconds))
      return fail(reply, 429, ERROR_CODES.rateLimited, retryMessage('Too many reset requests.', blocked.retryAfterMs), {
        retryAfterSeconds: seconds,
      })
    }
    rateLimitFailure(db, keys[0]!, PASSWORD_RESET_EMAIL_RULE, ts)
    rateLimitFailure(db, keys[1]!, PASSWORD_RESET_IP_RULE, ts)
    const user = findUserByEmail(db, email)
    if (user && user.status === 'active') {
      const token = issuePasswordResetToken(db, user.id, ts)
      const message = passwordResetEmail(config.publicUrl, token)
      void mailer.send({ ...message, to: user.email })
      writeAudit(deps, req, { email }, 'auth.password_reset_requested', { type: 'user', id: user.id })
    }
    return reply.send({ ok: true, data: { sent: true } })
  })

  // POST /auth/password/reset — redeem a reset/invite token for a new password
  app.post(`${API_PREFIX}/auth/password/reset`, async (req, reply) => {
    const parsed = parseBody(resetPasswordRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const ts = now()
    const ipKey = `reset:ip:${req.ip ?? 'unknown'}`
    const ipCheck = rateLimitCheck(db, ipKey, PASSWORD_RESET_IP_RULE, ts)
    if (ipCheck.blocked) {
      const seconds = Math.max(1, Math.ceil(ipCheck.retryAfterMs / 1000))
      reply.header('retry-after', String(seconds))
      return fail(reply, 429, ERROR_CODES.rateLimited, retryMessage('Too many reset attempts.', ipCheck.retryAfterMs), {
        retryAfterSeconds: seconds,
      })
    }
    const record = findPasswordResetToken(db, hashToken(parsed.data.token), ts)
    if (!record) {
      rateLimitFailure(db, ipKey, PASSWORD_RESET_IP_RULE, ts)
      return fail(
        reply,
        400,
        ERROR_CODES.resetTokenInvalid,
        'This reset link is invalid or has expired. Request a new one.',
      )
    }
    const checked = validatePassword(parsed.data.newPassword)
    if (!checked.ok) {
      return fail(reply, 400, ERROR_CODES.validation, checked.reason, {
        issues: [{ path: 'newPassword', message: checked.reason }],
      })
    }
    const user = getUser(db, record.userId)
    if (!user || user.status !== 'active') {
      consumePasswordResetToken(db, record.tokenHash, ts)
      return fail(reply, 400, ERROR_CODES.resetTokenInvalid, 'This account is not available for password reset.')
    }
    updateUserPassword(db, user.id, hashPassword(checked.value))
    consumePasswordResetToken(db, record.tokenHash, ts)
    deletePasswordResetTokensForUser(db, user.id)
    const revoked = revokeAllSessionsForUser(db, user.id, ts)
    rateLimitClear(db, ipKey)
    writeAudit(deps, req, user, 'auth.password_reset', { type: 'user', id: user.id }, {
      revokedSessions: revoked,
    })
    return reply.send({ ok: true, data: { reset: true } })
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
  registerImportRoutes(app, deps)
  registerAiRoutes(app, deps)
  registerContentRoutes(app, deps)
  registerExportRoutes(app, deps)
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
