import {
  API_PREFIX,
  ERROR_CODES,
  adminCreateUserRequestSchema,
  adminResetPasswordRequestSchema,
  adminUpdateUserRequestSchema,
  updateServerSettingsRequestSchema,
} from '@drivex/contract'
import {
  displayNameFromEmail,
  hashPassword,
  isValidEmail,
  newSessionToken,
  normalizeEmail,
  validateDisplayName,
  validatePassword,
} from '@drivex/core'
import {
  createUserWithDrive,
  findUserByEmail,
  getDriveUsage,
  getStorageStats,
  getUser,
  listAllUsers,
  listAuditLog,
  revokeAllSessionsForUser,
  updateUser,
  updateUserPassword,
  type Db,
  type User,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { issuePasswordResetToken } from '../account.ts'
import { writeAudit } from '../audit.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { inviteEmail, passwordResetUrl } from '../mail.ts'
import { serializeUser } from '../serialize.ts'
import { readServerSettings, updateServerSettings } from '../settings.ts'

function serializeAdminUser(db: Db, user: User) {
  const stats = getStorageStats(db, user.id)
  return {
    ...serializeUser(user),
    status: user.status,
    usedBytes: getDriveUsage(db, user.id),
    fileCount: stats.fileCount,
  }
}

export function registerAdminRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): User | null => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return null
    if (auth.user.role !== 'admin') {
      fail(reply, 403, ERROR_CODES.forbidden, 'Administrator access is required.')
      return null
    }
    return auth.user
  }

  // GET /admin/users — all accounts with usage + quota
  app.get(`${API_PREFIX}/admin/users`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const users = listAllUsers(db).map((user) => serializeAdminUser(db, user))
    return reply.send({ ok: true, data: { users } })
  })

  // POST /admin/users — create an account (password or invite link, role/quota override)
  app.post(`${API_PREFIX}/admin/users`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const parsed = parseBody(adminCreateUserRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.', {
        issues: [{ path: 'email', message: 'Enter a valid email address.' }],
      })
    }
    const invite = body.sendInvite === true || body.password === undefined
    let passwordValue: string | null = null
    if (!invite) {
      const password = validatePassword(body.password ?? '')
      if (!password.ok) {
        return fail(reply, 400, ERROR_CODES.validation, password.reason, {
          issues: [{ path: 'password', message: password.reason }],
        })
      }
      passwordValue = password.value
    } else if (body.password !== undefined) {
      // An explicit password was supplied alongside sendInvite — validate it too.
      const password = validatePassword(body.password)
      if (!password.ok) {
        return fail(reply, 400, ERROR_CODES.validation, password.reason, {
          issues: [{ path: 'password', message: password.reason }],
        })
      }
      passwordValue = password.value
    }
    let displayName = displayNameFromEmail(email)
    if (body.displayName !== undefined && body.displayName.trim().length > 0) {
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
    const ts = deps.now()
    const created = createUserWithDrive(db, {
      email,
      displayName,
      // Invited users get an unguessable random password until they redeem their link.
      passwordHash: hashPassword(passwordValue ?? newSessionToken()),
      now: ts,
      role: body.role ?? 'user',
      quotaBytes: body.quotaBytes ?? deps.config.defaultQuotaBytes,
    })
    let inviteUrl: string | undefined
    let emailed = false
    if (invite) {
      const token = issuePasswordResetToken(db, created.user.id, ts)
      inviteUrl = passwordResetUrl(deps.config.publicUrl, token)
      if (deps.mailer) {
        emailed = await deps.mailer.send({
          ...inviteEmail(deps.config.publicUrl, token, admin.displayName),
          to: email,
        })
      }
      writeAudit(deps, req, admin, 'admin.user.invite', { type: 'user', id: created.user.id }, {
        email,
        role: body.role ?? 'user',
        emailed,
      })
    } else {
      writeAudit(deps, req, admin, 'admin.user.create', { type: 'user', id: created.user.id }, {
        email,
        role: body.role ?? 'user',
        quotaBytes: created.user.quotaBytes,
      })
    }
    return reply.code(201).send({
      ok: true,
      data: {
        user: serializeAdminUser(db, created.user),
        ...(inviteUrl ? { inviteUrl, emailed } : {}),
      },
    })
  })

  // POST /admin/users/:id/password — set a new password and sign the user out everywhere
  app.post(`${API_PREFIX}/admin/users/:id/password`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const { id } = req.params as { id: string }
    const target = getUser(db, id)
    if (!target) return fail(reply, 404, ERROR_CODES.notFound, 'User not found.')
    const parsed = parseBody(adminResetPasswordRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const password = validatePassword(parsed.data.password)
    if (!password.ok) {
      return fail(reply, 400, ERROR_CODES.validation, password.reason, {
        issues: [{ path: 'password', message: password.reason }],
      })
    }
    const ts = deps.now()
    updateUserPassword(db, id, hashPassword(password.value))
    const revokeSessions = parsed.data.revokeSessions !== false
    const revoked = revokeSessions ? revokeAllSessionsForUser(db, id, ts) : 0
    writeAudit(deps, req, admin, 'admin.user.password_reset', { type: 'user', id }, {
      email: target.email,
      revokedSessions: revoked,
    })
    return reply.send({ ok: true, data: { user: serializeAdminUser(db, target) } })
  })

  // PATCH /admin/users/:id — change role, status, quota or display name
  app.patch(`${API_PREFIX}/admin/users/:id`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const { id } = req.params as { id: string }
    const target = getUser(db, id)
    if (!target) return fail(reply, 404, ERROR_CODES.notFound, 'User not found.')
    const parsed = parseBody(adminUpdateUserRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    if (id === admin.id && ((body.role !== undefined && body.role !== 'admin') || body.status === 'disabled')) {
      return fail(reply, 400, ERROR_CODES.validation, 'You cannot demote or disable your own admin account.')
    }
    if (body.role === 'user' && target.role === 'admin') {
      const otherAdmins = listAllUsers(db).filter(
        (user) => user.role === 'admin' && user.status === 'active' && user.id !== target.id,
      )
      if (otherAdmins.length === 0) {
        return fail(reply, 400, ERROR_CODES.validation, 'At least one active administrator is required.')
      }
    }
    let displayName: string | undefined
    if (body.displayName !== undefined) {
      const checked = validateDisplayName(body.displayName)
      if (!checked.ok) {
        return fail(reply, 400, ERROR_CODES.validation, checked.reason, {
          issues: [{ path: 'displayName', message: checked.reason }],
        })
      }
      displayName = checked.value
    }
    const updated = updateUser(db, id, {
      role: body.role,
      status: body.status,
      quotaBytes: body.quotaBytes,
      displayName,
    })
    if (!updated) return fail(reply, 404, ERROR_CODES.notFound, 'User not found.')
    writeAudit(deps, req, admin, 'admin.user.update', { type: 'user', id }, {
      email: target.email,
      ...(body.role !== undefined ? { role: body.role } : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.quotaBytes !== undefined ? { quotaBytes: body.quotaBytes } : {}),
      ...(body.displayName !== undefined ? { displayName } : {}),
    })
    return reply.send({ ok: true, data: { user: serializeAdminUser(db, updated) } })
  })

  // GET /admin/settings — effective runtime server settings
  app.get(`${API_PREFIX}/admin/settings`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    return reply.send({ ok: true, data: { settings: readServerSettings(db, deps.config) } })
  })

  // PATCH /admin/settings — update retention/quota/upload limits/signup toggle
  app.patch(`${API_PREFIX}/admin/settings`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const parsed = parseBody(updateServerSettingsRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const result = updateServerSettings(db, deps.config, parsed.data, deps.now())
    writeAudit(deps, req, admin, 'admin.settings.update', { type: 'settings', id: 'server' }, {
      changes: result.changes,
    })
    return reply.send({ ok: true, data: { settings: result.settings } })
  })

  // GET /admin/audit — newest-first audit log with cursor + filters
  app.get(`${API_PREFIX}/admin/audit`, async (req, reply) => {
    const admin = requireAdmin(req, reply)
    if (!admin) return
    const query = req.query as Record<string, string | undefined>
    const limitRaw = query.limit !== undefined ? Number(query.limit) : 50
    if (!Number.isFinite(limitRaw) || limitRaw < 1 || limitRaw > 200) {
      return fail(reply, 400, ERROR_CODES.validation, 'limit must be between 1 and 200.')
    }
    let before: number | undefined
    if (query.before !== undefined && query.before !== '') {
      const parsed = Number(query.before)
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return fail(reply, 400, ERROR_CODES.validation, 'Invalid before cursor.')
      }
      before = Math.floor(parsed)
    }
    let from: number | undefined
    let to: number | undefined
    for (const [key, target] of [['from', 'from'], ['to', 'to']] as const) {
      const raw = query[key]
      if (raw === undefined || raw === '') continue
      const ms = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw)
      if (!Number.isFinite(ms)) return fail(reply, 400, ERROR_CODES.validation, `Invalid ${key} timestamp.`)
      if (target === 'from') from = ms
      else to = ms
    }
    const action = query.action?.trim() || undefined
    const actor = query.actor?.trim() || undefined
    const page = listAuditLog(db, { limit: limitRaw, before, action, actor, from, to })
    return reply.send({
      ok: true,
      data: {
        entries: page.entries.map((entry) => ({
          id: entry.id,
          actorEmail: entry.actorEmail,
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
          detail: entry.detail,
          ip: entry.ip,
          createdAt: new Date(entry.createdAt).toISOString(),
        })),
        nextBefore: page.nextBefore,
      },
    })
  })
}
