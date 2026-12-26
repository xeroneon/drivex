import {
  API_PREFIX,
  ERROR_CODES,
  copyNodeRequestSchema,
  createNodeRequestSchema,
  listNodesQuerySchema,
  updateNodeRequestSchema,
  type ListNodesData,
  type NodeDetailData,
} from '@drivex/contract'
import { copyName, inlineContentType, parseRangeHeader, roleAllows, validateNodeName } from '@drivex/core'
import {
  addActivity,
  addNodeVersion,
  copyNodeTree,
  createFolderNode,
  deleteNodePermanently,
  emptyTrashForDrive,
  getBlob,
  getDriveRootNode,
  getNode,
  getNodeVersion,
  isNodeShared,
  isNodeStarred,
  isSelfOrDescendant,
  listActivityForNode,
  listChildren,
  listDrivesForUser,
  listNodeVersions,
  listTrash,
  restoreNodeSubtree,
  setNodeStarred,
  starredNodeIds,
  touchRecent,
  trashNodeSubtree,
  updateNode,
  type NodeRecord,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { accessibleBreadcrumb, driveIsReadOnly, nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { indexNodeContent } from '../extract.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeActivity, serializeNode, serializeVersion } from '../serialize.ts'
import { openBlobStream } from '../storage/blobs.ts'

function notFound(reply: FastifyReply) {
  return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
}

function fieldError(reply: FastifyReply, field: string, message: string) {
  return fail(reply, 400, ERROR_CODES.validation, message, {
    issues: [{ path: field, message }],
  })
}

function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export function registerNodeRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  const log = (
    nodeId: string,
    actorId: string | null,
    action: string,
    detail?: Record<string, unknown>,
  ) => {
    addActivity(db, { nodeId, actorId, action, detail: detail ?? null, createdAt: deps.now() })
  }

  // GET /nodes/:id — node + breadcrumb + effective role
  app.get(`${API_PREFIX}/nodes/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    if (!access.node.inTrash && access.node.kind === 'file') {
      touchRecent(db, auth.user.id, access.node.id, deps.now())
    }
    const data: NodeDetailData = {
      node: serializeNode(
        access.node,
        isNodeStarred(db, auth.user.id, access.node.id),
        isNodeShared(db, access.node.id),
      ),
      breadcrumb: accessibleBreadcrumb(db, auth.user, id, deps.now()),
      role: access.role,
    }
    return reply.send({ ok: true, data })
  })

  // GET /nodes/:id/children?sort=&order=
  app.get(`${API_PREFIX}/nodes/:id/children`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (access.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'This item is not a folder.')
    }
    const query = listNodesQuerySchema.safeParse(req.query ?? {})
    if (!query.success) return fail(reply, 400, ERROR_CODES.validation, 'Invalid query.')
    const children = listChildren(db, id, { sort: query.data.sort, order: query.data.order })
    const starred = starredNodeIds(
      db,
      auth.user.id,
      children.map((child) => child.id),
    )
    const data: ListNodesData = {
      parent: serializeNode(
        access.node,
        isNodeStarred(db, auth.user.id, access.node.id),
        isNodeShared(db, access.node.id),
      ),
      breadcrumb: accessibleBreadcrumb(db, auth.user, id, deps.now()),
      children: children.map((child) =>
        serializeNode(child, starred.has(child.id), isNodeShared(db, child.id)),
      ),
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
    const parent = nodeAccess(db, auth.user, parsed.data.parentId, deps.now())
    if (!parent || parent.node.inTrash) return notFound(reply)
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add items here.')
    }
    if (driveIsReadOnly(db, parent.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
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
    log(node.id, auth.user.id, 'created', { kind: 'folder', name: node.name })
    return reply.code(201).send({
      ok: true,
      data: { node: serializeNode(node, false, isNodeShared(db, node.id)) },
    })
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
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to edit this item.')
    }
    if (driveIsReadOnly(db, access.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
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
      const target = nodeAccess(db, auth.user, parsed.data.parentId, deps.now())
      if (!target || target.node.inTrash) {
        return fieldError(reply, 'parentId', 'The destination folder was not found.')
      }
      if (!roleAllows(target.role, 'write')) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to move items there.')
      }
      if (driveIsReadOnly(db, target.drive)) {
        return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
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
    if (patch.name !== undefined && patch.name !== access.node.name) {
      log(node.id, auth.user.id, 'renamed', { from: access.node.name, to: node.name })
    }
    if (patch.parentId !== undefined && patch.parentId !== access.node.parentId) {
      log(node.id, auth.user.id, 'moved', {
        fromParentId: access.node.parentId,
        toParentId: node.parentId,
      })
    }
    return reply.send({
      ok: true,
      data: {
        node: serializeNode(
          node,
          isNodeStarred(db, auth.user.id, node.id),
          isNodeShared(db, node.id),
        ),
      },
    })
  })

  // DELETE /nodes/:id — move to trash
  app.delete(`${API_PREFIX}/nodes/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to remove this item.')
    }
    if (driveIsReadOnly(db, access.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    if (access.node.parentId === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive root cannot be moved to trash.')
    }
    trashNodeSubtree(db, access.node.id, auth.user.id, deps.now())
    log(access.node.id, auth.user.id, 'trashed')
    return reply.send({ ok: true, data: { id: access.node.id, trashed: true } })
  })

  // POST /nodes/:id/restore — restore from trash
  app.post(`${API_PREFIX}/nodes/:id/restore`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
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
    log(restored.id, auth.user.id, 'restored')
    return reply.send({
      ok: true,
      data: {
        node: serializeNode(
          restored,
          isNodeStarred(db, auth.user.id, restored.id),
          isNodeShared(db, restored.id),
        ),
      },
    })
  })

  // GET /trash — trashed top-level items in the caller's personal drive
  app.get(`${API_PREFIX}/trash`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const drives = listDrivesForUser(db, auth.user.id)
    const personal = drives.find((d) => d.kind === 'personal') ?? drives[0]
    if (!personal) {
      return reply.send({
        ok: true,
        data: { items: [], retentionDays: config.trashRetentionDays },
      })
    }
    const rows = listTrash(db, personal.id)
    const starred = starredNodeIds(
      db,
      auth.user.id,
      rows.map((node) => node.id),
    )
    const items = rows.map((node) => serializeNode(node, starred.has(node.id)))
    return reply.send({
      ok: true,
      data: { items, retentionDays: config.trashRetentionDays },
    })
  })

  // DELETE /nodes/:id/permanent — permanently delete a trashed node
  app.delete(`${API_PREFIX}/nodes/:id/permanent`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    if (access.node.trashedAt === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'Move this item to trash before deleting it forever.')
    }
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to delete this item.')
    }
    const deleted = deleteNodePermanently(db, access.node.id)
    if (!deleted) return notFound(reply)
    return reply.send({ ok: true, data: { id, deleted: true } })
  })

  // POST /trash/empty — permanently delete every item in the caller's trash
  app.post(`${API_PREFIX}/trash/empty`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const drives = listDrivesForUser(db, auth.user.id)
    const personal = drives.find((d) => d.kind === 'personal') ?? drives[0]
    if (!personal) return reply.send({ ok: true, data: { deleted: 0 } })
    const deleted = emptyTrashForDrive(db, personal.id)
    return reply.send({ ok: true, data: { deleted } })
  })

  // ── Stars ────────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/nodes/:id/star`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    setNodeStarred(db, auth.user.id, id, true, deps.now())
    return reply.send({ ok: true, data: { id, starred: true } })
  })

  app.delete(`${API_PREFIX}/nodes/:id/star`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    setNodeStarred(db, auth.user.id, id, false, deps.now())
    return reply.send({ ok: true, data: { id, starred: false } })
  })

  // ── Copy ─────────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/nodes/:id/copy`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const source = nodeAccess(db, auth.user, id, deps.now())
    if (!source || source.node.inTrash) return notFound(reply)
    if (!roleAllows(source.role, 'read')) return notFound(reply)
    if (source.node.parentId === null) {
      return fail(reply, 400, ERROR_CODES.validation, 'The drive root cannot be copied.')
    }
    const parsed = parseBody(copyNodeRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    let targetParentId = source.node.parentId
    if (parsed.data?.parentId !== undefined) {
      const target = nodeAccess(db, auth.user, parsed.data.parentId, deps.now())
      if (!target || target.node.inTrash) {
        return fieldError(reply, 'parentId', 'The destination folder was not found.')
      }
      if (target.drive.id !== source.node.driveId) {
        return fieldError(reply, 'parentId', 'Items cannot be copied between drives.')
      }
      if (target.node.kind !== 'folder') {
        return fieldError(reply, 'parentId', 'Items can only be copied into a folder.')
      }
      targetParentId = target.node.id
    }
    const target = nodeAccess(db, auth.user, targetParentId as string, deps.now())
    if (!target) return notFound(reply)
    if (!roleAllows(target.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to copy items there.')
    }
    if (driveIsReadOnly(db, target.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    const rawName = parsed.data?.name ?? copyName(source.node.name, source.node.kind)
    const name = validateNodeName(rawName)
    if (!name.ok) return fieldError(reply, 'name', name.reason)
    const copied = copyNodeTree(db, source.node.id, {
      targetParentId: target.node.id,
      name: name.value,
      actorId: auth.user.id,
      now: deps.now(),
    })
    if (!copied) return notFound(reply)
    if (copied.kind === 'file') indexNodeContent(deps, copied)
    log(copied.id, auth.user.id, 'copied', { fromId: source.node.id, name: copied.name })
    return reply.code(201).send({ ok: true, data: { node: serializeNode(copied, false, isNodeShared(db, copied.id)) } })
  })

  // ── Versions ─────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/nodes/:id/versions`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (access.node.kind !== 'file') {
      return fail(reply, 400, ERROR_CODES.validation, 'Folders do not have versions.')
    }
    const versions = listNodeVersions(db, id).map((version) =>
      serializeVersion(version, access.node.version),
    )
    return reply.send({ ok: true, data: { versions } })
  })

  app.get(`${API_PREFIX}/nodes/:id/versions/:version/content`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, version } = req.params as { id: string; version: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash || access.node.kind !== 'file') return notFound(reply)
    const versionNumber = Number.parseInt(version, 10)
    if (!Number.isFinite(versionNumber) || versionNumber < 1) return notFound(reply)
    const record = getNodeVersion(db, id, versionNumber)
    if (!record) return notFound(reply)
    const blob = getBlob(db, record.blobId)
    if (!blob) return notFound(reply)
    const size = blob.sizeBytes
    const query = (req.query ?? {}) as { disposition?: string }
    const wantsAttachment = query.disposition === 'attachment' || query.disposition === 'download'
    const inlineType = inlineContentType(record.mime ?? access.node.mime)
    const asAttachment = wantsAttachment || inlineType === null
    const contentType = asAttachment ? (record.mime ?? 'application/octet-stream') : (inlineType as string)
    const etag = `"${record.blobId}"`
    reply.header('Accept-Ranges', 'bytes')
    reply.header('ETag', etag)
    reply.header('Cache-Control', 'private, max-age=0, must-revalidate')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; media-src 'self'",
    )
    reply.header(
      'Content-Disposition',
      contentDisposition(asAttachment ? 'attachment' : 'inline', access.node.name),
    )
    const range = parseRangeHeader(req.headers.range, size)
    if (range.kind === 'unsatisfiable') {
      reply.code(416).header('Content-Range', `bytes */${size}`)
      return reply.send()
    }
    reply.header('Content-Type', contentType)
    if (range.kind === 'partial') {
      const { start, end } = range
      reply.code(206)
      reply.header('Content-Range', `bytes ${start}-${end}/${size}`)
      reply.header('Content-Length', end - start + 1)
      return reply.send(openBlobStream(config.dataDir, record.blobId, { start, end }))
    }
    reply.header('Content-Length', size)
    return reply.send(openBlobStream(config.dataDir, record.blobId))
  })

  app.post(`${API_PREFIX}/nodes/:id/versions/:version/restore`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id, version } = req.params as { id: string; version: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash || access.node.kind !== 'file') return notFound(reply)
    if (!roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to restore versions.')
    }
    if (driveIsReadOnly(db, access.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    const versionNumber = Number.parseInt(version, 10)
    if (!Number.isFinite(versionNumber) || versionNumber < 1) return notFound(reply)
    const record = getNodeVersion(db, id, versionNumber)
    if (!record) return notFound(reply)
    if (!getBlob(db, record.blobId)) return notFound(reply)
    const updated = addNodeVersion(db, {
      nodeId: id,
      blobId: record.blobId,
      sizeBytes: record.sizeBytes,
      mime: record.mime ?? access.node.mime,
      createdBy: auth.user.id,
      now: deps.now(),
      note: `Restored from version ${versionNumber}`,
    })
    if (!updated) return notFound(reply)
    indexNodeContent(deps, updated)
    log(id, auth.user.id, 'version_restored', {
      fromVersion: versionNumber,
      version: updated.version,
    })
    return reply.send({
      ok: true,
      data: {
        node: serializeNode(
          updated,
          isNodeStarred(db, auth.user.id, updated.id),
          isNodeShared(db, updated.id),
        ),
      },
    })
  })

  // ── Activity ─────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/nodes/:id/activity`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access) return notFound(reply)
    const items = listActivityForNode(db, id, 50).map(serializeActivity)
    return reply.send({ ok: true, data: { items } })
  })
}
