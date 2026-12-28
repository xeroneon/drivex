import {
  API_PREFIX,
  ERROR_CODES,
  addGrantRequestSchema,
  addGroupMemberRequestSchema,
  createGroupRequestSchema,
  linkShareRequestSchema,
  type GrantRole,
  type GrantSummary,
  type GrantsData,
  type LinkGrantSummary,
} from '@drivex/contract'
import {
  hashPassword,
  newLinkToken,
  normalizeEmail,
  roleAllows,
  validateNodeName,
} from '@drivex/core'
import {
  addActivity,
  addGroupMember,
  createGroup,
  deleteGrant,
  deleteLinkGrantForNode,
  findLinkGrantByNode,
  findUserByEmail,
  getGroup,
  getUser,
  isGroupMember,
  listAllUsers,
  listGrantsForNode,
  listGroupMembers,
  listGroupsForUser,
  listSharedWithMe,
  removeGroupMember,
  upsertLinkGrant,
  upsertPeopleGrant,
  type Db,
  type GrantRecord,
  type User,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { writeAudit } from '../audit.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { notifyUsers } from '../notify.ts'
import { iso, serializeNode } from '../serialize.ts'

function notFound(reply: FastifyReply) {
  return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
}

export function serializeLinkGrant(grant: GrantRecord, publicUrl: string): LinkGrantSummary {
  return {
    id: grant.id,
    nodeId: grant.nodeId,
    role: grant.role,
    token: grant.linkToken ?? '',
    url: `${publicUrl.replace(/\/+$/, '')}/s/${grant.linkToken ?? ''}`,
    expiresAt: grant.expiresAt === null ? null : iso(grant.expiresAt),
    requiresPassword: grant.linkPasswordHash !== null,
    allowDownload: grant.linkAllowDownload,
    allowComments: grant.linkAllowComments,
    createdAt: iso(grant.createdAt),
  }
}

export function serializePeopleGrant(db: Db, grant: GrantRecord): GrantSummary {
  let email: string | null = null
  let displayName: string | null = null
  let groupName: string | null = null
  let memberCount: number | null = null
  if (grant.granteeType === 'user' && grant.granteeId) {
    const user = getUser(db, grant.granteeId)
    email = user?.email ?? null
    displayName = user?.displayName ?? null
  } else if (grant.granteeType === 'group' && grant.granteeId) {
    const group = getGroup(db, grant.granteeId)
    groupName = group?.name ?? null
    memberCount = listGroupMembers(db, grant.granteeId).length
  }
  return {
    id: grant.id,
    nodeId: grant.nodeId,
    granteeType: grant.granteeType,
    role: grant.role,
    granteeId: grant.granteeId,
    email,
    displayName,
    groupName,
    memberCount,
    createdAt: iso(grant.createdAt),
  }
}

export function grantsPayload(db: Db, nodeId: string, publicUrl: string): GrantsData {
  const all = listGrantsForNode(db, nodeId)
  const grants = all
    .filter((grant) => grant.granteeType !== 'link')
    .map((grant) => serializePeopleGrant(db, grant))
  const linkGrant = all.find((grant) => grant.granteeType === 'link') ?? findLinkGrantByNode(db, nodeId)
  return {
    nodeId,
    grants,
    link: linkGrant && linkGrant.linkToken ? serializeLinkGrant(linkGrant, publicUrl) : null,
  }
}

function serializeGroup(db: Db, group: { id: string; name: string; createdBy: string; createdAt: number }) {
  return {
    id: group.id,
    name: group.name,
    createdBy: group.createdBy,
    createdAt: iso(group.createdAt),
    members: listGroupMembers(db, group.id),
  }
}

export function registerSharingRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  const log = (
    nodeId: string,
    actorId: string | null,
    action: string,
    detail?: Record<string, unknown>,
  ) => {
    addActivity(db, { nodeId, actorId, action, detail: detail ?? null, createdAt: deps.now() })
  }

  // GET /nodes/:id/grants — people + link grants for the share dialog
  app.get(`${API_PREFIX}/nodes/:id/grants`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'share')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to manage sharing for this item.')
    }
    return reply.send({ ok: true, data: grantsPayload(db, id, config.publicUrl) })
  })

  // POST /nodes/:id/grants — share with a user (email) or a group
  app.post(`${API_PREFIX}/nodes/:id/grants`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(addGrantRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'share')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to manage sharing for this item.')
    }
    let granteeType: 'user' | 'group'
    let granteeId: string
    let detail: Record<string, unknown>
    if (parsed.data.email !== undefined) {
      const email = normalizeEmail(parsed.data.email)
      const target = findUserByEmail(db, email)
      if (!target || target.status !== 'active') {
        return fail(reply, 400, ERROR_CODES.validation, 'No DriveX user with that email was found.', {
          issues: [{ path: 'email', message: 'No DriveX user with that email was found.' }],
        })
      }
      if (access.drive.ownerId === target.id && access.drive.kind === 'personal') {
        return fail(reply, 400, ERROR_CODES.validation, 'That user already owns this drive.', {
          issues: [{ path: 'email', message: 'That user already owns this drive.' }],
        })
      }
      granteeType = 'user'
      granteeId = target.id
      detail = { granteeType: 'user', email: target.email, role: parsed.data.role }
    } else {
      const groupId = parsed.data.groupId as string
      const group = getGroup(db, groupId)
      if (!group) return notFound(reply)
      if (!isGroupMember(db, groupId, auth.user.id)) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You can only share with groups you belong to.')
      }
      granteeType = 'group'
      granteeId = groupId
      detail = { granteeType: 'group', groupName: group.name, role: parsed.data.role }
    }
    const existing = listGrantsForNode(db, id).find(
      (item) => item.granteeType === granteeType && item.granteeId === granteeId,
    )
    const grant = upsertPeopleGrant(db, {
      nodeId: id,
      granteeType,
      granteeId,
      role: parsed.data.role as GrantRole,
      createdBy: auth.user.id,
      now: deps.now(),
    })
    log(id, auth.user.id, 'shared', detail)
    writeAudit(deps, req, auth.user, 'share.grant.add', { type: 'node', id }, {
      ...detail,
      nodeName: access.node.name,
    })
    if (!existing) {
      const recipients =
        granteeType === 'user' ? [granteeId] : listGroupMembers(db, granteeId).map((m) => m.userId)
      notifyUsers(
        db,
        config,
        {
          userIds: recipients,
          actorId: auth.user.id,
          kind: 'share',
          title: `${auth.user.displayName} shared “${access.node.name}” with you`,
          body: `You now have ${parsed.data.role} access.`,
          nodeId: id,
          now: deps.now(),
        },
        deps.mailer,
      )
    }
    return reply.code(201).send({
      ok: true,
      data: {
        grant: serializePeopleGrant(db, grant),
        grants: grantsPayload(db, id, config.publicUrl),
      },
    })
  })

  // DELETE /nodes/:id/grants/:grantId — revoke a people/group grant
  app.delete(`${API_PREFIX}/nodes/:id/grants/:grantId`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, grantId } = req.params as { id: string; grantId: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    if (!roleAllows(access.role, 'share')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to manage sharing for this item.')
    }
    const grant = listGrantsForNode(db, id).find((item) => item.id === grantId)
    if (!grant || grant.granteeType === 'link') return notFound(reply)
    deleteGrant(db, grant.id)
    log(id, auth.user.id, 'unshared', { granteeType: grant.granteeType, granteeId: grant.granteeId })
    writeAudit(deps, req, auth.user, 'share.grant.remove', { type: 'node', id }, {
      granteeType: grant.granteeType,
      granteeId: grant.granteeId,
      role: grant.role,
    })
    return reply.send({ ok: true, data: { id: grant.id } })
  })

  // POST /nodes/:id/link — create or update the public link
  app.post(`${API_PREFIX}/nodes/:id/link`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(linkShareRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'share')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to manage sharing for this item.')
    }
    const existing = findLinkGrantByNode(db, id)
    let expiresAt: number | null = existing?.expiresAt ?? null
    if (parsed.data.expiresAt !== undefined) {
      if (parsed.data.expiresAt === null) {
        expiresAt = null
      } else {
        const ms = Date.parse(parsed.data.expiresAt)
        if (!Number.isFinite(ms) || ms <= deps.now()) {
          return fail(reply, 400, ERROR_CODES.validation, 'Link expiry must be a future date.', {
            issues: [{ path: 'expiresAt', message: 'Link expiry must be a future date.' }],
          })
        }
        expiresAt = ms
      }
    }
    let passwordHash = existing?.linkPasswordHash ?? null
    if (parsed.data.password !== undefined) {
      passwordHash = parsed.data.password === null ? null : hashPassword(parsed.data.password)
    }
    const grant = upsertLinkGrant(db, {
      nodeId: id,
      token: existing?.linkToken ?? newLinkToken(),
      role: parsed.data.role as GrantRole,
      passwordHash,
      allowDownload: parsed.data.allowDownload ?? existing?.linkAllowDownload ?? true,
      allowComments: parsed.data.allowComments ?? existing?.linkAllowComments ?? false,
      expiresAt,
      createdBy: auth.user.id,
      now: deps.now(),
    })
    log(id, auth.user.id, existing ? 'link_updated' : 'link_created', {
      role: grant.role,
      allowDownload: grant.linkAllowDownload,
      allowComments: grant.linkAllowComments,
      expiresAt: grant.expiresAt === null ? null : iso(grant.expiresAt),
      requiresPassword: grant.linkPasswordHash !== null,
    })
    writeAudit(deps, req, auth.user, existing ? 'share.link.update' : 'share.link.create', { type: 'node', id }, {
      role: grant.role,
      allowDownload: grant.linkAllowDownload,
      allowComments: grant.linkAllowComments,
      expiresAt: grant.expiresAt === null ? null : iso(grant.expiresAt),
      requiresPassword: grant.linkPasswordHash !== null,
    })
    return reply.code(existing ? 200 : 201).send({
      ok: true,
      data: {
        link: serializeLinkGrant(grant, config.publicUrl),
        grants: grantsPayload(db, id, config.publicUrl),
      },
    })
  })

  // DELETE /nodes/:id/link — revoke the public link
  app.delete(`${API_PREFIX}/nodes/:id/link`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    if (!roleAllows(access.role, 'share')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to manage sharing for this item.')
    }
    const existing = findLinkGrantByNode(db, id)
    if (!existing) return notFound(reply)
    deleteLinkGrantForNode(db, id)
    log(id, auth.user.id, 'link_revoked')
    writeAudit(deps, req, auth.user, 'share.link.revoke', { type: 'node', id })
    return reply.send({ ok: true, data: { id: existing.id } })
  })

  // GET /shared-with-me — direct shares outside the caller's own drives
  app.get(`${API_PREFIX}/shared-with-me`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const now = deps.now()
    const records = listSharedWithMe(db, auth.user.id, now)
    const items = records.map((record) => ({
      ...serializeNode(record.node, false, true),
      owner: { id: record.ownerId, displayName: record.ownerName, email: record.ownerEmail },
      role: record.role,
    }))
    return reply.send({ ok: true, data: { items } })
  })

  // ── Groups (groups-lite) ──────────────────────────────────────────────────
  app.get(`${API_PREFIX}/groups`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const groups = listGroupsForUser(db, auth.user.id).map((group) => serializeGroup(db, group))
    return reply.send({ ok: true, data: { groups } })
  })

  app.post(`${API_PREFIX}/groups`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createGroupRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = validateNodeName(parsed.data.name)
    if (!name.ok) {
      return fail(reply, 400, ERROR_CODES.validation, name.reason, {
        issues: [{ path: 'name', message: name.reason }],
      })
    }
    const group = createGroup(db, name.value, auth.user.id, deps.now())
    return reply.code(201).send({ ok: true, data: { group: serializeGroup(db, group) } })
  })

  app.post(`${API_PREFIX}/groups/:id/members`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const group = getGroup(db, id)
    if (!group) return notFound(reply)
    if (!isGroupMember(db, id, auth.user.id)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You can only manage groups you belong to.')
    }
    const parsed = parseBody(addGroupMemberRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const email = normalizeEmail(parsed.data.email)
    const target = findUserByEmail(db, email)
    if (!target || target.status !== 'active') {
      return fail(reply, 400, ERROR_CODES.validation, 'No DriveX user with that email was found.', {
        issues: [{ path: 'email', message: 'No DriveX user with that email was found.' }],
      })
    }
    addGroupMember(db, id, target.id, deps.now())
    return reply.send({ ok: true, data: { group: serializeGroup(db, group) } })
  })

  app.delete(`${API_PREFIX}/groups/:id/members/:userId`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, userId } = req.params as { id: string; userId: string }
    const group = getGroup(db, id)
    if (!group) return notFound(reply)
    if (group.createdBy !== auth.user.id && userId !== auth.user.id) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Only the group owner can remove other members.')
    }
    removeGroupMember(db, id, userId)
    return reply.send({ ok: true, data: { group: serializeGroup(db, group) } })
  })
}

/** Exposed for the admin routes. */
export function countUsersSafe(db: Db): number {
  return listAllUsers(db).length
}

export type { User }
