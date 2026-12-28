import { createNotification, getUser, listPushSubscriptionsForUser, type Db } from '@drivex/db'
import type { ApiConfig } from './config.ts'
import { notificationEmail, type Mailer } from './mail.ts'

export type NotifyInput = {
  userIds: Iterable<string>
  actorId?: string | null
  kind: string
  title: string
  body: string
  nodeId?: string | null
  threadId?: string | null
  now: number
}

export type PushPayload = {
  id: string
  kind: string
  title: string
  body: string
  nodeId: string | null
  threadId: string | null
  createdAt: number
}

/**
 * Insert an in-app notification per recipient (never for the actor) and fan
 * out to any registered UnifiedPush endpoints. Push delivery is best-effort
 * and never blocks or fails the API call.
 */
export function notifyUsers(
  db: Db,
  config: ApiConfig,
  input: NotifyInput,
  mailer: Mailer | null = null,
): void {
  const recipients = [...new Set([...input.userIds].filter((id) => id && id !== input.actorId))]
  const timeoutMs = config.pushTimeoutMs
  for (const userId of recipients) {
    const record = createNotification(db, {
      userId,
      actorId: input.actorId ?? null,
      kind: input.kind,
      title: input.title,
      body: input.body,
      nodeId: input.nodeId ?? null,
      threadId: input.threadId ?? null,
      now: input.now,
    })
    const subscriptions = listPushSubscriptionsForUser(db, userId)
    for (const sub of subscriptions) {
      const payload: PushPayload = {
        id: record.id,
        kind: record.kind,
        title: record.title,
        body: record.body,
        nodeId: record.nodeId,
        threadId: record.threadId,
        createdAt: record.createdAt,
      }
      void sendPush(sub.endpoint, payload, timeoutMs)
    }
    if (mailer && config.emailNotifications) {
      const user = getUser(db, userId)
      if (user) {
        const message = notificationEmail({
          title: input.title,
          body: input.body,
          publicUrl: config.publicUrl,
        })
        void mailer.send({ ...message, to: user.email })
      }
    }
  }
}

/** POST a UnifiedPush message to a distributor endpoint (best-effort). */
export async function sendPush(endpoint: string, payload: PushPayload, timeoutMs = 4000): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-DriveX-Event': 'notification',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
