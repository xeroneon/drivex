import type { Role } from '@drivex/core'
import { strongestRole } from '@drivex/core'
import {
  getDrive,
  getDriveMemberRole,
  getNode,
  getNodeBreadcrumb,
  listUserGrantsForNodes,
  type Db,
  type Drive,
  type NodeRecord,
  type User,
} from '@drivex/db'

export type NodeAccess = { node: NodeRecord; drive: Drive; role: Role }

/** Effective drive-level role for a user (personal owner or drive member). */
export function driveRole(db: Db, user: User, drive: Drive): Role | null {
  if (drive.kind === 'personal' && drive.ownerId === user.id) return 'owner'
  return getDriveMemberRole(db, drive.id, user.id)
}

/**
 * Effective role on a node (docs/PLAN.md §5.1): strongest of the drive role
 * and every user/group grant on the node or an ancestor (grants inherit down
 * the subtree; expired grants are ignored; link grants only apply on public
 * link routes). Returns null when the caller has no access — callers map that
 * to 404 so node existence never leaks.
 */
export function effectiveNodeRole(
  db: Db,
  user: User,
  node: NodeRecord,
  drive: Drive,
  now: number,
): Role | null {
  const base = driveRole(db, user, drive)
  const chainIds = getNodeBreadcrumb(db, node.id).map((item) => item.id)
  const grants = listUserGrantsForNodes(db, user.id, chainIds, now)
  return strongestRole([base, ...grants.map((grant) => grant.role as Role)])
}

/** Resolve a node + effective role; null for unknown nodes or no access. */
export function nodeAccess(
  db: Db,
  user: User,
  nodeId: string,
  now: number = Date.now(),
): NodeAccess | null {
  const node = getNode(db, nodeId)
  if (!node) return null
  const drive = getDrive(db, node.driveId)
  if (!drive) return null
  const role = effectiveNodeRole(db, user, node, drive, now)
  if (!role) return null
  return { node, drive, role }
}

/**
 * Breadcrumb visible to the user: truncates above the highest ancestor the
 * user can access, so a folder shared with you appears as its own root
 * (Google Drive's "Shared with me" behaviour).
 */
export function accessibleBreadcrumb(
  db: Db,
  user: User,
  nodeId: string,
  now: number,
): Array<{ id: string; name: string }> {
  const chain = getNodeBreadcrumb(db, nodeId)
  const visible: Array<{ id: string; name: string }> = []
  for (const item of chain) {
    if (nodeAccess(db, user, item.id, now)) visible.push(item)
  }
  if (visible.length > 0) return visible
  const node = getNode(db, nodeId)
  return node ? [{ id: node.id, name: node.name }] : []
}
