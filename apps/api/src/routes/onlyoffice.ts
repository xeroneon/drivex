import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import { API_PREFIX, ERROR_CODES } from '@drivex/contract'
import { roleAllows } from '@drivex/core'
import {
  addActivity,
  addNodeVersion,
  getBlob,
  getDriveUsage,
  getNode,
  getUser,
  insertBlobIfAbsent,
  type NodeRecord,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { driveIsReadOnly, nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { indexNodeContent } from '../extract.ts'
import type { OnlyOfficeSettings } from '../config.ts'
import type { RouteDeps } from '../deps.ts'
import { signJwt, verifyJwt } from '../jwt.ts'
import { notifyUsers } from '../notify.ts'
import { openBlobStream, storeBlobFromTemp } from '../storage/blobs.ts'

type OnlyOfficeKind = 'word' | 'cell' | 'slide'

const EXT_KIND: Record<string, { documentType: OnlyOfficeKind; mime: string }> = {
  docx: { documentType: 'word', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  doc: { documentType: 'word', mime: 'application/msword' },
  odt: { documentType: 'word', mime: 'application/vnd.oasis.opendocument.text' },
  rtf: { documentType: 'word', mime: 'application/rtf' },
  xlsx: { documentType: 'cell', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  xls: { documentType: 'cell', mime: 'application/vnd.ms-excel' },
  ods: { documentType: 'cell', mime: 'application/vnd.oasis.opendocument.spreadsheet' },
  csv: { documentType: 'cell', mime: 'text/csv' },
  pptx: { documentType: 'slide', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  ppt: { documentType: 'slide', mime: 'application/vnd.ms-powerpoint' },
  odp: { documentType: 'slide', mime: 'application/vnd.oasis.opendocument.presentation' },
}

export function onlyOfficeKindFor(node: Pick<NodeRecord, 'name' | 'mime'>): {
  documentType: OnlyOfficeKind
  fileType: string
  mime: string
} | null {
  const ext = extname(node.name).slice(1).toLowerCase()
  const info = EXT_KIND[ext]
  if (!info) return null
  return { documentType: info.documentType, fileType: ext, mime: info.mime }
}

export function buildEditorConfig(
  settings: OnlyOfficeSettings,
  node: NodeRecord,
  user: { id: string; displayName: string; email: string },
  canEdit: boolean,
  nowMs: number,
) {
  const kind = onlyOfficeKindFor(node)
  if (!kind) return null
  const fileToken = signJwt({ n: node.id, k: 'file' }, settings.jwtSecret, 3600)
  const callbackToken = signJwt(
    { n: node.id, k: 'callback', u: user.id, iat: Math.floor(nowMs / 1000) },
    settings.jwtSecret,
    24 * 3600,
  )
  const config: Record<string, unknown> = {
    document: {
      fileType: kind.fileType,
      key: `${node.id}-${node.version}`,
      title: node.name,
      url: `${settings.apiBaseUrl}/api/v1/onlyoffice/files/${node.id}?token=${encodeURIComponent(fileToken)}`,
      permissions: {
        edit: canEdit,
        download: true,
        print: true,
        comment: canEdit,
        review: false,
        fillForms: canEdit,
      },
    },
    documentType: kind.documentType,
    editorConfig: {
      mode: canEdit ? 'edit' : 'view',
      callbackUrl: `${settings.apiBaseUrl}/api/v1/onlyoffice/callback/${node.id}?token=${encodeURIComponent(callbackToken)}`,
      user: { id: user.id, name: user.displayName || user.email },
      customization: {
        forcesave: true,
        compactHeader: true,
        compactToolbar: false,
        autosave: true,
        hideRightMenu: false,
        uiTheme: 'theme-dark',
      },
    },
    height: '100%',
    width: '100%',
  }
  // OnlyOffice validates the whole config with a JWT in the `token` field.
  config.token = signJwt(config, settings.jwtSecret)
  return {
    documentServerUrl: settings.publicUrl,
    documentType: kind.documentType,
    mode: canEdit ? ('edit' as const) : ('view' as const),
    config,
  }
}

async function fetchEditedFile(
  settings: OnlyOfficeSettings,
  downloadUrl: string,
  callbackToken: string | null,
): Promise<{ ok: true; bytes: Buffer } | { ok: false; status: number }> {
  let target = downloadUrl
  try {
    const parsed = new URL(downloadUrl)
    target = `${settings.internalUrl}${parsed.pathname}${parsed.search}`
  } catch {
    // keep the raw URL
  }
  const tokens: Array<string | null> = [
    signJwt({ url: target }, settings.jwtSecret, 300),
    signJwt({}, settings.jwtSecret, 300),
    callbackToken,
    null,
  ]
  let lastStatus = 502
  for (const token of tokens) {
    try {
      const res = await fetch(target, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      lastStatus = res.status
      if (!res.ok) continue
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length === 0) continue
      return { ok: true, bytes }
    } catch {
      lastStatus = 502
    }
  }
  return { ok: false, status: lastStatus }
}

export function registerOnlyOfficeRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps
  const settings = config.onlyOffice

  const unavailable = () =>
    !settings

  // POST /nodes/:id/onlyoffice/config — signed editor config for the browser.
  // Authenticated by session cookie/bearer, or by a short-lived `ticket` query
  // minted for the Android app's "Edit in browser" flow.
  app.post(`${API_PREFIX}/nodes/:id/onlyoffice/config`, async (req, reply) => {
    const { id } = req.params as { id: string }
    if (unavailable() || !settings) {
      const auth = requireAuth(req, reply, deps)
      if (!auth) return
      return fail(reply, 503, ERROR_CODES.onlyOfficeUnavailable, 'The document server is not configured.')
    }
    const ticket = (req.query as { ticket?: string }).ticket
    let user: { id: string; displayName: string; email: string } | null = null
    if (ticket) {
      const verified = verifyJwt(ticket, settings.jwtSecret)
      if (!verified.ok || verified.payload.k !== 'ticket' || verified.payload.n !== id || typeof verified.payload.u !== 'string') {
        return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid editor ticket.')
      }
      const ticketUser = getUser(db, verified.payload.u)
      if (!ticketUser) return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid editor ticket.')
      user = { id: ticketUser.id, displayName: ticketUser.displayName, email: ticketUser.email }
    } else {
      const auth = requireAuth(req, reply, deps)
      if (!auth) return
      user = { id: auth.user.id, displayName: auth.user.displayName, email: auth.user.email }
    }
    const dbUser = getUser(db, user.id)
    if (!dbUser) return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid editor ticket.')
    const access = nodeAccess(db, dbUser, id, deps.now())
    if (!access || access.node.inTrash) return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    if (access.node.kind !== 'file') {
      return fail(reply, 400, ERROR_CODES.validation, 'Folders cannot be opened in the editor.')
    }
    const canEdit = roleAllows(access.role, 'write') && !driveIsReadOnly(db, access.drive)
    const built = buildEditorConfig(
      settings,
      access.node,
      user,
      canEdit,
      deps.now(),
    )
    if (!built) {
      return fail(reply, 400, ERROR_CODES.validation, 'This file type cannot be edited in OnlyOffice.')
    }
    return reply.send({ ok: true, data: built })
  })

  // POST /nodes/:id/onlyoffice/link — one-time web editor URL for the Android app
  app.post(`${API_PREFIX}/nodes/:id/onlyoffice/link`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    if (!settings) {
      return fail(reply, 503, ERROR_CODES.onlyOfficeUnavailable, 'The document server is not configured.')
    }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    if (access.node.kind !== 'file' || !onlyOfficeKindFor(access.node)) {
      return fail(reply, 400, ERROR_CODES.validation, 'This file type cannot be edited in OnlyOffice.')
    }
    if (!roleAllows(access.role, 'write') || driveIsReadOnly(db, access.drive)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You need edit access to open this file in OnlyOffice.')
    }
    const now = deps.now()
    const ticket = signJwt(
      { n: id, k: 'ticket', u: auth.user.id, iat: Math.floor(now / 1000) },
      settings.jwtSecret,
      900,
    )
    const url = `${config.publicUrl}/edit/${encodeURIComponent(id)}?ticket=${encodeURIComponent(ticket)}`
    return reply.send({
      ok: true,
      data: { url, expiresAt: new Date(now + 900_000).toISOString() },
    })
  })

  // GET /onlyoffice/files/:nodeId?token=... — short-lived internal document source for DS
  app.get(`${API_PREFIX}/onlyoffice/files/:nodeId`, async (req, reply) => {
    if (!settings) return fail(reply, 503, ERROR_CODES.onlyOfficeUnavailable, 'The document server is not configured.')
    const { nodeId } = req.params as { nodeId: string }
    const query = req.query as { token?: string }
    const verified = verifyJwt(query.token ?? '', settings.jwtSecret)
    if (!verified.ok || verified.payload.k !== 'file' || verified.payload.n !== nodeId) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid document token.')
    }
    const node = getNode(db, nodeId)
    if (!node || node.kind !== 'file' || node.inTrash || !node.blobId) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    }
    const blob = getBlob(db, node.blobId)
    if (!blob) return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    const asciiName = basename(node.name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
    reply
      .header('Content-Type', node.mime ?? 'application/octet-stream')
      .header('Content-Length', String(blob.sizeBytes))
      .header(
        'Content-Disposition',
        `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(node.name)}`,
      )
      .header('Cache-Control', 'no-store')
    return reply.send(openBlobStream(config.dataDir, node.blobId))
  })

  // POST /onlyoffice/callback/:nodeId?token=... — DocumentServer save callback
  app.post(`${API_PREFIX}/onlyoffice/callback/:nodeId`, async (req, reply) => {
    if (!settings) return fail(reply, 503, ERROR_CODES.onlyOfficeUnavailable, 'The document server is not configured.')
    const { nodeId } = req.params as { nodeId: string }
    const query = req.query as { token?: string }
    const urlToken = verifyJwt(query.token ?? '', settings.jwtSecret)
    if (!urlToken.ok || urlToken.payload.k !== 'callback' || urlToken.payload.n !== nodeId) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid callback token.')
    }
    const body = (req.body ?? {}) as Record<string, unknown>
    // DocumentServer signs the callback payload: header Authorization: Bearer <jwt>
    // (or `token` in the body when configured with inBody).
    const authHeader = req.headers.authorization
    const headerToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    let data: Record<string, unknown> = body
    let callbackToken: string | null = headerToken
    if (typeof body.token === 'string' && verifyJwt(body.token, settings.jwtSecret).ok) {
      const verified = verifyJwt(body.token, settings.jwtSecret)
      if (verified.ok) {
        data = verified.payload
        callbackToken = body.token
      }
    } else if (headerToken) {
      const verified = verifyJwt(headerToken, settings.jwtSecret)
      if (!verified.ok) {
        return fail(reply, 403, ERROR_CODES.forbidden, 'Invalid callback signature.')
      }
      data = verified.payload
    } else {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Missing callback signature.')
    }

    const status = Number(data.status ?? body.status)
    if (status !== 2 && status !== 6) {
      // 1 = editing, 4 = closed without changes, 3/7 = save errors — acknowledge.
      return reply.send({ error: 0 })
    }
    const downloadUrl = typeof data.url === 'string' ? data.url : typeof body.url === 'string' ? body.url : null
    if (!downloadUrl) return reply.send({ error: 0 })

    const node = getNode(db, nodeId)
    if (!node || node.kind !== 'file' || node.inTrash) return reply.send({ error: 0 })
    const userId = typeof urlToken.payload.u === 'string' ? urlToken.payload.u : null
    const actor = userId ? getUser(db, userId) : null
    if (!actor) return fail(reply, 403, ERROR_CODES.forbidden, 'Unknown editor user.')

    const fetched = await fetchEditedFile(settings, downloadUrl, callbackToken)
    if (!fetched.ok) {
      req.log.error({ status: fetched.status, nodeId }, 'onlyoffice download failed')
      return reply.code(502).send({ error: 1 })
    }
    const sha256 = createHash('sha256').update(fetched.bytes).digest('hex')
    if (sha256 === node.blobId) return reply.send({ error: 0 })

    const used = getDriveUsage(db, actor.id) - (node.sizeBytes ?? 0)
    if (used + fetched.bytes.length > actor.quotaBytes) {
      req.log.warn({ nodeId, userId: actor.id }, 'onlyoffice save rejected: quota exceeded')
      return reply.code(403).send({ error: 1 })
    }

    mkdirSync(join(config.dataDir, 'tmp'), { recursive: true })
    const tempPath = join(config.dataDir, 'tmp', `oo-${randomBytes(8).toString('hex')}`)
    writeFileSync(tempPath, fetched.bytes)
    let stored
    try {
      stored = await storeBlobFromTemp(config.dataDir, tempPath)
    } catch (err) {
      req.log.error({ err }, 'onlyoffice temp store failed')
      return reply.code(500).send({ error: 1 })
    }
    const kind = onlyOfficeKindFor(node)
    const mime = kind?.mime ?? node.mime
    const now = deps.now()
    const updated = db.transaction(() => {
      insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
      const next = addNodeVersion(db, {
        nodeId: node.id,
        blobId: stored.sha256,
        sizeBytes: stored.sizeBytes,
        mime,
        createdBy: actor.id,
        now,
        note: 'Edited in OnlyOffice',
      })
      if (!next) return null
      addActivity(db, {
        nodeId: node.id,
        actorId: actor.id,
        action: 'new_version',
        detail: { version: next.version, editor: 'onlyoffice' },
        createdAt: now,
      })
      return next
    })()
    if (!updated) return reply.send({ error: 0 })
    indexNodeContent(deps, updated)
    notifyUsers(
      db,
      config,
      {
        userIds: [updated.ownerId],
        actorId: actor.id,
        kind: 'version',
        title: `New version of “${updated.name}”`,
        body: `${actor.displayName} saved changes from the OnlyOffice editor.`,
        nodeId: updated.id,
        now,
      },
      deps.mailer,
    )
    return reply.send({ error: 0 })
  })
}

