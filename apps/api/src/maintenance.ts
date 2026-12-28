import { existsSync, unlinkSync } from 'node:fs'
import {
  deleteBlobRecord,
  deleteExpiredTwoFactorChallenges,
  deleteUpload,
  listExpiredUploads,
  listUnreferencedBlobs,
  listVolumes,
  prunePasswordResetTokens,
  purgeExpiredTrash,
  purgeMissingMountNodes,
  pruneRateLimits,
  type Db,
} from '@drivex/db'
import type { ApiConfig } from './config.ts'
import { blobPath } from './storage/blobs.ts'

export type MaintenanceResult = {
  purgedTrash: number
  expiredUploads: number
  gcBlobs: number
  purgedMountNodes: number
}

const DAY_MS = 24 * 60 * 60 * 1000
const BLOB_GRACE_MS = DAY_MS

function unlinkQuiet(path: string): void {
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // best effort
  }
}

/**
 * In-process maintenance sweep (docs/PLAN.md §5.4, §4.3):
 *  1. purge trash older than DRIVEX_TRASH_RETENTION_DAYS,
 *  2. clean up expired pending upload staging files,
 *  3. garbage-collect blobs no node/version references (24 h grace).
 */
export function runMaintenance(
  db: Db,
  config: ApiConfig,
  now: number = Date.now(),
): MaintenanceResult {
  const purgeCutoff = now - config.trashRetentionDays * DAY_MS
  pruneRateLimits(db, now, 24 * 60 * 60 * 1000)
  deleteExpiredTwoFactorChallenges(db, now)
  prunePasswordResetTokens(db, now)
  const purgedTrash = purgeExpiredTrash(db, purgeCutoff)

  let expiredUploads = 0
  for (const upload of listExpiredUploads(db, now)) {
    unlinkQuiet(upload.tempPath)
    deleteUpload(db, upload.id)
    expiredUploads += 1
  }

  let gcBlobs = 0
  for (const blob of listUnreferencedBlobs(db, now - BLOB_GRACE_MS)) {
    unlinkQuiet(blobPath(config.dataDir, blob.sha256))
    deleteBlobRecord(db, blob.sha256)
    gcBlobs += 1
  }
  let purgedMountNodes = 0
  const mountCutoff = now - config.mountPurgeDays * DAY_MS
  for (const volume of listVolumes(db)) {
    if (volume.driver === 'managed') continue
    purgedMountNodes += purgeMissingMountNodes(db, volume.id, mountCutoff)
  }
  return { purgedTrash, expiredUploads, gcBlobs, purgedMountNodes }
}
