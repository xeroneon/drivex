import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import {
  activityResponseSchema,
  apiTokensResponseSchema,
  createApiTokenResponseSchema,
  commentsResponseSchema,
  notificationsResponseSchema,
  onlyOfficeConfigResponseSchema,
  createTemplateResponseSchema,
  adminUsersResponseSchema,
  apiErrorEnvelopeSchema,
  authResponseSchema,
  completeUploadResponseSchema,
  grantsResponseSchema,
  healthResponseSchema,
  publicLinkResponseSchema,
  listNodesResponseSchema,
  logoutResponseSchema,
  meResponseSchema,
  recentResponseSchema,
  searchResponseSchema,
  sessionsResponseSchema,
  sharedWithMeResponseSchema,
  starredResponseSchema,
  storageOverviewResponseSchema,
  trashResponseSchema,
  uploadStatusResponseSchema,
  versionsResponseSchema,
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
  ['search', searchResponseSchema],
  ['starred', starredResponseSchema],
  ['recent', recentResponseSchema],
  ['trash', trashResponseSchema],
  ['versions', versionsResponseSchema],
  ['activity', activityResponseSchema],
  ['storage', storageOverviewResponseSchema],
  ['grants', grantsResponseSchema],
  ['shared-with-me', sharedWithMeResponseSchema],
  ['link-public', publicLinkResponseSchema],
  ['admin-users', adminUsersResponseSchema],
  ['comments', commentsResponseSchema],
  ['notifications', notificationsResponseSchema],
  ['onlyoffice-config', onlyOfficeConfigResponseSchema],
  ['template-node', createTemplateResponseSchema],
  ['api-tokens', apiTokensResponseSchema],
  ['api-token-created', createApiTokenResponseSchema],
]

describe('contract fixtures', () => {
  for (const [name, schema] of cases) {
    it(`${name}.json matches its schema`, () => {
      const parsed = schema.safeParse(fixture(name))
      if (!parsed.success) console.error(parsed.error.issues)
      expect(parsed.success).toBe(true)
    })
  }

  it('search results carry the caller-relative starred flag', () => {
    const data = searchResponseSchema.parse(fixture('search'))
    expect(data.ok && data.data.items[0]?.starred).toBe(true)
    expect(data.ok && data.data.errors.length).toBe(0)
  })

  it('activity entries allow a null actor', () => {
    const data = activityResponseSchema.parse(fixture('activity'))
    expect(data.ok && data.data.items[1]?.actor).toBeNull()
  })

  it('browser auth responses never carry a token', () => {
    const data = authResponseSchema.parse(fixture('auth-browser'))
    expect(data.ok && data.data.token).toBeUndefined()
  })

  it('device auth responses carry the bearer token', () => {
    const data = authResponseSchema.parse(fixture('auth-device'))
    expect(data.ok && typeof data.data.token).toBe('string')
  })

  it('comment threads keep replies and resolution metadata', () => {
    const data = commentsResponseSchema.parse(fixture('comments'))
    if (!data.ok) throw new Error('expected ok')
    const [first, second] = data.data.threads
    expect(first?.replies).toHaveLength(1)
    expect(first?.resolvedAt).toBeNull()
    expect(second?.resolvedBy?.email).toBe('jane@example.com')
  })

  it('notification fixtures carry unread counts and nullable actors', () => {
    const data = notificationsResponseSchema.parse(fixture('notifications'))
    if (!data.ok) throw new Error('expected ok')
    expect(data.data.unreadCount).toBe(1)
    expect(data.data.items[0]?.kind).toBe('share')
    expect(data.data.items[1]?.readAt).toBeTruthy()
  })
})
