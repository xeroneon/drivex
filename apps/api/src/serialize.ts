import type {
  NodeSummary,
  PublicUser,
  SessionInfo,
  Storage,
} from '@drivex/contract'
import type { NodeRecord, Session, User } from '@drivex/db'

export const iso = (ms: number): string => new Date(ms).toISOString()

export function serializeUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    quotaBytes: user.quotaBytes,
    createdAt: iso(user.createdAt),
  }
}

export function serializeSession(session: Session): SessionInfo {
  return {
    id: session.id,
    kind: session.kind,
    deviceName: session.deviceName,
    createdAt: iso(session.createdAt),
    lastUsedAt: iso(session.lastUsedAt),
    expiresAt: iso(session.expiresAt),
  }
}

export function serializeNode(node: NodeRecord): NodeSummary {
  return {
    id: node.id,
    driveId: node.driveId,
    parentId: node.parentId,
    kind: node.kind,
    name: node.name,
    mime: node.mime,
    sizeBytes: node.sizeBytes,
    version: node.version,
    createdAt: iso(node.createdAt),
    modifiedAt: iso(node.modifiedAt),
    trashedAt: node.trashedAt === null ? null : iso(node.trashedAt),
    inTrash: node.inTrash,
  }
}

export function serializeStorage(usedBytes: number, quotaBytes: number): Storage {
  return { usedBytes, quotaBytes }
}
