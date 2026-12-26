import { statfsSync } from 'node:fs'
import { API_PREFIX, ERROR_CODES, searchQuerySchema } from '@drivex/contract'
import { SEARCH_TYPE_PREDICATES, buildFtsQuery, parseSearchQuery } from '@drivex/core'
import {
  getDriveUsage,
  getStorageStats,
  isNodeShared,
  listDrivesForUser,
  listGrantAccessibleNodeIds,
  listRecentNodes,
  listStarredNodes,
  searchNodes,
  starredNodeIds,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { fail, requireAuth } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { serializeNode } from '../serialize.ts'

export function registerDiscoveryRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // GET /starred — the caller's starred, live nodes
  app.get(`${API_PREFIX}/starred`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const now = deps.now()
    const sharedIds = listGrantAccessibleNodeIds(db, auth.user.id, now)
    const items = listStarredNodes(db, auth.user.id, 200, sharedIds).map((node) =>
      serializeNode(node, true, isNodeShared(db, node.id)),
    )
    return reply.send({ ok: true, data: { items } })
  })

  // GET /recent — most recently opened files
  app.get(`${API_PREFIX}/recent`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const now = deps.now()
    const sharedIds = listGrantAccessibleNodeIds(db, auth.user.id, now)
    const nodes = listRecentNodes(db, auth.user.id, 50, sharedIds)
    const starred = starredNodeIds(
      db,
      auth.user.id,
      nodes.map((node) => node.id),
    )
    const items = nodes.map((node) =>
      serializeNode(node, starred.has(node.id), isNodeShared(db, node.id)),
    )
    return reply.send({ ok: true, data: { items } })
  })

  // GET /search?q=type:image+is:starred+report
  app.get(`${API_PREFIX}/search`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const parsedQuery = searchQuerySchema.safeParse(req.query ?? {})
    if (!parsedQuery.success) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid search query.')
    }
    const raw = (parsedQuery.data.q ?? '').trim()
    if (!raw) {
      return reply.send({ ok: true, data: { items: [], query: '', errors: [] } })
    }
    const parsed = parseSearchQuery(raw)
    const now = deps.now()
    const driveIds = listDrivesForUser(db, auth.user.id).map((drive) => drive.id)
    const extraNodeIds = listGrantAccessibleNodeIds(db, auth.user.id, now)
    const nodes = searchNodes(db, {
      driveIds,
      extraNodeIds,
      userId: auth.user.id,
      ftsQuery: buildFtsQuery(parsed.text),
      types: parsed.types.map((type) => SEARCH_TYPE_PREDICATES[type]),
      starred: parsed.starred,
      trashed: parsed.trashed,
      ownerMe: parsed.ownerMe,
      modifiedAfter: parsed.modifiedAfter,
      modifiedBefore: parsed.modifiedBefore,
      limit: 100,
    })
    const starred = starredNodeIds(
      db,
      auth.user.id,
      nodes.map((node) => node.id),
    )
    return reply.send({
      ok: true,
      data: {
        items: nodes.map((node) =>
          serializeNode(node, starred.has(node.id), isNodeShared(db, node.id)),
        ),
        query: raw,
        errors: parsed.errors,
      },
    })
  })

  // GET /storage — storage overview (breakdown + disk headroom)
  app.get(`${API_PREFIX}/storage`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const stats = getStorageStats(db, auth.user.id)
    let totalBytes = 0
    let freeBytes = 0
    try {
      const fsStats = statfsSync(config.dataDir)
      totalBytes = Number(fsStats.blocks) * Number(fsStats.bsize)
      freeBytes = Number(fsStats.bavail) * Number(fsStats.bsize)
    } catch {
      totalBytes = 0
      freeBytes = 0
    }
    return reply.send({
      ok: true,
      data: {
        usedBytes: getDriveUsage(db, auth.user.id),
        quotaBytes: auth.user.quotaBytes,
        trashedBytes: stats.trashedBytes,
        versionsBytes: stats.versionsBytes,
        fileCount: stats.fileCount,
        folderCount: stats.folderCount,
        trashedCount: stats.trashedCount,
        disk: { totalBytes, freeBytes },
      },
    })
  })
}
