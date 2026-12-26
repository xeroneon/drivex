import {
  API_PREFIX,
  ERROR_CODES,
  markAllNotificationsReadResponseSchema,
  notificationReadResponseSchema,
  notificationsResponseSchema,
  pushRegisterRequestSchema,
  pushRegisterResponseSchema,
  pushUnregisterRequestSchema,
  pushUnregisterResponseSchema,
} from '@drivex/contract'
import {
  deletePushSubscription,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  unreadNotificationCount,
  upsertPushSubscription,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { fail, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeNotification } from '../serialize.ts'

export function registerNotificationRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  // GET /notifications — in-app notification centre (newest first)
  app.get(`${API_PREFIX}/notifications`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const items = listNotificationsForUser(db, auth.user.id).map(serializeNotification)
    const unreadCount = unreadNotificationCount(db, auth.user.id)
    return reply.send({ ok: true, data: notificationsResponseSchema.shape.data.parse({ items, unreadCount }) })
  })

  // POST /notifications/:id/read — mark one as read
  app.post(`${API_PREFIX}/notifications/:id/read`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const updated = markNotificationRead(db, auth.user.id, id, deps.now())
    if (!updated) {
      // Idempotent: already read still reports read=true; unknown id 404.
      const exists = listNotificationsForUser(db, auth.user.id, 200).some((item) => item.id === id)
      if (!exists) return fail(reply, 404, ERROR_CODES.notFound, 'Notification not found.')
    }
    return reply.send({
      ok: true,
      data: notificationReadResponseSchema.shape.data.parse({ id, read: true }),
    })
  })

  // POST /notifications/read-all — mark everything read
  app.post(`${API_PREFIX}/notifications/read-all`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const updated = markAllNotificationsRead(db, auth.user.id, deps.now())
    return reply.send({
      ok: true,
      data: markAllNotificationsReadResponseSchema.shape.data.parse({ updated }),
    })
  })

  // POST /push/register — register a UnifiedPush endpoint for the signed-in user
  app.post(`${API_PREFIX}/push/register`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(pushRegisterRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const record = upsertPushSubscription(db, {
      userId: auth.user.id,
      endpoint: parsed.data.endpoint,
      instance: parsed.data.instance ?? null,
      now: deps.now(),
    })
    return reply.code(201).send({
      ok: true,
      data: pushRegisterResponseSchema.shape.data.parse({ id: record.id }),
    })
  })

  // POST /push/unregister — remove a UnifiedPush endpoint
  app.post(`${API_PREFIX}/push/unregister`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(pushUnregisterRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const removed = deletePushSubscription(db, auth.user.id, parsed.data.endpoint)
    return reply.send({
      ok: true,
      data: pushUnregisterResponseSchema.shape.data.parse({ removed }),
    })
  })
}
