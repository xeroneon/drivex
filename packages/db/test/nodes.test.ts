import { beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createFileNode,
  createFolderNode,
  createUpload,
  createUserWithDrive,
  deleteUpload,
  getDriveUsage,
  getNode,
  getNodeBreadcrumb,
  getUpload,
  isSelfOrDescendant,
  listChildren,
  listTrash,
  openDatabase,
  restoreNodeSubtree,
  setUploadReceived,
  setUploadStatus,
  trashNodeSubtree,
  updateNode,
  insertBlobIfAbsent,
  getBlob,
  type Db,
} from '../src/index.ts'

const T0 = 1_800_000_000_000
let db: Db
let user: ReturnType<typeof createUserWithDrive>['user']
let driveId: string
let rootId: string

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db, T0)
  const created = createUserWithDrive(db, {
    email: 'owner@example.com',
    displayName: 'Owner',
    passwordHash: 'hash',
    now: T0,
  })
  user = created.user
  driveId = created.drive.id
  rootId = created.rootNode.id
})

function folder(parentId: string, name: string, now = T0 + 1) {
  return createFolderNode(db, { driveId, parentId, name, volumeId: 'vol_managed', ownerId: user.id, now })
}

function file(parentId: string, name: string, size = 10, now = T0 + 2) {
  return createFileNode(db, {
    driveId,
    parentId,
    name,
    mime: 'text/plain',
    sizeBytes: size,
    blobId: 'a'.repeat(64),
    ownerId: user.id,
    now,
  })
}

describe('folder tree', () => {
  it('creates folders and lists children folders-first, sorted by name', () => {
    folder(rootId, 'Zeta')
    folder(rootId, 'alpha')
    file(rootId, 'beta.txt')
    const children = listChildren(db, rootId)
    expect(children.map((n) => n.name)).toEqual(['alpha', 'Zeta', 'beta.txt'])
    expect(children[0]!.inTrash).toBe(false)
  })

  it('sorts by modified desc and size desc when asked', () => {
    const a = file(rootId, 'small.txt', 5, T0 + 10)
    const b = file(rootId, 'big.txt', 500, T0 + 20)
    expect(listChildren(db, rootId, { sort: 'modified', order: 'desc' }).map((n) => n.id)).toEqual([
      b.id,
      a.id,
    ])
    expect(listChildren(db, rootId, { sort: 'size', order: 'desc' }).map((n) => n.name)).toEqual([
      'big.txt',
      'small.txt',
    ])
  })

  it('returns the breadcrumb from root to node', () => {
    const f1 = folder(rootId, 'Projects')
    const f2 = folder(f1.id, '2026')
    const leaf = folder(f2.id, 'Q4')
    expect(getNodeBreadcrumb(db, leaf.id).map((b) => b.name)).toEqual(['My Drive', 'Projects', '2026', 'Q4'])
  })

  it('renames and moves nodes', () => {
    const target = folder(rootId, 'Target')
    const f = folder(rootId, 'Old')
    const renamed = updateNode(db, f.id, { name: 'New', modifiedBy: user.id, modifiedAt: T0 + 5 })
    expect(renamed?.name).toBe('New')
    const moved = updateNode(db, f.id, { parentId: target.id, modifiedBy: user.id, modifiedAt: T0 + 6 })
    expect(moved?.parentId).toBe(target.id)
    expect(listChildren(db, target.id).map((n) => n.name)).toEqual(['New'])
  })

  it('detects self and descendant relationships (cycle guard)', () => {
    const a = folder(rootId, 'A')
    const b = folder(a.id, 'B')
    const c = folder(b.id, 'C')
    expect(isSelfOrDescendant(db, a.id, a.id)).toBe(true)
    expect(isSelfOrDescendant(db, c.id, a.id)).toBe(true)
    expect(isSelfOrDescendant(db, a.id, c.id)).toBe(false)
    expect(isSelfOrDescendant(db, rootId, c.id)).toBe(false)
  })
})

describe('trash and restore', () => {
  it('trashes a subtree, hides it from listings, and shows only the root in trash', () => {
    const folderA = folder(rootId, 'Folder')
    const child = file(folderA.id, 'inner.txt', 42)
    trashNodeSubtree(db, folderA.id, user.id, T0 + 100)
    expect(listChildren(db, rootId)).toHaveLength(0)
    expect(getNode(db, folderA.id)?.inTrash).toBe(true)
    expect(getNode(db, child.id)?.inTrash).toBe(true)
    expect(getNode(db, folderA.id)?.trashedAt).toBe(T0 + 100)
    expect(listTrash(db, driveId).map((n) => n.id)).toEqual([folderA.id])
  })

  it('restores a subtree and keeps independently trashed children trashed', () => {
    const folderA = folder(rootId, 'Folder')
    const keep = file(folderA.id, 'keep.txt')
    const hidden = file(folderA.id, 'hidden.txt')
    trashNodeSubtree(db, folderA.id, user.id, T0 + 100)
    trashNodeSubtree(db, hidden.id, user.id, T0 + 100)
    const restored = restoreNodeSubtree(db, folderA.id, { now: T0 + 200 })
    expect(restored?.trashedAt).toBeNull()
    expect(restored?.inTrash).toBe(false)
    expect(getNode(db, keep.id)?.inTrash).toBe(false)
    expect(getNode(db, hidden.id)?.inTrash).toBe(true)
    expect(getNode(db, hidden.id)?.trashedAt).toBe(T0 + 100)
    expect(listChildren(db, folderA.id).map((n) => n.name)).toEqual(['keep.txt'])
  })

  it('can restore to a new parent', () => {
    const folderA = folder(rootId, 'Folder')
    const child = folder(folderA.id, 'Child')
    trashNodeSubtree(db, folderA.id, user.id, T0 + 100)
    trashNodeSubtree(db, child.id, user.id, T0 + 100)
    const restored = restoreNodeSubtree(db, folderA.id, { newParentId: rootId, now: T0 + 200 })
    expect(restored?.parentId).toBe(rootId)
    const nested = restoreNodeSubtree(db, child.id, { newParentId: rootId, now: T0 + 201 })
    expect(nested?.parentId).toBe(rootId)
    expect(nested?.inTrash).toBe(false)
  })
})

describe('usage and blobs', () => {
  it('sums owned file sizes including trashed files', () => {
    const f1 = file(rootId, 'a.bin', 100)
    file(rootId, 'b.bin', 250)
    trashNodeSubtree(db, f1.id, user.id, T0 + 50)
    expect(getDriveUsage(db, user.id)).toBe(350)
  })

  it('stores blobs idempotently', () => {
    insertBlobIfAbsent(db, 'b'.repeat(64), 123, T0)
    insertBlobIfAbsent(db, 'b'.repeat(64), 123, T0 + 1)
    const blob = getBlob(db, 'b'.repeat(64))
    expect(blob).toEqual({ sha256: 'b'.repeat(64), sizeBytes: 123, createdAt: T0 })
    expect(getBlob(db, 'c'.repeat(64))).toBeNull()
  })
})

describe('uploads', () => {
  it('creates, updates and deletes upload sessions', () => {
    const upload = createUpload(db, {
      userId: user.id,
      driveId,
      parentId: rootId,
      name: 'big.bin',
      sizeBytes: 1000,
      mime: null,
      chunkSize: 256,
      tempPath: '/tmp/up.part',
      createdAt: T0,
      expiresAt: T0 + 1000,
    })
    expect(upload.receivedBytes).toBe(0)
    expect(upload.status).toBe('pending')
    setUploadReceived(db, upload.id, 512)
    expect(getUpload(db, upload.id)?.receivedBytes).toBe(512)
    setUploadStatus(db, upload.id, 'complete', 'nd_done')
    const done = getUpload(db, upload.id)
    expect(done?.status).toBe('complete')
    expect(done?.nodeId).toBe('nd_done')
    deleteUpload(db, upload.id)
    expect(getUpload(db, upload.id)).toBeNull()
  })
})
