import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bootstrap, openDatabase, type Db } from '@drivex/db'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { loadConfig, type ApiConfig } from '../src/config.ts'

const T0 = 1_800_000_000_000
const ORIGIN = 'http://localhost:3200'
const PASSWORD = 'correct horse battery staple'

let db: Db
let app: FastifyInstance
let dataDir: string
let config: ApiConfig
let mock: Server
let mockPort: number
let mockStatus = 200
let mockContent = 'The code is ZEBRA-QUARTZ [1].'
let lastRequest: { url?: string; headers: Record<string, unknown>; body: string } | null = null
let mockRequests = 0

beforeEach(async () => {
  mockStatus = 200
  mockContent = 'The code is ZEBRA-QUARTZ [1].'
  lastRequest = null
  mockRequests = 0
  mock = createServer((req, res) => {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk: string) => {
      body += chunk
    })
    req.on('end', () => {
      mockRequests += 1
      lastRequest = { url: req.url, headers: req.headers, body }
      res.writeHead(mockStatus, { 'content-type': 'application/json' })
      res.end(
        mockStatus === 200
          ? JSON.stringify({ choices: [{ message: { role: 'assistant', content: mockContent } }] })
          : JSON.stringify({ error: 'upstream exploded' }),
      )
    })
  })
  await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', () => resolve()))
  mockPort = (mock.address() as { port: number }).port

  dataDir = mkdtempSync(join(tmpdir(), 'drivex-m8ai-test-'))
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  config = loadConfig({
    DRIVEX_DATA_DIR: dataDir,
    DRIVEX_PUBLIC_URL: ORIGIN,
    DRIVEX_ALLOW_SIGNUP: 'true',
    DRIVEX_AI_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
    DRIVEX_AI_API_KEY: 'test-key',
    DRIVEX_AI_MODEL: 'own-model',
    DRIVEX_AI_SESSION_ID: 'test-session',
  })
  app = buildApp({ config, db, now: () => T0, logger: false })
})

afterEach(async () => {
  if (app) await app.close()
  await new Promise<void>((resolve) => mock.close(() => resolve()))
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

const headers = (cookie: string, json = false) => ({
  cookie: `dx_session=${cookie}`,
  origin: ORIGIN,
  ...(json ? { 'content-type': 'application/json' } : {}),
})

async function signup(email: string): Promise<{ cookie: string; rootId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: PASSWORD, displayName: 'AI' },
  })
  expect(res.statusCode).toBe(201)
  return {
    cookie: cookieFrom(res),
    rootId: res.json().data.drives[0].rootNodeId as string,
  }
}

async function uploadText(cookie: string, parentId: string, name: string, content: string) {
  const bytes = Buffer.from(content, 'utf8')
  const create = await app.inject({
    method: 'POST',
    url: '/api/v1/uploads',
    headers: headers(cookie, true),
    payload: { parentId, name, sizeBytes: bytes.length, mime: 'text/plain' },
  })
  expect(create.statusCode).toBe(201)
  const uploadId = create.json().data.upload.id as string
  const put = await app.inject({
    method: 'PUT',
    url: `/api/v1/uploads/${uploadId}`,
    headers: {
      ...headers(cookie),
      'content-type': 'application/octet-stream',
      'content-range': `bytes 0-${bytes.length - 1}/${bytes.length}`,
    },
    payload: bytes,
  })
  expect(put.statusCode).toBe(200)
  const done = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads/${uploadId}/complete`,
    headers: headers(cookie, true),
    payload: '{}',
  })
  expect(done.statusCode).toBe(200)
  return done.json().data.node as { id: string; name: string }
}

describe('Ask DriveX (own inference)', () => {
  it('reports config and answers with accessible file excerpts and citations', async () => {
    const alice = await signup('alice@example.com')
    const bob = await signup('bob@example.com')
    const own = await uploadText(alice.cookie, alice.rootId, 'notes.txt', 'The launch code is ZEBRA-QUARTZ.')
    await uploadText(bob.cookie, bob.rootId, 'private.txt', 'ZEBRA-QUARTZ for Bob ONLY-SECRET')

    const status = await app.inject({ method: 'GET', url: '/api/v1/ai/status', headers: headers(alice.cookie) })
    expect(status.statusCode).toBe(200)
    expect(status.json().data).toEqual({ configured: true, model: 'own-model' })

    const ask = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/ask',
      headers: headers(alice.cookie, true),
      payload: { question: 'What is the launch code?' },
    })
    expect(ask.statusCode).toBe(200)
    const data = ask.json().data as {
      answer: string
      model: string
      usedContext: number
      citations: Array<{ nodeId: string; name: string; snippet: string }>
    }
    expect(data.answer).toContain('ZEBRA-QUARTZ')
    expect(data.model).toBe('own-model')
    expect(data.usedContext).toBe(1)
    expect(data.citations.map((citation) => citation.nodeId)).toEqual([own.id])

    expect(lastRequest?.url).toBe('/v1/chat/completions')
    expect(lastRequest?.headers.authorization).toBe('Bearer test-key')
    expect(lastRequest?.headers['x-opencode-session']).toBe('test-session')
    const upstreamBody = JSON.parse(lastRequest?.body ?? '{}') as {
      model: string
      messages: Array<{ role: string; content: string }>
    }
    expect(upstreamBody.model).toBe('own-model')
    expect(upstreamBody.messages[0]?.role).toBe('system')
    expect(upstreamBody.messages[1]?.content).toContain('ZEBRA-QUARTZ')
    expect(upstreamBody.messages[1]?.content).not.toContain('ONLY-SECRET')

    // A token that only exists in Bob's file is invisible to Alice: no upstream call.
    const before = mockRequests
    const none = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/ask',
      headers: headers(alice.cookie, true),
      payload: { question: 'Where is the secret phrase?' },
    })
    expect(none.statusCode).toBe(200)
    expect(none.json().data.citations).toEqual([])
    expect(none.json().data.usedContext).toBe(0)
    expect(none.json().data.answer).toContain("couldn't find")
    expect(mockRequests).toBe(before)
  })

  it('degrades cleanly when AI is not configured or the upstream fails', async () => {
    const user = await signup('plain@example.com')
    await uploadText(user.cookie, user.rootId, 'notes.txt', 'Some readable content for a question.')
    const plainConfig = loadConfig({ DRIVEX_DATA_DIR: dataDir, DRIVEX_PUBLIC_URL: ORIGIN })
    const plainApp = buildApp({ config: plainConfig, db, now: () => T0, logger: false })
    try {
      const status = await plainApp.inject({ method: 'GET', url: '/api/v1/ai/status', headers: headers(user.cookie) })
      expect(status.json().data).toEqual({ configured: false, model: null })
      const ask = await plainApp.inject({
        method: 'POST',
        url: '/api/v1/ai/ask',
        headers: headers(user.cookie, true),
        payload: { question: 'Where is the readable content?' },
      })
      expect(ask.statusCode).toBe(503)
      expect(ask.json().error.code).toBe('ai_unavailable')
    } finally {
      await plainApp.close()
    }

    mockStatus = 500
    const failed = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/ask',
      headers: headers(user.cookie, true),
      payload: { question: 'Where is the readable content?' },
    })
    expect(failed.statusCode).toBe(502)
    expect(failed.json().error.code).toBe('ai_upstream_error')

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/ask',
      headers: headers(user.cookie, true),
      payload: { question: '' },
    })
    expect(invalid.statusCode).toBe(400)
  })
})
