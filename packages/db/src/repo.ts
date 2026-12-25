/**
 * Repository functions over the SQLite tables. Everything takes the database
 * handle explicitly (no globals) and returns camelCase records. Callers pass
 * timestamps so behaviour stays deterministic in tests.
 */
import { newId } from '@drivex/core'
import type { Db } from './db.ts'
import { MANAGED_VOLUME_ID } from './schema.ts'

export const DEFAULT_QUOTA_BYTES = 15 * 1024 * 1024 * 1024 // 15 GiB
export const PERSONAL_DRIVE_NAME = 'My Drive'

export type UserRole = 'admin' | 'user'
export type SessionKind = 'browser' | 'device'

export type User = {
  id: string
  email: string
  displayName: string
  passwordHash: string
  role: UserRole
  quotaBytes: number
  status: 'active' | 'disabled'
  createdAt: number
}

export type Session = {
  id: string
  tokenHash: string
  userId: string
  kind: SessionKind
  deviceName: string | null
  createdAt: number
  lastUsedAt: number
  expiresAt: number
  revokedAt: number | null
}

export type Drive = {
  id: string
  kind: 'personal' | 'shared' | 'mount'
  name: string
  ownerId: string | null
  volumeId: string
  rootPath: string
  createdAt: number
}

export type DriveSummaryRecord = {
  id: string
  kind: Drive['kind']
  name: string
  role: 'viewer' | 'commenter' | 'editor' | 'organizer' | 'owner'
}

export type NodeRecord = {
  id: string
  driveId: string
  parentId: string | null
  kind: 'folder' | 'file'
  name: string
  volumeId: string
  blobId: string | null
  relPath: string | null
  mime: string | null
  sizeBytes: number | null
  version: number
  ownerId: string
  createdBy: string
  modifiedBy: string | null
  createdAt: number
  modifiedAt: number
  trashedAt: number | null
  trashedBy: string | null
  inTrash: boolean
  present: boolean
}

type UserRow = {
  id: string
  email: string
  display_name: string
  password_hash: string
  role: string
  quota_bytes: number
  status: string
  created_at: number
}

type SessionRow = {
  id: string
  token_hash: string
  user_id: string
  kind: string
  device_name: string | null
  created_at: number
  last_used_at: number
  expires_at: number
  revoked_at: number | null
}

type DriveRow = {
  id: string
  kind: string
  name: string
  owner_id: string | null
  volume_id: string
  root_path: string
  created_at: number
}

type NodeRow = {
  id: string
  drive_id: string
  parent_id: string | null
  kind: string
  name: string
  volume_id: string
  blob_id: string | null
  rel_path: string | null
  mime: string | null
  size_bytes: number | null
  version: number
  owner_id: string
  created_by: string
  modified_by: string | null
  created_at: number
  modified_at: number
  trashed_at: number | null
  trashed_by: string | null
  in_trash: number
  present: number
}

const toUser = (r: UserRow): User => ({
  id: r.id,
  email: r.email,
  displayName: r.display_name,
  passwordHash: r.password_hash,
  role: r.role as UserRole,
  quotaBytes: r.quota_bytes,
  status: r.status as User['status'],
  createdAt: r.created_at,
})

const toSession = (r: SessionRow): Session => ({
  id: r.id,
  tokenHash: r.token_hash,
  userId: r.user_id,
  kind: r.kind as SessionKind,
  deviceName: r.device_name,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  expiresAt: r.expires_at,
  revokedAt: r.revoked_at,
})

const toDrive = (r: DriveRow): Drive => ({
  id: r.id,
  kind: r.kind as Drive['kind'],
  name: r.name,
  ownerId: r.owner_id,
  volumeId: r.volume_id,
  rootPath: r.root_path,
  createdAt: r.created_at,
})

const toNode = (r: NodeRow): NodeRecord => ({
  id: r.id,
  driveId: r.drive_id,
  parentId: r.parent_id,
  kind: r.kind as NodeRecord['kind'],
  name: r.name,
  volumeId: r.volume_id,
  blobId: r.blob_id,
  relPath: r.rel_path,
  mime: r.mime,
  sizeBytes: r.size_bytes,
  version: r.version,
  ownerId: r.owner_id,
  createdBy: r.created_by,
  modifiedBy: r.modified_by,
  createdAt: r.created_at,
  modifiedAt: r.modified_at,
  trashedAt: r.trashed_at,
  trashedBy: r.trashed_by,
  inTrash: r.in_trash === 1,
  present: r.present === 1,
})

// ── Users ────────────────────────────────────────────────────────────────────

export function countUsers(db: Db): number {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM users`).get() as { n: number }
  return row.n
}

export function findUserByEmail(db: Db, email: string): User | null {
  const row = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email) as UserRow | undefined
  return row ? toUser(row) : null
}

export function getUser(db: Db, id: string): User | null {
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as UserRow | undefined
  return row ? toUser(row) : null
}

export type CreateUserWithDriveInput = {
  email: string
  displayName: string
  passwordHash: string
  now: number
  role?: UserRole
  quotaBytes?: number
}

/**
 * Create a user and their personal drive + root node in one transaction.
 * The first account ever created becomes the admin (unless `role` is given).
 */
export function createUserWithDrive(
  db: Db,
  input: CreateUserWithDriveInput,
): { user: User; drive: Drive; rootNode: NodeRecord } {
  const tx = db.transaction((): { user: User; drive: Drive; rootNode: NodeRecord } => {
    const role: UserRole = input.role ?? (countUsers(db) === 0 ? 'admin' : 'user')
    const userId = newId('usr')
    const driveId = newId('drv')
    const rootId = newId('nd')
    db.prepare(
      `INSERT INTO users (id, email, display_name, password_hash, role, quota_bytes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
    ).run(
      userId,
      input.email,
      input.displayName,
      input.passwordHash,
      role,
      input.quotaBytes ?? DEFAULT_QUOTA_BYTES,
      input.now,
    )
    db.prepare(
      `INSERT INTO drives (id, kind, name, owner_id, volume_id, root_path, created_at)
       VALUES (?, 'personal', ?, ?, ?, '', ?)`,
    ).run(driveId, PERSONAL_DRIVE_NAME, userId, MANAGED_VOLUME_ID, input.now)
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, version, owner_id,
                          created_by, modified_by, created_at, modified_at)
       VALUES (?, ?, NULL, 'folder', ?, ?, 1, ?, ?, ?, ?, ?)`,
    ).run(
      rootId,
      driveId,
      PERSONAL_DRIVE_NAME,
      MANAGED_VOLUME_ID,
      userId,
      userId,
      userId,
      input.now,
      input.now,
    )
    const user = getUser(db, userId)
    const driveRow = db.prepare(`SELECT * FROM drives WHERE id = ?`).get(driveId) as DriveRow
    const nodeRow = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(rootId) as NodeRow
    if (!user) throw new Error('failed to read back created user')
    return { user, drive: toDrive(driveRow), rootNode: toNode(nodeRow) }
  })
  return tx()
}

// ── Sessions ─────────────────────────────────────────────────────────────────

export type CreateSessionInput = {
  userId: string
  tokenHash: string
  kind: SessionKind
  deviceName: string | null
  createdAt: number
  expiresAt: number
}

export function createSession(db: Db, input: CreateSessionInput): Session {
  const id = newId('ses')
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, kind, device_name, created_at, last_used_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.tokenHash,
    input.userId,
    input.kind,
    input.deviceName,
    input.createdAt,
    input.createdAt,
    input.expiresAt,
  )
  const row = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id) as SessionRow
  return toSession(row)
}

export function findSessionWithUserByTokenHash(
  db: Db,
  tokenHash: string,
): { session: Session; user: User } | null {
  const srow = db.prepare(`SELECT * FROM sessions WHERE token_hash = ?`).get(tokenHash) as
    | SessionRow
    | undefined
  if (!srow) return null
  const urow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(srow.user_id) as
    | UserRow
    | undefined
  if (!urow) return null
  return { session: toSession(srow), user: toUser(urow) }
}

export function touchSession(db: Db, id: string, lastUsedAt: number, expiresAt?: number): void {
  if (expiresAt === undefined) {
    db.prepare(`UPDATE sessions SET last_used_at = ? WHERE id = ?`).run(lastUsedAt, id)
  } else {
    db.prepare(`UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?`).run(
      lastUsedAt,
      expiresAt,
      id,
    )
  }
}

export function revokeSessionForUser(
  db: Db,
  id: string,
  userId: string,
  revokedAt: number,
): boolean {
  const res = db
    .prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL`)
    .run(revokedAt, id, userId)
  return res.changes > 0
}

export function listSessionsForUser(db: Db, userId: string): Session[] {
  const rows = db
    .prepare(`SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
    .all(userId) as SessionRow[]
  return rows.map(toSession)
}

// ── Drives ───────────────────────────────────────────────────────────────────

export function listDrivesForUser(db: Db, userId: string): DriveSummaryRecord[] {
  const rows = db
    .prepare(
      `SELECT d.id AS id, d.kind AS kind, d.name AS name, 'owner' AS role
         FROM drives d
        WHERE d.kind = 'personal' AND d.owner_id = ?
       UNION ALL
       SELECT d.id AS id, d.kind AS kind, d.name AS name, m.role AS role
         FROM drives d
         JOIN drive_members m ON m.drive_id = d.id
        WHERE m.user_id = ?
       ORDER BY name COLLATE NOCASE, id`,
    )
    .all(userId, userId) as DriveSummaryRecord[]
  return rows
}

export function getDriveRootNode(db: Db, driveId: string): NodeRecord | null {
  const row = db
    .prepare(`SELECT * FROM nodes WHERE drive_id = ? AND parent_id IS NULL`)
    .get(driveId) as NodeRow | undefined
  return row ? toNode(row) : null
}
