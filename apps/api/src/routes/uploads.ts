import { closeSync, existsSync, openSync, statSync, unlinkSync, writeFileSync, writeSync } from 'node:fs'
import type { Readable } from 'node:stream'
import {
  API_PREFIX,
  ERROR_CODES,
  createUploadRequestSchema,
  type UploadStatus,
} from '@drivex/contract'
import { newId, normalizeMime, roleAllows, validateNodeName } from '@drivex/core'
import {
  addActivity,
  addNodeVersion,
  createFileNode,
  createUpload,
  deleteUpload,
  getDriveUsage,
  getUpload,
  insertBlobIfAbsent,
  isNodeShared,
  isNodeStarred,
  setUploadReceived,
  setUploadStatus,
  type NodeRecord,
  type UploadRecord,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { driveIsReadOnly, nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { indexNodeContent } from '../extract.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { notifyUsers } from '../notify.ts'
import { iso, serializeNode } from '../serialize.ts'
import { ensureDataDirs, storeBlobFromTemp, tempUploadPath } from '../storage/blobs.ts'

function serializeUpload(upload: UploadRecord): UploadStatus {
  return {
    id: upload.id,
    parentId: upload.parentId,
    name: upload.name,
    sizeBytes: upload.sizeBytes,
    receivedBytes: upload.receivedBytes,
    chunkSize: upload.chunkSize,
    status: upload.status,
    nodeId: upload.nodeId,
    expiresAt: iso(upload.expiresAt),
  }
}

function fileSizeOrZero(path: string): number {
  try {
    return statSync(path).size
  } catch {
    return 0
  }
}

function cleanupTemp(path: string): void {
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // best effort
  }
}

function drain(req: FastifyRequest): void {
  try {
    const body = req.body as Partial<Readable> | undefined
    if (body && typeof body.resume === 'function') body.resume()
  } catch {
    // best effort
  }
}

function parseContentRange(
  header: string | undefined,
): { start: number; end: number; total: number } | null | 'invalid' {
  if (!header) return null
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header.trim())
  if (!match) return 'invalid'
  const start = Number(match[1])
  const end = Number(match[2])
  const total = Number(match[3])
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || !Number.isSafeInteger(total)) {
    return 'invalid'
  }
  return { start, end, total }
}

function notFound(reply: FastifyReply) {
  return fail(reply, 404, ERROR_CODES.notFound, 'Upload not found.')
}

export function registerUploadRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  /** Load an upload owned by the caller, expiring stale rows on the way. */
  const ownedPendingUpload = (
    req: FastifyRequest,
    reply: FastifyReply,
    userId: string,
  ): UploadRecord | null => {
    const { id } = req.params as { id: string }
    const upload = getUpload(db, id)
    if (!upload || upload.userId !== userId) {
      notFound(reply)
      return null
    }
    if (upload.status === 'pending' && upload.expiresAt <= deps.now()) {
      cleanupTemp(upload.tempPath)
      deleteUpload(db, upload.id)
      notFound(reply)
      return null
    }
    return upload
  }

  // POST /uploads — start an upload session
  app.post(`${API_PREFIX}/uploads`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createUploadRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = validateNodeName(parsed.data.name)
    if (!name.ok) {
      return fail(reply, 400, ERROR_CODES.validation, name.reason, {
        issues: [{ path: 'name', message: name.reason }],
      })
    }
    if (parsed.data.sizeBytes > config.maxUploadBytes) {
      return fail(reply, 413, ERROR_CODES.payloadTooLarge, 'This file is larger than the server allows.')
    }
    let replaceNode: NodeRecord | null = null
    if (parsed.data.replaceNodeId !== undefined) {
      const fileAccess = nodeAccess(db, auth.user, parsed.data.replaceNodeId, deps.now())
      if (!fileAccess || fileAccess.node.inTrash || fileAccess.node.kind !== 'file') {
        return fail(reply, 404, ERROR_CODES.notFound, 'File not found.')
      }
      if (!roleAllows(fileAccess.role, 'write')) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to update this file.')
      }
      if (driveIsReadOnly(db, fileAccess.drive)) {
        return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
      }
      if (fileAccess.node.parentId === null) {
        return fail(reply, 400, ERROR_CODES.validation, 'This file has no parent folder.')
      }
      const currentParent = nodeAccess(db, auth.user, fileAccess.node.parentId, deps.now())
      if (!currentParent || currentParent.node.inTrash || currentParent.node.kind !== 'folder') {
        return fail(reply, 404, ERROR_CODES.notFound, 'Folder not found.')
      }
      if (!roleAllows(currentParent.role, 'write')) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add files here.')
      }
      if (driveIsReadOnly(db, currentParent.drive)) {
        return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
      }
      replaceNode = fileAccess.node
    }
    const parent = replaceNode
      ? nodeAccess(db, auth.user, replaceNode.parentId as string, deps.now())
      : nodeAccess(db, auth.user, parsed.data.parentId, deps.now())
    if (!parent || parent.node.inTrash) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Folder not found.')
    }
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add files here.')
    }
    if (driveIsReadOnly(db, parent.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    if (parent.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'Files can only be uploaded into a folder.')
    }
    const used = getDriveUsage(db, auth.user.id) - (replaceNode?.sizeBytes ?? 0)
    if (used + parsed.data.sizeBytes > auth.user.quotaBytes) {
      return fail(reply, 403, ERROR_CODES.quotaExceeded, 'This upload would exceed your storage quota.', {
        usedBytes: used,
        quotaBytes: auth.user.quotaBytes,
        uploadBytes: parsed.data.sizeBytes,
      })
    }
    ensureDataDirs(config.dataDir)
    const id = newId('up')
    const tempPath = tempUploadPath(config.dataDir, id)
    writeFileSync(tempPath, Buffer.alloc(0))
    const now = deps.now()
    const effectiveName = replaceNode ? replaceNode.name : name.value
    const upload = createUpload(db, {
      userId: auth.user.id,
      driveId: parent.drive.id,
      parentId: parent.node.id,
      name: effectiveName,
      sizeBytes: parsed.data.sizeBytes,
      mime: normalizeMime(parsed.data.mime, effectiveName),
      chunkSize: config.uploadChunkBytes,
      tempPath,
      replaceNodeId: replaceNode?.id ?? null,
      createdAt: now,
      expiresAt: now + config.uploadTtlMs,
    })
    return reply.code(201).send({ ok: true, data: { upload: serializeUpload(upload) } })
  })

  // GET /uploads/:id — status + resumable offset
  app.get(`${API_PREFIX}/uploads/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const upload = ownedPendingUpload(req, reply, auth.user.id)
    if (!upload) return
    if (upload.status === 'pending') {
      const actual = fileSizeOrZero(upload.tempPath)
      if (actual !== upload.receivedBytes) {
        setUploadReceived(db, upload.id, actual)
        upload.receivedBytes = actual
      }
    }
    return reply.send({ ok: true, data: { upload: serializeUpload(upload) } })
  })

  // PUT /uploads/:id — append a chunk (raw body, optional Content-Range)
  app.put(
    `${API_PREFIX}/uploads/:id`,
    { bodyLimit: Math.max(config.uploadChunkBytes * 2, 1024 * 1024) },
    async (req, reply) => {
      const auth = requireAuth(req, reply, deps)
      if (!auth) {
        drain(req)
        return
      }
      const upload = ownedPendingUpload(req, reply, auth.user.id)
      if (!upload) {
        drain(req)
        return
      }
      if (upload.status !== 'pending') {
        drain(req)
        return fail(reply, 409, ERROR_CODES.conflict, 'This upload is already complete.')
      }
      const current = fileSizeOrZero(upload.tempPath)
      if (current !== upload.receivedBytes) setUploadReceived(db, upload.id, current)

      const rangeHeader = req.headers['content-range']
      const range = parseContentRange(typeof rangeHeader === 'string' ? rangeHeader : undefined)
      if (range === 'invalid') {
        drain(req)
        return fail(reply, 400, ERROR_CODES.validation, 'Invalid Content-Range header.')
      }
      if (range) {
        if (range.total !== upload.sizeBytes) {
          drain(req)
          return fail(reply, 409, ERROR_CODES.conflict, 'Content-Range total does not match the upload size.', {
            sizeBytes: upload.sizeBytes,
          })
        }
        if (range.start !== current) {
          drain(req)
          return fail(reply, 409, ERROR_CODES.conflict, 'Chunk does not start at the current offset.', {
            receivedBytes: current,
          })
        }
        if (range.end < range.start || range.end >= upload.sizeBytes) {
          drain(req)
          return fail(reply, 400, ERROR_CODES.validation, 'Invalid Content-Range header.')
        }
        if (range.end - range.start + 1 > config.uploadChunkBytes) {
          drain(req)
          return fail(reply, 413, ERROR_CODES.payloadTooLarge, 'Chunk is larger than the allowed chunk size.', {
            chunkSize: config.uploadChunkBytes,
          })
        }
      }
      const stream = req.body as Partial<Readable> | undefined
      if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') {
        return fail(reply, 400, ERROR_CODES.validation, 'Send the chunk as the raw request body.')
      }

      const expected = range ? range.end - range.start + 1 : undefined
      let received = current
      let tooLarge = false
      let streamError: unknown = null
      let fd: number | null = null
      try {
        fd = openSync(upload.tempPath, 'a')
        for await (const raw of stream as AsyncIterable<Buffer | Uint8Array>) {
          const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
          if (received + chunk.length > upload.sizeBytes) {
            tooLarge = true
            break
          }
          writeSync(fd, chunk)
          received += chunk.length
        }
      } catch (err) {
        streamError = err
      } finally {
        if (fd !== null) {
          try {
            closeSync(fd)
          } catch {
            // ignore
          }
        }
      }

      const actual = fileSizeOrZero(upload.tempPath)
      setUploadReceived(db, upload.id, actual)
      if (tooLarge) {
        try {
          if (typeof stream.resume === 'function') stream.resume()
        } catch {
          // ignore
        }
        return fail(reply, 413, ERROR_CODES.payloadTooLarge, 'The upload would exceed the declared file size.', {
          receivedBytes: actual,
        })
      }
      if (streamError) {
        return fail(reply, 409, ERROR_CODES.conflict, 'The upload was interrupted. Resume from the reported offset.', {
          receivedBytes: actual,
        })
      }
      if (expected !== undefined && actual - current !== expected) {
        return fail(reply, 409, ERROR_CODES.conflict, 'Chunk size did not match Content-Range.', {
          receivedBytes: actual,
        })
      }
      const fresh = getUpload(db, upload.id)
      if (!fresh) return notFound(reply)
      fresh.receivedBytes = actual
      return reply.send({ ok: true, data: { upload: serializeUpload(fresh) } })
    },
  )

  // POST /uploads/:id/complete — hash, dedupe, store blob, create the node
  app.post(`${API_PREFIX}/uploads/:id/complete`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const upload = ownedPendingUpload(req, reply, auth.user.id)
    if (!upload) return
    if (upload.status !== 'pending') {
      return fail(reply, 409, ERROR_CODES.conflict, 'This upload is already complete.', {
        nodeId: upload.nodeId,
      })
    }
    if (!existsSync(upload.tempPath)) {
      return fail(reply, 409, ERROR_CODES.conflict, 'The upload staging file is missing.')
    }
    const actual = fileSizeOrZero(upload.tempPath)
    if (actual !== upload.sizeBytes) {
      return fail(reply, 409, ERROR_CODES.conflict, 'The upload is not complete yet.', {
        receivedBytes: actual,
        sizeBytes: upload.sizeBytes,
      })
    }
    if (upload.replaceNodeId !== null) {
      const fileAccess = nodeAccess(db, auth.user, upload.replaceNodeId, deps.now())
      if (!fileAccess || fileAccess.node.inTrash || fileAccess.node.kind !== 'file') {
        return fail(reply, 404, ERROR_CODES.notFound, 'The target file no longer exists.')
      }
      if (!roleAllows(fileAccess.role, 'write')) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to update this file.')
      }
      if (driveIsReadOnly(db, fileAccess.drive)) {
        return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
      }
      const existing = fileAccess.node
      const used = getDriveUsage(db, auth.user.id) - (existing.sizeBytes ?? 0)
      if (used + upload.sizeBytes > auth.user.quotaBytes) {
        return fail(reply, 403, ERROR_CODES.quotaExceeded, 'This upload would exceed your storage quota.', {
          usedBytes: used,
          quotaBytes: auth.user.quotaBytes,
          uploadBytes: upload.sizeBytes,
        })
      }
      const stored = await storeBlobFromTemp(config.dataDir, upload.tempPath)
      const now = deps.now()
      const finishVersion = db.transaction(() => {
        insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
        const updated = addNodeVersion(db, {
          nodeId: existing.id,
          blobId: stored.sha256,
          sizeBytes: stored.sizeBytes,
          mime: upload.mime ?? existing.mime,
          createdBy: auth.user.id,
          now,
          note: 'New version',
        })
        if (!updated) throw new Error('target file disappeared during upload')
        addActivity(db, {
          nodeId: existing.id,
          actorId: auth.user.id,
          action: 'new_version',
          detail: { version: updated.version },
          createdAt: now,
        })
        setUploadStatus(db, upload.id, 'complete', existing.id)
        return updated
      })
      const updated = finishVersion()
      indexNodeContent(deps, updated)
      if (existing.ownerId !== auth.user.id) {
        notifyUsers(
          db,
          config,
          {
            userIds: [existing.ownerId],
            actorId: auth.user.id,
            kind: 'version',
            title: `New version of “${updated.name}”`,
            body: `${auth.user.displayName} uploaded a new version.`,
            nodeId: updated.id,
            now: deps.now(),
          },
          deps.mailer,
        )
      }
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
    }
    const parent = nodeAccess(db, auth.user, upload.parentId, deps.now())
    if (!parent || parent.node.inTrash || parent.node.kind !== 'folder') {
      return fail(reply, 404, ERROR_CODES.notFound, 'The destination folder no longer exists.')
    }
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add files here.')
    }
    if (driveIsReadOnly(db, parent.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    const used = getDriveUsage(db, auth.user.id)
    if (used + upload.sizeBytes > auth.user.quotaBytes) {
      return fail(reply, 403, ERROR_CODES.quotaExceeded, 'This upload would exceed your storage quota.', {
        usedBytes: used,
        quotaBytes: auth.user.quotaBytes,
        uploadBytes: upload.sizeBytes,
      })
    }
    const stored = await storeBlobFromTemp(config.dataDir, upload.tempPath)
    const now = deps.now()
    const finish = db.transaction(() => {
      insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
      const node = createFileNode(db, {
        driveId: parent.drive.id,
        parentId: parent.node.id,
        name: upload.name,
        mime: upload.mime ?? 'application/octet-stream',
        sizeBytes: stored.sizeBytes,
        blobId: stored.sha256,
        ownerId: auth.user.id,
        now,
      })
      addActivity(db, {
        nodeId: node.id,
        actorId: auth.user.id,
        action: 'uploaded',
        detail: { version: 1, sizeBytes: stored.sizeBytes },
        createdAt: now,
      })
      setUploadStatus(db, upload.id, 'complete', node.id)
      return node
    })
    const node = finish()
    indexNodeContent(deps, node)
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

  // DELETE /uploads/:id — cancel an upload
  app.delete(`${API_PREFIX}/uploads/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const upload = ownedPendingUpload(req, reply, auth.user.id)
    if (!upload) return
    if (upload.status === 'pending') cleanupTemp(upload.tempPath)
    deleteUpload(db, upload.id)
    return reply.send({ ok: true, data: { id: upload.id } })
  })
}
