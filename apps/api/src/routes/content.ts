import type { Readable } from 'node:stream'
import { API_PREFIX, ERROR_CODES } from '@drivex/contract'
import { inlineContentType, parseRangeHeader, roleAllows } from '@drivex/core'
import { getBlob, getVolume, touchRecent } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { nodeAccess } from '../access.ts'
import { requireAuth } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { openBlobStream } from '../storage/blobs.ts'
import { createVolumeDriver } from '../volumes/driver.ts'

function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  // Printable-ASCII fallback plus RFC 5987 filename for unicode names.
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export function registerContentRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // GET /nodes/:id/content?disposition=inline|attachment
  app.get(`${API_PREFIX}/nodes/:id/content`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (
      !access ||
      access.node.inTrash ||
      access.node.kind !== 'file' ||
      !roleAllows(access.role, 'read') ||
      (!access.node.blobId && access.node.relPath === null)
    ) {
      return reply.code(404).send({
        ok: false,
        error: { code: ERROR_CODES.notFound, message: 'Not found.' },
      })
    }
    const node = access.node
    const isMount = node.blobId === null && node.relPath !== null
    let size = node.sizeBytes ?? 0
    let etag = `"m-${node.modifiedAt}-${size}"`
    let mountStream: ((range?: { start: number; end: number }) => Promise<Readable>) | null = null
    if (isMount) {
      const volume = getVolume(db, node.volumeId)
      if (!volume) {
        return reply.code(404).send({
          ok: false,
          error: { code: ERROR_CODES.notFound, message: 'Not found.' },
        })
      }
      try {
        const driver = createVolumeDriver(volume)
        const stat = await driver.stat(node.relPath as string)
        size = stat.sizeBytes
        etag = `"m-${stat.modifiedAt}-${size}"`
        mountStream = (range?: { start: number; end: number }) =>
          driver.openRead(node.relPath as string, range)
      } catch {
        return reply.code(404).send({
          ok: false,
          error: { code: ERROR_CODES.notFound, message: 'Not found.' },
        })
      }
    } else {
      const blobId = node.blobId
      if (!blobId) {
        return reply.code(404).send({
          ok: false,
          error: { code: ERROR_CODES.notFound, message: 'Not found.' },
        })
      }
      const blob = getBlob(db, blobId)
      if (!blob) {
        return reply.code(404).send({
          ok: false,
          error: { code: ERROR_CODES.notFound, message: 'Not found.' },
        })
      }
      size = blob.sizeBytes
      etag = `"${blobId}"`
    }
    touchRecent(db, auth.user.id, node.id, deps.now())
    const query = (req.query ?? {}) as { disposition?: string }
    const wantsAttachment = query.disposition === 'attachment' || query.disposition === 'download'
    const inlineType = inlineContentType(node.mime)
    const asAttachment = wantsAttachment || inlineType === null
    const contentType = asAttachment ? (node.mime ?? 'application/octet-stream') : (inlineType as string)

    reply.header('Accept-Ranges', 'bytes')
    reply.header('ETag', etag)
    reply.header('Last-Modified', new Date(node.modifiedAt).toUTCString())
    reply.header('Cache-Control', 'private, max-age=0, must-revalidate')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; media-src 'self'",
    )
    reply.header('Content-Disposition', contentDisposition(asAttachment ? 'attachment' : 'inline', node.name))

    const ifNoneMatch = req.headers['if-none-match']
    if (!req.headers.range && typeof ifNoneMatch === 'string') {
      const tags = ifNoneMatch.split(',').map((tag) => tag.trim())
      if (tags.includes(etag) || tags.includes('*')) {
        reply.code(304)
        return reply.send()
      }
    }

    const range = parseRangeHeader(req.headers.range, size)
    if (range.kind === 'unsatisfiable') {
      reply.code(416).header('Content-Range', `bytes */${size}`)
      return reply.send()
    }
    reply.header('Content-Type', contentType)

    if (mountStream) {
      try {
        if (range.kind === 'partial') {
          const { start, end } = range
          const stream = await mountStream({ start, end })
          reply.code(206)
          reply.header('Content-Range', `bytes ${start}-${end}/${size}`)
          reply.header('Content-Length', end - start + 1)
          return reply.send(stream)
        }
        const stream = await mountStream()
        reply.header('Content-Length', size)
        return reply.send(stream)
      } catch {
        return reply.code(404).send({
          ok: false,
          error: { code: ERROR_CODES.notFound, message: 'Not found.' },
        })
      }
    }

    const blobId = node.blobId as string
    if (range.kind === 'partial') {
      const { start, end } = range
      reply.code(206)
      reply.header('Content-Range', `bytes ${start}-${end}/${size}`)
      reply.header('Content-Length', end - start + 1)
      return reply.send(openBlobStream(config.dataDir, blobId, { start, end }))
    }
    reply.header('Content-Length', size)
    return reply.send(openBlobStream(config.dataDir, blobId))
  })
}
