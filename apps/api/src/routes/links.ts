import {
  API_PREFIX,
  ERROR_CODES,
  unlockLinkRequestSchema,
} from '@drivex/contract'
import {
  hashToken,
  inlineContentType,
  newSessionToken,
  parseRangeHeader,
  verifyPassword,
} from '@drivex/core'
import {
  createLinkSession,
  findGrantByLinkToken,
  getBlob,
  getNode,
  getNodeBreadcrumb,
  hasValidLinkSession,
  isSelfOrDescendant,
  listChildren,
  listCommentThreadsForNode,
  rateLimitCheck,
  rateLimitClear,
  rateLimitFailure,
  type GrantRecord,
  type NodeRecord,
  type Db,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail } from '../auth.ts'
import { cookieShouldBeSecure, type ApiConfig } from '../config.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { openBlobStream } from '../storage/blobs.ts'
import { iso, serializeNode } from '../serialize.ts'

const LINK_SESSION_TTL_MS = 12 * 60 * 60 * 1000
const LINK_GRANT_RULE = { limit: 10, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
const LINK_IP_RULE = { limit: 30, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }

function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    if (trimmed.slice(0, eq) === name) return decodeURIComponent(trimmed.slice(eq + 1))
  }
  return null
}

function linkCookieName(grantId: string): string {
  return `dx_link_${grantId}`
}

function contentDisposition(kind: 'inline' | 'attachment', name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

type ResolvedLink =
  | { ok: true; grant: GrantRecord; node: NodeRecord; role: GrantRecord['role'] }
  | { ok: false; reply: FastifyReply }

export function registerPublicLinkRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  const resolveLink = (
    req: FastifyRequest,
    reply: FastifyReply,
    token: string,
  ): ResolvedLink => {
    const now = deps.now()
    const lookup = findGrantByLinkToken(db, token)
    if (!lookup || (lookup.expiresAt !== null && lookup.expiresAt <= now)) {
      const expired = lookup !== null && lookup.expiresAt !== null && lookup.expiresAt <= now
      return {
        ok: false,
        reply: fail(
          reply,
          404,
          ERROR_CODES.notFound,
          expired ? 'This link has expired.' : 'Not found.',
        ),
      }
    }
    const grant = lookup
    const node = getNode(db, grant.nodeId)
    if (!node || node.inTrash || !node.present) {
      return { ok: false, reply: fail(reply, 404, ERROR_CODES.notFound, 'Not found.') }
    }
    if (grant.linkPasswordHash !== null) {
      const raw = readCookie(req.headers.cookie, linkCookieName(grant.id))
      const unlocked =
        raw !== null && hasValidLinkSession(db, grant.id, hashToken(raw), deps.now())
      if (!unlocked) {
        return {
          ok: false,
          reply: fail(reply, 401, ERROR_CODES.linkPasswordRequired, 'This link is password protected.'),
        }
      }
    }
    return { ok: true, grant, node, role: grant.role }
  }

  const requireLinkNode = (
    resolved: ResolvedLink,
    nodeId: string,
    reply: FastifyReply,
  ): NodeRecord | null => {
    if (!resolved.ok) return null
    if (!isSelfOrDescendant(db, nodeId, resolved.grant.nodeId)) {
      fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
      return null
    }
    const node = getNode(db, nodeId)
    if (!node || node.inTrash || !node.present) {
      fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
      return null
    }
    return node
  }

  // GET /links/:token — link metadata + shared root node
  app.get(`${API_PREFIX}/links/:token`, async (req, reply) => {
    const { token } = req.params as { token: string }
    const resolved = resolveLink(req, reply, token)
    if (!resolved.ok) return
    const data = {
      role: resolved.role,
      allowDownload: resolved.grant.linkAllowDownload,
      allowComments: resolved.grant.linkAllowComments,
      expiresAt: resolved.grant.expiresAt === null ? null : iso(resolved.grant.expiresAt),
      requiresPassword: resolved.grant.linkPasswordHash !== null,
      unlocked: true,
      node: serializeNode(resolved.node, false, true),
    }
    return reply.send({ ok: true, data })
  })

  // POST /links/:token/unlock — exchange the password for a short-lived cookie
  app.post(`${API_PREFIX}/links/:token/unlock`, async (req, reply) => {
    const { token } = req.params as { token: string }
    const now = deps.now()
    const grant = findGrantByLinkToken(db, token)
    if (!grant || (grant.expiresAt !== null && grant.expiresAt <= now)) {
      return fail(reply, 404, ERROR_CODES.notFound, grant ? 'This link has expired.' : 'Not found.')
    }
    const node = getNode(db, grant.nodeId)
    if (!node || node.inTrash || !node.present) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    }
    if (grant.linkPasswordHash === null) {
      return reply.send({ ok: true, data: { unlocked: true as const } })
    }
    const attemptKeys = [`link_unlock:grant:${grant.id}`, `link_unlock:ip:${req.ip ?? 'unknown'}`]
    const grantCheck = rateLimitCheck(db, attemptKeys[0]!, LINK_GRANT_RULE, now)
    const ipCheck = rateLimitCheck(db, attemptKeys[1]!, LINK_IP_RULE, now)
    const blocked = grantCheck.blocked ? grantCheck : ipCheck.blocked ? ipCheck : null
    if (blocked) {
      const seconds = Math.max(1, Math.ceil(blocked.retryAfterMs / 1000))
      reply.header('retry-after', String(seconds))
      return fail(
        reply,
        429,
        ERROR_CODES.rateLimited,
        `Too many password attempts for this link. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`,
        { retryAfterSeconds: seconds },
      )
    }
    const parsed = parseBody(unlockLinkRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter the link password.')
    }
    if (!verifyPassword(parsed.data.password, grant.linkPasswordHash)) {
      rateLimitFailure(db, attemptKeys[0]!, LINK_GRANT_RULE, now)
      rateLimitFailure(db, attemptKeys[1]!, LINK_IP_RULE, now)
      return fail(reply, 401, ERROR_CODES.invalidLinkPassword, 'That password is incorrect.')
    }
    for (const key of attemptKeys) rateLimitClear(db, key)
    const raw = newSessionToken()
    createLinkSession(db, {
      grantId: grant.id,
      tokenHash: hashToken(raw),
      now,
      expiresAt: now + LINK_SESSION_TTL_MS,
    })
    const secure = cookieShouldBeSecure(req.headers, config.publicUrl)
    reply.header(
      'set-cookie',
      `${linkCookieName(grant.id)}=${encodeURIComponent(raw)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LINK_SESSION_TTL_MS / 1000}${secure ? '; Secure' : ''}`,
    )
    return reply.send({ ok: true, data: { unlocked: true as const } })
  })

  // GET /links/:token/nodes/:nodeId/comments — read-only comments when enabled
  app.get(`${API_PREFIX}/links/:token/nodes/:nodeId/comments`, async (req, reply) => {
    const { token, nodeId } = req.params as { token: string; nodeId: string }
    const resolved = resolveLink(req, reply, token)
    if (!resolved.ok) return
    if (!resolved.grant.linkAllowComments) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Comments are not shared on this link.')
    }
    const node = requireLinkNode(resolved, nodeId, reply)
    if (!node) return
    const threads = listCommentThreadsForNode(db, node.id).map((thread) => ({
      id: thread.id,
      body: thread.body,
      createdBy: { displayName: thread.createdBy.displayName },
      createdAt: iso(thread.createdAt),
      resolvedAt: thread.resolvedAt === null ? null : iso(thread.resolvedAt),
      replies: thread.replies.map((comment) => ({
        id: comment.id,
        author: { displayName: comment.author.displayName },
        body: comment.body,
        createdAt: iso(comment.createdAt),
      })),
    }))
    return reply.send({ ok: true, data: { threads } })
  })

  // GET /links/:token/nodes/:nodeId/children — browse a shared folder
  app.get(`${API_PREFIX}/links/:token/nodes/:nodeId/children`, async (req, reply) => {
    const { token, nodeId } = req.params as { token: string; nodeId: string }
    const resolved = resolveLink(req, reply, token)
    if (!resolved.ok) return
    const node = requireLinkNode(resolved, nodeId, reply)
    if (!node) return
    if (node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'This item is not a folder.')
    }
    const query = (req.query ?? {}) as { sort?: string; order?: string }
    const sort = query.sort === 'modified' || query.sort === 'size' ? query.sort : 'name'
    const order = query.order === 'desc' ? 'desc' : 'asc'
    const children = listChildren(db, node.id, { sort, order })
    const fullChain = getNodeBreadcrumb(db, node.id)
    const rootIndex = fullChain.findIndex((item) => item.id === resolved.grant.nodeId)
    const breadcrumb = rootIndex >= 0 ? fullChain.slice(rootIndex) : [{ id: node.id, name: node.name }]
    return reply.send({
      ok: true,
      data: {
        parent: serializeNode(node, false, true),
        breadcrumb,
        children: children.map((child) => serializeNode(child, false, true)),
      },
    })
  })

  // GET /links/:token/nodes/:nodeId/content — stream file content through the link
  app.get(`${API_PREFIX}/links/:token/nodes/:nodeId/content`, async (req, reply) => {
    const { token, nodeId } = req.params as { token: string; nodeId: string }
    const resolved = resolveLink(req, reply, token)
    if (!resolved.ok) return
    const node = requireLinkNode(resolved, nodeId, reply)
    if (!node) return
    if (node.kind !== 'file' || !node.blobId) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    }
    const blob = getBlob(db, node.blobId)
    if (!blob) return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    const query = (req.query ?? {}) as { disposition?: string }
    const wantsAttachment = query.disposition === 'attachment' || query.disposition === 'download'
    const allowDownload = resolved.grant.linkAllowDownload
    if (wantsAttachment && !allowDownload) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Downloads are disabled for this link.')
    }
    const inlineType = inlineContentType(node.mime)
    if (!wantsAttachment && inlineType === null && !allowDownload) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Downloads are disabled for this link.')
    }
    const asAttachment = wantsAttachment || inlineType === null
    const contentType = asAttachment ? (node.mime ?? 'application/octet-stream') : (inlineType as string)
    const size = blob.sizeBytes
    const etag = `"${node.blobId}"`
    reply.header('Accept-Ranges', 'bytes')
    reply.header('ETag', etag)
    reply.header('Cache-Control', 'private, max-age=0, must-revalidate')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header(
      'Content-Security-Policy',
      "sandbox; default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; media-src 'self'",
    )
    reply.header('Content-Disposition', contentDisposition(asAttachment ? 'attachment' : 'inline', node.name))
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
      return reply.send(openBlobStream(config.dataDir, node.blobId, { start, end }))
    }
    reply.header('Content-Length', size)
    return reply.send(openBlobStream(config.dataDir, node.blobId))
  })
}

export type { ApiConfig, Db }
