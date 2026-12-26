import { API_PREFIX, ERROR_CODES } from '@drivex/contract'
import { inlineContentType, parseRangeHeader, roleAllows } from '@drivex/core'
import { getBlob, touchRecent } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { nodeAccess } from '../access.ts'
import { requireAuth } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { openBlobStream } from '../storage/blobs.ts'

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
      !access.node.blobId ||
      !roleAllows(access.role, 'read')
    ) {
      return reply.code(404).send({
        ok: false,
        error: { code: ERROR_CODES.notFound, message: 'Not found.' },
      })
    }
    const node = access.node
    const blobId = node.blobId
    if (!blobId) {
      return reply.code(404).send({
        ok: false,
        error: { code: ERROR_CODES.notFound, message: 'Not found.' },
      })
    }
    touchRecent(db, auth.user.id, node.id, deps.now())
    const blob = getBlob(db, blobId)
    if (!blob) {
      return reply.code(404).send({
        ok: false,
        error: { code: ERROR_CODES.notFound, message: 'Not found.' },
      })
    }
    const size = blob.sizeBytes
    const query = (req.query ?? {}) as { disposition?: string }
    const wantsAttachment = query.disposition === 'attachment' || query.disposition === 'download'
    const inlineType = inlineContentType(node.mime)
    const asAttachment = wantsAttachment || inlineType === null
    const contentType = asAttachment ? (node.mime ?? 'application/octet-stream') : (inlineType as string)
    const etag = `"${blobId}"`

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
