import type { Role } from '@drivex/core'
import {
  getDrive,
  getDriveMemberRole,
  getNode,
  type Db,
  type Drive,
  type NodeRecord,
  type User,
} from '@drivex/db'

export type NodeAccess = { node: NodeRecord; drive: Drive; role: Role }

/** Effective drive-level role for a user (M1: personal owner or drive member). */
export function driveRole(db: Db, user: User, drive: Drive): Role | null {
  if (drive.kind === 'personal' && drive.ownerId === user.id) return 'owner'
  return getDriveMemberRole(db, drive.id, user.id)
}

/**
 * Resolve a node + the caller's effective role. Returns null for unknown nodes
 * and for nodes in drives the caller cannot access — both are a 404 to clients.
 */
export function nodeAccess(db: Db, user: User, nodeId: string): NodeAccess | null {
  const node = getNode(db, nodeId)
  if (!node) return null
  const drive = getDrive(db, node.driveId)
  if (!drive) return null
  const role = driveRole(db, user, drive)
  if (!role) return null
  return { node, drive, role }
}
