import { closeSync, createReadStream, createWriteStream, mkdirSync, openSync, readSync, statSync, unlinkSync, writeFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createInflateRaw } from 'node:zlib'

export class TakeoutError extends Error {}

export type ZipEntryInfo = {
  name: string
  method: number
  compressedSize: number
  uncompressedSize: number
  localOffset: number
  directory: boolean
}

export type ZipArchive = {
  entries: ZipEntryInfo[]
  skipped: number
}

/** Parse the central directory of a classic ZIP (non-ZIP64) file. */
export function readZipArchive(zipPath: string): ZipArchive {
  let fd: number | null = null
  try {
    const size = statSync(zipPath).size
    if (size < 22) throw new TakeoutError('That file is not a ZIP archive.')
    fd = openSync(zipPath, 'r')
    const tailLen = Math.min(size, 65_557)
    const tail = Buffer.alloc(tailLen)
    readSync(fd, tail, 0, tailLen, size - tailLen)
    let eocd = -1
    for (let i = tailLen - 22; i >= 0; i -= 1) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocd = i
        break
      }
    }
    if (eocd < 0) throw new TakeoutError('That file is not a ZIP archive.')
    const disk = tail.readUInt16LE(eocd + 4)
    const cdDisk = tail.readUInt16LE(eocd + 6)
    const entryCount = tail.readUInt16LE(eocd + 10)
    const cdSize = tail.readUInt32LE(eocd + 12)
    const cdOffset = tail.readUInt32LE(eocd + 16)
    if (
      disk !== 0 ||
      cdDisk !== 0 ||
      entryCount === 0xffff ||
      cdSize === 0xffffffff ||
      cdOffset === 0xffffffff
    ) {
      throw new TakeoutError('ZIP64 archives are not supported here. Split the Takeout export into smaller ZIPs.')
    }
    if (cdSize > 128 * 1024 * 1024) throw new TakeoutError('The ZIP central directory is too large.')
    if (cdOffset + cdSize > size) throw new TakeoutError('The ZIP archive is truncated or corrupt.')
    const cd = Buffer.alloc(cdSize)
    readSync(fd, cd, 0, cdSize, cdOffset)

    const entries: ZipEntryInfo[] = []
    let skipped = 0
    let pointer = 0
    for (let i = 0; i < entryCount; i += 1) {
      if (pointer + 46 > cd.length || cd.readUInt32LE(pointer) !== 0x02014b50) {
        throw new TakeoutError('The ZIP central directory is corrupt.')
      }
      const flags = cd.readUInt16LE(pointer + 8)
      const method = cd.readUInt16LE(pointer + 10)
      const compressedSize = cd.readUInt32LE(pointer + 20)
      const uncompressedSize = cd.readUInt32LE(pointer + 24)
      const nameLen = cd.readUInt16LE(pointer + 28)
      const extraLen = cd.readUInt16LE(pointer + 30)
      const commentLen = cd.readUInt16LE(pointer + 32)
      const localOffset = cd.readUInt32LE(pointer + 42)
      if (pointer + 46 + nameLen > cd.length) throw new TakeoutError('The ZIP central directory is corrupt.')
      const name = cd.subarray(pointer + 46, pointer + 46 + nameLen).toString('utf8')
      pointer += 46 + nameLen + extraLen + commentLen
      const encrypted = (flags & 0x1) !== 0
      if (encrypted || (method !== 0 && method !== 8)) {
        skipped += 1
        continue
      }
      if (localOffset + 30 > size) {
        skipped += 1
        continue
      }
      entries.push({
        name,
        method,
        compressedSize,
        uncompressedSize,
        localOffset,
        directory: name.endsWith('/'),
      })
    }
    return { entries, skipped }
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd)
      } catch {
        // ignore
      }
    }
  }
}

/** Stream-decompress one archive entry into `destPath` (with a decompressed-byte cap). */
export async function extractZipEntry(
  zipPath: string,
  entry: ZipEntryInfo,
  destPath: string,
  maxBytes: number,
): Promise<number> {
  mkdirSync(dirname(destPath), { recursive: true })
  if (entry.compressedSize === 0) {
    writeFileSync(destPath, Buffer.alloc(0), { mode: 0o600 })
    return 0
  }
  let fd: number | null = null
  try {
    fd = openSync(zipPath, 'r')
    const buf = Buffer.alloc(30)
    const read = readSync(fd, buf, 0, 30, entry.localOffset)
    if (read < 30 || buf.readUInt32LE(0) !== 0x04034b50) {
      throw new TakeoutError('The ZIP entry header is corrupt.')
    }
    const nameLen = buf.readUInt16LE(26)
    const extraLen = buf.readUInt16LE(28)
    const dataStart = entry.localOffset + 30 + nameLen + extraLen
    const zipSize = statSync(zipPath).size
    if (dataStart + entry.compressedSize > zipSize) {
      throw new TakeoutError('The ZIP entry is truncated.')
    }
    const source = createReadStream(zipPath, {
      start: dataStart,
      end: dataStart + entry.compressedSize - 1,
    })
    const decompressed = entry.method === 8 ? source.pipe(createInflateRaw()) : source
    let total = 0
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        total += chunk.length
        if (total > maxBytes) {
          callback(new TakeoutError('An archive entry exceeds the allowed size.'))
        } else {
          callback(null, chunk)
        }
      },
    })
    await pipeline(decompressed, limiter, createWriteStream(destPath, { mode: 0o600 }))
    return total
  } catch (err) {
    if (existsSync(destPath)) unlinkSync(destPath)
    if (err instanceof TakeoutError) throw err
    throw new TakeoutError(`Could not extract an archive entry: ${err instanceof Error ? err.message : 'unknown error'}`)
  } finally {
    if (fd !== null) {
      try {
        closeSync(fd)
      } catch {
        // ignore
      }
    }
  }
}

const IGNORED_SEGMENTS = new Set(['__macosx', '.ds_store', 'thumbs.db', 'desktop.ini'])

/**
 * Turn a raw ZIP entry name into a path relative to the import target, stripping
 * `Takeout/` and the usual `Drive/` wrapper. Returns null for entries that
 * should not be imported.
 */
export function relativeTakeoutPath(rawName: string): string | null {
  const segments = rawName.replace(/\\/g, '/').replace(/^\/+/, '').split('/').filter(Boolean)
  if (segments.length === 0) return null
  const takeoutIndex = segments.findIndex((segment) => segment.toLowerCase() === 'takeout')
  if (takeoutIndex >= 0) segments.splice(0, takeoutIndex + 1)
  if (segments.length === 0) return null
  const first = (segments[0] as string).toLowerCase()
  if (first === 'drive' || first === 'google drive') segments.shift()
  if (segments.length === 0) return null
  const firstAfter = (segments[0] as string).toLowerCase()
  if (firstAfter === 'archive_browser.html') return null
  if (segments.some((segment) => segment === '.' || segment === '..')) return null
  if (segments.some((segment) => IGNORED_SEGMENTS.has(segment.toLowerCase()))) return null
  return segments.join('/')
}
