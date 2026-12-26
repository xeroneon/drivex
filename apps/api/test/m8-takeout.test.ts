import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

type ZipInput = { name: string; data?: string | Buffer; method?: 0 | 8 }

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function makeZip(entries: ZipInput[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const input of entries) {
    const data = input.data === undefined ? Buffer.alloc(0) : Buffer.isBuffer(input.data) ? input.data : Buffer.from(input.data, 'utf8')
    const method = input.method ?? 0
    const compressed = method === 8 ? deflateRawSync(data) : data
    const nameBuf = Buffer.from(input.name, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, compressed)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + compressed.length
  }
  const centralBuf = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, eocd])
}

let db: Db
let app: FastifyInstance
let dataDir: string
let config: ApiConfig

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8takeout-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  config = loadConfig({ DRIVEX_DATA_DIR: dataDir, DRIVEX_PUBLIC_URL: ORIGIN, DRIVEX_ALLOW_SIGNUP: 'true' })
  app = buildApp({ config, db, now: () => T0, logger: false })
})

afterEach(async () => {
  if (app) await app.close()
  db.close()
  rmSync(dataDir, { recursive: true, force: true })
})

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of list) {
    const match = /dx_session=([^;]+)/.exec(String(value))
    if (match?.[1]) return match[1] as string
  }
  return ''
}

const headers = (cookie: string) => ({ cookie: `dx_session=${cookie}`, origin: ORIGIN })

async function signup(email: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, displayName: 'Import' },
  })
  expect(res.statusCode).toBe(201)
  return {
    cookie: cookieFrom(res),
    userId: res.json().data.user.id as string,
    rootId: res.json().data.drives[0].rootNodeId as string,
  }
}

function takeoutZip(): Buffer {
  return makeZip([
    { name: 'Takeout/archive_browser.html', data: '<html>archive browser</html>' },
    { name: 'Takeout/Drive/Welcome.txt', data: 'Welcome TAKEOUT-TOKEN-ONE' },
    { name: 'Takeout/Drive/Photos/beach.txt', data: 'Beach TAKEOUT-TOKEN-TWO', method: 8 },
    { name: 'Takeout/Drive/Photos/2024/note.md', data: '# Notes\nTAKEOUT-NOTE', method: 8 },
    { name: 'Takeout/Drive/Empty/' },
    { name: '__MACOSX/._junk', data: 'junk' },
    { name: 'Takeout/Drive/.DS_Store', data: 'junk' },
  ])
}

async function children(cookie: string, nodeId: string) {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/nodes/${nodeId}/children`,
    headers: headers(cookie),
  })
  expect(res.statusCode).toBe(200)
  return res.json().data.children as Array<{ id: string; name: string; kind: string; sizeBytes: number | null }>
}

describe('Google Takeout import', () => {
  it('imports folders/files from a ZIP, skips junk, indexes content, and dedupes a second import', async () => {
    const user = await signup('import@example.com')
    const zip = takeoutZip()
    const url = `/api/v1/import/takeout?parentId=${user.rootId}`
    const res = await app.inject({
      method: 'POST',
      url,
      headers: { ...headers(user.cookie), 'content-type': 'application/zip' },
      payload: zip,
    })
    expect(res.statusCode).toBe(200)
    const data = res.json().data as { parentId: string; folders: number; files: number; bytes: number; skipped: number }
    expect(data.parentId).toBe(user.rootId)
    expect(data.files).toBe(3)
    expect(data.folders).toBe(3)
    expect(data.skipped).toBe(3)
    expect(data.bytes).toBeGreaterThan(0)

    const root = await children(user.cookie, user.rootId)
    expect(root.map((child) => child.name).sort()).toEqual(['Empty', 'Photos', 'Welcome.txt'])
    const welcome = root.find((child) => child.name === 'Welcome.txt')!
    const photos = root.find((child) => child.name === 'Photos')!
    const empty = root.find((child) => child.name === 'Empty')!
    expect(empty.kind).toBe('folder')
    expect(await children(user.cookie, empty.id)).toEqual([])

    const photoChildren = await children(user.cookie, photos.id)
    expect(photoChildren.map((child) => child.name).sort()).toEqual(['2024', 'beach.txt'])
    const beach = photoChildren.find((child) => child.name === 'beach.txt')!
    const content = await app.inject({
      method: 'GET',
      url: `/api/v1/nodes/${beach.id}/content`,
      headers: headers(user.cookie),
    })
    expect(content.statusCode).toBe(200)
    expect(content.body).toBe('Beach TAKEOUT-TOKEN-TWO')

    const search = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=TAKEOUT-TOKEN-TWO',
      headers: headers(user.cookie),
    })
    expect(search.json().data.items.map((item: { id: string }) => item.id)).toContain(beach.id)

    const again = await app.inject({
      method: 'POST',
      url,
      headers: { ...headers(user.cookie), 'content-type': 'application/zip' },
      payload: zip,
    })
    expect(again.statusCode).toBe(200)
    const rootAfter = await children(user.cookie, user.rootId)
    expect(rootAfter.map((child) => child.name).sort()).toEqual([
      'Empty',
      'Empty (2)',
      'Photos',
      'Photos (2)',
      'Welcome (2).txt',
      'Welcome.txt',
    ])
    const photos2 = rootAfter.find((child) => child.name === 'Photos (2)')!
    const photos2Children = await children(user.cookie, photos2.id)
    expect(photos2Children.map((child) => child.name).sort()).toEqual(['2024', 'beach.txt'])
  })

  it('rejects non-ZIP bodies and imports that exceed quota without creating files', async () => {
    const user = await signup('small@example.com')
    const bad = await app.inject({
      method: 'POST',
      url: `/api/v1/import/takeout?parentId=${user.rootId}`,
      headers: { ...headers(user.cookie), 'content-type': 'application/zip' },
      payload: Buffer.from('definitely not a zip archive'),
    })
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.code).toBe('validation_error')

    db.prepare(`UPDATE users SET quota_bytes = 5 WHERE id = ?`).run(user.userId)
    const zip = makeZip([{ name: 'Takeout/Drive/Big.txt', data: 'this is much more than five bytes' }])
    const tooBig = await app.inject({
      method: 'POST',
      url: `/api/v1/import/takeout?parentId=${user.rootId}`,
      headers: { ...headers(user.cookie), 'content-type': 'application/zip' },
      payload: zip,
    })
    expect(tooBig.statusCode).toBe(403)
    expect(tooBig.json().error.code).toBe('quota_exceeded')
    expect(await children(user.cookie, user.rootId)).toEqual([])
  })
})
