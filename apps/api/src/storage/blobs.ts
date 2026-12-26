import {
  chmodSync,
  createReadStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'

/** Create the data directory layout (blobs, tmp, thumbs). */
export function ensureDataDirs(dataDir: string): void {
  mkdirSync(join(dataDir, 'blobs'), { recursive: true })
  mkdirSync(join(dataDir, 'tmp'), { recursive: true })
  mkdirSync(join(dataDir, 'thumbs'), { recursive: true })
}

/** Content-addressed path: blobs/aa/bb/<sha256>. */
export function blobPath(dataDir: string, sha256: string): string {
  return join(dataDir, 'blobs', sha256.slice(0, 2), sha256.slice(2, 4), sha256)
}

export function tempUploadPath(dataDir: string, uploadId: string): string {
  return join(dataDir, 'tmp', `${uploadId}.part`)
}

export function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('error', (err) => reject(err))
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

export type StoredBlob = { sha256: string; sizeBytes: number }

/**
 * Hash the staged upload, move it into the blob store (atomic rename on the
 * same filesystem; dedupe when the content already exists), and make it
 * read-only. The temp file is consumed either way.
 */
export async function storeBlobFromTemp(dataDir: string, tempPath: string): Promise<StoredBlob> {
  const sizeBytes = statSync(tempPath).size
  const sha256 = await hashFileSha256(tempPath)
  const dest = blobPath(dataDir, sha256)
  mkdirSync(dirname(dest), { recursive: true })
  if (existsSync(dest)) {
    unlinkSync(tempPath)
  } else {
    renameSync(tempPath, dest)
    chmodSync(dest, 0o444)
  }
  return { sha256, sizeBytes }
}

export function blobExists(dataDir: string, sha256: string): boolean {
  return existsSync(blobPath(dataDir, sha256))
}

export function openBlobStream(
  dataDir: string,
  sha256: string,
  range?: { start: number; end: number },
): ReturnType<typeof createReadStream> {
  return createReadStream(blobPath(dataDir, sha256), range)
}
