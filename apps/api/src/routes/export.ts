import { API_PREFIX, ERROR_CODES } from '@drivex/contract'
import { roleAllows } from '@drivex/core'
import { getVolume, listSubtreeNodes } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { nodeAccess } from '../access.ts'
import { createBackupStream } from '../archive.ts'
import { writeAudit } from '../audit.ts'
import { fail, isInteractiveAuth, requireAuth } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { planExport } from '../export.ts'
import { openBlobStream } from '../storage/blobs.ts'
import { createVolumeDriver } from '../volumes/driver.ts'
import { createZipStream, type ZipSource } from '../zip.ts'

function filenameHeader(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export function registerExportRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // GET /nodes/:id/export — ZIP download of a file or folder subtree (stored, streamed)
  app.get(`${API_PREFIX}/nodes/:id/export`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const { id } = req.params as { id: string }
    const access = nodeAccess(db, auth.user, id, deps.now())
    if (!access || access.node.inTrash || !roleAllows(access.role, 'read')) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    }
    const root = access.node
    const nodes = listSubtreeNodes(db, root.id)
    const plan = planExport(root, nodes)
    const sources: ZipSource[] = plan.map((entry) => ({
      name: entry.name,
      directory: entry.directory,
      mtime: new Date(entry.node.modifiedAt),
      ...(entry.directory
        ? {}
        : {
            open: async () => {
              const node = entry.node
              if (node.blobId) return openBlobStream(config.dataDir, node.blobId)
              if (node.relPath !== null) {
                const volume = getVolume(db, node.volumeId)
                if (!volume) throw new Error('Volume unavailable')
                const driver = createVolumeDriver(volume)
                return driver.openRead(node.relPath)
              }
              throw new Error('File content unavailable')
            },
          }),
    }))
    const zipName = `${plan[0]?.name.replace(/\/+$/, '') || 'export'}.zip`
    reply.header('Content-Type', 'application/zip')
    reply.header('Content-Disposition', filenameHeader(zipName))
    reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    return reply.send(createZipStream(sources))
  })

  // GET /admin/backup — stream a consistent full backup (.tar.gz)
  app.get(`${API_PREFIX}/admin/backup`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    if (auth.user.role !== 'admin') {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Administrator access is required.')
    }
    if (!auth.session || !isInteractiveAuth(auth)) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'Use a signed-in session to download a server backup.')
    }
    const now = deps.now()
    writeAudit(deps, req, auth.user, 'admin.backup.download', { type: 'server', id: 'backup' })
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const stream = await createBackupStream(db, config.dataDir, { appVersion: config.version })
    reply.header('Content-Type', 'application/gzip')
    reply.header('Content-Disposition', filenameHeader(`drivex-backup-${stamp}.tar.gz`))
    reply.header('Cache-Control', 'no-store')
    return reply.send(stream)
  })
}
