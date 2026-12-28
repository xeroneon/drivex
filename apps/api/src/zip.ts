import { Readable } from 'node:stream'

export type ZipSource = {
  /** Entry path inside the zip (forward slashes). Directory entries end with "/". */
  name: string
  directory?: boolean
  /** Bytes for in-memory entries. */
  data?: Buffer | string
  /** Lazy stream for file entries (single pass, stored/uncompressed). */
  open?: () => Readable | AsyncIterable<Buffer | string> | Promise<Readable | AsyncIterable<Buffer | string>>
  mtime?: Date
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

export function crc32(input: Buffer, previous = 0): number {
  let crc = (previous ^ 0xffffffff) >>> 0
  for (let i = 0; i < input.length; i += 1) {
    crc = CRC_TABLE[(crc ^ input[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1f)
  const day = ((year - 1980) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f)
  return { time, date: day }
}

function normalizeName(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '')
}

/**
 * Streaming ZIP archive using stored (uncompressed) entries and data
 * descriptors so files can be streamed in one pass without knowing sizes/CRCs
 * up front. Works with standard unzip/tar/Java readers.
 */
export function createZipStream(entries: Iterable<ZipSource> | AsyncIterable<ZipSource>): Readable {
  async function* generate(): AsyncGenerator<Buffer> {
    const central: Buffer[] = []
    let offset = 0
    let count = 0

    const emit = (buf: Buffer): Buffer => {
      offset += buf.length
      return buf
    }

    for await (const entry of entries) {
      let name = normalizeName(entry.name)
      if (!name) continue
      const isDir = entry.directory === true || name.endsWith('/')
      if (isDir && !name.endsWith('/')) name += '/'
      const nameBuf = Buffer.from(name, 'utf8')
      const { time, date } = dosDateTime(entry.mtime ?? new Date())
      const flags = isDir ? 0x0800 : 0x0808
      const localOffset = offset

      const header = Buffer.alloc(30)
      header.writeUInt32LE(0x04034b50, 0)
      header.writeUInt16LE(20, 4)
      header.writeUInt16LE(flags, 6)
      header.writeUInt16LE(0, 8)
      header.writeUInt16LE(time, 10)
      header.writeUInt16LE(date, 12)
      header.writeUInt32LE(0, 14)
      header.writeUInt32LE(0, 18)
      header.writeUInt32LE(0, 22)
      header.writeUInt16LE(nameBuf.length, 26)
      header.writeUInt16LE(0, 28)
      yield emit(header)
      yield emit(nameBuf)

      let crc = 0
      let size = 0
      if (!isDir) {
        if (entry.data !== undefined) {
          const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8')
          if (data.length > 0) {
            crc = crc32(data)
            size = data.length
            yield emit(data)
          }
        } else if (entry.open) {
          const source = await entry.open()
          if (source && Symbol.asyncIterator in source) {
            for await (const chunk of source as AsyncIterable<Buffer | string>) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
              if (buf.length === 0) continue
              crc = crc32(buf, crc)
              size += buf.length
              if (size > 0xffffffff) throw new Error(`File is too large for ZIP export: ${name}`)
              yield emit(buf)
            }
          } else {
            for await (const chunk of source as Readable) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
              if (buf.length === 0) continue
              crc = crc32(buf, crc)
              size += buf.length
              if (size > 0xffffffff) throw new Error(`File is too large for ZIP export: ${name}`)
              yield emit(buf)
            }
          }
        }
        const descriptor = Buffer.alloc(16)
        descriptor.writeUInt32LE(0x08074b50, 0)
        descriptor.writeUInt32LE(crc >>> 0, 4)
        descriptor.writeUInt32LE(size, 8)
        descriptor.writeUInt32LE(size, 12)
        yield emit(descriptor)
      }

      const centralHeader = Buffer.alloc(46)
      centralHeader.writeUInt32LE(0x02014b50, 0)
      centralHeader.writeUInt16LE(20, 4)
      centralHeader.writeUInt16LE(20, 6)
      centralHeader.writeUInt16LE(flags, 8)
      centralHeader.writeUInt16LE(0, 10)
      centralHeader.writeUInt16LE(time, 12)
      centralHeader.writeUInt16LE(date, 14)
      centralHeader.writeUInt32LE(crc >>> 0, 16)
      centralHeader.writeUInt32LE(size, 20)
      centralHeader.writeUInt32LE(size, 24)
      centralHeader.writeUInt16LE(nameBuf.length, 28)
      centralHeader.writeUInt16LE(0, 30)
      centralHeader.writeUInt16LE(0, 32)
      centralHeader.writeUInt16LE(0, 34)
      centralHeader.writeUInt16LE(0, 36)
      centralHeader.writeUInt32LE(isDir ? 0x10 : 0, 38)
      centralHeader.writeUInt32LE(localOffset, 42)
      central.push(centralHeader, nameBuf)
      count += 1
      if (offset > 0xffffffff) throw new Error('Export is too large for ZIP (>4 GiB).')
    }

    const centralOffset = offset
    let centralSize = 0
    for (const part of central) {
      centralSize += part.length
      yield emit(part)
    }
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(0, 4)
    end.writeUInt16LE(0, 6)
    end.writeUInt16LE(count, 8)
    end.writeUInt16LE(count, 10)
    end.writeUInt32LE(centralSize, 12)
    end.writeUInt32LE(centralOffset, 16)
    end.writeUInt16LE(0, 20)
    yield end
  }

  return Readable.from(generate())
}
