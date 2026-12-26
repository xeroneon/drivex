import {
  API_PREFIX,
  ERROR_CODES,
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
} from '@drivex/contract'
import {
  displayNameFromEmail,
  hashPassword,
  isValidEmail,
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
  updateUser,
  type Db,
  type User,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeUser } from '../serialize.ts'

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

  // POST /admin/users — create an account (optional role/quota override)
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
    const password = validatePassword(body.password)
    if (!password.ok) {
      return fail(reply, 400, ERROR_CODES.validation, password.reason, {
        issues: [{ path: 'password', message: password.reason }],
      })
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
    const created = createUserWithDrive(db, {
      email,
      displayName,
      passwordHash: hashPassword(password.value),
      now: deps.now(),
      role: body.role ?? 'user',
      quotaBytes: body.quotaBytes,
    })
    return reply.code(201).send({
      ok: true,
      data: { user: serializeAdminUser(db, created.user) },
    })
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
    return reply.send({ ok: true, data: { user: serializeAdminUser(db, updated) } })
  })
}
