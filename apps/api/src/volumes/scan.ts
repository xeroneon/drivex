import { normalizeMime } from '@drivex/core'
import {
  createMountNode,
  getMountDriveForVolume,
  listMountNodesForVolume,
  updateMountNode,
  updateVolumeState,
  type Db,
  type NodeRecord,
  type VolumeRecord,
} from '@drivex/db'
import { createVolumeDriver } from './driver.ts'

export type VolumeScanResult = {
  scanned: number
  created: number
  updated: number
  missing: number
  durationMs: number
}

const inFlight = new Map<string, Promise<VolumeScanResult>>()

function ownerFallbackId(db: Db, preferred: string | null): string {
  if (preferred) return preferred
  const row = db
    .prepare(`SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1`)
    .get() as { id: string } | undefined
  if (!row) throw new Error('no account available to own mounted nodes')
  return row.id
}

/**
 * Walk a mounted volume (local fs or drivex-agent) and reconcile its nodes
 * keyed by (volume_id, rel_path). Node ids stay stable across rescans so
 * grants/comments on mount nodes survive; files missing on disk become
 * present=0 (hidden) and revive if they return.
 */
export function scanVolume(
  db: Db,
  volume: VolumeRecord,
  options: { actorId?: string | null; now?: () => number } = {},
): Promise<VolumeScanResult> {
  const existing = inFlight.get(volume.id)
  if (existing) return existing
  const run = (async (): Promise<VolumeScanResult> => {
    const started = Date.now()
    const now = options.now ?? (() => Date.now())
    const info = getMountDriveForVolume(db, volume.id)
    if (!info) throw new Error('this volume has no mount drive')
    const driver = createVolumeDriver(volume)
    const ownerId = ownerFallbackId(db, info.drive.ownerId ?? options.actorId ?? null)
    updateVolumeState(db, volume.id, { status: 'scanning' })

    const rows = listMountNodesForVolume(db, volume.id)
    const byRel = new Map<string, NodeRecord>()
    for (const row of rows) if (row.relPath !== null) byRel.set(row.relPath, row)
    const root = info.rootNode
    if (!byRel.has('')) byRel.set('', root)
    const seen = new Set<string>([''])
    let scanned = 0
    let created = 0
    let updated = 0
    let missing = 0

    const walk = async (parent: NodeRecord, parentRel: string): Promise<void> => {
      const entries = await driver.readdir(parentRel)
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        const rel = parentRel ? `${parentRel}/${entry.name}` : entry.name
        if (seen.has(rel)) continue
        seen.add(rel)
        scanned += 1
        const current = byRel.get(rel)
        if (entry.kind === 'folder') {
          let folder: NodeRecord
          if (current && current.kind === 'folder') {
            folder = current
            const changed =
              !current.present ||
              current.name !== entry.name ||
              current.modifiedAt !== entry.modifiedAt
            if (changed) {
              updateMountNode(db, current.id, {
                name: entry.name,
                modifiedAt: entry.modifiedAt,
                present: true,
              })
              updated += 1
            }
          } else if (current) {
            // Type changed on disk; leave the old node hidden and index the new tree entry later.
            updateMountNode(db, current.id, { present: false })
            folder = createMountNode(db, {
              driveId: info.drive.id,
              parentId: parent.id,
              name: entry.name,
              kind: 'folder',
              volumeId: volume.id,
              relPath: rel,
              mime: null,
              sizeBytes: null,
              ownerId,
              modifiedAt: entry.modifiedAt,
              now: now(),
            })
            byRel.set(rel, folder)
            created += 1
          } else {
            folder = createMountNode(db, {
              driveId: info.drive.id,
              parentId: parent.id,
              name: entry.name,
              kind: 'folder',
              volumeId: volume.id,
              relPath: rel,
              mime: null,
              sizeBytes: null,
              ownerId,
              modifiedAt: entry.modifiedAt,
              now: now(),
            })
            byRel.set(rel, folder)
            created += 1
          }
          await walk(folder, rel)
          continue
        }
        const mime = normalizeMime(undefined, entry.name)
        if (current && current.kind === 'file') {
          const changed =
            !current.present ||
            current.name !== entry.name ||
            current.sizeBytes !== entry.sizeBytes ||
            current.mime !== mime ||
            current.modifiedAt !== entry.modifiedAt
          if (changed) {
            updateMountNode(db, current.id, {
              name: entry.name,
              mime,
              sizeBytes: entry.sizeBytes,
              modifiedAt: entry.modifiedAt,
              present: true,
            })
            updated += 1
          }
        } else if (current) {
          updateMountNode(db, current.id, { present: false })
          const file = createMountNode(db, {
            driveId: info.drive.id,
            parentId: parent.id,
            name: entry.name,
            kind: 'file',
            volumeId: volume.id,
            relPath: rel,
            mime,
            sizeBytes: entry.sizeBytes,
            ownerId,
            modifiedAt: entry.modifiedAt,
            now: now(),
          })
          byRel.set(rel, file)
          created += 1
        } else {
          const file = createMountNode(db, {
            driveId: info.drive.id,
            parentId: parent.id,
            name: entry.name,
            kind: 'file',
            volumeId: volume.id,
            relPath: rel,
            mime,
            sizeBytes: entry.sizeBytes,
            ownerId,
            modifiedAt: entry.modifiedAt,
            now: now(),
          })
          byRel.set(rel, file)
          created += 1
        }
      }
    }

    try {
      await walk(root, '')
      const stamp = now()
      for (const [rel, node] of byRel) {
        if (rel === '' || seen.has(rel)) continue
        if (node.present) {
          // modified_at doubles as the purge clock while hidden; it does not show in listings.
          updateMountNode(db, node.id, { present: false, modifiedAt: stamp })
          missing += 1
        }
      }
      updateVolumeState(db, volume.id, { status: 'online', lastScanAt: stamp })
      return { scanned, created, updated, missing, durationMs: Math.max(0, Date.now() - started) }
    } catch (err) {
      updateVolumeState(db, volume.id, { status: 'offline' })
      throw err
    }
  })()
  inFlight.set(volume.id, run)
  const cleanup = () => {
    if (inFlight.get(volume.id) === run) inFlight.delete(volume.id)
  }
  run.then(cleanup, cleanup)
  return run
}
