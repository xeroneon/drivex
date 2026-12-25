/**
 * Role ladder and action matrix (docs/PLAN.md §5.1).
 *
 * Roles, weakest → strongest: viewer < commenter < editor < organizer < owner.
 * `owner` exists only at the personal-drive root; shared drives/mounts use
 * organizer as their top role.
 */
export type Role = 'viewer' | 'commenter' | 'editor' | 'organizer' | 'owner'
export type DriveRole = Exclude<Role, 'owner'>
export type Action =
  | 'read'
  | 'comment'
  | 'write'
  | 'share'
  | 'delete_forever'
  | 'manage_members'
  | 'own'

export const ROLES: readonly Role[] = ['viewer', 'commenter', 'editor', 'organizer', 'owner']
export const DRIVE_ROLES: readonly DriveRole[] = ['viewer', 'commenter', 'editor', 'organizer']

const RANK: Record<Role, number> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  organizer: 4,
  owner: 5,
}

const ACTION_MIN_ROLE: Record<Action, Role> = {
  read: 'viewer',
  comment: 'commenter',
  write: 'editor',
  share: 'editor',
  delete_forever: 'organizer',
  manage_members: 'organizer',
  own: 'owner',
}

export function rankOf(role: Role | null | undefined): number {
  return role ? (RANK[role] ?? 0) : 0
}

export function strongestRole(roles: Iterable<Role | null | undefined>): Role | null {
  let best: Role | null = null
  for (const role of roles) {
    if (role && rankOf(role) > rankOf(best)) best = role
  }
  return best
}

export function roleAllows(role: Role | null | undefined, action: Action): boolean {
  return rankOf(role) >= rankOf(ACTION_MIN_ROLE[action])
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

export function isDriveRole(value: unknown): value is DriveRole {
  return typeof value === 'string' && (DRIVE_ROLES as readonly string[]).includes(value)
}
