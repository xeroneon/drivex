import {
  API_PREFIX,
  ERROR_CODES,
  addDriveMemberRequestSchema,
  createSharedDriveRequestSchema,
  updateDriveMemberRequestSchema,
} from '@drivex/contract'
import { normalizeEmail, validateNodeName } from '@drivex/core'
import {
  createSharedDrive,
  deleteSharedDrive,
  emptyTrashForDrive,
  findUserByEmail,
  getDrive,
  listDriveMembers,
  listDrivesForUser,
  listTrash,
  removeDriveMember,
  renameDrive,
  upsertDriveMember,
  type Db,
  type Drive,
  type User,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { driveRole } from '../access.ts'
import { writeAudit } from '../audit.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { iso, serializeNode } from '../serialize.ts'

function accessibleDrive(db: Db, user: User, driveId: string, _now: number): { drive: Drive; role: string } | null {
  const drive = getDrive(db, driveId)
  if (!drive) return null
  const role = driveRole(db, user, drive)
  if (!role) return null
  return { drive, role }
}

function driveSummaryFor(db: Db, userId: string, driveId: string) {
  return listDrivesForUser(db, userId).find((drive) => drive.id === driveId) ?? null
}

export function registerDriveRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  // GET /drives — drives visible to the caller (personal, shared, mount)
  app.get(`${API_PREFIX}/drives`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    return reply.send({ ok: true, data: { drives: listDrivesForUser(db, auth.user.id) } })
  })

  // POST /drives — create a shared drive (caller becomes organizer)
  app.post(`${API_PREFIX}/drives`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createSharedDriveRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = validateNodeName(parsed.data.name)
    if (!name.ok) {
      return fail(reply, 400, ERROR_CODES.validation, name.reason, {
        issues: [{ path: 'name', message: name.reason }],
      })
    }
    const drive = createSharedDrive(db, { name: name.value, ownerId: auth.user.id, now: deps.now() })
    writeAudit(deps, req, auth.user, 'drive.create', { type: 'drive', id: drive.id }, { name: name.value })
    return reply.code(201).send({ ok: true, data: { drive } })
  })

  // PATCH /drives/:id — rename a shared/mount drive
  app.patch(`${API_PREFIX}/drives/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.drive.kind === 'personal') {
      return fail(reply, 400, ERROR_CODES.validation, 'A personal drive cannot be renamed.')
    }
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can rename this drive.')
    }
    const parsed = parseBody(createSharedDriveRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = validateNodeName(parsed.data.name)
    if (!name.ok) {
      return fail(reply, 400, ERROR_CODES.validation, name.reason, {
        issues: [{ path: 'name', message: name.reason }],
      })
    }
    const previousName = access.drive.name
    renameDrive(db, id, name.value)
    writeAudit(deps, req, auth.user, 'drive.rename', { type: 'drive', id }, {
      name: name.value,
      previousName,
    })
    return reply.send({
      ok: true,
      data: { drive: driveSummaryFor(db, auth.user.id, id) },
    })
  })

  // DELETE /drives/:id — delete a shared drive (owner or admin)
  app.delete(`${API_PREFIX}/drives/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.drive.kind !== 'shared') {
      return fail(reply, 400, ERROR_CODES.validation, 'Only shared drives can be deleted here.')
    }
    if (access.drive.ownerId !== auth.user.id && auth.user.role !== 'admin') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only the drive owner can delete it.')
    }
    const driveName = access.drive.name
    deleteSharedDrive(db, id)
    writeAudit(deps, req, auth.user, 'drive.delete', { type: 'drive', id }, { name: driveName })
    return reply.send({ ok: true, data: { id, deleted: true } })
  })

  // GET /drives/:id/members — drive membership + roles
  app.get(`${API_PREFIX}/drives/:id/members`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can manage members.')
    }
    const members = listDriveMembers(db, id).map((member) => ({
      ...member,
      addedAt: iso(member.addedAt),
    }))
    return reply.send({ ok: true, data: { members } })
  })

  // POST /drives/:id/members — add or update a member by email
  app.post(`${API_PREFIX}/drives/:id/members`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can manage members.')
    }
    if (access.drive.kind === 'personal') {
      return fail(reply, 400, ERROR_CODES.validation, 'Personal drives use file/folder sharing instead.')
    }
    const parsed = parseBody(addDriveMemberRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const user = findUserByEmail(db, normalizeEmail(parsed.data.email))
    if (!user) return fail(reply, 404, ERROR_CODES.notFound, 'No account with that email.')
    if (user.id === access.drive.ownerId) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive owner already has full access.')
    }
    if (user.status !== 'active') {
      return fail(reply, 400, ERROR_CODES.validation, 'That account is disabled.')
    }
    const member = upsertDriveMember(db, {
      driveId: id,
      userId: user.id,
      role: parsed.data.role,
      now: deps.now(),
    })
    writeAudit(deps, req, auth.user, 'drive.member.add', { type: 'drive', id }, {
      userId: user.id,
      email: user.email,
      role: member.role,
    })
    return reply.code(201).send({
      ok: true,
      data: { member: { ...member, addedAt: iso(member.addedAt) } },
    })
  })

  // PATCH /drives/:id/members/:userId — change a member role
  app.patch(`${API_PREFIX}/drives/:id/members/:userId`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, userId } = req.params as { id: string; userId: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can manage members.')
    }
    if (access.drive.ownerId === userId) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive owner role cannot be changed.')
    }
    const parsed = parseBody(updateDriveMemberRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const existing = listDriveMembers(db, id).find((member) => member.userId === userId)
    if (!existing) return fail(reply, 404, ERROR_CODES.notFound, 'Member not found.')
    const member = upsertDriveMember(db, {
      driveId: id,
      userId,
      role: parsed.data.role,
      now: deps.now(),
    })
    writeAudit(deps, req, auth.user, 'drive.member.update', { type: 'drive', id }, {
      userId,
      email: existing.email,
      role: member.role,
      previousRole: existing.role,
    })
    return reply.send({
      ok: true,
      data: { member: { ...member, addedAt: iso(member.addedAt) } },
    })
  })

  // DELETE /drives/:id/members/:userId — remove a member
  app.delete(`${API_PREFIX}/drives/:id/members/:userId`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, userId } = req.params as { id: string; userId: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can manage members.')
    }
    if (access.drive.ownerId === userId) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive owner cannot be removed.')
    }
    const member = listDriveMembers(db, id).find((entry) => entry.userId === userId)
    const removed = removeDriveMember(db, id, userId)
    if (!removed) return fail(reply, 404, ERROR_CODES.notFound, 'Member not found.')
    writeAudit(deps, req, auth.user, 'drive.member.remove', { type: 'drive', id }, {
      userId,
      email: member?.email ?? null,
    })
    return reply.send({ ok: true, data: { userId, removed: true } })
  })

  // GET /drives/:id/trash — drive-level trash (shared/mount drives)
  app.get(`${API_PREFIX}/drives/:id/trash`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    const rows = listTrash(db, id)
    const items = rows.map((node) => serializeNode(node, false, false))
    return reply.send({ ok: true, data: { items, retentionDays: deps.config.trashRetentionDays } })
  })

  // POST /drives/:id/trash/empty — organizer empties the drive trash
  app.post(`${API_PREFIX}/drives/:id/trash/empty`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = accessibleDrive(db, auth.user, id, deps.now())
    if (!access) return fail(reply, 404, ERROR_CODES.notFound, 'Drive not found.')
    if (access.role !== 'organizer' && access.role !== 'owner') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only an organizer can empty the drive trash.')
    }
    const deleted = emptyTrashForDrive(db, id)
    writeAudit(deps, req, auth.user, 'drive.trash.empty', { type: 'drive', id }, { deleted })
    return reply.send({ ok: true, data: { deleted } })
  })
}
