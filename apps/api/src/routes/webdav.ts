import { closeSync, existsSync, openSync, statSync, unlinkSync, writeSync } from 'node:fs'
import type { Readable } from 'node:stream'
import {
  newId,
  normalizeMime,
  parseRangeHeader,
  roleAllows,
  validateNodeName,
} from '@drivex/core'
import {
  addActivity,
  getVolume,
  addNodeVersion,
  copyNodeTree,
  createFileNode,
  createFolderNode,
  getBlob,
  getDriveUsage,
  getNode,
  insertBlobIfAbsent,
  isSelfOrDescendant,
  listChildren,
  listDrivesForUser,
  touchRecent,
  trashNodeSubtree,
  updateNode,
  type Db,
  type DriveSummaryRecord,
  type NodeRecord,
  type User,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { driveIsReadOnly, nodeAccess, type NodeAccess } from '../access.ts'
import { authenticateBasic, type AuthContext } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { ensureDataDirs, openBlobStream, storeBlobFromTemp, tempUploadPath } from '../storage/blobs.ts'
import { createVolumeDriver } from '../volumes/driver.ts'

const DAV_ROOT = '/dav'
const MAX_DEPTH = 128

type DavTarget =
  | { kind: 'root' }
  | { kind: 'drive'; summary: DriveSummaryRecord; node: NodeRecord; segments: string[] }
  | { kind: 'node'; access: NodeAccess; segments: string[] }

type ParentTarget = { parent: NodeAccess; childName: string; segments: string[] }

function davFail(reply: FastifyReply, status: number, message: string) {
  return reply.code(status).type('text/plain; charset=utf-8').send(message)
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

function hrefFor(segments: string[], collection: boolean): string {
  if (segments.length === 0) return `${DAV_ROOT}/`
  const encoded = segments.map(encodeSegment).join('/')
  return `${DAV_ROOT}/${encoded}${collection ? '/' : ''}`
}

/** Decode a `/dav/...` pathname into validated path segments (never `..`). */
function segmentsFromPathname(pathname: string): string[] | null {
  if (pathname !== DAV_ROOT && !pathname.startsWith(`${DAV_ROOT}/`)) return null
  const rest = pathname.slice(DAV_ROOT.length)
  if (rest === '' || rest === '/') return []
  const rawSegments = rest.split('/').filter((part) => part.length > 0)
  if (rawSegments.length > MAX_DEPTH) return null
  const decoded: string[] = []
  for (const raw of rawSegments) {
    let segment: string
    try {
      segment = decodeURIComponent(raw)
    } catch {
      return null
    }
    if (
      segment.length === 0 ||
      segment === '.' ||
      segment === '..' ||
      segment.includes('/') ||
      segment.includes('\\') ||
      segment.includes('\0')
    ) {
      return null
    }
    decoded.push(segment)
  }
  return decoded
}

function requestSegments(req: FastifyRequest): string[] | null {
  const rawUrl = req.raw.url ?? DAV_ROOT
  const queryIndex = rawUrl.indexOf('?')
  const pathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl
  return segmentsFromPathname(pathname)
}

function destinationSegments(req: FastifyRequest): string[] | null {
  const raw = req.headers.destination
  if (typeof raw !== 'string' || raw.trim().length === 0) return null
  let pathname: string
  try {
    pathname = raw.startsWith('http://') || raw.startsWith('https://')
      ? new URL(raw).pathname
      : raw.split('?')[0] ?? ''
  } catch {
    return null
  }
  return segmentsFromPathname(pathname)
}

function resolveDriveSummary(db: Db, user: User, name: string): DriveSummaryRecord | null {
  const drives = listDrivesForUser(db, user.id)
  return (
    drives.find((drive) => drive.name === name) ??
    drives.find((drive) => drive.name.toLowerCase() === name.toLowerCase()) ??
    null
  )
}

/** Resolve an existing path to its node access (null when missing/unauthorized/trashed). */
function resolveExisting(
  db: Db,
  user: User,
  segments: string[],
  now: number,
): DavTarget | null {
  if (segments.length === 0) return { kind: 'root' }
  const drive = resolveDriveSummary(db, user, segments[0] ?? '')
  if (!drive) return null
  const rootAccess = nodeAccess(db, user, drive.rootNodeId, now)
  if (!rootAccess || rootAccess.node.inTrash) return null
  if (segments.length === 1) {
    return { kind: 'drive', summary: drive, node: rootAccess.node, segments }
  }
  let current: NodeRecord = rootAccess.node
  for (const segment of segments.slice(1)) {
    if (current.kind !== 'folder') return null
    const child = listChildren(db, current.id).find((entry) => entry.name === segment)
    if (!child) return null
    current = child
  }
  const access = nodeAccess(db, user, current.id, now)
  if (!access || access.node.inTrash) return null
  return { kind: 'node', access, segments }
}

/** Resolve the parent folder + final path segment for creating/overwriting a file. */
function resolveParent(
  db: Db,
  user: User,
  segments: string[],
  now: number,
): ParentTarget | null {
  if (segments.length < 2) return null
  const parentSegments = segments.slice(0, -1)
  const parent = resolveExisting(db, user, parentSegments, now)
  if (!parent || parent.kind === 'root') return null
  const parentNode = parent.kind === 'drive' ? parent.node : parent.access.node
  if (parentNode.kind !== 'folder') return null
  const access = nodeAccess(db, user, parentNode.id, now)
  if (!access || access.node.inTrash) return null
  return { parent: access, childName: segments[segments.length - 1] ?? '', segments }
}

function lastModified(node: NodeRecord): string {
  return new Date(node.modifiedAt).toUTCString()
}

function propstat(xml: string): string {
  return `<D:propstat><D:prop>${xml}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat>`
}

function collectionResponse(href: string, name: string, modifiedAt: number): string {
  return (
    `<D:response><D:href>${xmlEscape(href)}</D:href>` +
    propstat(
      `<D:displayname>${xmlEscape(name)}</D:displayname>` +
        '<D:resourcetype><D:collection/></D:resourcetype>' +
        `<D:getlastmodified>${new Date(modifiedAt).toUTCString()}</D:getlastmodified>` +
        '<D:supportedlock><D:lockentry><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry></D:supportedlock>',
    ) +
    '</D:response>'
  )
}

function fileResponse(href: string, node: NodeRecord): string {
  const etag = node.blobId ? `"${node.blobId}"` : `"nd-${node.id}-v${node.version}"`
  return (
    `<D:response><D:href>${xmlEscape(href)}</D:href>` +
    propstat(
      `<D:displayname>${xmlEscape(node.name)}</D:displayname>` +
        '<D:resourcetype/>' +
        `<D:getcontentlength>${node.sizeBytes ?? 0}</D:getcontentlength>` +
        `<D:getcontenttype>${xmlEscape(node.mime ?? 'application/octet-stream')}</D:getcontenttype>` +
        `<D:getlastmodified>${lastModified(node)}</D:getlastmodified>` +
        `<D:getetag>${xmlEscape(etag)}</D:getetag>` +
        '<D:supportedlock><D:lockentry><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry></D:supportedlock>',
    ) +
    '</D:response>'
  )
}

function multistatus(responses: string[]): string {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<D:multistatus xmlns:D="DAV:">' +
    responses.join('') +
    '</D:multistatus>'
  )
}

function drain(req: FastifyRequest): void {
  try {
    const body = req.body as Partial<Readable> | undefined
    if (body && typeof body.resume === 'function') body.resume()
  } catch {
    // best effort
  }
}

function contentDisposition(node: NodeRecord): string {
  const ascii = node.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(node.name)}`
}

type PropfindHandler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> | unknown

export function registerWebDavRoutes(app: FastifyInstance, deps: RouteDeps): void {
  // Fastify v5 only enables standard methods by default; opt into WebDAV verbs.
  const customMethods: Array<[string, boolean]> = [
    ['PROPFIND', true],
    ['MKCOL', false],
    ['MOVE', false],
    ['COPY', false],
    ['LOCK', true],
    ['UNLOCK', false],
  ]
  for (const [method, hasBody] of customMethods) {
    if (!app.supportedMethods.includes(method)) app.addHttpMethod(method, { hasBody })
  }

  // Encapsulated scope so WebDAV bodies stay raw streams for every Content-Type
  // (the app's JSON/text parsers must not consume PUT bodies into objects/strings).
  app.register(async (dav) => {
    dav.removeAllContentTypeParsers()
    dav.addContentTypeParser('*', (_req, payload, done) => {
      done(null, payload)
    })
    registerDavHandlers(dav, deps)
  })
}

function registerDavHandlers(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps
  const webdavMethods = ['OPTIONS', 'PROPFIND', 'GET', 'HEAD', 'PUT', 'MKCOL', 'MOVE', 'COPY', 'DELETE', 'LOCK', 'UNLOCK']
  const allowHeader = webdavMethods.join(', ')
  const davHeaders = (reply: FastifyReply) => {
    reply.header('DAV', '1, 2')
    reply.header('MS-Author-Via', 'DAV')
    reply.header('Allow', allowHeader)
    return reply
  }

  const requireWebDav = (
    req: FastifyRequest,
    reply: FastifyReply,
  ): AuthContext | null => {
    const result = authenticateBasic(req, deps)
    if (!result.ok) {
      reply.header('WWW-Authenticate', 'Basic realm="DriveX WebDAV", charset="UTF-8"')
      davFail(reply, result.status, result.message)
      return null
    }
    return result.auth
  }

  const optionsHandler: PropfindHandler = (_req, reply) => {
    davHeaders(reply)
    return reply.code(200).header('Content-Length', '0').send()
  }

  const propfindHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const segments = requestSegments(req)
    if (!segments) return davFail(reply, 400, 'Invalid path.')
    const now = deps.now()
    const target = resolveExisting(db, auth.user, segments, now)
    if (!target) return davFail(reply, 404, 'Not found.')
    const depthRaw = typeof req.headers.depth === 'string' ? req.headers.depth.trim().toLowerCase() : 'infinity'
    const depth = depthRaw === '0' ? 0 : 1
    const responses: string[] = []

    if (target.kind === 'root') {
      responses.push(collectionResponse(hrefFor([], true), 'DriveX', now))
      if (depth === 1) {
        for (const drive of listDrivesForUser(db, auth.user.id)) {
          const node = getNode(db, drive.rootNodeId)
          if (!node) continue
          responses.push(
            collectionResponse(hrefFor([drive.name], true), drive.name, node.modifiedAt),
          )
        }
      }
    } else if (target.kind === 'drive') {
      responses.push(
        collectionResponse(hrefFor(target.segments, true), target.node.name, target.node.modifiedAt),
      )
      if (depth === 1) {
        for (const child of listChildren(db, target.node.id)) {
          const href = hrefFor([...target.segments, child.name], child.kind === 'folder')
          responses.push(child.kind === 'folder'
            ? collectionResponse(href, child.name, child.modifiedAt)
            : fileResponse(href, child))
        }
      }
    } else {
      const node = target.access.node
      if (node.kind === 'folder') {
        responses.push(collectionResponse(hrefFor(target.segments, true), node.name, node.modifiedAt))
        if (depth === 1) {
          for (const child of listChildren(db, node.id)) {
            const href = hrefFor([...target.segments, child.name], child.kind === 'folder')
            responses.push(child.kind === 'folder'
              ? collectionResponse(href, child.name, child.modifiedAt)
              : fileResponse(href, child))
          }
        }
      } else {
        responses.push(fileResponse(hrefFor(target.segments, false), node))
      }
    }
    davHeaders(reply)
    return reply
      .code(207)
      .type('application/xml; charset=utf-8')
      .send(multistatus(responses))
  }

  const getHandler = (headOnly: boolean): PropfindHandler => async (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    const segments = requestSegments(req)
    if (!segments) return davFail(reply, 400, 'Invalid path.')
    if (segments.length === 0) return davFail(reply, 405, 'Use PROPFIND for collections.')
    const target = resolveExisting(db, auth.user, segments, deps.now())
    if (!target || target.kind !== 'node') return davFail(reply, 404, 'Not found.')
    const access = target.access
    if (access.node.kind !== 'file' || !roleAllows(access.role, 'read')) {
      return davFail(reply, 404, 'Not found.')
    }
    const node = access.node
    const isMount = node.blobId === null && node.relPath !== null
    let size = node.sizeBytes ?? 0
    let etag = `"m-${node.modifiedAt}-${size}"`
    let openMount: ((range?: { start: number; end: number }) => Promise<import('node:stream').Readable>) | null = null
    if (isMount) {
      const volume = getVolume(db, node.volumeId)
      if (!volume) return davFail(reply, 404, 'Not found.')
      try {
        const driver = createVolumeDriver(volume)
        const stat = await driver.stat(node.relPath as string)
        size = stat.sizeBytes
        etag = `"m-${stat.modifiedAt}-${size}"`
        openMount = (range?: { start: number; end: number }) =>
          driver.openRead(node.relPath as string, range)
      } catch {
        return davFail(reply, 404, 'Not found.')
      }
    } else {
      const blobId = node.blobId
      if (!blobId) return davFail(reply, 404, 'Not found.')
      const blob = getBlob(db, blobId)
      if (!blob) return davFail(reply, 404, 'Not found.')
      size = blob.sizeBytes
      etag = `"${blobId}"`
      openMount = (range?: { start: number; end: number }) =>
        Promise.resolve(openBlobStream(config.dataDir, blobId, range))
    }
    touchRecent(db, auth.user.id, node.id, deps.now())
    davHeaders(reply)
    reply.header('Accept-Ranges', 'bytes')
    reply.header('ETag', etag)
    reply.header('Last-Modified', lastModified(node))
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; media-src 'self'",
    )
    reply.header('Content-Disposition', contentDisposition(node))

    const ifNoneMatch = req.headers['if-none-match']
    if (!req.headers.range && typeof ifNoneMatch === 'string') {
      const tags = ifNoneMatch.split(',').map((tag) => tag.trim())
      if (tags.includes(etag) || tags.includes('*')) {
        return reply.code(304).send()
      }
    }
    const range = parseRangeHeader(req.headers.range, size)
    if (range.kind === 'unsatisfiable') {
      return reply.code(416).header('Content-Range', `bytes */${size}`).send()
    }
    reply.header('Content-Type', node.mime ?? 'application/octet-stream')
    if (headOnly) {
      if (range.kind === 'partial') {
        reply.code(206).header('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
        reply.header('Content-Length', range.end - range.start + 1)
      } else {
        reply.header('Content-Length', size)
      }
      return reply.send()
    }
    try {
      if (range.kind === 'partial') {
        const { start, end } = range
        const stream = await openMount!({ start, end })
        reply.code(206)
        reply.header('Content-Range', `bytes ${start}-${end}/${size}`)
        reply.header('Content-Length', end - start + 1)
        return reply.send(stream)
      }
      const stream = await openMount!()
      reply.header('Content-Length', size)
      return reply.send(stream)
    } catch {
      return davFail(reply, 404, 'Not found.')
    }
  }

  const putHandler: PropfindHandler = async (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) {
      drain(req)
      return
    }
    const segments = requestSegments(req)
    if (!segments || segments.length < 2) {
      drain(req)
      return davFail(reply, 409, 'Destination parent folder does not exist.')
    }
    const now = deps.now()
    const existing = resolveExisting(db, auth.user, segments, now)
    let existingAccess: NodeAccess | null = null
    let parent: ParentTarget | null = null
    const childNameRaw = segments[segments.length - 1] ?? ''
    const nameCheck = validateNodeName(childNameRaw)
    if (!nameCheck.ok) {
      drain(req)
      return davFail(reply, 400, nameCheck.reason)
    }
    if (existing) {
      if (existing.kind !== 'node') {
        drain(req)
        return davFail(reply, 409, 'A drive root cannot be replaced.')
      }
      if (existing.access.node.kind !== 'file') {
        drain(req)
        return davFail(reply, 405, 'Cannot PUT to a collection.')
      }
      if (!roleAllows(existing.access.role, 'write') || driveIsReadOnly(db, existing.access.drive)) {
        drain(req)
        return davFail(reply, 403, 'You do not have permission to update this file.')
      }
      existingAccess = existing.access
    } else {
      parent = resolveParent(db, auth.user, segments, now)
      if (!parent) {
        drain(req)
        return davFail(reply, 409, 'Destination parent folder does not exist.')
      }
      if (!roleAllows(parent.parent.role, 'write') || driveIsReadOnly(db, parent.parent.drive)) {
        drain(req)
        return davFail(reply, 403, driveIsReadOnly(db, parent.parent.drive) ? 'Mounted volumes are read-only.' : 'You do not have permission to add files here.')
      }
    }

    ensureDataDirs(config.dataDir)
    const tempPath = tempUploadPath(config.dataDir, newId('up'))
    const stream = req.body as Partial<Readable> | undefined
    let sizeBytes = 0
    let tooLarge = false
    let streamError: unknown = null
    let fd: number | null = null
    try {
      fd = openSync(tempPath, 'w')
      if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
        for await (const raw of stream as AsyncIterable<Buffer | Uint8Array>) {
          const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
          sizeBytes += chunk.length
          if (sizeBytes > config.maxUploadBytes) {
            tooLarge = true
            break
          }
          writeSync(fd, chunk)
        }
      } else if (Buffer.isBuffer(req.body)) {
        sizeBytes = req.body.length
        if (sizeBytes > config.maxUploadBytes) tooLarge = true
        else writeSync(fd, req.body)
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
    if (tooLarge) {
      try {
        unlinkSync(tempPath)
      } catch {
        // ignore
      }
      try {
        if (stream && typeof stream.resume === 'function') stream.resume()
      } catch {
        // ignore
      }
      return davFail(reply, 413, 'The file is larger than the server allows.')
    }
    try {
      if (streamError) throw streamError
      const used = Math.max(0, getDriveUsage(db, auth.user.id) - (existingAccess?.node.sizeBytes ?? 0))
      if (used + sizeBytes > auth.user.quotaBytes) {
        try {
          unlinkSync(tempPath)
        } catch {
          // ignore
        }
        return davFail(reply, 403, 'This upload would exceed your storage quota.')
      }
      if (!existsSync(tempPath)) return davFail(reply, 500, 'Upload staging failed.')
      const actualSize = statSync(tempPath).size
      if (actualSize !== sizeBytes) {
        try {
          unlinkSync(tempPath)
        } catch {
          // ignore
        }
        return davFail(reply, 409, 'The upload was interrupted.')
      }
      const stored = await storeBlobFromTemp(config.dataDir, tempPath)
      const mime = normalizeMime(
        typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : undefined,
        childNameRaw,
      )
      if (existingAccess) {
        const existingNode = existingAccess.node
        db.transaction(() => {
          insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
          const next = addNodeVersion(db, {
            nodeId: existingNode.id,
            blobId: stored.sha256,
            sizeBytes: stored.sizeBytes,
            mime,
            createdBy: auth.user.id,
            now,
            note: 'WebDAV upload',
          })
          if (!next) throw new Error('target file disappeared during WebDAV upload')
          addActivity(db, {
            nodeId: existingNode.id,
            actorId: auth.user.id,
            action: 'new_version',
            detail: { version: next.version, source: 'webdav' },
            createdAt: now,
          })
          return next
        })()
        return reply
          .code(204)
          .header('ETag', `"${stored.sha256}"`)
          .send()
      }
      if (!parent) return davFail(reply, 409, 'Destination parent folder does not exist.')
      db.transaction(() => {
        insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
        const created = createFileNode(db, {
          driveId: parent.parent.drive.id,
          parentId: parent.parent.node.id,
          name: nameCheck.value,
          mime,
          sizeBytes: stored.sizeBytes,
          blobId: stored.sha256,
          ownerId: auth.user.id,
          now,
        })
        addActivity(db, {
          nodeId: created.id,
          actorId: auth.user.id,
          action: 'uploaded',
          detail: { version: 1, sizeBytes: stored.sizeBytes, source: 'webdav' },
          createdAt: now,
        })
        return created
      })()
      return reply.code(201).header('ETag', `"${stored.sha256}"`).send()
    } catch {
      try {
        if (existsSync(tempPath)) unlinkSync(tempPath)
      } catch {
        // ignore
      }
      return davFail(reply, 500, 'Could not store the uploaded file.')
    }
  }

  const mkcolHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const segments = requestSegments(req)
    if (!segments || segments.length < 2) return davFail(reply, 409, 'Destination parent folder does not exist.')
    if (resolveExisting(db, auth.user, segments, deps.now())) {
      return davFail(reply, 405, 'An item already exists at that path.')
    }
    const nameCheck = validateNodeName(segments[segments.length - 1] ?? '')
    if (!nameCheck.ok) return davFail(reply, 400, nameCheck.reason)
    const parent = resolveParent(db, auth.user, segments, deps.now())
    if (!parent) return davFail(reply, 409, 'Destination parent folder does not exist.')
    if (!roleAllows(parent.parent.role, 'write') || driveIsReadOnly(db, parent.parent.drive)) {
      return davFail(reply, 403, driveIsReadOnly(db, parent.parent.drive) ? 'Mounted volumes are read-only.' : 'You do not have permission to add folders here.')
    }
    if (parent.parent.node.kind !== 'folder') return davFail(reply, 409, 'Parent is not a folder.')
    const now = deps.now()
    const node = createFolderNode(db, {
      driveId: parent.parent.drive.id,
      parentId: parent.parent.node.id,
      name: nameCheck.value,
      volumeId: parent.parent.drive.volumeId,
      ownerId: parent.parent.drive.ownerId ?? auth.user.id,
      now,
    })
    addActivity(db, {
      nodeId: node.id,
      actorId: auth.user.id,
      action: 'created',
      detail: { kind: 'folder', name: node.name, source: 'webdav' },
      createdAt: now,
    })
    return reply.code(201).send()
  }

  const deleteHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const segments = requestSegments(req)
    if (!segments || segments.length < 2) return davFail(reply, 403, 'The drive root cannot be deleted.')
    const target = resolveExisting(db, auth.user, segments, deps.now())
    if (!target || target.kind !== 'node') return davFail(reply, 404, 'Not found.')
    if (target.access.node.parentId === null) return davFail(reply, 403, 'The drive root cannot be deleted.')
    if (!roleAllows(target.access.role, 'write') || driveIsReadOnly(db, target.access.drive)) return davFail(reply, 403, 'You do not have permission to delete this item.')
    trashNodeSubtree(db, target.access.node.id, auth.user.id, deps.now())
    addActivity(db, {
      nodeId: target.access.node.id,
      actorId: auth.user.id,
      action: 'trashed',
      detail: { source: 'webdav' },
      createdAt: deps.now(),
    })
    return reply.code(204).send()
  }

  const readDestination = (
    req: FastifyRequest,
    reply: FastifyReply,
    auth: AuthContext,
  ): { destSegments: string[]; nameCheck: ReturnType<typeof validateNodeName>; destParent: ParentTarget | null } | null => {
    const destSegments = destinationSegments(req)
    if (!destSegments || destSegments.length < 2) {
      davFail(reply, 400, 'A valid Destination header is required.')
      return null
    }
    const nameCheck = validateNodeName(destSegments[destSegments.length - 1] ?? '')
    if (!nameCheck.ok) {
      davFail(reply, 400, nameCheck.reason)
      return null
    }
    return {
      destSegments,
      nameCheck,
      destParent: resolveParent(db, auth.user, destSegments, deps.now()),
    }
  }

  const moveHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const segments = requestSegments(req)
    if (!segments || segments.length < 2) return davFail(reply, 403, 'The drive root cannot be moved.')
    const target = resolveExisting(db, auth.user, segments, deps.now())
    if (!target || target.kind !== 'node') return davFail(reply, 404, 'Not found.')
    if (target.access.node.parentId === null) return davFail(reply, 403, 'The drive root cannot be moved.')
    if (!roleAllows(target.access.role, 'write') || driveIsReadOnly(db, target.access.drive)) return davFail(reply, 403, 'You do not have permission to move this item.')
    const dest = readDestination(req, reply, auth)
    if (!dest) return
    if (segments.join('/') === dest.destSegments.join('/')) return reply.code(204).send()
    if (!dest.destParent) return davFail(reply, 409, 'Destination parent folder does not exist.')
    if (!dest.nameCheck.ok) return davFail(reply, 400, dest.nameCheck.reason)
    if (!roleAllows(dest.destParent.parent.role, 'write') || driveIsReadOnly(db, dest.destParent.parent.drive)) return davFail(reply, 403, 'You do not have permission to write there.')
    if (isSelfOrDescendant(db, dest.destParent.parent.node.id, target.access.node.id)) {
      return davFail(reply, 409, 'Cannot move an item into itself.')
    }
    const existingDest = resolveExisting(db, auth.user, dest.destSegments, deps.now())
    const overwrite = (req.headers.overwrite ?? '').toString().trim().toUpperCase() !== 'F'
    if (existingDest) {
      if (existingDest.kind !== 'node') return davFail(reply, 403, 'Cannot replace a drive root.')
      if (existingDest.access.node.id === target.access.node.id) return reply.code(204).send()
      if (!overwrite) return davFail(reply, 412, 'Destination already exists and Overwrite is F.')
      trashNodeSubtree(db, existingDest.access.node.id, auth.user.id, deps.now())
    }
    const moved = updateNode(db, target.access.node.id, {
      name: dest.nameCheck.value,
      parentId: dest.destParent.parent.node.id,
      modifiedBy: auth.user.id,
      modifiedAt: deps.now(),
    })
    if (!moved) return davFail(reply, 404, 'Not found.')
    addActivity(db, {
      nodeId: moved.id,
      actorId: auth.user.id,
      action: 'moved',
      detail: { from: segments.join('/'), to: dest.destSegments.join('/'), source: 'webdav' },
      createdAt: deps.now(),
    })
    return reply.code(existingDest ? 204 : 201).send()
  }

  const copyHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const segments = requestSegments(req)
    if (!segments || segments.length < 2) return davFail(reply, 403, 'The drive root cannot be copied.')
    const target = resolveExisting(db, auth.user, segments, deps.now())
    if (!target || target.kind !== 'node') return davFail(reply, 404, 'Not found.')
    if (!roleAllows(target.access.role, 'read')) return davFail(reply, 404, 'Not found.')
    const dest = readDestination(req, reply, auth)
    if (!dest) return
    if (segments.join('/') === dest.destSegments.join('/')) return davFail(reply, 403, 'Source and destination are the same.')
    if (!dest.destParent) return davFail(reply, 409, 'Destination parent folder does not exist.')
    if (!dest.nameCheck.ok) return davFail(reply, 400, dest.nameCheck.reason)
    if (!roleAllows(dest.destParent.parent.role, 'write') || driveIsReadOnly(db, dest.destParent.parent.drive)) return davFail(reply, 403, 'You do not have permission to write there.')
    if (isSelfOrDescendant(db, dest.destParent.parent.node.id, target.access.node.id)) {
      return davFail(reply, 409, 'Cannot copy an item into itself.')
    }
    const existingDest = resolveExisting(db, auth.user, dest.destSegments, deps.now())
    const overwrite = (req.headers.overwrite ?? '').toString().trim().toUpperCase() !== 'F'
    if (existingDest) {
      if (existingDest.kind !== 'node') return davFail(reply, 403, 'Cannot replace a drive root.')
      if (!overwrite) return davFail(reply, 412, 'Destination already exists and Overwrite is F.')
      trashNodeSubtree(db, existingDest.access.node.id, auth.user.id, deps.now())
    }
    const copied = copyNodeTree(db, target.access.node.id, {
      targetParentId: dest.destParent.parent.node.id,
      name: dest.nameCheck.value,
      actorId: auth.user.id,
      now: deps.now(),
    })
    if (!copied) return davFail(reply, 404, 'Not found.')
    addActivity(db, {
      nodeId: copied.id,
      actorId: auth.user.id,
      action: 'copied',
      detail: { from: segments.join('/'), source: 'webdav' },
      createdAt: deps.now(),
    })
    return reply.code(201).send()
  }

  const lockHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    const token = `opaquelocktoken:${newId('lock')}`
    davHeaders(reply)
    reply.header('Lock-Token', `<${token}>`)
    return reply
      .code(200)
      .type('application/xml; charset=utf-8')
      .send(
        '<?xml version="1.0" encoding="utf-8"?>' +
          '<D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock>' +
          '<D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope>' +
          '<D:depth>infinity</D:depth><D:owner>DriveX</D:owner>' +
          `<D:locktoken><D:href>${token}</D:href></D:locktoken>` +
          '</D:activelock></D:lockdiscovery></D:prop>',
      )
  }

  const unlockHandler: PropfindHandler = (req, reply) => {
    const auth = requireWebDav(req, reply)
    if (!auth) return
    drain(req)
    davHeaders(reply)
    return reply.code(204).send()
  }

  // Register both `/dav` and `/dav/*` for the WebDAV methods.
  const table: Array<{ method: string; handler: PropfindHandler; options?: Record<string, unknown> }> = [
    { method: 'OPTIONS', handler: optionsHandler },
    { method: 'PROPFIND', handler: propfindHandler },
    { method: 'GET', handler: getHandler(false), options: { exposeHeadRoute: false } },
    { method: 'HEAD', handler: getHandler(true) },
    {
      method: 'PUT',
      handler: putHandler,
      options: { bodyLimit: Math.max(config.maxUploadBytes + 1024 * 1024, 2 * 1024 * 1024) },
    },
    { method: 'MKCOL', handler: mkcolHandler },
    { method: 'MOVE', handler: moveHandler },
    { method: 'COPY', handler: copyHandler },
    { method: 'DELETE', handler: deleteHandler },
    { method: 'LOCK', handler: lockHandler },
    { method: 'UNLOCK', handler: unlockHandler },
  ]
  for (const entry of table) {
    for (const url of [DAV_ROOT, `${DAV_ROOT}/*`]) {
      app.route({
        method: entry.method,
        url,
        ...(entry.options ?? {}),
        handler: entry.handler as never,
      } as never)
    }
  }
}

