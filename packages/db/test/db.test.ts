import { beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  countUsers,
  createSession,
  createUserWithDrive,
  findSessionWithUserByTokenHash,
  findUserByEmail,
  getDriveRootNode,
  listDrivesForUser,
  listSessionsForUser,
  openDatabase,
  revokeSessionForUser,
  touchSession,
  type Db,
} from '../src/index.ts'

const T0 = 1_800_000_000_000
let db: Db

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db, T0)
})

const makeUser = (email: string, now = T0) =>
  createUserWithDrive(db, { email, displayName: 'Test', passwordHash: 'hash', now })

describe('bootstrap', () => {
  it('is idempotent and seeds exactly one managed volume', () => {
    bootstrap(db, T0 + 1)
    bootstrap(db, T0 + 2)
    const volumes = db.prepare('SELECT id, driver FROM volumes').all() as Array<{
      id: string
      driver: string
    }>
    expect(volumes).toEqual([{ id: 'vol_managed', driver: 'managed' }])
  })
})

describe('users and drives', () => {
  it('creates the user, a personal drive and its root folder', () => {
    const { user, drive, rootNode } = makeUser('jane@example.com')
    expect(user.role).toBe('admin')
    expect(drive.kind).toBe('personal')
    expect(drive.name).toBe('My Drive')
    expect(drive.ownerId).toBe(user.id)
    expect(rootNode.parentId).toBeNull()
    expect(rootNode.kind).toBe('folder')
    expect(rootNode.driveId).toBe(drive.id)
    expect(rootNode.volumeId).toBe('vol_managed')
    expect(getDriveRootNode(db, drive.id)?.id).toBe(rootNode.id)
  })

  it('makes later accounts regular users', () => {
    makeUser('first@example.com')
    const second = makeUser('second@example.com')
    expect(second.user.role).toBe('user')
    expect(countUsers(db)).toBe(2)
    expect(findUserByEmail(db, 'second@example.com')?.id).toBe(second.user.id)
  })

  it('rejects duplicate emails', () => {
    makeUser('dup@example.com')
    expect(() => makeUser('dup@example.com')).toThrow()
    expect(countUsers(db)).toBe(1)
  })

  it('lists the personal drive as owner with its root node id', () => {
    const { user, drive, rootNode } = makeUser('owner@example.com')
    expect(listDrivesForUser(db, user.id)).toEqual([
      { id: drive.id, kind: 'personal', name: 'My Drive', role: 'owner', rootNodeId: rootNode.id },
    ])
  })
})

describe('sessions', () => {
  it('creates, looks up, touches and revokes a session', () => {
    const { user } = makeUser('sess@example.com')
    const session = createSession(db, {
      userId: user.id,
      tokenHash: 'tok-hash',
      kind: 'device',
      deviceName: 'Pixel 9',
      createdAt: T0,
      expiresAt: T0 + 1000,
    })
    expect(session.kind).toBe('device')

    const found = findSessionWithUserByTokenHash(db, 'tok-hash')
    expect(found?.session.id).toBe(session.id)
    expect(found?.user.email).toBe('sess@example.com')
    expect(findSessionWithUserByTokenHash(db, 'nope')).toBeNull()

    touchSession(db, session.id, T0 + 5, T0 + 2000)
    const touched = findSessionWithUserByTokenHash(db, 'tok-hash')!
    expect(touched.session.lastUsedAt).toBe(T0 + 5)
    expect(touched.session.expiresAt).toBe(T0 + 2000)

    expect(revokeSessionForUser(db, session.id, user.id, T0 + 10)).toBe(true)
    expect(revokeSessionForUser(db, session.id, user.id, T0 + 11)).toBe(false)
    expect(findSessionWithUserByTokenHash(db, 'tok-hash')?.session.revokedAt).toBe(T0 + 10)
    expect(listSessionsForUser(db, user.id)).toHaveLength(1)
  })

  it('cannot revoke someone else’s session', () => {
    const a = makeUser('a@example.com')
    const b = makeUser('b@example.com')
    const session = createSession(db, {
      userId: a.user.id,
      tokenHash: 'hash-a',
      kind: 'browser',
      deviceName: null,
      createdAt: T0,
      expiresAt: T0 + 1000,
    })
    expect(revokeSessionForUser(db, session.id, b.user.id, T0 + 5)).toBe(false)
    expect(findSessionWithUserByTokenHash(db, 'hash-a')?.session.revokedAt).toBeNull()
  })
})
