import { API_PREFIX, ERROR_CODES, createCommentRequestSchema, resolveCommentRequestSchema } from '@drivex/contract'
import { roleAllows, type Role } from '@drivex/core'
import {
  addActivity,
  addCommentReply,
  createCommentThread,
  deleteCommentThread,
  getCommentThreadRow,
  getNode,
  listCommentThreadParticipantIds,
  listNodeAudience,
  listCommentThreadsForNode,
  setCommentThreadResolved,
  type CommentThreadRecord,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { nodeAccess } from '../access.ts'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { notifyUsers } from '../notify.ts'
import { serializeComment, serializeCommentThread } from '../serialize.ts'

function notFound(reply: FastifyReply) {
  return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
}

function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

export function registerCommentRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // GET /nodes/:id/comments — threads with replies (viewer+)
  app.get(`${API_PREFIX}/nodes/:id/comments`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'read')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have access to this item.')
    }
    const threads = listCommentThreadsForNode(db, id).map(serializeCommentThread)
    return reply.send({ ok: true, data: { threads } })
  })

  // POST /nodes/:id/comments — start a comment thread (commenter+)
  app.post(`${API_PREFIX}/nodes/:id/comments`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(createCommentRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'comment')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to comment on this item.')
    }
    const now = deps.now()
    const body = parsed.data.body.trim()
    const thread = createCommentThread(db, { nodeId: id, authorId: auth.user.id, body, now })
    addActivity(db, {
      nodeId: id,
      actorId: auth.user.id,
      action: 'comment_added',
      detail: { threadId: thread.id, excerpt: excerpt(body) },
      createdAt: now,
    })
    const recipients = [
      access.node.ownerId,
      ...listNodeAudience(db, id, now)
        .filter((member) => roleAllows(member.role as Role, 'comment'))
        .map((member) => member.userId),
    ]
    notifyUsers(
      db,
      config,
      {
        userIds: recipients,
        actorId: auth.user.id,
        kind: 'comment',
        title: `New comment on “${access.node.name}”`,
        body: `${auth.user.displayName}: ${excerpt(body, 120)}`,
        nodeId: id,
        threadId: thread.id,
        now,
      },
      deps.mailer,
    )
    return reply.code(201).send({ ok: true, data: { thread: serializeCommentThread(thread) } })
  })

  // POST /threads/:id/replies — reply in a thread (commenter+)
  app.post(`${API_PREFIX}/threads/:id/replies`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(createCommentRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const row = getCommentThreadRow(db, id)
    if (!row) return notFound(reply)
    const node = getNode(db, row.node_id)
    if (!node) return notFound(reply)
    const access = nodeAccess(db, auth.user, node.id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'comment')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to comment on this item.')
    }
    const now = deps.now()
    const body = parsed.data.body.trim()
    const comment = addCommentReply(db, { threadId: id, authorId: auth.user.id, body, now })
    if (!comment) return notFound(reply)
    addActivity(db, {
      nodeId: node.id,
      actorId: auth.user.id,
      action: 'comment_replied',
      detail: { threadId: id, excerpt: excerpt(body) },
      createdAt: now,
    })
    const recipients = [
      ...listCommentThreadParticipantIds(db, id),
      node.ownerId,
      ...listNodeAudience(db, node.id, now)
        .filter((member) => roleAllows(member.role as Role, 'comment'))
        .map((member) => member.userId),
    ]
    notifyUsers(
      db,
      config,
      {
        userIds: recipients,
        actorId: auth.user.id,
        kind: 'reply',
        title: `New reply on “${node.name}”`,
        body: `${auth.user.displayName}: ${excerpt(body, 120)}`,
        nodeId: node.id,
        threadId: id,
        now,
      },
      deps.mailer,
    )
    return reply.code(201).send({ ok: true, data: { comment: serializeComment(comment) } })
  })

  // PATCH /threads/:id — resolve or reopen (commenter+)
  app.patch(`${API_PREFIX}/threads/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const parsed = parseBody(resolveCommentRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const row = getCommentThreadRow(db, id)
    if (!row) return notFound(reply)
    const node = getNode(db, row.node_id)
    if (!node) return notFound(reply)
    const access = nodeAccess(db, auth.user, node.id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (!roleAllows(access.role, 'comment')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to resolve comments on this item.')
    }
    const now = deps.now()
    const updated: CommentThreadRecord | null = setCommentThreadResolved(
      db,
      id,
      parsed.data.resolved,
      auth.user.id,
      now,
    )
    if (!updated) return notFound(reply)
    addActivity(db, {
      nodeId: node.id,
      actorId: auth.user.id,
      action: parsed.data.resolved ? 'comment_resolved' : 'comment_reopened',
      detail: { threadId: id },
      createdAt: now,
    })
    return reply.send({ ok: true, data: { thread: serializeCommentThread(updated) } })
  })

  // DELETE /threads/:id — author or editor+ removes a thread
  app.delete(`${API_PREFIX}/threads/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const row = getCommentThreadRow(db, id)
    if (!row) return notFound(reply)
    const node = getNode(db, row.node_id)
    if (!node) return notFound(reply)
    const access = nodeAccess(db, auth.user, node.id, deps.now())
    if (!access || access.node.inTrash) return notFound(reply)
    if (row.created_by !== auth.user.id && !roleAllows(access.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You cannot delete this comment thread.')
    }
    deleteCommentThread(db, id)
    addActivity(db, {
      nodeId: node.id,
      actorId: auth.user.id,
      action: 'comment_deleted',
      detail: { threadId: id },
      createdAt: deps.now(),
    })
    return reply.send({ ok: true, data: { id, deleted: true } })
  })
}
