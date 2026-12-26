import { API_PREFIX, ERROR_CODES, createApiTokenRequestSchema } from '@drivex/contract'
import { hashToken, newApiToken } from '@drivex/core'
import {
  createApiToken,
  listApiTokensForUser,
  revokeApiTokenForUser,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { writeAudit } from '../audit.ts'
import { fail, isInteractiveAuth, requireAuth } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeApiToken } from '../serialize.ts'

export function registerTokenRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  /** App passwords cannot mint or revoke app passwords; require a real session. */
  const requireInteractive = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return null
    if (!isInteractiveAuth(auth)) {
      fail(reply, 403, ERROR_CODES.forbidden, 'App passwords cannot manage app passwords.')
      return null
    }
    return auth
  }

  // GET /tokens — active app passwords for the signed-in user
  app.get(`${API_PREFIX}/tokens`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const tokens = listApiTokensForUser(db, auth.user.id).map(serializeApiToken)
    return reply.send({ ok: true, data: { tokens } })
  })

  // POST /tokens — create a token; the raw value is returned exactly once
  app.post(`${API_PREFIX}/tokens`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const parsed = parseBody(createApiTokenRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const name = parsed.data.name.trim()
    if (name.length === 0) {
      return fail(reply, 400, ERROR_CODES.validation, 'Give this app password a name.', {
        issues: [{ path: 'name', message: 'Name is required.' }],
      })
    }
    const scopes = [...new Set(parsed.data.scopes)]
    const token = newApiToken()
    const record = createApiToken(db, {
      userId: auth.user.id,
      name,
      tokenHash: hashToken(token),
      scopes,
      createdAt: deps.now(),
    })
    writeAudit(deps, req, auth.user, 'token.create', { type: 'api_token', id: record.id }, { name, scopes })
    return reply.code(201).send({
      ok: true,
      data: { token, apiToken: serializeApiToken(record) },
    })
  })

  // DELETE /tokens/:id — revoke immediately (existing requests keep working only if completed)
  app.delete(`${API_PREFIX}/tokens/:id`, async (req, reply) => {
    const auth = requireInteractive(req, reply)
    if (!auth) return
    const { id } = req.params as { id?: string }
    const tokenId = id?.trim() ?? ''
    if (!tokenId) return fail(reply, 404, ERROR_CODES.notFound, 'App password not found.')
    const revoked = revokeApiTokenForUser(db, tokenId, auth.user.id, deps.now())
    if (!revoked) return fail(reply, 404, ERROR_CODES.notFound, 'App password not found.')
    writeAudit(deps, req, auth.user, 'token.revoke', { type: 'api_token', id: tokenId })
    return reply.send({ ok: true, data: { id: tokenId, revoked: true } })
  })
}
