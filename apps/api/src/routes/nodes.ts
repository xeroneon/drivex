import {
  API_PREFIX,
  ERROR_CODES,
  createNodeRequestSchema,
  listNodesQuerySchema,
  updateNodeRequestSchema,
  type ListNodesData,
  type NodeDetailData,
} from '@drivex/contract'
import { roleAllows, validateNodeName } from '@drivex/core'
import {
  createFolderNode,
  getDriveRootNode,
  getNode,
  getNodeBreadcrumb,
  isSelfOrDescendant,
  listChildren,
  listDrivesForUser,
  listTrash,
  restoreNodeSubtree,
  trashNodeSubtree,
  updateNode,
  type NodeRecord,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeNode } from '../serialize.ts'

function notFound(reply: FastifyReply) {
  return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
}

function fieldError(reply: FastifyReply, field: string, message: string) {
  return fail(reply, 400, ERROR_CODES.validation, message, {
    issues: [{ path: field, message }],
  })
}

export function registerNodeRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  // GET /nodes/:id — node + breadcrumb + effective role
  app.get(`${API_PREFIX}/nodes/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id)
    if (!access) return notFound(reply)
    const data: NodeDetailData = {
      node: serializeNode(access.node),
      breadcrumb: getNodeBreadcrumb(db, id),
      role: access.role,
    }
    return reply.send({ ok: true, data })
  })

  // GET /nodes/:id/children?sort=&order=
  app.get(`${API_PREFIX}/nodes/:id/children`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id)
    if (!access || access.node.inTrash) return notFound(reply)
    if (access.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'This item is not a folder.')
    }
    const query = listNodesQuerySchema.safeParse(req.query ?? {})
    if (!query.success) return fail(reply, 400, ERROR_CODES.validation, 'Invalid query.')
    const children = listChildren(db, id, { sort: query.data.sort, order: query.data.order })
    const data: ListNodesData = {
      parent: serializeNode(access.node),
      breadcrumb: getNodeBreadcrumb(db, id),
      children: children.map(serializeNode),
    }
    return reply.send({ ok: true, data })
  })

  // POST /nodes — create a folder
  app.post(`${API_PREFIX}/nodes`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createNodeRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = validateNodeName(parsed.data.name)
    if (!name.ok) return fieldError(reply, 'name', name.reason)
    const parent = nodeAccess(db, auth.user, parsed.data.parentId)
    if (!parent || parent.node.inTrash) return notFound(reply)
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add items here.')
    }
    if (parent.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'Files cannot contain other items.')
    }
    const node = createFolderNode(db, {
      driveId: parent.drive.id,
      parentId: parent.node.id,
      name: name.value,
      volumeId: parent.drive.volumeId,
      ownerId: parent.drive.ownerId ?? auth.user.id,
      now: deps.now(),
    })
    return reply.code(201).send({ ok: true, data: { node: serializeNode(node) } })
  })

  // PATCH /nodes/:id — rename and/or move
  app.patch(`${API_PREFIX}/nodes/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(updateNodeRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const access = nodeAccess(db, auth.user, id)
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to edit this item.')
    }
    if (access.node.parentId === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive root cannot be changed.')
    }
    const patch: { name?: string; parentId?: string; modifiedBy: string; modifiedAt: number } = {
      modifiedBy: auth.user.id,
      modifiedAt: deps.now(),
    }
    if (parsed.data.name !== undefined) {
      const name = validateNodeName(parsed.data.name)
      if (!name.ok) return fieldError(reply, 'name', name.reason)
      patch.name = name.value
    }
    if (parsed.data.parentId !== undefined) {
      const target = nodeAccess(db, auth.user, parsed.data.parentId)
      if (!target || target.node.inTrash) {
        return fieldError(reply, 'parentId', 'The destination folder was not found.')
      }
      if (!roleAllows(target.role, 'write')) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to move items there.')
      }
      if (target.node.kind !== 'folder') {
        return fieldError(reply, 'parentId', 'Items can only be moved into a folder.')
      }
      if (target.drive.id !== access.node.driveId) {
        return fieldError(reply, 'parentId', 'Items cannot be moved between drives.')
      }
      if (isSelfOrDescendant(db, target.node.id, access.node.id)) {
        return fieldError(
          reply,
          'parentId',
          'A folder cannot be moved into itself or one of its subfolders.',
        )
      }
      patch.parentId = target.node.id
    }
    const node = updateNode(db, access.node.id, patch) as NodeRecord
    return reply.send({ ok: true, data: { node: serializeNode(node) } })
  })

  // DELETE /nodes/:id — move to trash
  app.delete(`${API_PREFIX}/nodes/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id)
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to remove this item.')
    }
    if (access.node.parentId === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive root cannot be moved to trash.')
    }
    trashNodeSubtree(db, access.node.id, auth.user.id, deps.now())
    return reply.send({ ok: true, data: { id: access.node.id, trashed: true } })
  })

  // POST /nodes/:id/restore — restore from trash
  app.post(`${API_PREFIX}/nodes/:id/restore`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id)
    if (!access) return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to restore this item.')
    }
    if (access.node.trashedAt === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'This item is not in the trash.')
    }
    let newParentId: string | null | undefined
    const parent = access.node.parentId ? getNode(db, access.node.parentId) : null
    if (!parent || parent.inTrash || parent.trashedAt !== null) {
      const root = getDriveRootNode(db, access.node.driveId)
      if (!root) return notFound(reply)
      newParentId = root.id
    }
    const restored = restoreNodeSubtree(db, access.node.id, {
      newParentId,
      modifiedBy: auth.user.id,
      now: deps.now(),
    })
    if (!restored) return notFound(reply)
    return reply.send({ ok: true, data: { node: serializeNode(restored) } })
  })

  // GET /trash — trashed top-level items in the caller's personal drive
  app.get(`${API_PREFIX}/trash`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const drives = listDrivesForUser(db, auth.user.id)
    const personal = drives.find((d) => d.kind === 'personal') ?? drives[0]
    if (!personal) return reply.send({ ok: true, data: { items: [] } })
    const items = listTrash(db, personal.id).map(serializeNode)
    return reply.send({ ok: true, data: { items } })
  })
}
