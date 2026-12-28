import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { PassThrough, Readable, type Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'
import { openDatabase, type Db } from '@drivex/db'

const BLOCK = 512

export type TarEntry = {
  /** Archive path using forward slashes (no leading slash). */
  name: string
  /** File on disk to stream, or in-memory bytes. */
  filePath?: string
  data?: Buffer | string
  directory?: boolean
  mode?: number
  mtime?: Date
}

export type BackupManifest = {
  format: 'drivex-backup'
  version: 1
  createdAt: string
  appVersion?: string
}

function octal(value: number, width: number): string {
  const digits = Math.max(0, Math.floor(value)).toString(8)
  return digits.padStart(width - 1, '0') + '\0'
}

function headerChecksum(header: Buffer): number {
  let sum = 0
  for (let i = 0; i < BLOCK; i += 1) {
    sum += i >= 148 && i < 156 ? 0x20 : header[i]!
  }
  return sum
}

function writeString(buf: Buffer, offset: number, value: string, length: number): void {
  buf.write(value.slice(0, length), offset, length, 'utf8')
}

function buildHeader(entry: {
  name: string
  size: number
  typeflag: string
  mode?: number
  mtime?: Date
}): Buffer {
  const header = Buffer.alloc(BLOCK, 0)
  writeString(header, 0, entry.name, 100)
  writeString(header, 100, octal(entry.mode ?? (entry.typeflag === '5' ? 0o755 : 0o644), 8), 8)
  writeString(header, 108, octal(0, 8), 8)
  writeString(header, 116, octal(0, 8), 8)
  writeString(header, 124, octal(entry.size, 12), 12)
  const mtimeSeconds = Math.floor((entry.mtime?.getTime() ?? Date.now()) / 1000)
  writeString(header, 136, octal(mtimeSeconds, 12), 12)
  writeString(header, 148, '        ', 8)
  writeString(header, 156, entry.typeflag, 1)
  writeString(header, 257, 'ustar\0', 6)
  writeString(header, 263, '00', 2)
  writeString(header, 265, 'drivex', 32)
  writeString(header, 297, 'drivex', 32)
  writeString(header, 148, headerChecksum(header).toString(8).padStart(6, '0') + '\0 ', 8)
  return header
}

function padLength(size: number): number {
  const remainder = size % BLOCK
  return remainder === 0 ? 0 : BLOCK - remainder
}

/**
 * Stream a tar archive (gzipped by default) from entries. Uses GNU LongLink
 * headers for paths longer than 100 bytes; no external tar binary required.
 */
export async function writeTar(
  out: Writable,
  entries: Iterable<TarEntry> | AsyncIterable<TarEntry>,
  options: { gzip?: boolean } = {},
): Promise<void> {
  async function* generate(): AsyncGenerator<Buffer> {
    for await (const entry of entries) {
      let name = entry.name.replace(/\\/g, '/').replace(/^\/+/, '')
      if (!name) continue
      if (entry.directory && !name.endsWith('/')) name += '/'
      const nameBytes = Buffer.byteLength(name, 'utf8')
      if (nameBytes > 100) {
        const longName = Buffer.from(name + '\0', 'utf8')
        yield buildHeader({
          name: '././@LongLink',
          size: longName.length,
          typeflag: 'L',
          mode: 0o644,
          mtime: entry.mtime,
        })
        yield longName
        const pad = padLength(longName.length)
        if (pad > 0) yield Buffer.alloc(pad, 0)
        name = name.slice(0, 100)
      }
      if (entry.directory) {
        yield buildHeader({ name, size: 0, typeflag: '5', mode: entry.mode ?? 0o755, mtime: entry.mtime })
        continue
      }
      const buffer =
        entry.filePath !== undefined
          ? null
          : Buffer.isBuffer(entry.data)
            ? entry.data
            : Buffer.from(entry.data ?? '', 'utf8')
      const size = buffer ? buffer.length : statSync(entry.filePath as string).size
      yield buildHeader({
        name,
        size,
        typeflag: '0',
        mode: entry.mode ?? 0o644,
        mtime: entry.mtime,
      })
      if (buffer) {
        if (size > 0) yield buffer
      } else if (size > 0) {
        for await (const chunk of createReadStream(entry.filePath as string)) {
          yield Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        }
      }
      const pad = padLength(size)
      if (pad > 0) yield Buffer.alloc(pad, 0)
    }
    yield Buffer.alloc(BLOCK * 2, 0)
  }

  const source = Readable.from(generate())
  if (options.gzip === false) {
    await pipeline(source, out)
  } else {
    await pipeline(source, createGzip(), out)
  }
}

function parseOctal(buf: Buffer): number {
  const raw = buf.toString('ascii').replace(/\0.*$/, '').trim()
  if (!raw) return 0
  const value = Number.parseInt(raw, 8)
  return Number.isFinite(value) ? value : 0
}

function safeArchivePath(name: string): string {
  const cleaned = name.replace(/\\/g, '/').replace(/^\/+/, '')
  const segments = cleaned.split('/').filter((part) => part.length > 0 && part !== '.')
  if (segments.some((part) => part === '..' || part.includes('\0'))) {
    throw new Error(`Unsafe archive path: ${name}`)
  }
  return segments.join('/')
}

type RawTarHeader = {
  name: string
  size: number
  typeflag: string
}

/**
 * Extract a tar (gzip by default) stream into targetDir. Refuses absolute or
 * traversal paths and ignores unsupported entry types (symlinks etc.).
 */
export async function extractTar(
  input: Readable,
  targetDir: string,
  options: { gzip?: boolean } = {},
): Promise<string[]> {
  mkdirSync(targetDir, { recursive: true })
  const decompressed = options.gzip === false ? input : input.pipe(createGunzip())
  const iterator = decompressed[Symbol.asyncIterator]()
  let pending = Buffer.alloc(0)
  let done = false
  const extracted: string[] = []

  async function readExact(length: number): Promise<Buffer | null> {
    while (pending.length < length) {
      if (done) return null
      const next = await iterator.next()
      if (next.done) {
        done = true
        break
      }
      const chunk = Buffer.isBuffer(next.value) ? next.value : Buffer.from(next.value)
      pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk])
    }
    if (pending.length < length) return null
    const out = pending.subarray(0, length)
    pending = pending.subarray(length)
    return out
  }

  async function readHeader(): Promise<RawTarHeader | null> {
    let longName: string | null = null
    for (;;) {
      const block = await readExact(BLOCK)
      if (!block) return null
      if (block.every((byte) => byte === 0)) return null
      const storedChecksum = parseOctal(block.subarray(148, 156))
      if (storedChecksum !== headerChecksum(block)) throw new Error('Corrupt tar header checksum')
      const rawName = block.subarray(0, 100).toString('utf8').replace(/\0.*$/, '')
      const prefix = block.subarray(345, 500).toString('utf8').replace(/\0.*$/, '')
      const name = prefix ? `${prefix}/${rawName}` : rawName
      const size = parseOctal(block.subarray(124, 136))
      const typeflag = String.fromCharCode(block[156] ?? 0)
      if (typeflag === 'L') {
        const data = await readExact(size)
        if (!data) throw new Error('Truncated tar long-name entry')
        longName = data.toString('utf8').replace(/\0.*$/, '')
        const pad = padLength(size)
        if (pad > 0) await readExact(pad)
        continue
      }
      return { name: longName ?? name, size, typeflag }
    }
  }

  for (;;) {
    const header = await readHeader()
    if (!header) break
    const name = safeArchivePath(header.name)
    const pad = padLength(header.size)
    if (header.typeflag === '5') {
      if (name) mkdirSync(join(targetDir, name), { recursive: true })
      if (pad > 0) await readExact(pad)
      continue
    }
    if (header.typeflag === '0' || header.typeflag === '\0') {
      if (!name) {
        if (header.size > 0) await readExact(header.size)
        if (pad > 0) await readExact(pad)
        continue
      }
      const dest = resolve(targetDir, name)
      const root = resolve(targetDir)
      if (dest !== root && !dest.startsWith(root + sep)) {
        throw new Error(`Unsafe archive path: ${header.name}`)
      }
      mkdirSync(dirname(dest), { recursive: true })
      const file = createWriteStream(dest)
      let remaining = header.size
      while (remaining > 0) {
        const chunk = await readExact(Math.min(remaining, 64 * 1024))
        if (!chunk) throw new Error('Truncated tar file data')
        if (!file.write(chunk)) {
          await new Promise<void>((resolveDrain) => file.once('drain', () => resolveDrain()))
        }
        remaining -= chunk.length
      }
      await new Promise<void>((resolveEnd, rejectEnd) => {
        file.on('error', rejectEnd)
        file.end(() => resolveEnd())
      })
      if (pad > 0) await readExact(pad)
      extracted.push(name)
      continue
    }
    // Skip unsupported entry (symlink, pax headers, etc.) and its payload.
    if (header.size > 0) await readExact(header.size)
    if (pad > 0) await readExact(pad)
  }
  return extracted
}

function diskJoin(dir: string, name: string): string {
  return `${dir.replace(/[\\/]+$/, '')}${sep}${name}`
}

function walkFiles(dir: string, prefix: string): TarEntry[] {
  if (!existsSync(dir)) return []
  const entries: TarEntry[] = []
  const visit = (current: string, rel: string) => {
    for (const item of readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const full = diskJoin(current, item.name)
      const nextRel = rel ? `${rel}/${item.name}` : item.name
      if (item.isDirectory()) {
        entries.push({ name: `${prefix}/${nextRel}/`, directory: true, mtime: statSync(full).mtime })
        visit(full, nextRel)
      } else if (item.isFile()) {
        entries.push({ name: `${prefix}/${nextRel}`, filePath: full, mtime: statSync(full).mtime })
      }
    }
  }
  visit(dir, '')
  return entries
}

export async function buildBackupEntries(
  db: Db,
  dataDir: string,
  options: { appVersion?: string; now?: Date } = {},
): Promise<{ entries: TarEntry[]; snapshotDir: string }> {
  const snapshotDir = join(dataDir, 'tmp', `backup-${process.pid}-${Date.now()}`)
  mkdirSync(snapshotDir, { recursive: true })
  const snapshotPath = join(snapshotDir, 'drivex.db')
  await db.backup(snapshotPath)
  const manifest: BackupManifest = {
    format: 'drivex-backup',
    version: 1,
    createdAt: (options.now ?? new Date()).toISOString(),
    ...(options.appVersion ? { appVersion: options.appVersion } : {}),
  }
  const entries: TarEntry[] = [
    { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8') },
    { name: 'drivex.db', filePath: snapshotPath, mtime: statSync(snapshotPath).mtime },
    { name: 'blobs/', directory: true },
    ...walkFiles(join(dataDir, 'blobs'), 'blobs'),
    ...walkFiles(join(dataDir, 'thumbs'), 'thumbs'),
  ]
  return { entries, snapshotDir }
}

/** Readable stream of a complete backup archive; cleans up its snapshot on close. */
export function tarStream(
  entries: Iterable<TarEntry> | AsyncIterable<TarEntry>,
  options: { gzip?: boolean } = {},
): Readable {
  const out = new PassThrough()
  void writeTar(out, entries, options).catch((err) => out.destroy(err))
  return out
}

/**
 * Stream a consistent backup (manifest + SQLite snapshot + blobs + thumbs) as
 * a gzipped tar. The temporary snapshot directory is removed when the stream
 * closes or errors.
 */
export async function createBackupStream(
  db: Db,
  dataDir: string,
  options: { appVersion?: string } = {},
): Promise<Readable> {
  const { entries, snapshotDir } = await buildBackupEntries(db, dataDir, options)
  const stream = tarStream(entries)
  const cleanup = () => {
    try {
      rmSync(snapshotDir, { recursive: true, force: true })
    } catch {
      // best effort
    }
  }
  stream.on('close', cleanup)
  stream.on('error', cleanup)
  return stream
}

export type RestoreResult = {
  manifest: BackupManifest
  restored: string[]
}

/**
 * Restore a backup archive into a data directory. Requires the API to be
 * stopped. Refuses to overwrite an existing drivex.db unless force is true
 * (which moves the old DB/blobs/thumbs aside with a .bak-<timestamp> suffix).
 */
export async function restoreBackupArchive(
  archivePath: string,
  dataDir: string,
  options: { force?: boolean } = {},
): Promise<RestoreResult> {
  const exists = existsSync(join(dataDir, 'drivex.db'))
  if (exists && !options.force) {
    throw new Error(
      `Target data directory already contains drivex.db (${dataDir}). Stop DriveX and pass --force to replace it.`,
    )
  }
  mkdirSync(dataDir, { recursive: true })
  // Stage inside the data directory itself so the final rename is on the same
  // filesystem (a sibling path can be cross-device when /data is a mount point).
  const staging = join(resolve(dataDir), `.restore-staging-${Date.now()}`)
  mkdirSync(staging, { recursive: true })
  try {
    await extractTar(createReadStream(archivePath), staging, { gzip: true })
    const manifestPath = join(staging, 'manifest.json')
    if (!existsSync(manifestPath)) throw new Error('Archive is missing manifest.json — not a DriveX backup.')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as BackupManifest
    if (manifest.format !== 'drivex-backup' || manifest.version !== 1) {
      throw new Error('Unsupported DriveX backup manifest/version.')
    }
    if (!existsSync(join(staging, 'drivex.db'))) {
      throw new Error('Archive is missing drivex.db.')
    }
    const checkDb = openDatabase(join(staging, 'drivex.db'))
    try {
      const integrity = checkDb.pragma('integrity_check', { simple: true })
      if (String(integrity) !== 'ok') {
        throw new Error(`Restored database failed integrity_check: ${String(integrity)}`)
      }
    } finally {
      checkDb.close()
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const items = ['drivex.db', 'drivex.db-wal', 'drivex.db-shm', 'blobs', 'thumbs']
    if (exists) {
      for (const item of items) {
        const current = join(dataDir, item)
        if (existsSync(current)) renameSync(current, `${current}.bak-${stamp}`)
      }
    }
    const restored: string[] = []
    for (const item of ['drivex.db', 'blobs', 'thumbs']) {
      const source = join(staging, item)
      if (!existsSync(source)) continue
      renameSync(source, join(dataDir, item))
      restored.push(item)
    }
    return { manifest, restored }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
