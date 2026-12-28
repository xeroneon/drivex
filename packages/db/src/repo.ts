/**
 * Repository functions over the SQLite tables. Everything takes the database
 * handle explicitly (no globals) and returns camelCase records. Callers pass
 * timestamps so behaviour stays deterministic in tests.
 */
import { newId, type SearchTypePredicate } from '@drivex/core'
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
  replaceNodeId: string | null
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
  replace_node_id: string | null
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
  replaceNodeId: r.replace_node_id ?? null,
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
      `SELECT d.id AS id, d.kind AS kind, d.name AS name,
              CASE WHEN d.kind = 'personal' THEN 'owner' ELSE 'organizer' END AS role,
              r.id AS root_node_id,
              CASE WHEN d.kind = 'personal' THEN 0 ELSE 1 END AS sort_order
         FROM drives d
         JOIN nodes r ON r.drive_id = d.id AND r.parent_id IS NULL
        WHERE d.owner_id = ? AND d.kind IN ('personal', 'shared', 'mount')
       UNION ALL
       SELECT d.id AS id, d.kind AS kind, d.name AS name, m.role AS role, r.id AS root_node_id,
              1 AS sort_order
         FROM drives d
         JOIN nodes r ON r.drive_id = d.id AND r.parent_id IS NULL
         JOIN drive_members m ON m.drive_id = d.id
        WHERE m.user_id = ?
          AND (d.owner_id IS NULL OR d.owner_id != ?)
       ORDER BY sort_order ASC, name COLLATE NOCASE, id`,
    )
    .all(userId, userId, userId) as DropdownDriveRow[]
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
         FROM nodes WHERE owner_id = ? AND kind = 'file' AND volume_id = 'vol_managed'`,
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

/** All non-trashed nodes in a subtree (root included), for ZIP export. */
export function listSubtreeNodes(db: Db, rootId: string): NodeRecord[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id) AS (
         SELECT ?
         UNION ALL
         SELECT n.id FROM nodes n JOIN tree t ON n.parent_id = t.id WHERE n.in_trash = 0
       )
       SELECT * FROM nodes
        WHERE id IN (SELECT id FROM tree) AND in_trash = 0 AND present = 1`,
    )
    .all(rootId) as NodeRow[]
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
  ftsIndexNode(db, id, input.name)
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
  const updated = getNode(db, id)
  if (updated && (input.name !== undefined || input.parentId !== undefined)) {
    ftsIndexNode(db, id, updated.name)
  }
  return updated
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
    ftsIndexNode(db, nodeId, input.name)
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
  replaceNodeId?: string | null
  createdAt: number
  expiresAt: number
}

export function createUpload(db: Db, input: CreateUploadInput): UploadRecord {
  const id = newId('up')
  db.prepare(
    `INSERT INTO uploads (id, user_id, drive_id, parent_id, name, size_bytes, mime, chunk_size,
                          received_bytes, temp_path, status, replace_node_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending', ?, ?, ?)`,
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
    input.replaceNodeId ?? null,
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


// ── M3 discovery: FTS, stars, recent, activity, versions, copy, purge ────────

/**
 * Upsert a node's row in the FTS index. When `text` is omitted only the name is
 * updated and any previously extracted content text is preserved (renames and
 * metadata updates must not drop content search).
 */
export function ftsIndexNode(db: Db, nodeId: string, name: string, text?: string): void {
  let nextText = text
  if (nextText === undefined) {
    const existing = db.prepare(`SELECT text FROM node_fts WHERE node_id = ?`).get(nodeId) as
      | { text: string }
      | undefined
    nextText = existing?.text ?? ''
  }
  db.prepare(`DELETE FROM node_fts WHERE node_id = ?`).run(nodeId)
  db.prepare(`INSERT INTO node_fts (node_id, name, text) VALUES (?, ?, ?)`).run(nodeId, name, nextText)
}

export function ftsDeleteNode(db: Db, nodeId: string): void {
  db.prepare(`DELETE FROM node_fts WHERE node_id = ?`).run(nodeId)
}

// ── Stars ────────────────────────────────────────────────────────────────────

export function isNodeStarred(db: Db, userId: string, nodeId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS hit FROM stars WHERE user_id = ? AND node_id = ?`)
    .get(userId, nodeId) as { hit: number } | undefined
  return row !== undefined
}

export function starredNodeIds(db: Db, userId: string, nodeIds: string[]): Set<string> {
  if (nodeIds.length === 0) return new Set()
  const placeholders = nodeIds.map(() => '?').join(', ')
  const rows = db
    .prepare(`SELECT node_id FROM stars WHERE user_id = ? AND node_id IN (${placeholders})`)
    .all(userId, ...nodeIds) as Array<{ node_id: string }>
  return new Set(rows.map((row) => row.node_id))
}

export function setNodeStarred(
  db: Db,
  userId: string,
  nodeId: string,
  starred: boolean,
  now: number,
): boolean {
  if (starred) {
    db.prepare(
      `INSERT INTO stars (user_id, node_id, created_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, node_id) DO NOTHING`,
    ).run(userId, nodeId, now)
  } else {
    db.prepare(`DELETE FROM stars WHERE user_id = ? AND node_id = ?`).run(userId, nodeId)
  }
  return starred
}

export function listStarredNodes(
  db: Db,
  userId: string,
  limit = 200,
  extraNodeIds: string[] = [],
): NodeRecord[] {
  const sharedClause =
    extraNodeIds.length > 0
      ? ` OR n.id IN (${extraNodeIds.map(() => '?').join(', ')})`
      : ''
  const rows = db
    .prepare(
      `SELECT n.* FROM stars s
         JOIN nodes n ON n.id = s.node_id
         JOIN drives d ON d.id = n.drive_id
         LEFT JOIN drive_members m ON m.drive_id = d.id AND m.user_id = ?
        WHERE s.user_id = ? AND n.in_trash = 0 AND n.present = 1
          AND (d.owner_id = ? OR m.user_id IS NOT NULL${sharedClause})
        ORDER BY s.created_at DESC, n.name COLLATE NOCASE ASC
        LIMIT ?`,
    )
    .all(userId, userId, userId, ...extraNodeIds, limit) as NodeRow[]
  return rows.map(toNode)
}

// ── Recent ───────────────────────────────────────────────────────────────────

export function touchRecent(db: Db, userId: string, nodeId: string, now: number): void {
  db.prepare(
    `INSERT INTO recent (user_id, node_id, accessed_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id, node_id) DO UPDATE SET accessed_at = excluded.accessed_at`,
  ).run(userId, nodeId, now)
  // Keep the per-user table small (200 most recent entries).
  db.prepare(
    `DELETE FROM recent WHERE user_id = ? AND node_id NOT IN (
       SELECT node_id FROM recent WHERE user_id = ? ORDER BY accessed_at DESC LIMIT 200
     )`,
  ).run(userId, userId)
}

export function listRecentNodes(
  db: Db,
  userId: string,
  limit = 50,
  extraNodeIds: string[] = [],
): NodeRecord[] {
  const sharedClause =
    extraNodeIds.length > 0
      ? ` OR n.id IN (${extraNodeIds.map(() => '?').join(', ')})`
      : ''
  const rows = db
    .prepare(
      `SELECT n.* FROM recent r
         JOIN nodes n ON n.id = r.node_id
         JOIN drives d ON d.id = n.drive_id
         LEFT JOIN drive_members m ON m.drive_id = d.id AND m.user_id = ?
        WHERE r.user_id = ? AND n.in_trash = 0 AND n.present = 1
          AND (d.owner_id = ? OR m.user_id IS NOT NULL${sharedClause})
        ORDER BY r.accessed_at DESC
        LIMIT ?`,
    )
    .all(userId, userId, userId, ...extraNodeIds, limit) as NodeRow[]
  return rows.map(toNode)
}

// ── Activity ─────────────────────────────────────────────────────────────────

export type ActivityRecord = {
  id: number
  nodeId: string
  actorId: string | null
  action: string
  detail: Record<string, unknown> | null
  createdAt: number
  actorName: string | null
  actorEmail: string | null
}

type ActivityRow = {
  id: number
  node_id: string
  actor_id: string | null
  action: string
  detail_json: string | null
  created_at: number
  actor_name: string | null
  actor_email: string | null
}

export function addActivity(
  db: Db,
  input: {
    nodeId: string
    actorId: string | null
    action: string
    detail?: Record<string, unknown> | null
    createdAt: number
  },
): void {
  db.prepare(
    `INSERT INTO activity (node_id, actor_id, action, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    input.nodeId,
    input.actorId,
    input.action,
    input.detail ? JSON.stringify(input.detail) : null,
    input.createdAt,
  )
}

export function listActivityForNode(db: Db, nodeId: string, limit = 50): ActivityRecord[] {
  const rows = db
    .prepare(
      `SELECT a.id, a.node_id, a.actor_id, a.action, a.detail_json, a.created_at,
              u.display_name AS actor_name, u.email AS actor_email
         FROM activity a
         LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.node_id = ?
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT ?`,
    )
    .all(nodeId, limit) as ActivityRow[]
  return rows.map((row) => {
    let detail: Record<string, unknown> | null = null
    if (row.detail_json) {
      try {
        const parsed = JSON.parse(row.detail_json)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          detail = parsed as Record<string, unknown>
        }
      } catch {
        detail = null
      }
    }
    return {
      id: row.id,
      nodeId: row.node_id,
      actorId: row.actor_id,
      action: row.action,
      detail,
      createdAt: row.created_at,
      actorName: row.actor_name,
      actorEmail: row.actor_email,
    }
  })
}

// ── Versions ─────────────────────────────────────────────────────────────────

export type NodeVersionRecord = {
  id: string
  nodeId: string
  version: number
  blobId: string
  sizeBytes: number
  mime: string | null
  createdBy: string
  createdAt: number
  note: string | null
  createdByName: string | null
  createdByEmail: string | null
}

type VersionRow = {
  id: string
  node_id: string
  version: number
  blob_id: string
  size_bytes: number
  mime: string | null
  created_by: string
  created_at: number
  note: string | null
  created_by_name: string | null
  created_by_email: string | null
}

export function listNodeVersions(db: Db, nodeId: string): NodeVersionRecord[] {
  const rows = db
    .prepare(
      `SELECT v.id, v.node_id, v.version, v.blob_id, v.size_bytes, v.mime, v.created_by,
              v.created_at, v.note,
              u.display_name AS created_by_name, u.email AS created_by_email
         FROM node_versions v
         LEFT JOIN users u ON u.id = v.created_by
        WHERE v.node_id = ?
        ORDER BY v.version DESC`,
    )
    .all(nodeId) as VersionRow[]
  return rows.map((r) => ({
    id: r.id,
    nodeId: r.node_id,
    version: r.version,
    blobId: r.blob_id,
    sizeBytes: r.size_bytes,
    mime: r.mime,
    createdBy: r.created_by,
    createdAt: r.created_at,
    note: r.note,
    createdByName: r.created_by_name,
    createdByEmail: r.created_by_email,
  }))
}

export function getNodeVersion(db: Db, nodeId: string, version: number): NodeVersionRecord | null {
  const row = db
    .prepare(
      `SELECT v.id, v.node_id, v.version, v.blob_id, v.size_bytes, v.mime, v.created_by,
              v.created_at, v.note,
              u.display_name AS created_by_name, u.email AS created_by_email
         FROM node_versions v
         LEFT JOIN users u ON u.id = v.created_by
        WHERE v.node_id = ? AND v.version = ?`,
    )
    .get(nodeId, version) as VersionRow | undefined
  if (!row) return null
  return {
    id: row.id,
    nodeId: row.node_id,
    version: row.version,
    blobId: row.blob_id,
    sizeBytes: row.size_bytes,
    mime: row.mime,
    createdBy: row.created_by,
    createdAt: row.created_at,
    note: row.note,
    createdByName: row.created_by_name,
    createdByEmail: row.created_by_email,
  }
}

/**
 * Append a new version to an existing file node (new bytes or a restore of an
 * older version) and advance nodes.blob_id / version / modified_at.
 */
export function addNodeVersion(
  db: Db,
  input: {
    nodeId: string
    blobId: string
    sizeBytes: number
    mime: string | null
    createdBy: string
    now: number
    note?: string | null
  },
): NodeRecord | null {
  const tx = db.transaction((): NodeRecord | null => {
    const node = getNode(db, input.nodeId)
    if (!node || node.kind !== 'file') return null
    const nextVersion = node.version + 1
    db.prepare(
      `INSERT INTO node_versions (id, node_id, version, blob_id, size_bytes, mime, created_by, created_at, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      newId('ver'),
      input.nodeId,
      nextVersion,
      input.blobId,
      input.sizeBytes,
      input.mime,
      input.createdBy,
      input.now,
      input.note ?? null,
    )
    db.prepare(
      `UPDATE nodes SET blob_id = ?, size_bytes = ?, mime = ?, version = ?,
                        modified_by = ?, modified_at = ?
        WHERE id = ?`,
    ).run(
      input.blobId,
      input.sizeBytes,
      input.mime,
      nextVersion,
      input.createdBy,
      input.now,
      input.nodeId,
    )
    return getNode(db, input.nodeId)
  })
  return tx()
}

// ── Copy ─────────────────────────────────────────────────────────────────────

export type CopyNodeOptions = {
  targetParentId: string
  /** Name for the copied root node; children keep their names. */
  name: string
  actorId: string
  now: number
}

/**
 * Copy a node (recursively for folders) into `targetParentId`. Files share the
 * source blob; each copy gets fresh ids + version 1 rows + FTS entries.
 */
export function copyNodeTree(db: Db, sourceId: string, opts: CopyNodeOptions): NodeRecord | null {
  const tx = db.transaction((): NodeRecord | null => {
    const source = getNode(db, sourceId)
    if (!source) return null
    let guard = 0
    const copyRecursive = (node: NodeRecord, parentId: string, overrideName: string | null): string => {
      guard += 1
      if (guard > 10000) throw new Error('copy recursion limit reached')
      const id = newId('nd')
      const name = overrideName ?? node.name
      if (node.kind === 'folder') {
        db.prepare(
          `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, version, owner_id,
                              created_by, modified_by, created_at, modified_at)
           VALUES (?, ?, ?, 'folder', ?, ?, 1, ?, ?, ?, ?, ?)`,
        ).run(id, node.driveId, parentId, name, node.volumeId, opts.actorId, opts.actorId, opts.actorId, opts.now, opts.now)
        ftsIndexNode(db, id, name)
        const children = db
          .prepare(`SELECT * FROM nodes WHERE parent_id = ? AND in_trash = 0 AND present = 1 ORDER BY name COLLATE NOCASE ASC`)
          .all(node.id) as NodeRow[]
        for (const childRow of children) {
          copyRecursive(toNode(childRow), id, null)
        }
      } else {
        db.prepare(
          `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, blob_id, mime, size_bytes,
                              version, owner_id, created_by, modified_by, created_at, modified_at)
           VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          node.driveId,
          parentId,
          name,
          node.volumeId,
          node.blobId,
          node.mime,
          node.sizeBytes,
          opts.actorId,
          opts.actorId,
          opts.actorId,
          opts.now,
          opts.now,
        )
        if (node.blobId !== null) {
          db.prepare(
            `INSERT INTO node_versions (id, node_id, version, blob_id, size_bytes, mime, created_by, created_at)
             VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
          ).run(
            newId('ver'),
            id,
            node.blobId,
            node.sizeBytes ?? 0,
            node.mime,
            opts.actorId,
            opts.now,
          )
        }
        ftsIndexNode(db, id, name)
      }
      return id
    }
    const newIdValue = copyRecursive(source, opts.targetParentId, opts.name)
    return getNode(db, newIdValue)
  })
  return tx()
}

// ── Permanent delete / purge ─────────────────────────────────────────────────

function subtreeIds(db: Db, nodeId: string): string[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM nodes WHERE id = ?
         UNION ALL
         SELECT c.id FROM nodes c JOIN sub s ON c.parent_id = s.id
       )
       SELECT id FROM sub`,
    )
    .all(nodeId) as Array<{ id: string }>
  return rows.map((row) => row.id)
}

/** Hard-delete a node and its entire subtree (rows, versions, stars, recent, FTS, activity). */
export function deleteNodePermanently(db: Db, nodeId: string): boolean {
  const tx = db.transaction((): boolean => {
    const node = getNode(db, nodeId)
    if (!node) return false
    const ids = subtreeIds(db, nodeId)
    const placeholders = ids.map(() => '?').join(', ')
    db.prepare(`DELETE FROM node_fts WHERE node_id IN (${placeholders})`).run(...ids)
    db.prepare(`DELETE FROM activity WHERE node_id IN (${placeholders})`).run(...ids)
    db.prepare(`DELETE FROM nodes WHERE id = ?`).run(nodeId)
    return true
  })
  return tx()
}

/** Empty the trash for a drive: hard-delete every top-level trashed node. */
export function emptyTrashForDrive(db: Db, driveId: string): number {
  const rows = db
    .prepare(`SELECT id FROM nodes WHERE drive_id = ? AND trashed_at IS NOT NULL`)
    .all(driveId) as Array<{ id: string }>
  let deleted = 0
  for (const row of rows) {
    if (deleteNodePermanently(db, row.id)) deleted += 1
  }
  return deleted
}

/**
 * Retention purge: permanently delete every trashed node whose trashed_at is
 * at or before `cutoff` (unix ms). Returns the number of top-level nodes purged.
 */
export function purgeExpiredTrash(db: Db, cutoff: number): number {
  const rows = db
    .prepare(
      `SELECT id FROM nodes WHERE trashed_at IS NOT NULL AND trashed_at <= ? ORDER BY trashed_at ASC`,
    )
    .all(cutoff) as Array<{ id: string }>
  let purged = 0
  for (const row of rows) {
    if (deleteNodePermanently(db, row.id)) purged += 1
  }
  return purged
}

/** Pending uploads whose TTL has expired (for the maintenance sweep). */
export function listExpiredUploads(db: Db, now: number): UploadRecord[] {
  const rows = db
    .prepare(`SELECT * FROM uploads WHERE status = 'pending' AND expires_at <= ?`)
    .all(now) as UploadRow[]
  return rows.map(toUpload)
}

/** Blobs referenced by no node and no version, older than `createdBefore`. */
export function listUnreferencedBlobs(db: Db, createdBefore: number): BlobRecord[] {
  const rows = db
    .prepare(
      `SELECT b.sha256, b.size_bytes, b.created_at FROM blobs b
        WHERE b.created_at < ?
          AND NOT EXISTS (SELECT 1 FROM nodes n WHERE n.blob_id = b.sha256)
          AND NOT EXISTS (SELECT 1 FROM node_versions v WHERE v.blob_id = b.sha256)`,
    )
    .all(createdBefore) as Array<{ sha256: string; size_bytes: number; created_at: number }>
  return rows.map((row) => ({ sha256: row.sha256, sizeBytes: row.size_bytes, createdAt: row.created_at }))
}

export function deleteBlobRecord(db: Db, sha256: string): void {
  db.prepare(`DELETE FROM blobs WHERE sha256 = ?`).run(sha256)
}

// ── Search ───────────────────────────────────────────────────────────────────

export type NodeSearchFilters = {
  driveIds: string[]
  /** Node ids reachable through direct user/group grants (shared with me). */
  extraNodeIds?: string[]
  userId: string
  ftsQuery?: string | null
  types?: SearchTypePredicate[]
  starred?: boolean
  trashed?: boolean
  ownerMe?: boolean
  modifiedAfter?: number
  modifiedBefore?: number
  limit?: number
}

function typeClause(
  predicate: SearchTypePredicate,
  params: Array<string | number>,
): string | null {
  const parts: string[] = []
  if (predicate.kind === 'folder') {
    parts.push(`n.kind = 'folder'`)
  } else if (predicate.kind === 'file') {
    parts.push(`n.kind = 'file'`)
  }
  if (predicate.mimePrefixes && predicate.mimePrefixes.length > 0) {
    const like = predicate.mimePrefixes.map(() => `n.mime LIKE ?`).join(' OR ')
    parts.push(`(${like})`)
    for (const prefix of predicate.mimePrefixes) params.push(`${prefix}%`)
  }
  if (predicate.mimes && predicate.mimes.length > 0) {
    const placeholders = predicate.mimes.map(() => '?').join(', ')
    parts.push(`n.mime IN (${placeholders})`)
    for (const mimeValue of predicate.mimes) params.push(mimeValue)
  }
  for (const prefix of predicate.excludeMimePrefixes ?? []) {
    parts.push(`COALESCE(n.mime, '') NOT LIKE ?`)
    params.push(`${prefix}%`)
  }
  if (predicate.excludeMimes && predicate.excludeMimes.length > 0) {
    const placeholders = predicate.excludeMimes.map(() => '?').join(', ')
    parts.push(`COALESCE(n.mime, '') NOT IN (${placeholders})`)
    for (const mimeValue of predicate.excludeMimes) params.push(mimeValue)
  }
  return parts.length > 0 ? `(${parts.join(' AND ')})` : null
}

export function searchNodes(db: Db, filters: NodeSearchFilters): NodeRecord[] {
  if (filters.driveIds.length === 0) return []
  const params: Array<string | number> = []
  const where: string[] = []

  const extraNodeIds = filters.extraNodeIds ?? []
  if (extraNodeIds.length > 0) {
    where.push(
      `(n.drive_id IN (${filters.driveIds.map(() => '?').join(', ')}) OR n.id IN (${extraNodeIds
        .map(() => '?')
        .join(', ')}))`,
    )
    params.push(...filters.driveIds, ...extraNodeIds)
  } else {
    where.push(`n.drive_id IN (${filters.driveIds.map(() => '?').join(', ')})`)
    params.push(...filters.driveIds)
  }
  where.push(`n.present = 1`)
  if (filters.trashed) {
    where.push(`n.trashed_at IS NOT NULL`)
  } else {
    where.push(`n.in_trash = 0`)
  }
  if (filters.ownerMe) {
    where.push(`n.owner_id = ?`)
    params.push(filters.userId)
  }
  if (filters.starred) {
    where.push(`EXISTS (SELECT 1 FROM stars s WHERE s.node_id = n.id AND s.user_id = ?)`)
    params.push(filters.userId)
  }
  if (filters.types && filters.types.length > 0) {
    const typeClauses: string[] = []
    for (const predicate of filters.types) {
      const clause = typeClause(predicate, params)
      if (clause) typeClauses.push(clause)
    }
    if (typeClauses.length > 0) where.push(`(${typeClauses.join(' OR ')})`)
  }
  if (filters.modifiedAfter !== undefined) {
    where.push(`n.modified_at >= ?`)
    params.push(filters.modifiedAfter)
  }
  if (filters.modifiedBefore !== undefined) {
    where.push(`n.modified_at < ?`)
    params.push(filters.modifiedBefore)
  }
  const limit = Math.max(1, Math.min(filters.limit ?? 100, 500))
  params.push(limit)

  if (filters.ftsQuery) {
    const rows = db
      .prepare(
        `SELECT n.* FROM node_fts
           JOIN nodes n ON n.id = node_fts.node_id
          WHERE node_fts MATCH ? AND ${where.join(' AND ')}
          ORDER BY n.modified_at DESC
          LIMIT ?`,
      )
      .all(filters.ftsQuery, ...params) as NodeRow[]
    return rows.map(toNode)
  }
  const rows = db
    .prepare(
      `SELECT n.* FROM nodes n
        WHERE ${where.join(' AND ')}
        ORDER BY n.modified_at DESC, n.name COLLATE NOCASE ASC
        LIMIT ?`,
    )
    .all(...params) as NodeRow[]
  return rows.map(toNode)
}

// ── Storage overview ─────────────────────────────────────────────────────────

export type StorageStats = {
  trashedBytes: number
  versionsBytes: number
  fileCount: number
  folderCount: number
  trashedCount: number
}

export function getStorageStats(db: Db, userId: string): StorageStats {
  const trashed = db
    .prepare(
      `SELECT COALESCE(SUM(COALESCE(size_bytes, 0)), 0) AS bytes,
              COUNT(*) AS count
         FROM nodes WHERE owner_id = ? AND trashed_at IS NOT NULL AND kind = 'file' AND volume_id = 'vol_managed'`,
    )
    .get(userId) as { bytes: number; count: number }
  const trashedNodes = db
    .prepare(
      `SELECT COUNT(*) AS count FROM nodes WHERE owner_id = ? AND trashed_at IS NOT NULL AND volume_id = 'vol_managed'`,
    )
    .get(userId) as { count: number }
  const versions = db
    .prepare(
      `SELECT COALESCE(SUM(v.size_bytes), 0) AS bytes
         FROM node_versions v JOIN nodes n ON n.id = v.node_id
        WHERE n.owner_id = ? AND n.kind = 'file' AND n.volume_id = 'vol_managed' AND v.version < n.version`,
    )
    .get(userId) as { bytes: number }
  const live = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN kind = 'file' THEN 1 ELSE 0 END), 0) AS files,
              COALESCE(SUM(CASE WHEN kind = 'folder' THEN 1 ELSE 0 END), 0) AS folders
         FROM nodes WHERE owner_id = ? AND in_trash = 0 AND present = 1 AND volume_id = 'vol_managed'`,
    )
    .get(userId) as { files: number; folders: number }
  return {
    trashedBytes: trashed.bytes,
    versionsBytes: versions.bytes,
    fileCount: live.files,
    folderCount: Math.max(0, live.folders),
    trashedCount: trashedNodes.count,
  }
}


// ── M4 sharing: grants, groups, link sessions, shared-with-me ────────────────

export type GrantRole = 'viewer' | 'commenter' | 'editor'
export type GranteeType = 'user' | 'group' | 'link'
export type GrantRecord = {
  id: string
  nodeId: string
  granteeType: GranteeType
  granteeId: string | null
  role: GrantRole
  linkToken: string | null
  linkPasswordHash: string | null
  linkAllowDownload: boolean
  linkAllowComments: boolean
  expiresAt: number | null
  createdBy: string
  createdAt: number
}

type GrantRow = {
  id: string
  node_id: string
  grantee_type: string
  grantee_id: string | null
  role: string
  link_token: string | null
  link_password_hash: string | null
  link_allow_download: number
  link_allow_comments: number
  expires_at: number | null
  created_by: string
  created_at: number
}

const toGrant = (r: GrantRow): GrantRecord => ({
  id: r.id,
  nodeId: r.node_id,
  granteeType: r.grantee_type as GranteeType,
  granteeId: r.grantee_id,
  role: r.role as GrantRole,
  linkToken: r.link_token,
  linkPasswordHash: r.link_password_hash,
  linkAllowDownload: r.link_allow_download === 1,
  linkAllowComments: r.link_allow_comments === 1,
  expiresAt: r.expires_at,
  createdBy: r.created_by,
  createdAt: r.created_at,
})

export function listGrantsForNode(db: Db, nodeId: string): GrantRecord[] {
  const rows = db
    .prepare(`SELECT * FROM grants WHERE node_id = ? ORDER BY created_at ASC, id ASC`)
    .all(nodeId) as GrantRow[]
  return rows.map(toGrant)
}

export function getGrant(db: Db, id: string): GrantRecord | null {
  const row = db.prepare(`SELECT * FROM grants WHERE id = ?`).get(id) as GrantRow | undefined
  return row ? toGrant(row) : null
}

export function deleteGrant(db: Db, id: string): boolean {
  const res = db.prepare(`DELETE FROM grants WHERE id = ?`).run(id)
  return res.changes > 0
}

export function findLinkGrantByNode(db: Db, nodeId: string): GrantRecord | null {
  const row = db
    .prepare(`SELECT * FROM grants WHERE node_id = ? AND grantee_type = 'link' ORDER BY created_at ASC LIMIT 1`)
    .get(nodeId) as GrantRow | undefined
  return row ? toGrant(row) : null
}

export function findGrantByLinkToken(db: Db, token: string): GrantRecord | null {
  const row = db
    .prepare(`SELECT * FROM grants WHERE grantee_type = 'link' AND link_token = ?`)
    .get(token) as GrantRow | undefined
  return row ? toGrant(row) : null
}

export type UpsertPeopleGrantInput = {
  nodeId: string
  granteeType: 'user' | 'group'
  granteeId: string
  role: GrantRole
  createdBy: string
  now: number
}

/** Add a user/group grant or update the role of an existing one. */
export function upsertPeopleGrant(db: Db, input: UpsertPeopleGrantInput): GrantRecord {
  const existing = db
    .prepare(
      `SELECT * FROM grants WHERE node_id = ? AND grantee_type = ? AND grantee_id = ? LIMIT 1`,
    )
    .get(input.nodeId, input.granteeType, input.granteeId) as GrantRow | undefined
  if (existing) {
    db.prepare(`UPDATE grants SET role = ? WHERE id = ?`).run(input.role, existing.id)
    return getGrant(db, existing.id) as GrantRecord
  }
  const id = newId('grt')
  db.prepare(
    `INSERT INTO grants (id, node_id, grantee_type, grantee_id, role, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, input.nodeId, input.granteeType, input.granteeId, input.role, input.createdBy, input.now)
  return getGrant(db, id) as GrantRecord
}

export type UpsertLinkGrantInput = {
  nodeId: string
  token: string
  role: GrantRole
  passwordHash: string | null
  allowDownload: boolean
  allowComments: boolean
  expiresAt: number | null
  createdBy: string
  now: number
}

/** Create the node's link grant or update its options (token is stable once created). */
export function upsertLinkGrant(db: Db, input: UpsertLinkGrantInput): GrantRecord {
  const existing = findLinkGrantByNode(db, input.nodeId)
  const allow = input.allowDownload ? 1 : 0
  const comments = input.allowComments ? 1 : 0
  if (existing) {
    db.prepare(
      `UPDATE grants SET role = ?, link_password_hash = ?, link_allow_download = ?,
                         link_allow_comments = ?, expires_at = ?, created_by = ?
        WHERE id = ?`,
    ).run(input.role, input.passwordHash, allow, comments, input.expiresAt, input.createdBy, existing.id)
    return getGrant(db, existing.id) as GrantRecord
  }
  const id = newId('grt')
  db.prepare(
    `INSERT INTO grants (id, node_id, grantee_type, grantee_id, role, link_token,
                         link_password_hash, link_allow_download, link_allow_comments, expires_at, created_by, created_at)
     VALUES (?, ?, 'link', NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.nodeId,
    input.role,
    input.token,
    input.passwordHash,
    allow,
    comments,
    input.expiresAt,
    input.createdBy,
    input.now,
  )
  return getGrant(db, id) as GrantRecord
}

export function deleteLinkGrantForNode(db: Db, nodeId: string): boolean {
  const res = db
    .prepare(`DELETE FROM grants WHERE node_id = ? AND grantee_type = 'link'`)
    .run(nodeId)
  return res.changes > 0
}

export type LinkSessionRecord = {
  id: string
  grantId: string
  tokenHash: string
  createdAt: number
  expiresAt: number
}

export function createLinkSession(
  db: Db,
  input: { grantId: string; tokenHash: string; now: number; expiresAt: number },
): LinkSessionRecord {
  const id = newId('lks')
  db.prepare(
    `INSERT INTO link_sessions (id, grant_id, token_hash, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, input.grantId, input.tokenHash, input.now, input.expiresAt)
  return {
    id,
    grantId: input.grantId,
    tokenHash: input.tokenHash,
    createdAt: input.now,
    expiresAt: input.expiresAt,
  }
}

export function hasValidLinkSession(
  db: Db,
  grantId: string,
  tokenHash: string,
  now: number,
): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS hit FROM link_sessions
        WHERE grant_id = ? AND token_hash = ? AND expires_at > ?`,
    )
    .get(grantId, tokenHash, now) as { hit: number } | undefined
  return row !== undefined
}

/** Grants that apply to a user on the given chain of nodes (users + groups, unexpired). */
export function listUserGrantsForNodes(
  db: Db,
  userId: string,
  nodeIds: string[],
  now: number,
): GrantRecord[] {
  if (nodeIds.length === 0) return []
  const placeholders = nodeIds.map(() => '?').join(', ')
  const rows = db
    .prepare(
      `SELECT DISTINCT g.* FROM grants g
         LEFT JOIN group_members gm
           ON g.grantee_type = 'group' AND gm.group_id = g.grantee_id AND gm.user_id = ?
        WHERE g.node_id IN (${placeholders})
          AND g.grantee_type IN ('user', 'group')
          AND (g.expires_at IS NULL OR g.expires_at > ?)
          AND ((g.grantee_type = 'user' AND g.grantee_id = ?)
            OR (g.grantee_type = 'group' AND gm.user_id IS NOT NULL))`,
    )
    .all(userId, ...nodeIds, now, userId) as GrantRow[]
  return rows.map(toGrant)
}

/**
 * Every node id the user can reach through a direct user/group grant (the
 * granted node plus its whole subtree). Drives the "Shared with me" scope in
 * search, starred and recent listings.
 */
export function listGrantAccessibleNodeIds(db: Db, userId: string, now: number): string[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE granted(root_id) AS (
         SELECT g.node_id FROM grants g
           LEFT JOIN group_members gm
             ON g.grantee_type = 'group' AND gm.group_id = g.grantee_id AND gm.user_id = ?
          WHERE g.grantee_type IN ('user', 'group')
            AND (g.expires_at IS NULL OR g.expires_at > ?)
            AND ((g.grantee_type = 'user' AND g.grantee_id = ?)
              OR (g.grantee_type = 'group' AND gm.user_id IS NOT NULL))
       ), sub(id) AS (
         SELECT root_id FROM granted
         UNION
         SELECT n.id FROM nodes n JOIN sub s ON n.parent_id = s.id
       )
       SELECT id FROM sub`,
    )
    .all(userId, now, userId) as Array<{ id: string }>
  return rows.map((r) => r.id)
}

export type SharedWithMeRecord = {
  node: NodeRecord
  ownerId: string
  ownerName: string
  ownerEmail: string
  role: GrantRole
}

type SharedRow = NodeRow & {
  owner_id: string
  owner_name: string
  owner_email: string
  grant_role: string
}

/**
 * Direct user/group shares on nodes outside the caller's own drives. A node
 * shared twice (user + group) appears once with the strongest role.
 */
export function listSharedWithMe(db: Db, userId: string, now: number): SharedWithMeRecord[] {
  const rows = db
    .prepare(
      `SELECT n.*, u.id AS owner_id, u.display_name AS owner_name, u.email AS owner_email,
              g.role AS grant_role
         FROM grants g
         JOIN nodes n ON n.id = g.node_id
         JOIN drives d ON d.id = n.drive_id
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN group_members gm
           ON g.grantee_type = 'group' AND gm.group_id = g.grantee_id AND gm.user_id = ?
        WHERE g.grantee_type IN ('user', 'group')
          AND (g.expires_at IS NULL OR g.expires_at > ?)
          AND ((g.grantee_type = 'user' AND g.grantee_id = ?)
            OR (g.grantee_type = 'group' AND gm.user_id IS NOT NULL))
          AND n.in_trash = 0 AND n.present = 1
          AND d.owner_id IS NOT NULL AND d.owner_id != ?
        ORDER BY u.display_name COLLATE NOCASE ASC, n.name COLLATE NOCASE ASC`,
    )
    .all(userId, now, userId, userId) as SharedRow[]
  const rank: Record<string, number> = { viewer: 1, commenter: 2, editor: 3 }
  const byNode = new Map<string, SharedWithMeRecord>()
  for (const row of rows) {
    const existing = byNode.get(row.id)
    if (existing && (rank[existing.role] ?? 0) >= (rank[row.grant_role] ?? 0)) continue
    byNode.set(row.id, {
      node: toNode(row),
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      ownerEmail: row.owner_email,
      role: row.grant_role as GrantRole,
    })
  }
  return [...byNode.values()]
}

/** True when the node or any ancestor carries at least one grant (any type). */
export function isNodeShared(db: Db, nodeId: string): boolean {
  const row = db
    .prepare(
      `WITH RECURSIVE chain(id, parent_id) AS (
         SELECT id, parent_id FROM nodes WHERE id = ?
         UNION ALL
         SELECT n.id, n.parent_id FROM nodes n JOIN chain c ON n.id = c.parent_id
       )
       SELECT 1 AS hit FROM grants WHERE node_id IN (SELECT id FROM chain) LIMIT 1`,
    )
    .get(nodeId) as { hit: number } | undefined
  return row !== undefined
}

// ── Groups (groups-lite) ─────────────────────────────────────────────────────

export type GroupRecord = {
  id: string
  name: string
  createdBy: string
  createdAt: number
}

type GroupRow = { id: string; name: string; created_by: string; created_at: number }
const toGroup = (r: GroupRow): GroupRecord => ({
  id: r.id,
  name: r.name,
  createdBy: r.created_by,
  createdAt: r.created_at,
})

export function createGroup(db: Db, name: string, createdBy: string, now: number): GroupRecord {
  const id = newId('grp')
  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO groups (id, name, created_by, created_at) VALUES (?, ?, ?, ?)`).run(
      id,
      name,
      createdBy,
      now,
    )
    db.prepare(`INSERT INTO group_members (group_id, user_id, added_at) VALUES (?, ?, ?)`).run(
      id,
      createdBy,
      now,
    )
  })
  tx()
  return getGroup(db, id) as GroupRecord
}

export function getGroup(db: Db, id: string): GroupRecord | null {
  const row = db.prepare(`SELECT * FROM groups WHERE id = ?`).get(id) as GroupRow | undefined
  return row ? toGroup(row) : null
}

export function listGroupsForUser(db: Db, userId: string): GroupRecord[] {
  const rows = db
    .prepare(
      `SELECT g.* FROM groups g
         JOIN group_members gm ON gm.group_id = g.id
        WHERE gm.user_id = ?
        ORDER BY g.name COLLATE NOCASE ASC, g.id ASC`,
    )
    .all(userId) as GroupRow[]
  return rows.map(toGroup)
}

export function isGroupMember(db: Db, groupId: string, userId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS hit FROM group_members WHERE group_id = ? AND user_id = ?`)
    .get(groupId, userId) as { hit: number } | undefined
  return row !== undefined
}

export function addGroupMember(db: Db, groupId: string, userId: string, now: number): void {
  db.prepare(
    `INSERT INTO group_members (group_id, user_id, added_at) VALUES (?, ?, ?)
     ON CONFLICT(group_id, user_id) DO NOTHING`,
  ).run(groupId, userId, now)
}

export function removeGroupMember(db: Db, groupId: string, userId: string): boolean {
  const res = db
    .prepare(`DELETE FROM group_members WHERE group_id = ? AND user_id = ?`)
    .run(groupId, userId)
  return res.changes > 0
}

export function listGroupMembers(
  db: Db,
  groupId: string,
): Array<{ userId: string; displayName: string; email: string }> {
  return db
    .prepare(
      `SELECT u.id AS userId, u.display_name AS displayName, u.email AS email
         FROM group_members gm JOIN users u ON u.id = gm.user_id
        WHERE gm.group_id = ?
        ORDER BY u.display_name COLLATE NOCASE ASC`,
    )
    .all(groupId) as Array<{ userId: string; displayName: string; email: string }>
}

// ── Admin users ──────────────────────────────────────────────────────────────

export function listAllUsers(db: Db): User[] {
  const rows = db.prepare(`SELECT * FROM users ORDER BY created_at ASC, id ASC`).all() as UserRow[]
  return rows.map(toUser)
}

export type UpdateUserInput = {
  role?: UserRole
  status?: 'active' | 'disabled'
  quotaBytes?: number
  displayName?: string
}

export function updateUser(db: Db, id: string, input: UpdateUserInput): User | null {
  const sets: string[] = []
  const values: Array<string | number> = []
  if (input.role !== undefined) {
    sets.push('role = ?')
    values.push(input.role)
  }
  if (input.status !== undefined) {
    sets.push('status = ?')
    values.push(input.status)
  }
  if (input.quotaBytes !== undefined) {
    sets.push('quota_bytes = ?')
    values.push(input.quotaBytes)
  }
  if (input.displayName !== undefined) {
    sets.push('display_name = ?')
    values.push(input.displayName)
  }
  if (sets.length === 0) return getUser(db, id)
  values.push(id)
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  return getUser(db, id)
}

/** Replace a user's password hash (self-service change, reset link or admin reset). */
export function updateUserPassword(db: Db, id: string, passwordHash: string): User | null {
  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(passwordHash, id)
  return getUser(db, id)
}

/** Revoke every active session for a user, optionally keeping the current one. */
export function revokeAllSessionsForUser(
  db: Db,
  userId: string,
  revokedAt: number,
  exceptSessionId?: string,
): number {
  if (exceptSessionId) {
    const res = db
      .prepare(
        `UPDATE sessions SET revoked_at = ?
          WHERE user_id = ? AND revoked_at IS NULL AND id != ?`,
      )
      .run(revokedAt, userId, exceptSessionId)
    return res.changes
  }
  const res = db
    .prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`)
    .run(revokedAt, userId)
  return res.changes
}

// ── Password reset / invite tokens (M10) ────────────────────────────────────

export type PasswordResetTokenRecord = {
  tokenHash: string
  userId: string
  createdAt: number
  expiresAt: number
  usedAt: number | null
}

export function createPasswordResetToken(
  db: Db,
  input: { tokenHash: string; userId: string; createdAt: number; expiresAt: number },
): void {
  db.prepare(
    `INSERT INTO password_reset_tokens (token_hash, user_id, created_at, expires_at, used_at)
     VALUES (?, ?, ?, ?, NULL)`,
  ).run(input.tokenHash, input.userId, input.createdAt, input.expiresAt)
}

export function findPasswordResetToken(
  db: Db,
  tokenHash: string,
  now: number,
): PasswordResetTokenRecord | null {
  const row = db
    .prepare(
      `SELECT token_hash, user_id, created_at, expires_at, used_at
         FROM password_reset_tokens
        WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?`,
    )
    .get(tokenHash, now) as
    | {
        token_hash: string
        user_id: string
        created_at: number
        expires_at: number
        used_at: number | null
      }
    | undefined
  if (!row) return null
  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
  }
}

export function consumePasswordResetToken(db: Db, tokenHash: string, now: number): void {
  db.prepare(
    `UPDATE password_reset_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL`,
  ).run(now, tokenHash)
}

export function deletePasswordResetTokensForUser(db: Db, userId: string): void {
  db.prepare(`DELETE FROM password_reset_tokens WHERE user_id = ?`).run(userId)
}

export function prunePasswordResetTokens(db: Db, now: number): number {
  const result = db
    .prepare(
      `DELETE FROM password_reset_tokens WHERE expires_at <= ? OR used_at IS NOT NULL`,
    )
    .run(now)
  return result.changes
}


// ── M5 collaboration: comments, notifications, push subscriptions ────────────

export type CommentAuthor = { id: string; displayName: string; email: string }
export type CommentRecord = {
  id: string
  threadId: string
  author: CommentAuthor
  body: string
  createdAt: number
}
export type CommentThreadRecord = {
  id: string
  nodeId: string
  body: string
  createdBy: CommentAuthor
  createdAt: number
  resolvedAt: number | null
  resolvedBy: CommentAuthor | null
  replies: CommentRecord[]
}

type CommentThreadRow = {
  id: string
  node_id: string
  created_by: string
  body: string
  resolved_at: number | null
  resolved_by: string | null
  created_at: number
  author_name: string | null
  author_email: string | null
  resolver_name: string | null
  resolver_email: string | null
}
type CommentRow = {
  id: string
  thread_id: string
  author_id: string
  body: string
  created_at: number
  author_name: string | null
  author_email: string | null
}

const THREAD_SELECT = `
  SELECT t.*, a.display_name AS author_name, a.email AS author_email,
         r.display_name AS resolver_name, r.email AS resolver_email
    FROM comment_threads t
    JOIN users a ON a.id = t.created_by
    LEFT JOIN users r ON r.id = t.resolved_by`

function commentReplies(db: Db, threadId: string): CommentRecord[] {
  const rows = db
    .prepare(
      `SELECT c.*, u.display_name AS author_name, u.email AS author_email
         FROM comments c JOIN users u ON u.id = c.author_id
        WHERE c.thread_id = ? ORDER BY c.created_at ASC, c.id ASC`,
    )
    .all(threadId) as CommentRow[]
  return rows.map((row) => ({
    id: row.id,
    threadId: row.thread_id,
    author: { id: row.author_id, displayName: row.author_name ?? '', email: row.author_email ?? '' },
    body: row.body,
    createdAt: row.created_at,
  }))
}

function toCommentThread(db: Db, row: CommentThreadRow): CommentThreadRecord {
  return {
    id: row.id,
    nodeId: row.node_id,
    body: row.body,
    createdBy: { id: row.created_by, displayName: row.author_name ?? '', email: row.author_email ?? '' },
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    resolvedBy:
      row.resolved_by === null
        ? null
        : { id: row.resolved_by, displayName: row.resolver_name ?? '', email: row.resolver_email ?? '' },
    replies: commentReplies(db, row.id),
  }
}

export function createCommentThread(
  db: Db,
  input: { nodeId: string; authorId: string; body: string; now: number },
): CommentThreadRecord {
  const id = newId('cth')
  db.prepare(
    `INSERT INTO comment_threads (id, node_id, created_by, body, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, input.nodeId, input.authorId, input.body, input.now)
  return getCommentThread(db, id) as CommentThreadRecord
}

export function getCommentThread(db: Db, id: string): CommentThreadRecord | null {
  const row = db.prepare(`${THREAD_SELECT} WHERE t.id = ?`).get(id) as CommentThreadRow | undefined
  return row ? toCommentThread(db, row) : null
}

export function getCommentThreadRow(db: Db, id: string): CommentThreadRow | null {
  const row = db.prepare(`${THREAD_SELECT} WHERE t.id = ?`).get(id) as CommentThreadRow | undefined
  return row ?? null
}

export function listCommentThreadsForNode(db: Db, nodeId: string): CommentThreadRecord[] {
  const rows = db
    .prepare(`${THREAD_SELECT} WHERE t.node_id = ? ORDER BY t.created_at ASC, t.id ASC`)
    .all(nodeId) as CommentThreadRow[]
  return rows.map((row) => toCommentThread(db, row))
}

export function addCommentReply(
  db: Db,
  input: { threadId: string; authorId: string; body: string; now: number },
): CommentRecord | null {
  const thread = getCommentThreadRow(db, input.threadId)
  if (!thread) return null
  const id = newId('cmt')
  db.prepare(
    `INSERT INTO comments (id, thread_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, input.threadId, input.authorId, input.body, input.now)
  const row = db
    .prepare(
      `SELECT c.*, u.display_name AS author_name, u.email AS author_email
         FROM comments c JOIN users u ON u.id = c.author_id WHERE c.id = ?`,
    )
    .get(id) as CommentRow
  return {
    id: row.id,
    threadId: row.thread_id,
    author: { id: row.author_id, displayName: row.author_name ?? '', email: row.author_email ?? '' },
    body: row.body,
    createdAt: row.created_at,
  }
}

export function setCommentThreadResolved(
  db: Db,
  id: string,
  resolved: boolean,
  byUserId: string,
  now: number,
): CommentThreadRecord | null {
  const res = db
    .prepare(`UPDATE comment_threads SET resolved_at = ?, resolved_by = ? WHERE id = ?`)
    .run(resolved ? now : null, resolved ? byUserId : null, id)
  if (res.changes === 0) return null
  return getCommentThread(db, id)
}

export function deleteCommentThread(db: Db, id: string): boolean {
  return db.prepare(`DELETE FROM comment_threads WHERE id = ?`).run(id).changes > 0
}

/** Users who authored the thread or replied — for notification targeting. */
export function listCommentThreadParticipantIds(db: Db, threadId: string): string[] {
  const rows = db
    .prepare(
      `SELECT created_by AS user_id FROM comment_threads WHERE id = ?
       UNION SELECT author_id AS user_id FROM comments WHERE thread_id = ?`,
    )
    .all(threadId, threadId) as Array<{ user_id: string }>
  return rows.map((row) => row.user_id)
}

// ── Notifications ────────────────────────────────────────────────────────────

export type NotificationKind = 'share' | 'comment' | 'reply' | 'version' | 'system'
export type NotificationRecord = {
  id: string
  userId: string
  actorId: string | null
  actor: CommentAuthor | null
  kind: string
  title: string
  body: string
  nodeId: string | null
  threadId: string | null
  createdAt: number
  readAt: number | null
}

type NotificationRow = {
  id: string
  user_id: string
  actor_id: string | null
  kind: string
  title: string
  body: string
  node_id: string | null
  thread_id: string | null
  created_at: number
  read_at: number | null
  actor_name: string | null
  actor_email: string | null
}

function toNotification(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    actorId: row.actor_id,
    actor:
      row.actor_id === null
        ? null
        : { id: row.actor_id, displayName: row.actor_name ?? '', email: row.actor_email ?? '' },
    kind: row.kind,
    title: row.title,
    body: row.body,
    nodeId: row.node_id,
    threadId: row.thread_id,
    createdAt: row.created_at,
    readAt: row.read_at,
  }
}

const NOTIFICATION_SELECT = `
  SELECT n.*, u.display_name AS actor_name, u.email AS actor_email
    FROM notifications n
    LEFT JOIN users u ON u.id = n.actor_id`

export function createNotification(
  db: Db,
  input: {
    userId: string
    actorId?: string | null
    kind: string
    title: string
    body: string
    nodeId?: string | null
    threadId?: string | null
    now: number
  },
): NotificationRecord {
  const id = newId('ntf')
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, kind, title, body, node_id, thread_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.actorId ?? null,
    input.kind,
    input.title,
    input.body,
    input.nodeId ?? null,
    input.threadId ?? null,
    input.now,
  )
  const row = db.prepare(`${NOTIFICATION_SELECT} WHERE n.id = ?`).get(id) as NotificationRow
  return toNotification(row)
}

export function listNotificationsForUser(db: Db, userId: string, limit = 50): NotificationRecord[] {
  const rows = db
    .prepare(`${NOTIFICATION_SELECT} WHERE n.user_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT ?`)
    .all(userId, limit) as NotificationRow[]
  return rows.map(toNotification)
}

export function unreadNotificationCount(db: Db, userId: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL`)
    .get(userId) as { count: number }
  return row.count
}

export function markNotificationRead(db: Db, userId: string, id: string, now: number): boolean {
  const res = db
    .prepare(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL`)
    .run(now, id, userId)
  return res.changes > 0
}

export function markAllNotificationsRead(db: Db, userId: string, now: number): number {
  return db
    .prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`)
    .run(now, userId).changes
}

// ── Push subscriptions (UnifiedPush endpoints) ───────────────────────────────

export type PushSubscriptionRecord = {
  id: string
  userId: string
  endpoint: string
  instance: string | null
  createdAt: number
  updatedAt: number
}

type PushRow = {
  id: string
  user_id: string
  endpoint: string
  instance: string | null
  created_at: number
  updated_at: number
}

const toPush = (r: PushRow): PushSubscriptionRecord => ({
  id: r.id,
  userId: r.user_id,
  endpoint: r.endpoint,
  instance: r.instance,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

export function upsertPushSubscription(
  db: Db,
  input: { userId: string; endpoint: string; instance?: string | null; now: number },
): PushSubscriptionRecord {
  const existing = db
    .prepare(`SELECT * FROM push_subscriptions WHERE endpoint = ?`)
    .get(input.endpoint) as PushRow | undefined
  if (existing) {
    db.prepare(
      `UPDATE push_subscriptions SET user_id = ?, instance = ?, updated_at = ? WHERE id = ?`,
    ).run(input.userId, input.instance ?? null, input.now, existing.id)
    return toPush(db.prepare(`SELECT * FROM push_subscriptions WHERE id = ?`).get(existing.id) as PushRow)
  }
  const id = newId('psh')
  db.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, instance, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, input.userId, input.endpoint, input.instance ?? null, input.now, input.now)
  return toPush(db.prepare(`SELECT * FROM push_subscriptions WHERE id = ?`).get(id) as PushRow)
}

export function deletePushSubscription(db: Db, userId: string, endpoint: string): boolean {
  return (
    db.prepare(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`).run(userId, endpoint)
      .changes > 0
  )
}

export function listPushSubscriptionsForUser(db: Db, userId: string): PushSubscriptionRecord[] {
  const rows = db
    .prepare(`SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY created_at ASC`)
    .all(userId) as PushRow[]
  return rows.map(toPush)
}


export type NodeAudienceMember = { userId: string; role: string }

/**
 * Everyone with a role on a node: the personal-drive owner / drive members,
 * plus user grants and group-member grants on the node or any ancestor.
 * Used to target comment/version notifications.
 */
export function listNodeAudience(db: Db, nodeId: string, now: number): NodeAudienceMember[] {
  const node = db.prepare(`SELECT drive_id FROM nodes WHERE id = ?`).get(nodeId) as
    | { drive_id: string }
    | undefined
  if (!node) return []
  const members = new Map<string, string>()
  const add = (userId: string, role: string) => {
    const existing = members.get(userId)
    if (!existing || roleRank(role) > roleRank(existing)) members.set(userId, role)
  }
  const drive = db.prepare(`SELECT owner_id FROM drives WHERE id = ?`).get(node.drive_id) as
    | { owner_id: string | null }
    | undefined
  if (drive?.owner_id) add(drive.owner_id, 'owner')
  const driveMembers = db
    .prepare(`SELECT user_id, role FROM drive_members WHERE drive_id = ?`)
    .all(node.drive_id) as Array<{ user_id: string; role: string }>
  for (const member of driveMembers) add(member.user_id, member.role)
  const chain = db
    .prepare(
      `WITH RECURSIVE chain(id) AS (
         SELECT ? UNION ALL
         SELECT n.parent_id FROM nodes n JOIN chain c ON n.id = c.id WHERE n.parent_id IS NOT NULL
       ) SELECT id FROM chain`,
    )
    .all(nodeId) as Array<{ id: string }>
  if (chain.length > 0) {
    const placeholders = chain.map(() => '?').join(', ')
    const grants = db
      .prepare(
        `SELECT grantee_type, grantee_id, role FROM grants
          WHERE node_id IN (${placeholders}) AND grantee_type IN ('user', 'group')
            AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .all(...chain.map((row) => row.id), now) as Array<{
      grantee_type: string
      grantee_id: string | null
      role: string
    }>
    for (const grant of grants) {
      if (!grant.grantee_id) continue
      if (grant.grantee_type === 'user') add(grant.grantee_id, grant.role)
      else {
        const groupMembers = listGroupMembers(db, grant.grantee_id)
        for (const member of groupMembers) add(member.userId, grant.role)
      }
    }
  }
  return [...members.entries()].map(([userId, role]) => ({ userId, role }))
}

function roleRank(role: string): number {
  const order = ['viewer', 'commenter', 'editor', 'organizer', 'owner']
  return Math.max(0, order.indexOf(role))
}


// ── M6: app passwords / REST API tokens ─────────────────────────────────────

export type ApiTokenScope = 'webdav' | 'api'

export type ApiTokenRecord = {
  id: string
  userId: string
  name: string
  tokenHash: string
  scopes: ApiTokenScope[]
  lastUsedAt: number | null
  createdAt: number
  revokedAt: number | null
}

type ApiTokenRow = {
  id: string
  user_id: string
  name: string
  token_hash: string
  scopes: string
  last_used_at: number | null
  created_at: number
  revoked_at: number | null
}

function toApiToken(row: ApiTokenRow): ApiTokenRecord {
  const scopes = row.scopes
    .split(',')
    .map((scope) => scope.trim())
    .filter((scope): scope is ApiTokenScope => scope === 'webdav' || scope === 'api')
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    tokenHash: row.token_hash,
    scopes,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  }
}

export type CreateApiTokenInput = {
  userId: string
  name: string
  tokenHash: string
  scopes: ApiTokenScope[]
  createdAt: number
}

export function createApiToken(db: Db, input: CreateApiTokenInput): ApiTokenRecord {
  const id = newId('tok')
  db.prepare(
    `INSERT INTO api_tokens (id, user_id, name, token_hash, scopes, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, input.userId, input.name, input.tokenHash, input.scopes.join(','), input.createdAt)
  const row = db.prepare(`SELECT * FROM api_tokens WHERE id = ?`).get(id) as ApiTokenRow
  return toApiToken(row)
}

export function listApiTokensForUser(db: Db, userId: string): ApiTokenRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM api_tokens
        WHERE user_id = ? AND revoked_at IS NULL
        ORDER BY created_at DESC, id DESC`,
    )
    .all(userId) as ApiTokenRow[]
  return rows.map(toApiToken)
}

export function findApiTokenByTokenHash(db: Db, tokenHash: string): ApiTokenRecord | null {
  const row = db.prepare(`SELECT * FROM api_tokens WHERE token_hash = ?`).get(tokenHash) as
    | ApiTokenRow
    | undefined
  return row ? toApiToken(row) : null
}

export function touchApiToken(db: Db, id: string, lastUsedAt: number): void {
  db.prepare(`UPDATE api_tokens SET last_used_at = ? WHERE id = ?`).run(lastUsedAt, id)
}

export function revokeApiTokenForUser(
  db: Db,
  id: string,
  userId: string,
  revokedAt: number,
): boolean {
  const res = db
    .prepare(
      `UPDATE api_tokens SET revoked_at = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
    )
    .run(revokedAt, id, userId)
  return res.changes > 0
}


// ── M7: mounted volumes, mount nodes, shared drives ─────────────────────────

export type VolumeDriver = 'managed' | 'local' | 'agent'
export type VolumeStatus = 'online' | 'scanning' | 'offline'

export type VolumeRecord = {
  id: string
  name: string
  driver: VolumeDriver
  driverConfig: string
  readOnly: boolean
  status: VolumeStatus
  lastScanAt: number | null
  createdAt: number
}

type VolumeRow = {
  id: string
  name: string
  driver: string
  driver_config: string
  read_only: number
  status: string
  last_scan_at: number | null
  created_at: number
}

function toVolume(row: VolumeRow): VolumeRecord {
  return {
    id: row.id,
    name: row.name,
    driver: row.driver as VolumeDriver,
    driverConfig: row.driver_config,
    readOnly: row.read_only === 1,
    status: row.status as VolumeStatus,
    lastScanAt: row.last_scan_at,
    createdAt: row.created_at,
  }
}

export function getVolume(db: Db, id: string): VolumeRecord | null {
  const row = db.prepare(`SELECT * FROM volumes WHERE id = ?`).get(id) as VolumeRow | undefined
  return row ? toVolume(row) : null
}

export function listVolumes(db: Db): VolumeRecord[] {
  const rows = db.prepare(`SELECT * FROM volumes ORDER BY created_at ASC, id ASC`).all() as VolumeRow[]
  return rows.map(toVolume)
}

export function updateVolumeState(
  db: Db,
  id: string,
  patch: { status?: VolumeStatus; lastScanAt?: number | null },
): void {
  const sets: string[] = []
  const values: Array<string | number | null> = []
  if (patch.status !== undefined) {
    sets.push('status = ?')
    values.push(patch.status)
  }
  if (patch.lastScanAt !== undefined) {
    sets.push('last_scan_at = ?')
    values.push(patch.lastScanAt)
  }
  if (sets.length === 0) return
  values.push(id)
  db.prepare(`UPDATE volumes SET ${sets.join(', ')} WHERE id = ?`).run(...values)
}

export type CreateMountVolumeInput = {
  name: string
  driveName: string
  driver: 'local' | 'agent'
  driverConfig: string
  ownerId: string
  now: number
}

/** Create a read-only mount volume plus its drive + root folder node. */
export function createMountVolume(
  db: Db,
  input: CreateMountVolumeInput,
): { volume: VolumeRecord; drive: Drive; rootNode: NodeRecord } {
  const tx = db.transaction(() => {
    const volumeId = newId('vol')
    const driveId = newId('drv')
    const rootId = newId('nd')
    db.prepare(
      `INSERT INTO volumes (id, name, driver, driver_config, read_only, status, last_scan_at, created_at)
       VALUES (?, ?, ?, ?, 1, 'online', NULL, ?)`,
    ).run(volumeId, input.name, input.driver, input.driverConfig, input.now)
    db.prepare(
      `INSERT INTO drives (id, kind, name, owner_id, volume_id, root_path, created_at)
       VALUES (?, 'mount', ?, ?, ?, '', ?)`,
    ).run(driveId, input.driveName, input.ownerId, volumeId, input.now)
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, rel_path, version, owner_id,
                          created_by, modified_by, created_at, modified_at)
       VALUES (?, ?, NULL, 'folder', ?, ?, '', 1, ?, ?, ?, ?, ?)`,
    ).run(rootId, driveId, input.driveName, volumeId, input.ownerId, input.ownerId, input.ownerId, input.now, input.now)
    ftsIndexNode(db, rootId, input.driveName)
    const volume = getVolume(db, volumeId) as VolumeRecord
    const driveRow = db.prepare(`SELECT * FROM drives WHERE id = ?`).get(driveId) as DriveRow
    const nodeRow = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(rootId) as NodeRow
    return { volume, drive: toDrive(driveRow), rootNode: toNode(nodeRow) }
  })
  return tx()
}

export function deleteMountVolume(db: Db, volumeId: string): boolean {
  const tx = db.transaction(() => {
    const volume = getVolume(db, volumeId)
    if (!volume || volume.driver === 'managed') return false
    db.prepare(`DELETE FROM drives WHERE volume_id = ? AND kind = 'mount'`).run(volumeId)
    db.prepare(`DELETE FROM volumes WHERE id = ?`).run(volumeId)
    return true
  })
  return tx()
}

export type MountDriveInfo = { volume: VolumeRecord; drive: Drive; rootNode: NodeRecord }

export function getMountDriveForVolume(db: Db, volumeId: string): MountDriveInfo | null {
  const volume = getVolume(db, volumeId)
  if (!volume) return null
  const driveRow = db
    .prepare(`SELECT * FROM drives WHERE volume_id = ? AND kind = 'mount' LIMIT 1`)
    .get(volumeId) as DriveRow | undefined
  if (!driveRow) return null
  const rootNode = getDriveRootNode(db, driveRow.id)
  if (!rootNode) return null
  return { volume, drive: toDrive(driveRow), rootNode }
}

export function getNodeByRelPath(db: Db, volumeId: string, relPath: string): NodeRecord | null {
  const row = db
    .prepare(`SELECT * FROM nodes WHERE volume_id = ? AND rel_path = ?`)
    .get(volumeId, relPath) as NodeRow | undefined
  return row ? toNode(row) : null
}

export type CreateMountNodeInput = {
  driveId: string
  parentId: string
  name: string
  kind: 'folder' | 'file'
  volumeId: string
  relPath: string
  mime: string | null
  sizeBytes: number | null
  ownerId: string
  modifiedAt: number
  now: number
}

export function createMountNode(db: Db, input: CreateMountNodeInput): NodeRecord {
  const tx = db.transaction(() => {
    const id = newId('nd')
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, rel_path, mime, size_bytes,
                          version, owner_id, created_by, modified_by, created_at, modified_at, present)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 1)`,
    ).run(
      id,
      input.driveId,
      input.parentId,
      input.kind,
      input.name,
      input.volumeId,
      input.relPath,
      input.mime,
      input.sizeBytes,
      input.ownerId,
      input.ownerId,
      input.ownerId,
      input.now,
      input.modifiedAt,
    )
    ftsIndexNode(db, id, input.name)
    const row = db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(id) as NodeRow
    return toNode(row)
  })
  return tx()
}

export function updateMountNode(
  db: Db,
  id: string,
  patch: {
    name?: string
    mime?: string | null
    sizeBytes?: number | null
    modifiedAt?: number
    present?: boolean
  },
): NodeRecord | null {
  const sets: string[] = []
  const values: Array<string | number | null> = []
  if (patch.name !== undefined) {
    sets.push('name = ?')
    values.push(patch.name)
  }
  if (patch.mime !== undefined) {
    sets.push('mime = ?')
    values.push(patch.mime)
  }
  if (patch.sizeBytes !== undefined) {
    sets.push('size_bytes = ?')
    values.push(patch.sizeBytes)
  }
  if (patch.modifiedAt !== undefined) {
    sets.push('modified_at = ?')
    values.push(patch.modifiedAt)
  }
  if (patch.present !== undefined) {
    sets.push('present = ?')
    values.push(patch.present ? 1 : 0)
  }
  if (sets.length === 0) return getNode(db, id)
  values.push(id)
  db.prepare(`UPDATE nodes SET ${sets.join(', ')} WHERE id = ?`).run(...values)
  const updated = getNode(db, id)
  if (updated && patch.name !== undefined) ftsIndexNode(db, id, updated.name)
  return updated
}

export function listMountNodesForVolume(db: Db, volumeId: string): NodeRecord[] {
  const rows = db
    .prepare(`SELECT * FROM nodes WHERE volume_id = ? AND rel_path IS NOT NULL ORDER BY rel_path ASC`)
    .all(volumeId) as NodeRow[]
  return rows.map(toNode)
}

/** Remove mount rows that have been missing on disk long enough (after retention). */
export function purgeMissingMountNodes(db: Db, volumeId: string, olderThan: number): number {
  const rows = db
    .prepare(
      `SELECT id FROM nodes WHERE volume_id = ? AND rel_path IS NOT NULL AND rel_path <> ''
         AND present = 0 AND modified_at < ?`,
    )
    .all(volumeId, olderThan) as Array<{ id: string }>
  let deleted = 0
  for (const row of rows) if (deleteNodePermanently(db, row.id)) deleted += 1
  return deleted
}

export type DriveMemberRecord = {
  userId: string
  email: string
  displayName: string
  role: 'viewer' | 'commenter' | 'editor' | 'organizer'
  addedAt: number
}

export function createSharedDrive(
  db: Db,
  input: { name: string; ownerId: string; now: number },
): DriveSummaryRecord {
  const tx = db.transaction(() => {
    const driveId = newId('drv')
    const rootId = newId('nd')
    db.prepare(
      `INSERT INTO drives (id, kind, name, owner_id, volume_id, root_path, created_at)
       VALUES (?, 'shared', ?, ?, ?, '', ?)`,
    ).run(driveId, input.name, input.ownerId, MANAGED_VOLUME_ID, input.now)
    db.prepare(
      `INSERT INTO nodes (id, drive_id, parent_id, kind, name, volume_id, version, owner_id,
                          created_by, modified_by, created_at, modified_at)
       VALUES (?, ?, NULL, 'folder', ?, ?, 1, ?, ?, ?, ?, ?)`,
    ).run(rootId, driveId, input.name, MANAGED_VOLUME_ID, input.ownerId, input.ownerId, input.ownerId, input.now, input.now)
    db.prepare(
      `INSERT INTO drive_members (drive_id, user_id, role, added_at) VALUES (?, ?, 'organizer', ?)`,
    ).run(driveId, input.ownerId, input.now)
    ftsIndexNode(db, rootId, input.name)
    return { id: driveId, kind: 'shared' as const, name: input.name, role: 'organizer' as const, rootNodeId: rootId }
  })
  return tx()
}

export function listDriveMembers(db: Db, driveId: string): DriveMemberRecord[] {
  const rows = db
    .prepare(
      `SELECT m.user_id, m.role, m.added_at, u.email, u.display_name
         FROM drive_members m JOIN users u ON u.id = m.user_id
        WHERE m.drive_id = ?
        ORDER BY CASE m.role WHEN 'organizer' THEN 0 WHEN 'editor' THEN 1 WHEN 'commenter' THEN 2 ELSE 3 END,
                 u.display_name COLLATE NOCASE ASC`,
    )
    .all(driveId) as Array<{
    user_id: string
    role: string
    added_at: number
    email: string
    display_name: string
  }>
  return rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role as DriveMemberRecord['role'],
    addedAt: row.added_at,
  }))
}

export function upsertDriveMember(
  db: Db,
  input: { driveId: string; userId: string; role: DriveMemberRecord['role']; now: number },
): DriveMemberRecord {
  db.prepare(
    `INSERT INTO drive_members (drive_id, user_id, role, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(drive_id, user_id) DO UPDATE SET role = excluded.role`,
  ).run(input.driveId, input.userId, input.role, input.now)
  const member = listDriveMembers(db, input.driveId).find((m) => m.userId === input.userId)
  if (!member) throw new Error('drive member disappeared')
  return member
}

export function removeDriveMember(db: Db, driveId: string, userId: string): boolean {
  const res = db.prepare(`DELETE FROM drive_members WHERE drive_id = ? AND user_id = ?`).run(driveId, userId)
  return res.changes > 0
}

export function renameDrive(db: Db, driveId: string, name: string): void {
  db.prepare(`UPDATE drives SET name = ? WHERE id = ?`).run(name, driveId)
  const root = getDriveRootNode(db, driveId)
  if (root) {
    db.prepare(`UPDATE nodes SET name = ? WHERE id = ?`).run(name, root.id)
    ftsIndexNode(db, root.id, name)
  }
}

export function deleteSharedDrive(db: Db, driveId: string): boolean {
  const res = db.prepare(`DELETE FROM drives WHERE id = ? AND kind = 'shared'`).run(driveId)
  return res.changes > 0
}


// ── M8: runtime server settings + audit log ──────────────────────────────────

export function getAllSettings(db: Db): Record<string, string> {
  const rows = db.prepare(`SELECT key, value FROM settings`).all() as Array<{ key: string; value: string }>
  const out: Record<string, string> = {}
  for (const row of rows) out[row.key] = row.value
  return out
}

export function setSettings(db: Db, values: Record<string, string>, now: number): void {
  const stmt = db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(values)) stmt.run(key, value, now)
  })
  tx()
}

export type AuditRecord = {
  id: number
  actorId: string | null
  actorEmail: string
  action: string
  targetType: string | null
  targetId: string | null
  detail: Record<string, unknown> | null
  ip: string | null
  createdAt: number
}

export type AppendAuditInput = {
  actorId?: string | null
  actorEmail: string
  action: string
  targetType?: string | null
  targetId?: string | null
  detail?: Record<string, unknown> | null
  ip?: string | null
  createdAt: number
}

export type ListAuditInput = {
  limit?: number
  before?: number
  action?: string
  actor?: string
  from?: number
  to?: number
}

function mapAuditRow(row: {
  id: number
  actor_id: string | null
  actor_email: string
  action: string
  target_type: string | null
  target_id: string | null
  detail_json: string | null
  ip: string | null
  created_at: number
}): AuditRecord {
  let detail: Record<string, unknown> | null = null
  if (row.detail_json) {
    try {
      const parsed: unknown = JSON.parse(row.detail_json)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        detail = parsed as Record<string, unknown>
      }
    } catch {
      detail = null
    }
  }
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    detail,
    ip: row.ip,
    createdAt: row.created_at,
  }
}

export function appendAudit(db: Db, input: AppendAuditInput): AuditRecord {
  const detailJson = input.detail ? JSON.stringify(input.detail).slice(0, 4000) : null
  const res = db
    .prepare(
      `INSERT INTO audit_log (actor_id, actor_email, action, target_type, target_id, detail_json, ip, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.actorId ?? null,
      input.actorEmail,
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      detailJson,
      input.ip ?? null,
      input.createdAt,
    )
  const row = db
    .prepare(`SELECT * FROM audit_log WHERE id = ?`)
    .get(Number(res.lastInsertRowid)) as {
    id: number
    actor_id: string | null
    actor_email: string
    action: string
    target_type: string | null
    target_id: string | null
    detail_json: string | null
    ip: string | null
    created_at: number
  }
  return mapAuditRow(row)
}

/** Newest first; fetches one extra row to compute the next `before` cursor. */
export function listAuditLog(db: Db, input: ListAuditInput = {}): { entries: AuditRecord[]; nextBefore: number | null } {
  const limit = Math.min(Math.max(Math.floor(input.limit ?? 50), 1), 200)
  const where: string[] = []
  const params: Array<string | number> = []
  if (input.before !== undefined) {
    where.push('id < ?')
    params.push(input.before)
  }
  if (input.action) {
    where.push('action = ?')
    params.push(input.action)
  }
  if (input.actor) {
    where.push("actor_email LIKE ? ESCAPE '\\'")
    params.push(`%${input.actor.toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`)
  }
  if (input.from !== undefined) {
    where.push('created_at >= ?')
    params.push(input.from)
  }
  if (input.to !== undefined) {
    where.push('created_at <= ?')
    params.push(input.to)
  }
  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
  const rows = db
    .prepare(`SELECT * FROM audit_log ${clause} ORDER BY id DESC LIMIT ?`)
    .all(...params, limit + 1) as Array<{
    id: number
    actor_id: string | null
    actor_email: string
    action: string
    target_type: string | null
    target_id: string | null
    detail_json: string | null
    ip: string | null
    created_at: number
  }>
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows
  return {
    entries: page.map(mapAuditRow),
    nextBefore: hasMore ? page[page.length - 1]!.id : null,
  }
}


// ── M8.3: persisted rate limits ─────────────────────────────────────────────

export type RateLimitRule = {
  /** Failures allowed inside the window before the key locks. */
  limit: number
  /** Rolling failure window length in ms. */
  windowMs: number
  /** How long the key stays locked after hitting the limit. */
  lockMs: number
}

export type RateLimitState = {
  blocked: boolean
  retryAfterMs: number
  remaining: number
}

type RateLimitRow = {
  key: string
  attempts: number
  window_started_at: number
  locked_until: number
}

function readRateLimit(db: Db, key: string, rule: RateLimitRule, now: number): RateLimitRow | null {
  const row = db
    .prepare(`SELECT key, attempts, window_started_at, locked_until FROM rate_limits WHERE key = ?`)
    .get(key) as RateLimitRow | undefined
  if (!row) return null
  if (row.locked_until > 0 && row.locked_until <= now) {
    db.prepare(`DELETE FROM rate_limits WHERE key = ?`).run(key)
    return null
  }
  if (row.locked_until === 0 && now - row.window_started_at >= rule.windowMs) {
    db.prepare(`DELETE FROM rate_limits WHERE key = ?`).run(key)
    return null
  }
  return row
}

/** Check whether a key is currently locked (or has remaining attempts). */
export function rateLimitCheck(db: Db, key: string, rule: RateLimitRule, now: number): RateLimitState {
  const row = readRateLimit(db, key, rule, now)
  if (!row) return { blocked: false, retryAfterMs: 0, remaining: rule.limit }
  if (row.locked_until > now) {
    return { blocked: true, retryAfterMs: row.locked_until - now, remaining: 0 }
  }
  return { blocked: false, retryAfterMs: 0, remaining: Math.max(0, rule.limit - row.attempts) }
}

/** Record one failure; locks the key once `rule.limit` failures are reached. */
export function rateLimitFailure(db: Db, key: string, rule: RateLimitRule, now: number): RateLimitState {
  let row = readRateLimit(db, key, rule, now)
  if (!row) row = { key, attempts: 0, window_started_at: now, locked_until: 0 }
  const attempts = row.attempts + 1
  const lockedUntil = attempts >= rule.limit ? now + rule.lockMs : 0
  db.prepare(
    `INSERT INTO rate_limits (key, attempts, window_started_at, locked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       attempts = excluded.attempts,
       window_started_at = excluded.window_started_at,
       locked_until = excluded.locked_until`,
  ).run(key, attempts, row.window_started_at, lockedUntil)
  if (lockedUntil > now) {
    return { blocked: true, retryAfterMs: lockedUntil - now, remaining: 0 }
  }
  return { blocked: false, retryAfterMs: 0, remaining: Math.max(0, rule.limit - attempts) }
}

export function rateLimitClear(db: Db, key: string): void {
  db.prepare(`DELETE FROM rate_limits WHERE key = ?`).run(key)
}

/** Remove rows that are no longer inside a failure window or lock. */
export function pruneRateLimits(db: Db, now: number, maxWindowMs: number): number {
  const res = db
    .prepare(
      `DELETE FROM rate_limits
        WHERE (locked_until > 0 AND locked_until <= ?)
           OR (locked_until = 0 AND window_started_at <= ?)`,
    )
    .run(now, now - maxWindowMs)
  return res.changes
}


// ── M8.4: TOTP two-factor authentication ─────────────────────────────────────

export type TotpRecord = {
  userId: string
  secret: string
  pendingAt: number
  enabledAt: number | null
  recoveryHashes: string[]
  lastUsedStep: number | null
}

function parseRecoveryHashes(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function getTotp(db: Db, userId: string): TotpRecord | null {
  const row = db
    .prepare(
      `SELECT user_id, secret, pending_at, enabled_at, recovery_hashes, last_used_step
         FROM user_totp WHERE user_id = ?`,
    )
    .get(userId) as
    | {
        user_id: string
        secret: string
        pending_at: number
        enabled_at: number | null
        recovery_hashes: string
        last_used_step: number | null
      }
    | undefined
  if (!row) return null
  return {
    userId: row.user_id,
    secret: row.secret,
    pendingAt: row.pending_at,
    enabledAt: row.enabled_at,
    recoveryHashes: parseRecoveryHashes(row.recovery_hashes),
    lastUsedStep: row.last_used_step,
  }
}

export function upsertTotpSetup(
  db: Db,
  input: { userId: string; secret: string; recoveryHashes: string[]; now: number },
): void {
  db.prepare(
    `INSERT INTO user_totp (user_id, secret, pending_at, enabled_at, recovery_hashes, last_used_step)
     VALUES (?, ?, ?, NULL, ?, NULL)
     ON CONFLICT(user_id) DO UPDATE SET
       secret = excluded.secret,
       pending_at = excluded.pending_at,
       enabled_at = NULL,
       recovery_hashes = excluded.recovery_hashes,
       last_used_step = NULL`,
  ).run(input.userId, input.secret, input.now, JSON.stringify(input.recoveryHashes))
}

export function enableTotp(db: Db, userId: string, now: number, step: number): void {
  db.prepare(`UPDATE user_totp SET enabled_at = ?, last_used_step = ? WHERE user_id = ?`).run(
    now,
    step,
    userId,
  )
}

export function updateTotpLastStep(db: Db, userId: string, step: number): void {
  db.prepare(`UPDATE user_totp SET last_used_step = ? WHERE user_id = ?`).run(step, userId)
}

/** Remove a recovery code hash; returns true when it existed. */
export function consumeTotpRecovery(db: Db, userId: string, codeHash: string): boolean {
  const record = getTotp(db, userId)
  if (!record || !record.recoveryHashes.includes(codeHash)) return false
  const remaining = record.recoveryHashes.filter((hash) => hash !== codeHash)
  db.prepare(`UPDATE user_totp SET recovery_hashes = ? WHERE user_id = ?`).run(
    JSON.stringify(remaining),
    userId,
  )
  return true
}

export function deleteTotp(db: Db, userId: string): void {
  db.prepare(`DELETE FROM user_totp WHERE user_id = ?`).run(userId)
}

export type TwoFactorChallengeRecord = {
  tokenHash: string
  userId: string
  createdAt: number
  expiresAt: number
  consumedAt: number | null
}

export function createTwoFactorChallenge(
  db: Db,
  input: { tokenHash: string; userId: string; createdAt: number; expiresAt: number },
): void {
  db.prepare(
    `INSERT INTO two_factor_challenges (token_hash, user_id, created_at, expires_at, consumed_at)
     VALUES (?, ?, ?, ?, NULL)`,
  ).run(input.tokenHash, input.userId, input.createdAt, input.expiresAt)
}

export function findTwoFactorChallenge(
  db: Db,
  tokenHash: string,
  now: number,
): TwoFactorChallengeRecord | null {
  const row = db
    .prepare(
      `SELECT token_hash, user_id, created_at, expires_at, consumed_at
         FROM two_factor_challenges
        WHERE token_hash = ? AND consumed_at IS NULL AND expires_at > ?`,
    )
    .get(tokenHash, now) as
    | {
        token_hash: string
        user_id: string
        created_at: number
        expires_at: number
        consumed_at: number | null
      }
    | undefined
  if (!row) return null
  return {
    tokenHash: row.token_hash,
    userId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
  }
}

export function consumeTwoFactorChallenge(db: Db, tokenHash: string, now: number): void {
  db.prepare(
    `UPDATE two_factor_challenges SET consumed_at = ? WHERE token_hash = ? AND consumed_at IS NULL`,
  ).run(now, tokenHash)
}

export function deleteExpiredTwoFactorChallenges(db: Db, now: number): number {
  const result = db
    .prepare(`DELETE FROM two_factor_challenges WHERE expires_at <= ? OR consumed_at IS NOT NULL`)
    .run(now)
  return result.changes
}

export function deleteTwoFactorChallengesForUser(db: Db, userId: string): void {
  db.prepare(`DELETE FROM two_factor_challenges WHERE user_id = ?`).run(userId)
}


/** Extracted text stored in FTS for a node (empty/null when none indexed). */
export function getNodeIndexedText(db: Db, nodeId: string): string {
  const row = db.prepare(`SELECT text FROM node_fts WHERE node_id = ?`).get(nodeId) as
    | { text: string | null }
    | undefined
  return row?.text ?? ''
}
