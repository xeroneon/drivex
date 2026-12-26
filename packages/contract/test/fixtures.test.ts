import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import {
  apiErrorEnvelopeSchema,
  authResponseSchema,
  completeUploadResponseSchema,
  healthResponseSchema,
  listNodesResponseSchema,
  logoutResponseSchema,
  meResponseSchema,
  sessionsResponseSchema,
  uploadStatusResponseSchema,
} from '../src/schemas.ts'

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url)), 'utf8'))

const cases: Array<[string, z.ZodType]> = [
  ['health', healthResponseSchema],
  ['auth-browser', authResponseSchema],
  ['auth-device', authResponseSchema],
  ['me', meResponseSchema],
  ['sessions', sessionsResponseSchema],
  ['logout', logoutResponseSchema],
  ['error', apiErrorEnvelopeSchema],
  ['nodes-children', listNodesResponseSchema],
  ['upload-created', uploadStatusResponseSchema],
  ['upload-complete', completeUploadResponseSchema],
]

describe('contract fixtures', () => {
  for (const [name, schema] of cases) {
    it(`${name}.json matches its schema`, () => {
      const parsed = schema.safeParse(fixture(name))
      if (!parsed.success) console.error(parsed.error.issues)
      expect(parsed.success).toBe(true)
    })
  }

  it('browser auth responses never carry a token', () => {
    const data = authResponseSchema.parse(fixture('auth-browser'))
    expect(data.ok && data.data.token).toBeUndefined()
  })

  it('device auth responses carry the bearer token', () => {
    const data = authResponseSchema.parse(fixture('auth-device'))
    expect(data.ok && typeof data.data.token).toBe('string')
  })
})
