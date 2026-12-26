import { statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { API_PREFIX, ERROR_CODES, createVolumeRequestSchema } from '@drivex/contract'
import { validateNodeName } from '@drivex/core'
import {
  createMountVolume,
  deleteMountVolume,
  getMountDriveForVolume,
  listVolumes,
  updateVolumeState,
  type Db,
  type Drive,
  type VolumeRecord,
} from '@drivex/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth } from '../auth.ts'
import { writeAudit } from '../audit.ts'
import { parseBody } from '../body.ts'
import type { RouteDeps } from '../deps.ts'
import { iso } from '../serialize.ts'
import { parseConfigRoot, parseConfigUrl } from '../volumes/paths.ts'
import { scanVolume } from '../volumes/scan.ts'
import { unwatchMountVolume, watchMountVolume } from '../volumes/service.ts'

function requireAdmin(req: FastifyRequest, reply: FastifyReply, deps: RouteDeps) {
  const auth = requireAuth(req, reply, deps)
  if (!auth) return null
  if (auth.user.role !== 'admin') {
    fail(reply, 403, ERROR_CODES.forbidden, 'Administrator access required.')
    return null
  }
  return auth
}

function volumeSummary(db: Db, volume: VolumeRecord) {
  const mount = getMountDriveForVolume(db, volume.id)
  return {
    id: volume.id,
    name: volume.name,
    driver: volume.driver === 'agent' ? ('agent' as const) : ('local' as const),
    readOnly: volume.readOnly,
    status: volume.status,
    lastScanAt: volume.lastScanAt === null ? null : iso(volume.lastScanAt),
    rootPath: volume.driver === 'local' ? parseConfigRoot(volume.driverConfig) : null,
    url: volume.driver === 'agent' ? parseConfigUrl(volume.driverConfig) : null,
    driveId: mount?.drive.id ?? null,
    driveName: mount?.drive.name ?? null,
    rootNodeId: mount?.rootNode.id ?? null,
  }
}

export function registerVolumeRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db } = deps

  // GET /admin/volumes — configured mounted volumes (never the managed spine)
  app.get(`${API_PREFIX}/admin/volumes`, async (req, reply) => {
    const auth = requireAdmin(req, reply, deps)
    if (!auth) return
    const volumes = listVolumes(db)
      .filter((volume) => volume.driver === 'local' || volume.driver === 'agent')
      .map((volume) => volumeSummary(db, volume))
    return reply.send({ ok: true, data: { volumes } })
  })

  // POST /admin/volumes — add a read-only local or drivex-agent volume + mount drive
  app.post(`${API_PREFIX}/admin/volumes`, async (req, reply) => {
    const auth = requireAdmin(req, reply, deps)
    if (!auth) return
    const parsed = parseBody(createVolumeRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const name = body.name.trim()
    const driveNameRaw = (body.driveName ?? body.name).trim()
    const driveName = validateNodeName(driveNameRaw)
    if (!driveName.ok) {
      return fail(reply, 400, ERROR_CODES.validation, driveName.reason, {
        issues: [{ path: 'driveName', message: driveName.reason }],
      })
    }
    let config: Record<string, string>
    if (body.driver === 'local') {
      const root = body.root?.trim() ?? ''
      if (!root || !isAbsolute(root)) {
        return fail(reply, 400, ERROR_CODES.validation, 'A local volume needs an absolute root path.', {
          issues: [{ path: 'root', message: 'Enter an absolute path such as /mnt/user/media.' }],
        })
      }
      try {
        if (!statSync(root).isDirectory()) throw new Error('not a directory')
      } catch {
        return fail(reply, 400, ERROR_CODES.validation, 'That directory does not exist or is not readable.', {
          issues: [{ path: 'root', message: 'Directory not found.' }],
        })
      }
      config = { root }
    } else {
      const url = body.url?.trim() ?? ''
      if (!/^https?:\/\//i.test(url)) {
        return fail(reply, 400, ERROR_CODES.validation, 'An agent volume needs an http(s) URL.', {
          issues: [{ path: 'url', message: 'Enter the drivex-agent URL, e.g. http://192.168.1.105:3210.' }],
        })
      }
      config = { url }
    }
    const created = createMountVolume(db, {
      name,
      driveName: driveName.value,
      driver: body.driver,
      driverConfig: JSON.stringify(config),
      ownerId: auth.user.id,
      now: deps.now(),
    })
    const volume = created.volume
    try {
      await scanVolume(db, volume, { actorId: auth.user.id, now: deps.now })
      watchMountVolume(db, volume, req.log as never)
    } catch (err) {
      req.log.warn({ err, volumeId: volume.id }, 'initial mount volume scan failed')
      updateVolumeState(db, volume.id, { status: 'offline' })
    }
    const fresh = listVolumes(db).find((entry) => entry.id === volume.id) ?? volume
    writeAudit(deps, req, auth.user, 'admin.volume.create', { type: 'volume', id: volume.id }, {
      name: volume.name,
      driver: volume.driver,
      driveName,
    })
    return reply.code(201).send({ ok: true, data: { volume: volumeSummary(db, fresh) } })
  })

  // POST /admin/volumes/:id/scan — rescan a mounted volume now
  app.post(`${API_PREFIX}/admin/volumes/:id/scan`, async (req, reply) => {
    const auth = requireAdmin(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const mount = getMountDriveForVolume(db, id)
    if (!mount) return fail(reply, 404, ERROR_CODES.notFound, 'Volume not found.')
    try {
      const result = await scanVolume(db, mount.volume, { actorId: auth.user.id, now: deps.now })
      writeAudit(deps, req, auth.user, 'admin.volume.scan', { type: 'volume', id }, {
        name: mount.volume.name,
        ...result,
      })
      return reply.send({ ok: true, data: { volumeId: id, ...result } })
    } catch (err) {
      return fail(
        reply,
        502,
        ERROR_CODES.internal,
        `Could not scan the volume: ${err instanceof Error ? err.message : 'unknown error'}`,
      )
    }
  })

  // DELETE /admin/volumes/:id — remove the volume and its mount drive/index
  app.delete(`${API_PREFIX}/admin/volumes/:id`, async (req, reply) => {
    const auth = requireAdmin(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const mount = getMountDriveForVolume(db, id)
    unwatchMountVolume(id)
    const deleted = deleteMountVolume(db, id)
    if (!deleted) return fail(reply, 404, ERROR_CODES.notFound, 'Volume not found.')
    writeAudit(deps, req, auth.user, 'admin.volume.delete', { type: 'volume', id }, {
      name: mount?.volume.name ?? id,
    })
    return reply.send({ ok: true, data: { id, deleted: true } })
  })
}
