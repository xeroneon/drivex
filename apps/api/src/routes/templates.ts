import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API_PREFIX, ERROR_CODES, createTemplateRequestSchema } from '@drivex/contract'
import { roleAllows, validateNodeName } from '@drivex/core'
import {
  addActivity,
  createFileNode,
  insertBlobIfAbsent,
  getDriveUsage,
  isNodeShared,
  isNodeStarred,
} from '@drivex/db'
import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { driveIsReadOnly, nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeNode } from '../serialize.ts'
import { storeBlobFromTemp } from '../storage/blobs.ts'

export const TEMPLATE_KINDS = {
  doc: {
    file: 'empty.docx',
    ext: '.docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    title: 'Untitled document',
  },
  sheet: {
    file: 'empty.xlsx',
    ext: '.xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    title: 'Untitled spreadsheet',
  },
  slide: {
    file: 'empty.pptx',
    ext: '.pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    title: 'Untitled presentation',
  },
} as const

/** Resolve `apps/api/templates/` from both src/routes and dist/routes. */
export function templatePath(file: string): URL {
  return new URL(`../../templates/${file}`, import.meta.url)
}

export function registerTemplateRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // POST /nodes/templates — create a new docx/xlsx/pptx from the built-in blank template
  app.post(`${API_PREFIX}/nodes/templates`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createTemplateRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const parent = nodeAccess(db, auth.user, parsed.data.parentId, deps.now())
    if (!parent || parent.node.inTrash) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    }
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to add items here.')
    }
    if (driveIsReadOnly(db, parent.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    if (parent.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'Files cannot contain other items.')
    }
    const info = TEMPLATE_KINDS[parsed.data.kind]
    let nameInput = parsed.data.name?.trim() || info.title
    if (!nameInput.toLowerCase().endsWith(info.ext)) nameInput = `${nameInput}${info.ext}`
    const name = validateNodeName(nameInput)
    if (!name.ok) {
      return fail(reply, 400, ERROR_CODES.validation, name.reason, {
        issues: [{ path: 'name', message: name.reason }],
      })
    }
    let templateBytes: Buffer
    try {
      templateBytes = readFileSync(templatePath(info.file))
    } catch {
      return fail(reply, 500, ERROR_CODES.internal, 'The template file is missing on the server.')
    }
    const used = getDriveUsage(db, auth.user.id)
    if (used + templateBytes.length > auth.user.quotaBytes) {
      return fail(reply, 403, ERROR_CODES.quotaExceeded, 'This would exceed your storage quota.')
    }
    mkdirSync(join(config.dataDir, 'tmp'), { recursive: true })
    const tempPath = join(config.dataDir, 'tmp', `tpl-${randomBytes(8).toString('hex')}`)
    writeFileSync(tempPath, templateBytes)
    let stored
    try {
      stored = await storeBlobFromTemp(config.dataDir, tempPath)
    } catch (err) {
      rmSync(tempPath, { force: true })
      throw err
    }
    const now = deps.now()
    const node = db.transaction(() => {
      insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
      const created = createFileNode(db, {
        driveId: parent.drive.id,
        parentId: parent.node.id,
        name: name.value,
        mime: info.mime,
        sizeBytes: stored.sizeBytes,
        blobId: stored.sha256,
        ownerId: auth.user.id,
        now,
      })
      addActivity(db, {
        nodeId: created.id,
        actorId: auth.user.id,
        action: 'created',
        detail: { template: parsed.data.kind, sizeBytes: stored.sizeBytes },
        createdAt: now,
      })
      return created
    })()
    return reply.code(201).send({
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
}
