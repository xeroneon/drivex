import { randomUUID } from 'node:crypto'
import { createWriteStream, existsSync, statSync, unlinkSync } from 'node:fs'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { API_PREFIX, ERROR_CODES } from '@drivex/contract'
import { mimeFromName, roleAllows } from '@drivex/core'
import {
  addActivity,
  createFileNode,
  createFolderNode,
  getDriveUsage,
  insertBlobIfAbsent,
  listChildren,
  listDrivesForUser,
  type NodeRecord,
} from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { driveIsReadOnly, nodeAccess } from '../access.ts'
import { writeAudit } from '../audit.ts'
import { fail, requireAuth } from '../auth.ts'
import type { RouteDeps } from '../deps.ts'
import { indexNodeContent } from '../extract.ts'
import { ensureDataDirs, storeBlobFromTemp, tempUploadPath } from '../storage/blobs.ts'
import { extractZipEntry, readZipArchive, relativeTakeoutPath, TakeoutError } from '../takeout.ts'

const MAX_IMPORT_FILES = 5000

class PayloadTooLargeError extends Error {}
class QuotaExceededError extends Error {
  constructor(readonly bytes: number) {
    super('Import would exceed your storage quota.')
  }
}

function cleanup(path: string | null): void {
  if (!path) return
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // best effort
  }
}

function safeImportName(raw: string): string {
  let cleaned = ''
  for (const ch of raw) {
    const code = ch.charCodeAt(0)
    if (code === 0) continue
    if (code < 32 || code === 127) cleaned += ' '
    else if (ch === '\\' || ch === '/') cleaned += '_'
    else cleaned += ch
  }
  cleaned = cleaned.trim()
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'Untitled'
  return cleaned.slice(0, 200)
}

function uniqueImportName(raw: string, kind: 'file' | 'folder', taken: Set<string>): string {
  const base = safeImportName(raw)
  const key = (value: string) => value.toLowerCase()
  if (!taken.has(key(base))) {
    taken.add(key(base))
    return base
  }
  if (kind === 'file') {
    const dot = base.lastIndexOf('.')
    const stem = dot > 0 && dot < base.length - 1 ? base.slice(0, dot) : base
    const ext = dot > 0 && dot < base.length - 1 ? base.slice(dot) : ''
    for (let n = 2; n < 100_000; n += 1) {
      const candidate = `${stem} (${n})${ext}`
      if (!taken.has(key(candidate))) {
        taken.add(key(candidate))
        return candidate
      }
    }
  }
  for (let n = 2; n < 100_000; n += 1) {
    const candidate = `${base} (${n})`
    if (!taken.has(key(candidate))) {
      taken.add(key(candidate))
      return candidate
    }
  }
  const fallback = `${base}-${randomUUID().slice(0, 8)}`
  taken.add(key(fallback))
  return fallback
}

export function registerImportRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { db, config } = deps

  // POST /api/v1/import/takeout?parentId=<folder> — raw Google Takeout ZIP body.
  app.post(`${API_PREFIX}/import/takeout`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const query = (req.query ?? {}) as { parentId?: string }

    let targetFolderId: string
    if (query.parentId && query.parentId.trim().length > 0) {
      targetFolderId = query.parentId.trim()
    } else {
      const drives = listDrivesForUser(db, auth.user.id)
      const personal = drives.find((drive) => drive.kind === 'personal') ?? drives[0]
      if (!personal) return fail(reply, 404, ERROR_CODES.notFound, 'No drive is available for this account.')
      targetFolderId = personal.rootNodeId
    }
    const parent = nodeAccess(db, auth.user, targetFolderId, deps.now())
    if (!parent || parent.node.inTrash) return fail(reply, 404, ERROR_CODES.notFound, 'Not found.')
    if (!roleAllows(parent.role, 'write')) {
      return fail(reply, 403, ERROR_CODES.forbidden, 'You do not have permission to import files here.')
    }
    if (driveIsReadOnly(db, parent.drive)) {
      return fail(reply, 403, ERROR_CODES.readOnly, 'Mounted volumes are read-only.')
    }
    if (parent.node.kind !== 'folder') {
      return fail(reply, 400, ERROR_CODES.validation, 'Choose a folder to import into.')
    }

    const stream = req.body as Partial<AsyncIterable<Buffer | Uint8Array>> | undefined
    if (!stream || typeof stream[Symbol.asyncIterator] !== 'function') {
      return fail(reply, 400, ERROR_CODES.validation, 'Send the ZIP archive as the raw request body.')
    }
    const declared = Number(req.headers['content-length'] ?? '')
    if (Number.isFinite(declared) && declared > config.maxUploadBytes) {
      try {
        ;(stream as { resume?: () => void }).resume?.()
      } catch {
        // ignore drain
      }
      return fail(reply, 413, ERROR_CODES.payloadTooLarge, 'That Takeout archive is larger than the configured upload limit.', {
        maxUploadBytes: config.maxUploadBytes,
      })
    }

    ensureDataDirs(config.dataDir)
    const zipPath = tempUploadPath(config.dataDir, `takeout-${randomUUID()}`)
    let entryTemp: string | null = null
    try {
      let received = 0
      const limiter = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          received += chunk.length
          if (received > config.maxUploadBytes) {
            callback(new PayloadTooLargeError('archive too large'))
          } else {
            callback(null, chunk)
          }
        },
      })
      try {
        await pipeline(stream as AsyncIterable<Buffer | Uint8Array>, limiter, createWriteStream(zipPath, { mode: 0o600 }))
      } catch (err) {
        cleanup(zipPath)
        if (err instanceof PayloadTooLargeError) {
          return fail(reply, 413, ERROR_CODES.payloadTooLarge, 'That Takeout archive is larger than the configured upload limit.', {
            maxUploadBytes: config.maxUploadBytes,
          })
        }
        return fail(reply, 400, ERROR_CODES.validation, 'Could not read the uploaded archive. Send the ZIP as the raw request body.')
      }

      let archive
      try {
        archive = readZipArchive(zipPath)
      } catch (err) {
        if (err instanceof TakeoutError) {
          return fail(reply, 400, ERROR_CODES.validation, err.message)
        }
        throw err
      }

      let skipped = archive.skipped
      const candidates: Array<{ rel: string; entry: (typeof archive.entries)[number] }> = []
      for (const entry of archive.entries) {
        const rel = relativeTakeoutPath(entry.name)
        if (rel === null) {
          skipped += 1
          continue
        }
        candidates.push({ rel, entry })
      }
      const fileCandidates = candidates.filter((candidate) => !candidate.entry.directory)
      if (fileCandidates.length > MAX_IMPORT_FILES) {
        return fail(reply, 400, ERROR_CODES.validation, `This archive has too many files to import at once (limit ${MAX_IMPORT_FILES}).`)
      }
      const declaredImportBytes = fileCandidates.reduce((total, candidate) => total + candidate.entry.uncompressedSize, 0)
      const usedBefore = getDriveUsage(db, auth.user.id)
      if (usedBefore + declaredImportBytes > auth.user.quotaBytes) {
        return fail(
          reply,
          403,
          ERROR_CODES.quotaExceeded,
          'This import would exceed your storage quota.',
          {
            usedBytes: usedBefore,
            quotaBytes: auth.user.quotaBytes,
            importBytes: declaredImportBytes,
          },
        )
      }

      const drive = parent.drive
      const folderMap = new Map<string, { id: string; names: Set<string> }>()
      folderMap.set('', {
        id: parent.node.id,
        names: new Set(listChildren(db, parent.node.id).map((child) => child.name.toLowerCase())),
      })
      const stats = { folders: 0, files: 0, bytes: 0 }

      const ensureFolder = (relDir: string): { id: string; names: Set<string> } => {
        const existing = folderMap.get(relDir)
        if (existing) return existing
        const segments = relDir.split('/').filter(Boolean)
        const namePart = segments.pop() ?? 'Untitled'
        const parentEntry = ensureFolder(segments.join('/'))
        const name = uniqueImportName(namePart, 'folder', parentEntry.names)
        const now = deps.now()
        const node = createFolderNode(db, {
          driveId: drive.id,
          parentId: parentEntry.id,
          name,
          volumeId: drive.volumeId,
          ownerId: drive.ownerId ?? auth.user.id,
          now,
        })
        addActivity(db, {
          nodeId: node.id,
          actorId: auth.user.id,
          action: 'created',
          detail: { kind: 'folder', imported: true },
          createdAt: now,
        })
        stats.folders += 1
        const created = { id: node.id, names: new Set<string>() }
        folderMap.set(relDir, created)
        return created
      }

      for (const candidate of candidates) {
        const { rel, entry } = candidate
        if (entry.directory) {
          ensureFolder(rel)
          continue
        }
        const parts = rel.split('/')
        const rawFile = parts.pop() ?? 'Untitled'
        const relDir = parts.join('/')
        const parentEntry = ensureFolder(relDir)
        const fileName = uniqueImportName(rawFile, 'file', parentEntry.names)
        const maxEntryBytes = Math.min(config.maxUploadBytes, Math.max(0, auth.user.quotaBytes - usedBefore - stats.bytes))
        entryTemp = tempUploadPath(config.dataDir, `takeout-entry-${randomUUID()}`)
        const actualBytes = await extractZipEntry(zipPath, entry, entryTemp, maxEntryBytes)
        const sizeBytes = actualBytes > 0 ? actualBytes : statSync(entryTemp).size
        if (usedBefore + stats.bytes + sizeBytes > auth.user.quotaBytes) {
          throw new QuotaExceededError(sizeBytes)
        }
        const stored = await storeBlobFromTemp(config.dataDir, entryTemp)
        entryTemp = null
        const now = deps.now()
        const insertFile = db.transaction((): NodeRecord => {
          insertBlobIfAbsent(db, stored.sha256, stored.sizeBytes, now)
          const created = createFileNode(db, {
            driveId: drive.id,
            parentId: parentEntry.id,
            name: fileName,
            mime: mimeFromName(fileName),
            sizeBytes: stored.sizeBytes,
            blobId: stored.sha256,
            ownerId: auth.user.id,
            now,
          })
          addActivity(db, {
            nodeId: created.id,
            actorId: auth.user.id,
            action: 'uploaded',
            detail: { version: 1, sizeBytes: stored.sizeBytes, importedFrom: 'takeout' },
            createdAt: now,
          })
          return created
        })
        const node = insertFile()
        indexNodeContent(deps, node)
        stats.files += 1
        stats.bytes += stored.sizeBytes
      }

      writeAudit(deps, req, auth.user, 'import.takeout', { type: 'folder', id: parent.node.id }, {
        files: stats.files,
        folders: stats.folders,
        bytes: stats.bytes,
        skipped,
      })
      return reply.send({
        ok: true,
        data: {
          parentId: parent.node.id,
          folders: stats.folders,
          files: stats.files,
          bytes: stats.bytes,
          skipped,
        },
      })
    } catch (err) {
      cleanup(entryTemp)
      if (err instanceof TakeoutError) {
        return fail(reply, 400, ERROR_CODES.validation, err.message)
      }
      if (err instanceof QuotaExceededError) {
        return fail(reply, 403, ERROR_CODES.quotaExceeded, err.message, {
          usedBytes: getDriveUsage(db, auth.user.id),
          quotaBytes: auth.user.quotaBytes,
          importBytes: err.bytes,
        })
      }
      throw err
    } finally {
      cleanup(zipPath)
    }
  })
}
