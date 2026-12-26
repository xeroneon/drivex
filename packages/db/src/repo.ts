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

export type Role = 'viewer' | 'commenter' | 'editor' | 'organizer' | 'owner'

export type DriveSummaryRecord = {
  id: string
  kind: Drive['kind']
  name: string
  role: Role
  rootNodeId: string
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

export type UploadRecord = {
  id: string
  userId: string
  driveId: string
  parentId: string
  name: string
  sizeBytes: number
  mime: string | null
  chunkSize: number
  receivedBytes: number
  tempPath: string
  status: 'pending' | 'complete'
  nodeId: string | null
  createdAt: number
  expiresAt: number
}

export type BlobRecord = { sha256: string; sizeBytes: number; createdAt: number }

export type ChildSort = 'name' | 'modified' | 'size'
export type SortOrder = 'asc' | 'desc'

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

type UploadRow = {
  id: string
  user_id: string
  drive_id: string
  parent_id: string
  name: string
  size_bytes: number
  mime: string | null
  chunk_size: number
  received_bytes: number
  temp_path: string
  status: string
  node_id: string | null
  created_at: number
  expires_at: number
}

type DropdownDriveRow = {
  id: string
  kind: string
  name: string
  role: string
  root_node_id: string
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

const toUpload = (r: UploadRow): UploadRecord => ({
  id: r.id,
  userId: r.user_id,
  driveId: r.drive_id,
  parentId: r.parent_id,
  name: r.name,
  sizeBytes: r.size_bytes,
  mime: r.mime,
  chunkSize: r.chunk_size,
  receivedBytes: r.received_bytes,
  tempPath: r.temp_path,
  status: r.status as UploadRecord['status'],
  nodeId: r.node_id,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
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
      `SELECT d.id AS id, d.kind AS kind, d.name AS name, 'owner' AS role, r.id AS root_node_id
         FROM drives d
         JOIN nodes r ON r.drive_id = d.id AND r.parent_id IS NULL
        WHERE d.kind = 'personal' AND d.owner_id = ?
       UNION ALL
       SELECT d.id AS id, d.kind AS kind, d.name AS name, m.role AS role, r.id AS root_node_id
         FROM drives d
         JOIN nodes r ON r.drive_id = d.id AND r.parent_id IS NULL
         JOIN drive_members m ON m.drive_id = d.id
        WHERE m.user_id = ?
       ORDER BY name COLLATE NOCASE, id`,
    )
    .all(userId, userId) as DropdownDriveRow[]
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as Drive['kind'],
    name: row.name,
    role: row.role as Role,
    rootNodeId: row.root_node_id,
  }))
}

export function getDrive(db: Db, id: string): Drive | null {
  const row = db.prepare(`SELECT * FROM drives WHERE id = ?`).get(id) as DriveRow | undefined
  return row ? toDrive(row) : null
}

export function getDriveMemberRole(db: Db, driveId: string, userId: string): Role | null {
  const row = db
    .prepare(`SELECT role FROM drive_members WHERE drive_id = ? AND user_id = ?`)
    .get(driveId, userId) as { role: string } | undefined
  return row ? (row.role as Role) : null
}

export function getDriveRootNode(db: Db, driveId: string): NodeRecord | null {
  const row = db
    .prepare(`SELECT * FROM nodes WHERE drive_id = ? AND parent_id IS NULL`)
    .get(driveId) as NodeRow | undefined
  return row ? toNode(row) : null
}

/** Bytes used by a user: sizes of every file node they own (including trash). */
export function getDriveUsage(db: Db, userId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(COALESCE(size_bytes, 0)), 0) AS used
         FROM nodes WHERE owner_id = ? AND kind = 'file'`,
    )
    .get(userId) as { used: number }
  return row.used
}

// ── Nodes ────────────────────────────────────────────────────────────────────

export function getNode(db: Db, id: string): NodeRecord | null {
  const row = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(id) as NodeRow | undefined
  return row ? toNode(row) : null
}

/** Ancestors from the drive root down to the node (inclusive). */
export function getNodeBreadcrumb(db: Db, nodeId: string): Array<{ id: string; name: string }> {
  const chain: Array<{ id: string; name: string }> = []
  let current: string | null = nodeId
  let guard = 0
  while (current && guard < 1000) {
    guard += 1
    const row = db.prepare(`SELECT id, name, parent_id FROM nodes WHERE id = ?`).get(current) as
      | { id: string; name: string; parent_id: string | null }
      | undefined
    if (!row) break
    chain.push({ id: row.id, name: row.name })
    current = row.parent_id
  }
  return chain.reverse()
}

export function listChildren(
  db: Db,
  parentId: string,
  opts: { sort?: ChildSort; order?: SortOrder } = {},
): NodeRecord[] {
  const sort = opts.sort ?? 'name'
  const order = (opts.order ?? (sort === 'name' ? 'asc' : 'desc')).toUpperCase() === 'ASC' ? 'ASC' : 'DESC'
  const column =
    sort === 'modified'
      ? 'modified_at'
      : sort === 'size'
        ? 'COALESCE(size_bytes, 0)'
        : 'name COLLATE NOCASE'
  const rows = db
    .prepare(
      `SELECT * FROM nodes
        WHERE parent_id = ? AND in_trash = 0 AND present = 1
        ORDER BY (kind = 'file') ASC, ${column} ${order}, name COLLATE NOCASE ASC, id ASC`,
    )
    .all(parentId) as NodeRow[]
  return rows.map(toNode)
}

export function listTrash(db: Db, driveId: string): NodeRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM nodes
        WHERE drive_id = ? AND trashed_at IS NOT NULL
        ORDER BY trashed_at DESC, name COLLATE NOCASE ASC`,
    )
    .all(driveId) as NodeRow[]
  return rows.map(toNode)
}

export type CreateFolderNodeInput = {
  driveId: string
  parentId: string
  name: string
  volumeId: string
  ownerId: string
  now: number
}

export function createFolderNode(db: Db, input: CreateFolderNodeInput): NodeRecord {
  const id = newId('nd')
  db.prepare(
    `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, version, owner_id,
                        created_by, modified_by, created_at, modified_at)
     VALUES (?, ?, ?, 'folder', ?, ?, 1, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.driveId,
    input.parentId,
    input.name,
    input.volumeId,
    input.ownerId,
    input.ownerId,
    input.ownerId,
    input.now,
    input.now,
  )
  const row = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(id) as NodeRow
  return toNode(row)
}

export type UpdateNodeInput = {
  name?: string
  parentId?: string
  modifiedBy: string
  modifiedAt: number
}

export function updateNode(db: Db, id: string, input: UpdateNodeInput): NodeRecord | null {
  const sets: string[] = ['modified_by = ?', 'modified_at = ?']
  const values: Array<string | number> = [input.modifiedBy, input.modifiedAt]
  if (input.name !== undefined) {
    sets.push('name = ?')
    values.push(input.name)
  }
  if (input.parentId !== undefined) {
    sets.push('parent_id = ?')
    values.push(input.parentId)
  }
  values.push(id)
  db.prepare(`UPDATE nodes SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  return getNode(db, id)
}

/** True when `nodeId` is `ancestorId` itself or one of its descendants. */
export function isSelfOrDescendant(db: Db, nodeId: string, ancestorId: string): boolean {
  const row = db
    .prepare(
      `WITH RECURSIVE chain(id, parent_id) AS (
         SELECT id, parent_id FROM nodes WHERE id = ?
         UNION ALL
         SELECT n.id, n.parent_id FROM nodes n JOIN chain c ON n.id = c.parent_id
       )
       SELECT 1 AS hit FROM chain WHERE id = ? LIMIT 1`,
    )
    .get(nodeId, ancestorId) as { hit: number } | undefined
  return row !== undefined
}

/** Trash a node and its whole subtree (mark in_trash = 1 everywhere below). */
export function trashNodeSubtree(db: Db, nodeId: string, userId: string, now: number): void {
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE nodes SET trashed_at = COALESCE(trashed_at, ?), trashed_by = COALESCE(trashed_by, ?)
        WHERE id = ?`,
    ).run(now, userId, nodeId)
    db.prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM nodes WHERE id = ?
         UNION ALL
         SELECT c.id FROM nodes c JOIN sub s ON c.parent_id = s.id
       )
       UPDATE nodes SET in_trash = 1 WHERE id IN (SELECT id FROM sub)`,
    ).run(nodeId)
  })
  tx()
}

/**
 * Restore a trashed node. Clears trashed_at on the node itself and recomputes
 * in_trash down the subtree (an independently trashed child stays trashed).
 * Optionally reparents the node (used when the original parent is gone/trashed).
 */
export function restoreNodeSubtree(
  db: Db,
  nodeId: string,
  opts: { newParentId?: string | null; modifiedBy?: string; now: number },
): NodeRecord | null {
  const tx = db.transaction(() => {
    if (opts.newParentId !== undefined && opts.newParentId !== null) {
      db.prepare(`UPDATE nodes SET parent_id = ?, modified_by = ?, modified_at = ? WHERE id = ?`).run(
        opts.newParentId,
        opts.modifiedBy ?? null,
        opts.now,
        nodeId,
      )
    }
    db.prepare(`UPDATE nodes SET trashed_at = NULL, trashed_by = NULL WHERE id = ?`).run(nodeId)
    db.prepare(
      `WITH RECURSIVE sub(id, tr) AS (
         SELECT id, CASE WHEN trashed_at IS NOT NULL THEN 1 ELSE 0 END FROM nodes WHERE id = ?
         UNION ALL
         SELECT c.id, CASE WHEN c.trashed_at IS NOT NULL THEN 1 ELSE c2.tr END
           FROM nodes c JOIN sub c2 ON c.parent_id = c2.id
       )
       UPDATE nodes SET in_trash = (SELECT tr FROM sub WHERE sub.id = nodes.id)
        WHERE id IN (SELECT id FROM sub)`,
    ).run(nodeId)
  })
  tx()
  return getNode(db, nodeId)
}

// ── Blobs & files ────────────────────────────────────────────────────────────

export function getBlob(db: Db, sha256: string): BlobRecord | null {
  const row = db.prepare(`SELECT * FROM blobs WHERE sha256 = ?`).get(sha256) as
    | { sha256: string; size_bytes: number; created_at: number }
    | undefined
  return row ? { sha256: row.sha256, sizeBytes: row.size_bytes, createdAt: row.created_at } : null
}

export function insertBlobIfAbsent(db: Db, sha256: string, sizeBytes: number, now: number): void {
  db.prepare(
    `INSERT INTO blobs (sha256, size_bytes, created_at) VALUES (?, ?, ?)
     ON CONFLICT(sha256) DO NOTHING`,
  ).run(sha256, sizeBytes, now)
}

export type CreateFileNodeInput = {
  driveId: string
  parentId: string
  name: string
  mime: string
  sizeBytes: number
  blobId: string
  ownerId: string
  now: number
}

/** Insert a managed file node plus its version-1 row in one transaction. */
export function createFileNode(db: Db, input: CreateFileNodeInput): NodeRecord {
  const tx = db.transaction((): NodeRecord => {
    const nodeId = newId('nd')
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, blob_id, mime, size_bytes,
                          version, owner_id, created_by, modified_by, created_at, modified_at)
       VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
    ).run(
      nodeId,
      input.driveId,
      input.parentId,
      input.name,
      MANAGED_VOLUME_ID,
      input.blobId,
      input.mime,
      input.sizeBytes,
      input.ownerId,
      input.ownerId,
      input.ownerId,
      input.now,
      input.now,
    )
    db.prepare(
      `INSERT INTO node_versions (id, node_id, version, blob_id, size_bytes, mime, created_by, created_at)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
    ).run(newId('ver'), nodeId, input.blobId, input.sizeBytes, input.mime, input.ownerId, input.now)
    const row = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(nodeId) as NodeRow
    return toNode(row)
  })
  return tx()
}

// ── Uploads ──────────────────────────────────────────────────────────────────

export type CreateUploadInput = {
  userId: string
  driveId: string
  parentId: string
  name: string
  sizeBytes: number
  mime: string | null
  chunkSize: number
  tempPath: string
  createdAt: number
  expiresAt: number
}

export function createUpload(db: Db, input: CreateUploadInput): UploadRecord {
  const id = newId('up')
  db.prepare(
    `INSERT INTO uploads (id, user_id, drive_id, parent_id, name, size_bytes, mime, chunk_size,
                          received_bytes, temp_path, status, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', ?, ?)`,
  ).run(
    id,
    input.userId,
    input.driveId,
    input.parentId,
    input.name,
    input.sizeBytes,
    input.mime,
    input.chunkSize,
    input.tempPath,
    input.createdAt,
    input.expiresAt,
  )
  const row = db.prepare(`SELECT * FROM uploads WHERE id = ?`).get(id) as UploadRow
  return toUpload(row)
}

export function getUpload(db: Db, id: string): UploadRecord | null {
  const row = db.prepare(`SELECT * FROM uploads WHERE id = ?`).get(id) as UploadRow | undefined
  return row ? toUpload(row) : null
}

export function setUploadReceived(db: Db, id: string, receivedBytes: number): void {
  db.prepare(`UPDATE uploads SET received_bytes = ? WHERE id = ?`).run(receivedBytes, id)
}

export function setUploadStatus(
  db: Db,
  id: string,
  status: UploadRecord['status'],
  nodeId: string | null,
): void {
  db.prepare(`UPDATE uploads SET status = ?, node_id = ? WHERE id = ?`).run(status, nodeId, id)
}

export function deleteUpload(db: Db, id: string): void {
  db.prepare(`DELETE FROM uploads WHERE id = ?`).run(id)
}
