import { appendAudit } from '@drivex/db'
import type { FastifyRequest } from 'fastify'
import type { RouteDeps } from './deps.ts'

export type AuditActor = { id?: string | null; email: string }

/**
 * Append an audit log entry. Audit failures are logged and swallowed so they
 * can never fail the user-facing operation.
 */
export function writeAudit(
  deps: RouteDeps,
  req: FastifyRequest | null,
  actor: AuditActor | null,
  action: string,
  target?: { type?: string; id?: string | null },
  detail?: Record<string, unknown>,
): void {
  if (!actor || !actor.email) return
  try {
    appendAudit(deps.db, {
      actorId: actor.id ?? null,
      actorEmail: actor.email,
      action,
      targetType: target?.type ?? null,
      targetId: target?.id ?? null,
      detail: detail ?? null,
      ip: req?.ip ?? null,
      createdAt: deps.now(),
    })
  } catch (err) {
    req?.log.warn({ err, action }, 'audit log write failed')
  }
}
